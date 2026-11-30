import hmac
import hashlib
from backend.app.core.config import settings
from backend.app.core.razorpay_client import (
    create_razorpay_order,
    verify_payment_signature,
    verify_webhook_signature
)

def test_mock_order_creation():
    order = create_razorpay_order(amount_in_inr=500.0, receipt_id="rcpt_test_101")
    assert order["amount"] == 50000  # 500 INR in paise
    assert order["currency"] == "INR"
    assert order["receipt"] == "rcpt_test_101"

def test_valid_and_invalid_signature_verification():
    order_id = "order_live_998877"
    payment_id = "pay_live_112233"
    
    # Generate legitimate signature
    payload = f"{order_id}|{payment_id}"
    valid_sig = hmac.new(
        settings.RAZORPAY_KEY_SECRET.encode('utf-8'),
        payload.encode('utf-8'),
        hashlib.sha256
    ).hexdigest()

    # Legitimate signature must pass
    assert verify_payment_signature(order_id, payment_id, valid_sig) is True

    # Tampered signature must fail
    fake_sig = "tampered_fake_signature_abc123"
    assert verify_payment_signature(order_id, payment_id, fake_sig) is False

def test_webhook_signature_verification():
    body = b'{"event":"payment.captured","payload":{"payment":{"entity":{"id":"pay_123"}}}}'
    valid_wh_sig = hmac.new(
        settings.RAZORPAY_WEBHOOK_SECRET.encode('utf-8'),
        body,
        hashlib.sha256
    ).hexdigest()

    assert verify_webhook_signature(body, valid_wh_sig) is True
    assert verify_webhook_signature(body, "invalid_wh_sig") is False
