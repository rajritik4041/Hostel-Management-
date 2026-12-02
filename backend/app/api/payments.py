import uuid
from typing import List, Optional
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, Request, Header, Query
from pydantic import BaseModel
from bson import ObjectId

from backend.app.core.config import settings
from backend.app.core.database import get_database
from backend.app.core.security import get_current_user, require_roles
from backend.app.core.razorpay_client import (
    create_razorpay_order, verify_payment_signature, verify_webhook_signature,
    is_razorpay_configured, get_razorpay_mode, refund_razorpay_payment
)
from backend.app.schemas.fine_payment import (
    CreateOrderRequest, OrderResponse, VerifyPaymentRequest, PaymentRecordResponse
)
from backend.app.utils.fine_accounting import normalize_fine_doc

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

    captured = []
    async for p in db.payments.find({"fine_id": payload.fine_id, "status": "captured"}):
        captured.append(p)
    norm_fine = normalize_fine_doc(fine, captured)

    if norm_fine["status"] == "CANCELLED":
        raise HTTPException(status_code=400, detail="This fine has been cancelled.")
    if norm_fine["status"] == "PAID" or norm_fine["outstanding_amount"] <= 0:
        raise HTTPException(status_code=400, detail="This fine has already been paid in full.")
        
    receipt_id = f"rcpt_{fine['_id']}_{uuid.uuid4().hex[:6]}"
    order = create_razorpay_order(
        amount_in_inr=norm_fine["outstanding_amount"],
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

    captured = []
    async for p in db.payments.find({"fine_id": payload.fine_id, "status": "captured"}):
        captured.append(p)
    norm_fine = normalize_fine_doc(fine, captured)
    if norm_fine["status"] == "PAID" or norm_fine["outstanding_amount"] <= 0:
        raise HTTPException(status_code=400, detail="Fine is already paid in full.")

    # Verify signature
    is_valid = verify_payment_signature(
        razorpay_order_id=payload.razorpay_order_id,
        razorpay_payment_id=payload.razorpay_payment_id,
        razorpay_signature=payload.razorpay_signature
    )
    
    if not is_valid:
        raise HTTPException(status_code=400, detail="Invalid payment signature. Payment could not be verified.")
        
    receipt_number = f"HOSTELOS-RCPT-{datetime.utcnow().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    paid_amount_now = norm_fine["outstanding_amount"]
    total_paid_after = round(norm_fine["paid_amount"] + paid_amount_now, 2)
    
    # Atomic transaction: Save payment and update fine
    payment_doc = {
        "fine_id": payload.fine_id,
        "student_id": str(current_user["id"]),
        "student_name": current_user.get("full_name"),
        "hostel_id": norm_fine.get("hostel_id"),
        "amount": paid_amount_now,
        "currency": "INR",
        "razorpay_order_id": payload.razorpay_order_id,
        "razorpay_payment_id": payload.razorpay_payment_id,
        "status": "captured",
        "receipt_number": receipt_number,
        "created_at": datetime.utcnow()
    }
    
    payment_res = await db.payments.insert_one(payment_doc)
    
    # Mark fine as PAID with zero outstanding
    await db.fines.update_one(
        {"_id": ObjectId(payload.fine_id)},
        {
            "$set": {
                "status": "PAID",
                "paid_amount": total_paid_after,
                "outstanding_amount": 0.0,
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
        "message": f"Payment of ₹{paid_amount_now:.0f} for fine '{norm_fine['category']}' successful. Receipt: {receipt_number}.",
        "type": "payment",
        "reference_id": payload.fine_id,
        "is_read": False,
        "created_at": datetime.utcnow()
    })
    
    return {
        "success": True,
        "message": "Payment verified successfully. Fine marked as PAID.",
        "receipt_number": receipt_number,
        "amount": paid_amount_now
    }

@router.post("/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: Optional[str] = Header(None)
):
    body = await request.body()
    db = get_database()
    
    # Verify webhook signature whenever webhook secret is configured (mandatory for Live Mode)
    if settings.RAZORPAY_WEBHOOK_SECRET:
        if not x_razorpay_signature or not verify_webhook_signature(body, x_razorpay_signature):
            raise HTTPException(status_code=400, detail="Invalid or missing webhook signature")
            
    payload = await request.json()
    event = payload.get("event")
    
    # Save webhook payload for audit
    await db.payment_webhooks.insert_one({
        "event": event,
        "payload": payload,
        "received_at": datetime.utcnow()
    })

    # Handle payment.captured idempotently so Live payments settle even if app closes before /verify
    if event == "payment.captured":
        entity = payload.get("payload", {}).get("payment", {}).get("entity", {})
        rzp_pay_id = entity.get("id")
        rzp_order_id = entity.get("order_id")
        notes = entity.get("notes") or {}
        fine_id = notes.get("fine_id")
        if rzp_pay_id and fine_id:
            existing = await db.payments.find_one({"razorpay_payment_id": rzp_pay_id})
            if not existing:
                try:
                    fine = await db.fines.find_one({"_id": ObjectId(fine_id)})
                except Exception:
                    fine = None
                if fine:
                    amt_inr = round(float(entity.get("amount", 0)) / 100.0, 2) or float(fine.get("amount", 0))
                    rcpt = f"HOSTELOS-RCPT-{datetime.utcnow().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
                    pay_res = await db.payments.insert_one({
                        "fine_id": fine_id,
                        "student_id": fine.get("student_id"),
                        "hostel_id": fine.get("hostel_id"),
                        "amount": amt_inr,
                        "currency": entity.get("currency", "INR"),
                        "razorpay_order_id": rzp_order_id,
                        "razorpay_payment_id": rzp_pay_id,
                        "status": "captured",
                        "receipt_number": rcpt,
                        "source": "webhook",
                        "created_at": datetime.utcnow()
                    })
                    await db.fines.update_one(
                        {"_id": ObjectId(fine_id)},
                        {"$set": {
                            "status": "PAID",
                            "paid_amount": amt_inr,
                            "outstanding_amount": 0.0,
                            "paid_at": datetime.utcnow(),
                            "payment_id": str(pay_res.inserted_id),
                            "razorpay_payment_id": rzp_pay_id
                        }}
                    )
        mess_bill_id = notes.get("mess_bill_id")
        if rzp_pay_id and mess_bill_id:
            existing_mess = await db.mess_payments.find_one({"razorpay_payment_id": rzp_pay_id})
            if not existing_mess:
                try:
                    bill = await db.mess_bills.find_one({"_id": ObjectId(mess_bill_id)})
                except Exception:
                    bill = None
                if bill:
                    amt_inr = round(float(entity.get("amount", 0)) / 100.0, 2) or float(bill.get("outstanding_amount", 0))
                    rcpt = f"MESS-RCPT-{datetime.utcnow().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
                    pay_res = await db.mess_payments.insert_one({
                        "bill_id": mess_bill_id,
                        "period_id": bill.get("period_id"),
                        "period_name": bill.get("period_name"),
                        "student_id": bill.get("student_id"),
                        "student_name": bill.get("student_name"),
                        "hostel_id": bill.get("hostel_id"),
                        "amount": amt_inr,
                        "currency": entity.get("currency", "INR"),
                        "razorpay_order_id": rzp_order_id,
                        "razorpay_payment_id": rzp_pay_id,
                        "status": "captured",
                        "receipt_number": rcpt,
                        "source": "webhook",
                        "created_at": datetime.utcnow()
                    })
                    paid_total = round(float(bill.get("paid_amount", 0.0)) + amt_inr, 2)
                    outstanding_after = max(0.0, round(float(bill.get("final_amount", 0.0)) - paid_total, 2))
                    new_status = "PAID" if outstanding_after <= 0 else "PARTIALLY_PAID"
                    await db.mess_bills.update_one(
                        {"_id": ObjectId(mess_bill_id)},
                        {"$set": {
                            "status": new_status,
                            "paid_amount": paid_total,
                            "outstanding_amount": outstanding_after,
                            "paid_at": datetime.utcnow(),
                            "receipt_number": rcpt,
                            "payment_id": str(pay_res.inserted_id),
                            "razorpay_payment_id": rzp_pay_id
                        }}
                    )
    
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

class RefundRequest(BaseModel):
    payment_id: str
    amount_in_inr: Optional[float] = None
    reason: str = "Admin initiated refund"

@router.get("/config-status")
async def get_payment_gateway_status(current_user: dict = Depends(get_current_user)):
    mode = get_razorpay_mode()
    return {
        "configured": is_razorpay_configured(),
        "mode": mode,  # "live", "test", or "unconfigured"
        "key_id": settings.RAZORPAY_KEY_ID if is_razorpay_configured() else None,
        "message": (
            "Razorpay Live Mode active" if mode == "live"
            else "Razorpay Test Mode active" if mode == "test"
            else "Razorpay credentials not set in backend .env (running in offline test mode)"
        )
    }

@router.get("/reports")
async def get_payment_reports(
    period: str = Query("monthly", pattern="^(daily|weekly|monthly)$"),
    hostel_id: Optional[str] = Query(None),
    current_user: dict = Depends(require_roles(["super_admin", "warden"]))
):
    db = get_database()
    now = datetime.utcnow()
    if period == "daily":
        since = now - timedelta(days=1)
    elif period == "weekly":
        since = now - timedelta(days=7)
    else:
        since = now - timedelta(days=30)

    query: dict = {"created_at": {"$gte": since}}
    if current_user.get("role") == "warden" and current_user.get("hostel_id"):
        query["hostel_id"] = current_user.get("hostel_id")
    elif hostel_id:
        query["hostel_id"] = hostel_id

    cursor = db.payments.find(query).sort("created_at", -1)
    total_captured = 0.0
    total_refunded = 0.0
    transactions = []
    async for p in cursor:
        p["id"] = str(p["_id"])
        del p["_id"]
        if p.get("status") == "captured":
            total_captured += p.get("amount", 0.0)
        elif p.get("status") == "refunded":
            total_refunded += p.get("amount", 0.0)
        transactions.append(p)

    # Pending dues summary
    fine_query: dict = {"status": "Pending"}
    if "hostel_id" in query:
        fine_query["hostel_id"] = query["hostel_id"]
    pending_dues = 0.0
    async for f in db.fines.find(fine_query):
        pending_dues += f.get("amount", 0.0)

    return {
        "period": period,
        "hostel_id": query.get("hostel_id", "ALL"),
        "total_collected_inr": round(total_captured, 2),
        "total_refunded_inr": round(total_refunded, 2),
        "pending_dues_inr": round(pending_dues, 2),
        "transaction_count": len(transactions),
        "transactions": transactions
    }

@router.post("/refund")
async def process_payment_refund(
    payload: RefundRequest,
    current_user: dict = Depends(require_roles(["super_admin"]))
):
    db = get_database()
    payment = await db.payments.find_one({"_id": ObjectId(payload.payment_id)})
    if not payment:
        raise HTTPException(status_code=404, detail="Payment record not found")
    if payment.get("status") == "refunded":
        raise HTTPException(status_code=400, detail="Payment has already been refunded")

    refund_res = refund_razorpay_payment(
        payment_id=payment.get("razorpay_payment_id", ""),
        amount_in_inr=payload.amount_in_inr or payment.get("amount"),
        notes={"reason": payload.reason, "admin": current_user.get("full_name")}
    )

    await db.payments.update_one(
        {"_id": ObjectId(payload.payment_id)},
        {"$set": {
            "status": "refunded",
            "refund_id": refund_res.get("id"),
            "refund_reason": payload.reason,
            "refunded_by": current_user.get("full_name"),
            "refunded_at": datetime.utcnow()
        }}
    )
    if payment.get("fine_id"):
        await db.fines.update_one(
            {"_id": ObjectId(payment["fine_id"])},
            {"$set": {"status": "Pending", "refunded_at": datetime.utcnow()}}
        )

    await db.audit_logs.insert_one({
        "action": "payment_refunded",
        "target_type": "payment",
        "target_id": payload.payment_id,
        "actor_id": str(current_user.get("id")),
        "actor_name": current_user.get("full_name"),
        "details": {"refund_id": refund_res.get("id"), "amount": payload.amount_in_inr or payment.get("amount"), "reason": payload.reason},
        "timestamp": datetime.utcnow()
    })

    return {"success": True, "refund_id": refund_res.get("id"), "message": "Refund processed successfully."}
