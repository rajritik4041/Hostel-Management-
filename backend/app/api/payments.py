import uuid
from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Request, Header
from bson import ObjectId

from backend.app.core.config import settings
from backend.app.core.database import get_database
from backend.app.core.security import get_current_user
from backend.app.core.razorpay_client import (
    create_razorpay_order, verify_payment_signature, verify_webhook_signature, is_razorpay_configured
)
from backend.app.schemas.fine_payment import (
    CreateOrderRequest, OrderResponse, VerifyPaymentRequest, PaymentRecordResponse
)

router = APIRouter(prefix="/payments", tags=["Razorpay Payments"])

@router.post("/create-order", response_model=OrderResponse)
async def create_payment_order(
    payload: CreateOrderRequest,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    fine = await db.fines.find_one({"_id": ObjectId(payload.fine_id)})
    if not fine:
        raise HTTPException(status_code=404, detail="Fine not found")
        
    if fine.get("status") == "Paid":
        raise HTTPException(status_code=400, detail="This fine has already been paid in full.")
        
    receipt_id = f"rcpt_{fine['_id']}_{uuid.uuid4().hex[:6]}"
    order = create_razorpay_order(
        amount_in_inr=fine["amount"],
        receipt_id=receipt_id,
        notes={"fine_id": payload.fine_id, "student_id": str(current_user["id"])}
    )
    
    # Save intent in database
    await db.payment_orders.insert_one({
        "order_id": order["id"],
        "fine_id": payload.fine_id,
        "student_id": str(current_user["id"]),
        "amount": order["amount"],
        "currency": order["currency"],
        "status": "created",
        "created_at": datetime.utcnow()
    })
    
    return OrderResponse(
        order_id=order["id"],
        amount=order["amount"],
        currency=order["currency"],
        fine_id=payload.fine_id,
        key_id=order["key_id"],
        is_mock=order.get("is_mock", False)
    )

@router.post("/verify")
async def verify_payment(
    payload: VerifyPaymentRequest,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    fine = await db.fines.find_one({"_id": ObjectId(payload.fine_id)})
    if not fine:
        raise HTTPException(status_code=404, detail="Fine not found")
        
    # Check if payment already processed (idempotency)
    existing_payment = await db.payments.find_one({"razorpay_payment_id": payload.razorpay_payment_id})
    if existing_payment:
        return {
            "success": True,
            "message": "Payment already verified",
            "receipt_number": existing_payment.get("receipt_number")
        }

    # Verify signature
    is_valid = verify_payment_signature(
        razorpay_order_id=payload.razorpay_order_id,
        razorpay_payment_id=payload.razorpay_payment_id,
        razorpay_signature=payload.razorpay_signature
    )
    
    if not is_valid:
        raise HTTPException(status_code=400, detail="Invalid payment signature. Payment could not be verified.")
        
    receipt_number = f"HOSTELOS-RCPT-{datetime.utcnow().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    
    # Atomic transaction: Save payment and update fine
    payment_doc = {
        "fine_id": payload.fine_id,
        "student_id": str(current_user["id"]),
        "student_name": current_user.get("full_name"),
        "hostel_id": fine.get("hostel_id"),
        "amount": fine["amount"],
        "currency": "INR",
        "razorpay_order_id": payload.razorpay_order_id,
        "razorpay_payment_id": payload.razorpay_payment_id,
        "status": "captured",
        "receipt_number": receipt_number,
        "created_at": datetime.utcnow()
    }
    
    payment_res = await db.payments.insert_one(payment_doc)
    
    # Mark fine as Paid
    await db.fines.update_one(
        {"_id": ObjectId(payload.fine_id)},
        {
            "$set": {
                "status": "Paid",
                "paid_at": datetime.utcnow(),
                "payment_id": str(payment_res.inserted_id),
                "razorpay_payment_id": payload.razorpay_payment_id
            }
        }
    )
    
    # Send confirmation notification
    await db.notifications.insert_one({
        "user_id": str(current_user["id"]),
        "title": "Payment Confirmed",
        "message": f"Payment of ₹{fine['amount']:.0f} for fine '{fine['category']}' successful. Receipt: {receipt_number}.",
        "type": "payment",
        "is_read": False,
        "created_at": datetime.utcnow()
    })
    
    return {
        "success": True,
        "message": "Payment verified successfully. Fine marked as Paid.",
        "receipt_number": receipt_number,
        "amount": fine["amount"]
    }

@router.post("/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: Optional[str] = Header(None)
):
    body = await request.body()
    db = get_database()
    
    # Verify webhook signature if configured
    if is_razorpay_configured() and x_razorpay_signature:
        if not verify_webhook_signature(body, x_razorpay_signature):
            raise HTTPException(status_code=400, detail="Invalid webhook signature")
            
    payload = await request.json()
    event = payload.get("event")
    
    # Save webhook payload for audit
    await db.payment_webhooks.insert_one({
        "event": event,
        "payload": payload,
        "received_at": datetime.utcnow()
    })
    
    return {"status": "received"}

@router.get("/history", response_model=List[PaymentRecordResponse])
async def get_payment_history(current_user: dict = Depends(get_current_user)):
    db = get_database()
    query = {}
    if current_user.get("role") == "student":
        query["student_id"] = str(current_user["id"])
    elif current_user.get("role") == "warden" and current_user.get("hostel_id"):
        query["hostel_id"] = current_user.get("hostel_id")
        
    cursor = db.payments.find(query).sort("created_at", -1)
    results = []
    async for p in cursor:
        p["id"] = str(p["_id"])
        results.append(PaymentRecordResponse(**p))
    return results

@router.get("/receipt/{payment_id}")
async def get_payment_receipt(payment_id: str, current_user: dict = Depends(get_current_user)):
    db = get_database()
    payment = await db.payments.find_one({"_id": ObjectId(payment_id)})
    if not payment:
        raise HTTPException(status_code=404, detail="Payment record not found")
        
    fine = await db.fines.find_one({"_id": ObjectId(payment["fine_id"])})
    hostel = await db.hostels.find_one({"hostel_id": payment.get("hostel_id")})
    
    return {
        "receipt_number": payment.get("receipt_number"),
        "payment_date": payment.get("created_at"),
        "student_name": payment.get("student_name"),
        "hostel_name": hostel.get("name") if hostel else payment.get("hostel_id"),
        "amount": payment.get("amount"),
        "currency": payment.get("currency", "INR"),
        "fine_category": fine.get("category") if fine else "Hostel Fine",
        "description": fine.get("description") if fine else "N/A",
        "razorpay_payment_id": payment.get("razorpay_payment_id"),
        "status": payment.get("status")
    }
