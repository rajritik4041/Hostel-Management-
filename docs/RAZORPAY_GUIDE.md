# HostelOS – Razorpay Payment Integration Guide

HostelOS provides Razorpay payment integration in **TEST MODE by default** for settling hostel dues, damage penalties, and mess fees.

---

## 1. Setup & Credentials

In your `.env` file, configure your Razorpay Test Keys:
```env
RAZORPAY_KEY_ID=rzp_test_YourKeyIdHere
RAZORPAY_KEY_SECRET=YourSecretKeyHere
RAZORPAY_WEBHOOK_SECRET=YourWebhookSecretHere
```

*Note: If credentials are left at default placeholders, HostelOS provides an offline mock payment order engine so testing is never blocked.*

---

## 2. Order Creation & Verification Workflow

```
[Student]                 [Mobile App]              [FastAPI Backend]            [Razorpay API]
   |                           |                            |                           |
   |-- 1. Tap Pay Now -------->|                            |                           |
   |                           |-- 2. POST /payments/create-order                     |
   |                           |      (fine_id) ----------->|                           |
   |                           |                            |-- 3. orders.create() ---->|
   |                           |                            |      (amount in paise)    |
   |                           |                            |<-- 4. returns order_id ---|
   |                           |<-- 5. returns order -------|                           |
   |                           |                                                        |
   |<-- 6. Opens Checkout -----|                                                        |
   |-- 7. Completes Payment -->|                                                        |
   |                           |-- 8. POST /payments/verify --------------------------->|
   |                           |      (order_id, payment_id, signature)                 |
   |                           |                            |                           |
   |                           |                            |-- 9. HMAC-SHA256          |
   |                           |                            |      Signature Match      |
   |                           |                            |-- 10. Update Fine -> PAID |
   |                           |                            |-- 11. Issue Receipt No    |
   |                           |<-- 12. Returns Receipt ----|                           |
   |<-- 13. Displays Receipt --|
```

---

## 3. Signature Verification Algorithm

The FastAPI backend recalculates the expected signature using HMAC-SHA256:
```python
payload = f"{razorpay_order_id}|{razorpay_payment_id}"
expected_signature = hmac.new(
    settings.RAZORPAY_KEY_SECRET.encode('utf-8'),
    payload.encode('utf-8'),
    hashlib.sha256
).hexdigest()

if not hmac.compare_digest(expected_signature, razorpay_signature):
    raise HTTPException(status_code=400, detail="Invalid payment signature.")
```

---

## 4. Webhook Handling

Razorpay sends async webhook notifications to `POST /api/v1/payments/webhook`:
- Verified using `X-Razorpay-Signature` against `RAZORPAY_WEBHOOK_SECRET`.
- Stored in `payment_webhooks` collection with idempotency guarantees.
