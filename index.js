const express = require('express');
const axios = require('axios');
const cors = require('cors');
const app = express();
app.use(cors());
app.use(express.json());

// These come from Render Environment Variables - NOT hardcoded
const CONSUMER_KEY = process.env.CONSUMER_KEY;
const CONSUMER_SECRET = process.env.CONSUMER_SECRET;
const SHORTCODE = process.env.SHORTCODE || "174379";
const PASSKEY = process.env.PASSKEY;
const CALLBACK_URL = process.env.CALLBACK_URL; // e.g. https://your-app.onrender.com/callback

// Store payment status in memory for testing
let payments = {};

async function getToken() {
  const auth = Buffer.from(`${CONSUMER_KEY}:${CONSUMER_SECRET}`).toString('base64');
  const res = await axios.get('https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials', {
    headers: { Authorization: `Basic ${auth}` }
  });
  return res.data.access_token;
}

// 1. App calls this to send STK
app.post('/stk-push', async (req, res) => {
  try {
    const { phone, amount } = req.body; // phone = 2547...
    const token = await getToken();
    const timestamp = new Date().toISOString().replace(/[-:T.]/g, '').slice(0, 14);
    const password = Buffer.from(`${SHORTCODE}${PASSKEY}${timestamp}`).toString('base64');

    const response = await axios.post('https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest', {
      BusinessShortCode: SHORTCODE,
      Password: password,
      Timestamp: timestamp,
      TransactionType: "CustomerPayBillOnline",
      Amount: amount,
      PartyA: phone,
      PartyB: SHORTCODE,
      PhoneNumber: phone,
      CallBackURL: CALLBACK_URL,
      AccountReference: "DukaDeni Premium",
      TransactionDesc: "Premium Subscription"
    }, { headers: { Authorization: `Bearer ${token}` } });

    const checkoutId = response.data.CheckoutRequestID;
    payments[checkoutId] = { status: 'PENDING' };
    res.json({ success: true, checkoutId });
  } catch (e) {
    console.log(e.response?.data || e.message);
    res.status(500).json({ success: false, error: e.response?.data || e.message });
  }
});

// 2. Safaricom calls this when user pays
app.post('/callback', (req, res) => {
  try {
    const body = req.body.Body.stkCallback;
    const checkoutId = body.CheckoutRequestID;
    const resultCode = body.ResultCode;
    payments[checkoutId] = { status: resultCode === 0 ? 'PAID' : 'FAILED', data: body };
    console.log('Callback:', checkoutId, resultCode);
  } catch(e) { console.log(e); }
  res.json({ ResultCode: 0, ResultDesc: "Accepted" });
});

// 3. App polls this to check if paid
app.get('/status/:checkoutId', (req, res) => {
  res.json(payments[req.params.checkoutId] || { status: 'PENDING' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Running on ' + PORT));
