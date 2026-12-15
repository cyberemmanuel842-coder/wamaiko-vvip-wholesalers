// Mock Safaricom Daraja for end-to-end tests. Implements OAuth, STK Push and
// STK Query, and posts a realistic callback to the CallBackURL after a delay.
// Behaviour by phone number:  ...0000 -> user cancels (1032), anything else -> success.
import http from 'node:http';
const PORT = Number(process.env.PORT ?? 4010);
const CALLBACK_HOST = process.env.CALLBACK_HOST; // rewrite callback host (container -> host)
const pending = new Map();
let n = 0;

const send = (res, code, body) => {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};
const read = (req) => new Promise((r) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => r(b ? JSON.parse(b) : {})); });
const ts = () => { const d = new Date(Date.now() + 3 * 3600e3).toISOString(); return d.slice(0, 19).replace(/\D/g, ''); };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/oauth/v1/generate') {
    if (!req.headers.authorization?.startsWith('Basic ')) return send(res, 401, {});
    return send(res, 200, { access_token: 'mock-token', expires_in: '3599' });
  }
  if (req.headers.authorization !== 'Bearer mock-token') return send(res, 401, { errorMessage: 'Invalid Access Token' });
  const body = await read(req);
  if (url.pathname === '/mpesa/stkpush/v1/processrequest') {
    for (const k of ['BusinessShortCode', 'Password', 'Timestamp', 'Amount', 'PartyA', 'PhoneNumber', 'CallBackURL', 'AccountReference']) {
      if (!body[k]) return send(res, 400, { errorCode: '400.002.02', errorMessage: `Bad Request - Invalid ${k}` });
    }
    if (!Number.isInteger(body.Amount)) return send(res, 400, { errorMessage: 'Invalid Amount' });
    n++;
    const id = `ws_CO_${Date.now()}${n}`;
    const mr = `mr-${n}`;
    const cancel = String(body.PhoneNumber).endsWith('0000');
    pending.set(id, { cancel, done: false });
    console.log('STK push', body.PhoneNumber, body.Amount, body.AccountReference);
    setTimeout(async () => {
      pending.get(id).done = true;
      const cb = cancel
        ? { Body: { stkCallback: { MerchantRequestID: mr, CheckoutRequestID: id, ResultCode: 1032, ResultDesc: 'Request cancelled by user' } } }
        : { Body: { stkCallback: { MerchantRequestID: mr, CheckoutRequestID: id, ResultCode: 0, ResultDesc: 'The service request is processed successfully.',
            CallbackMetadata: { Item: [
              { Name: 'Amount', Value: body.Amount },
              { Name: 'MpesaReceiptNumber', Value: 'T' + Math.random().toString(36).slice(2, 11).toUpperCase().padEnd(9, 'X') },
              { Name: 'TransactionDate', Value: Number(ts()) },
              { Name: 'PhoneNumber', Value: Number(body.PhoneNumber) },
            ] } } } };
      let target = new URL(body.CallBackURL);
      if (CALLBACK_HOST) target = new URL(target.pathname + target.search, CALLBACK_HOST);
      const r = await fetch(target, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cb) });
      console.log('callback ->', r.status, await r.text());
    }, Number(process.env.DELAY_MS ?? 3000));
    return send(res, 200, { MerchantRequestID: mr, CheckoutRequestID: id, ResponseCode: '0', ResponseDescription: 'Success. Request accepted for processing', CustomerMessage: 'Success. Request accepted for processing' });
  }
  if (url.pathname === '/mpesa/stkpushquery/v1/query') {
    const p = pending.get(body.CheckoutRequestID);
    if (!p) return send(res, 400, { errorCode: '400.002.02', errorMessage: 'Invalid CheckoutRequestID' });
    if (!p.done) return send(res, 500, { errorCode: '500.001.1001', errorMessage: 'The transaction is being processed' });
    return send(res, 200, p.cancel
      ? { ResponseCode: '0', ResultCode: '1032', ResultDesc: 'Request cancelled by user' }
      : { ResponseCode: '0', ResultCode: '0', ResultDesc: 'The service request is processed successfully.' });
  }
  send(res, 404, {});
}).listen(PORT, '0.0.0.0', () => console.log('mock daraja on', PORT));
