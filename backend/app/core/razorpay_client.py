import hmac
import hashlib
import logging
import re
import uuid
from typing import Dict, Any, Optional
from backend.app.core.config import settings

logger = logging.getLogger("hostelos.razorpay")

def is_razorpay_configured() -> bool:
    return bool(
        settings.RAZORPAY_KEY_ID and 
        settings.RAZORPAY_KEY_SECRET and 
        settings.RAZORPAY_KEY_ID != "rzp_test_placeholder_key"
    )

def get_razorpay_mode() -> str:
    if not is_razorpay_configured():
        return "unconfigured"
    if settings.RAZORPAY_KEY_ID.startswith("rzp_live_"):
        return "live"
    return "test"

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
    Verify payment signature using HMAC-SHA256 on `<order_id>|<payment_id>` with RAZORPAY_KEY_SECRET.
    """
    order_id = (razorpay_order_id or "").strip()
    payment_id = (razorpay_payment_id or "").strip()
    signature = (razorpay_signature or "").strip()

    if not order_id or not payment_id or not signature:
        logger.warning("[Razorpay] Missing required verification fields (order_id/payment_id/signature).")
        return False

    if order_id.startswith("order_mock_") and not is_razorpay_configured():
        logger.info("[Razorpay] Verified offline mock order %s", order_id)
        return True

    if not settings.RAZORPAY_KEY_SECRET:
        logger.error("[Razorpay] RAZORPAY_KEY_SECRET is not configured on backend.")
        return False

    # Razorpay HMAC-SHA256 signature is a 64-character lowercase hex string
    if not re.fullmatch(r"[0-9a-fA-F]{64}", signature):
        logger.warning(
            "[Razorpay] Invalid signature format for order=%s payment=%s (len=%d)",
            order_id, payment_id, len(signature)
        )
        return False

    payload = f"{order_id}|{payment_id}"
    expected_signature = hmac.new(
        settings.RAZORPAY_KEY_SECRET.encode("utf-8"),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

    is_valid = hmac.compare_digest(expected_signature.lower(), signature.lower())
    logger.info(
        "[Razorpay] Signature verification for order=%s payment=%s -> %s",
        order_id, payment_id, "VALID" if is_valid else "INVALID"
    )
    return is_valid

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

def refund_razorpay_payment(payment_id: str, amount_in_inr: Optional[float] = None, notes: Optional[dict] = None) -> Dict[str, Any]:
    if not is_razorpay_configured() or payment_id.startswith("pay_mock_") or payment_id.startswith("pay_rzp_"):
        return {
            "id": f"rfnd_mock_{uuid.uuid4().hex[:12]}",
            "payment_id": payment_id,
            "amount": int((amount_in_inr or 0) * 100),
            "status": "processed",
            "is_mock": True
        }

    import razorpay
    client = razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))
    data: Dict[str, Any] = {"notes": notes or {}}
    if amount_in_inr is not None:
        data["amount"] = int(amount_in_inr * 100)
    refund = client.payment.refund(payment_id, data)
    refund["is_mock"] = False
    return refund
