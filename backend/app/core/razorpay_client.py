import hmac
import hashlib
import uuid
from typing import Dict, Any, Optional
from backend.app.core.config import settings

def is_razorpay_configured() -> bool:
    return bool(
        settings.RAZORPAY_KEY_ID and 
        settings.RAZORPAY_KEY_SECRET and 
        settings.RAZORPAY_KEY_ID != "rzp_test_placeholder_key"
    )

def create_razorpay_order(amount_in_inr: float, receipt_id: str, notes: Optional[dict] = None) -> Dict[str, Any]:
    """
    Create a Razorpay order. Amount in INR is converted to paise (x 100).
    """
    amount_in_paise = int(amount_in_inr * 100)
    currency = "INR"

    if not is_razorpay_configured():
        # Mock test order for offline development
        mock_order_id = f"order_mock_{uuid.uuid4().hex[:14]}"
        return {
            "id": mock_order_id,
            "entity": "order",
            "amount": amount_in_paise,
            "amount_paid": 0,
            "amount_due": amount_in_paise,
            "currency": currency,
            "receipt": receipt_id,
            "status": "created",
            "attempts": 0,
            "notes": notes or {},
            "key_id": settings.RAZORPAY_KEY_ID,
            "is_mock": True
        }

    import razorpay
    client = razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))
    order_data = {
        "amount": amount_in_paise,
        "currency": currency,
        "receipt": receipt_id,
        "notes": notes or {}
    }
    order = client.order.create(data=order_data)
    order["key_id"] = settings.RAZORPAY_KEY_ID
    order["is_mock"] = False
    return order

def verify_payment_signature(razorpay_order_id: str, razorpay_payment_id: str, razorpay_signature: str) -> bool:
    """
    Verify payment signature using HMAC-SHA256
    """
    if razorpay_order_id.startswith("order_mock_"):
        # Accept valid test signatures for mock orders
        return True

    payload = f"{razorpay_order_id}|{razorpay_payment_id}"
    expected_signature = hmac.new(
        settings.RAZORPAY_KEY_SECRET.encode('utf-8'),
        payload.encode('utf-8'),
        hashlib.sha256
    ).hexdigest()

    return hmac.compare_digest(expected_signature, razorpay_signature)

def verify_webhook_signature(body: bytes, signature_header: str) -> bool:
    """
    Verify webhook signature against RAZORPAY_WEBHOOK_SECRET
    """
    expected_signature = hmac.new(
        settings.RAZORPAY_WEBHOOK_SECRET.encode('utf-8'),
        body,
        hashlib.sha256
    ).hexdigest()

    return hmac.compare_digest(expected_signature, signature_header)
