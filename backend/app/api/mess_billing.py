import uuid
from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from bson import ObjectId

from backend.app.core.database import get_database
from backend.app.core.security import (
    get_current_user,
    require_roles,
    verify_hostel_access,
    get_password_hash,
)
from backend.app.core.razorpay_client import create_razorpay_order, verify_payment_signature
from backend.app.schemas.mess_billing import (
    DEFAULT_MEAL_PRICES,
    WEEK_DAYS,
    MessInspectorAssignRequest,
    MessInspectorUpdateRequest,
    MessMealConfigUpsert,
    MessDailyMenuUpsert,
    MessWeeklyScheduleUpsert,
    MessMealRecordUpsert,
    MessBulkParticipationRequest,
    MessLeaveCreateRequest,
    MessLeaveActionRequest,
    MessBillingPeriodCreate,
    MessBillGenerateRequest,
    MessBillUpdateDraftRequest,
    MessBatchSubmitRequest,
    MessApprovalActionRequest,
    MessPaymentCreateOrderRequest,
    MessPaymentVerifyRequest,
    MessAdjustmentCreateRequest,
    MessDisputeCreateRequest,
    MessDisputeResolveRequest,
)
from backend.app.utils.mess_billing_engine import (
    MEAL_TYPES,
    utcnow,
    date_range,
    log_mess_audit,
    notify_user,
    notify_hostel_role,
    get_hostel_default_prices,
    get_meal_prices_for_date,
    resolve_menu_for_date,
    is_date_in_finalized_period,
    calculate_leave_deduction,
    calculate_student_bill_for_period,
    rows_to_csv_bytes,
    rows_to_pdf_bytes,
)
from backend.app.utils.academic_catalog import build_student_academic_query

router = APIRouter(prefix="/mess-billing", tags=["Mess Management & Billing"])

STUDENT_VISIBLE_BILL_STATUSES = {
    "APPROVED",
    "PAYMENT_PENDING",
    "PARTIALLY_PAID",
    "PAID",
    "OVERDUE",
}


def _serialize(doc: dict) -> dict:
    out = dict(doc)
    if "_id" in out:
        out["id"] = str(out.pop("_id"))
    return out


def _resolve_hostel_id(current_user: dict, hostel_id: Optional[str]) -> str:
    role = current_user.get("role")
    if role == "super_admin":
        if not hostel_id:
            raise HTTPException(status_code=400, detail="hostel_id is required for super_admin.")
        return hostel_id
    user_hostel = current_user.get("hostel_id")
    target = hostel_id or user_hostel
    if not target:
        raise HTTPException(status_code=400, detail="No hostel assigned to user.")
    verify_hostel_access(current_user, target)
    return target


def _require_inspector_permission(current_user: dict, perm: str) -> None:
    if current_user.get("role") == "mess_inspector":
        perms = current_user.get("permissions", [])
        if perm not in perms and "*" not in perms:
            raise HTTPException(
                status_code=403,
                detail=f"Mess Inspector lacks required permission '{perm}'.",
            )


# =============================================================================
# 1. MESS INSPECTOR MANAGEMENT (Warden & Super Admin)
# =============================================================================

@router.get("/inspectors")
async def list_mess_inspectors(
    hostel_id: Optional[str] = Query(None),
    current_user: dict = Depends(require_roles(["super_admin", "warden"])),
):
    db = get_database()
    target_hostel = _resolve_hostel_id(current_user, hostel_id)
    cursor = db.mess_inspector_assignments.find({"hostel_id": target_hostel}).sort("assigned_at", -1)
    results = []
    async for doc in cursor:
        user_doc = None
        try:
            user_doc = await db.users.find_one({"_id": ObjectId(doc["user_id"]), "is_deleted": {"$ne": True}})
        except Exception:
            pass
        if not user_doc:
            continue
        item = _serialize(doc)
        item["staff_id"] = user_doc.get("staff_id")
        item["full_name"] = user_doc.get("full_name", "")
        item["email"] = user_doc.get("email", "")
        item["phone_number"] = user_doc.get("phone_number")
        results.append(item)
    return results


@router.post("/inspectors", status_code=status.HTTP_201_CREATED)
async def assign_mess_inspector(
    payload: MessInspectorAssignRequest,
    current_user: dict = Depends(require_roles(["super_admin", "warden"])),
):
    db = get_database()
    target_hostel = _resolve_hostel_id(current_user, payload.hostel_id)

    user_doc = None
    if payload.user_id:
        user_doc = await db.users.find_one({"_id": ObjectId(payload.user_id), "is_deleted": {"$ne": True}})
        if not user_doc:
            raise HTTPException(status_code=404, detail="Target user not found.")
        if user_doc.get("role") in ("super_admin", "warden"):
            raise HTTPException(status_code=400, detail="Cannot reassign a Warden or Super Admin to Mess Inspector.")
        await db.users.update_one(
            {"_id": user_doc["_id"]},
            {
                "$set": {
                    "role": "mess_inspector",
                    "hostel_id": target_hostel,
                    "assigned_hostels": [target_hostel],
                    "permissions": payload.permissions,
                    "is_active": True,
                    "approval_status": "approved",
                    "updated_at": utcnow(),
                }
            },
        )
        user_id = str(user_doc["_id"])
    else:
        if not payload.email or not payload.full_name or not payload.password:
            raise HTTPException(
                status_code=400,
                detail="Provide either user_id OR (full_name, email, password) to create a Mess Inspector.",
            )
        clean_email = payload.email.lower().strip()
        existing = await db.users.find_one({"email": clean_email, "is_deleted": {"$ne": True}})
        if existing:
            raise HTTPException(status_code=409, detail="An account with this email already exists.")

        staff_id = f"MI-{utcnow().year}-{uuid.uuid4().hex[:4].upper()}"
        new_user = {
            "email": clean_email,
            "password_hash": get_password_hash(payload.password),
            "full_name": payload.full_name.strip(),
            "role": "mess_inspector",
            "staff_id": staff_id,
            "employee_id": staff_id,
            "phone_number": payload.phone_number,
            "hostel_id": target_hostel,
            "assigned_hostels": [target_hostel],
            "permissions": payload.permissions,
            "approval_status": "approved",
            "is_active": True,
            "is_deleted": False,
            "is_email_verified": True,
            "login_history": [],
            "created_at": utcnow(),
            "updated_at": utcnow(),
        }
        res = await db.users.insert_one(new_user)
        user_id = str(res.inserted_id)
        user_doc = new_user

    # Upsert assignment record
    now = utcnow()
    await db.mess_inspector_assignments.update_one(
        {"user_id": user_id, "hostel_id": target_hostel},
        {
            "$set": {
                "user_id": user_id,
                "hostel_id": target_hostel,
                "permissions": payload.permissions,
                "is_active": True,
                "assigned_by": str(current_user["id"]),
                "assigned_by_name": current_user.get("full_name"),
                "assigned_at": now,
                "revoked_at": None,
            }
        },
        upsert=True,
    )
    saved = await db.mess_inspector_assignments.find_one({"user_id": user_id, "hostel_id": target_hostel})
    await log_mess_audit(
        db, "mess_inspector_assigned", "mess_inspector_assignment", str(saved["_id"]),
        current_user, target_hostel, {"user_id": user_id, "email": user_doc.get("email")}
    )
    out = _serialize(saved)
    out["staff_id"] = user_doc.get("staff_id")
    out["full_name"] = user_doc.get("full_name")
    out["email"] = user_doc.get("email")
    out["phone_number"] = user_doc.get("phone_number")
    return out


@router.put("/inspectors/{assignment_id}")
async def update_mess_inspector(
    assignment_id: str,
    payload: MessInspectorUpdateRequest,
    current_user: dict = Depends(require_roles(["super_admin", "warden"])),
):
    db = get_database()
    assignment = await db.mess_inspector_assignments.find_one({"_id": ObjectId(assignment_id)})
    if not assignment:
        raise HTTPException(status_code=404, detail="Mess inspector assignment not found.")
    verify_hostel_access(current_user, assignment["hostel_id"])

    updates = {}
    user_updates = {"updated_at": utcnow()}
    if payload.permissions is not None:
        updates["permissions"] = payload.permissions
        user_updates["permissions"] = payload.permissions
    if payload.is_active is not None:
        updates["is_active"] = payload.is_active
        user_updates["is_active"] = payload.is_active
    if payload.hostel_id is not None:
        verify_hostel_access(current_user, payload.hostel_id)
        updates["hostel_id"] = payload.hostel_id
        user_updates["hostel_id"] = payload.hostel_id
        user_updates["assigned_hostels"] = [payload.hostel_id]

    if updates:
        await db.mess_inspector_assignments.update_one({"_id": ObjectId(assignment_id)}, {"$set": updates})
        await db.users.update_one({"_id": ObjectId(assignment["user_id"])}, {"$set": user_updates})

    await log_mess_audit(
        db, "mess_inspector_updated", "mess_inspector_assignment", assignment_id,
        current_user, assignment["hostel_id"], updates
    )
    updated = await db.mess_inspector_assignments.find_one({"_id": ObjectId(assignment_id)})
    return _serialize(updated)


@router.delete("/inspectors/{assignment_id}")
async def remove_mess_inspector(
    assignment_id: str,
    current_user: dict = Depends(require_roles(["super_admin", "warden"])),
):
    db = get_database()
    assignment = await db.mess_inspector_assignments.find_one({"_id": ObjectId(assignment_id)})
    if not assignment:
        raise HTTPException(status_code=404, detail="Mess inspector assignment not found.")
    verify_hostel_access(current_user, assignment["hostel_id"])

    await db.mess_inspector_assignments.update_one(
        {"_id": ObjectId(assignment_id)},
        {"$set": {"is_active": False, "revoked_at": utcnow()}},
    )
    await db.users.update_one(
        {"_id": ObjectId(assignment["user_id"])},
        {"$set": {"is_active": False, "permissions": [], "updated_at": utcnow()}},
    )
    await log_mess_audit(
        db, "mess_inspector_removed", "mess_inspector_assignment", assignment_id,
        current_user, assignment["hostel_id"], {"user_id": assignment["user_id"]}
    )
    return {"success": True, "message": "Mess Inspector access revoked."}


# =============================================================================
# 2. DASHBOARDS (Inspector, Warden, Student)
# =============================================================================

@router.get("/dashboard/inspector")
async def get_inspector_dashboard(
    hostel_id: Optional[str] = Query(None),
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    db = get_database()
    target_hostel = _resolve_hostel_id(current_user, hostel_id)
    today = utcnow().strftime("%Y-%m-%d")

    total_students = await db.users.count_documents({
        "role": "student", "hostel_id": target_hostel, "is_deleted": {"$ne": True}, "is_active": {"$ne": False}
    })

    # Today's menu & prices (date override -> 7-day weekly schedule -> defaults)
    prices = await get_meal_prices_for_date(db, target_hostel, today)
    today_menu = await resolve_menu_for_date(db, target_hostel, today)

    # Today's participation & expected collection
    consumed_meals = 0
    expected_collection = 0.0
    on_leave_students = set()
    rec_cursor = db.mess_meal_records.find({"hostel_id": target_hostel, "meal_date": today})
    async for rec in rec_cursor:
        is_leave = False
        for mtype in MEAL_TYPES:
            st = rec.get(f"{mtype}_status")
            if st == "consumed":
                consumed_meals += 1
                expected_collection += float(rec.get(f"{mtype}_price") or prices[mtype])
            elif st == "on_leave":
                is_leave = True
        if is_leave:
            on_leave_students.add(rec["student_id"])

    # Also count approved leaves covering today
    lv_cursor = db.mess_leaves.find({"hostel_id": target_hostel, "status": "approved"})
    async for lv in lv_cursor:
        if lv["start_date"] <= today <= lv["end_date"]:
            on_leave_students.add(lv["student_id"])

    # Current/latest billing period
    period = None
    p_cursor = db.mess_billing_periods.find({"hostel_id": target_hostel}).sort("created_at", -1).limit(1)
    async for p in p_cursor:
        period = _serialize(p)

    draft_bills = await db.mess_bills.count_documents({"hostel_id": target_hostel, "status": "DRAFT"})
    pending_batches = await db.mess_bill_batches.count_documents({"hostel_id": target_hostel, "status": "PENDING_APPROVAL"})
    approved_bills = await db.mess_bills.count_documents({"hostel_id": target_hostel, "status": "APPROVED"})

    return {
        "hostel_id": target_hostel,
        "today": today,
        "todays_total_meals": consumed_meals,
        "todays_menu": today_menu,
        "todays_prices": prices,
        "total_active_students": total_students,
        "students_on_leave_today": len(on_leave_students),
        "todays_expected_collection": round(expected_collection, 2),
        "current_billing_period": period,
        "draft_bills_count": draft_bills,
        "pending_approval_batches_count": pending_batches,
        "approved_bills_count": approved_bills,
    }


@router.get("/dashboard/warden")
async def get_warden_mess_dashboard(
    hostel_id: Optional[str] = Query(None),
    period_id: Optional[str] = Query(None),
    current_user: dict = Depends(require_roles(["super_admin", "warden"])),
):
    db = get_database()
    target_hostel = _resolve_hostel_id(current_user, hostel_id)

    total_students = await db.users.count_documents({
        "role": "student", "hostel_id": target_hostel, "is_deleted": {"$ne": True}, "is_active": {"$ne": False}
    })

    bill_query: dict = {"hostel_id": target_hostel}
    if period_id:
        bill_query["period_id"] = period_id

    total_generated = 0
    pending_approval_amt = 0.0
    approved_amt = 0.0
    collected_amt = 0.0
    outstanding_amt = 0.0
    student_overview = []

    b_cursor = db.mess_bills.find(bill_query).sort("generated_at", -1)
    async for b in b_cursor:
        total_generated += 1
        st = b.get("status")
        final_amt = float(b.get("final_amount", 0.0))
        paid_amt = float(b.get("paid_amount", 0.0))
        out_amt = float(b.get("outstanding_amount", 0.0))

        if st == "PENDING_APPROVAL":
            pending_approval_amt += final_amt
        if st in STUDENT_VISIBLE_BILL_STATUSES:
            approved_amt += final_amt
            collected_amt += paid_amt
            outstanding_amt += out_amt
        student_overview.append(_serialize(b))

    pending_batches = []
    batch_cursor = db.mess_bill_batches.find({"hostel_id": target_hostel, "status": "PENDING_APPROVAL"}).sort("submitted_at", -1)
    async for bt in batch_cursor:
        pending_batches.append(_serialize(bt))

    recent_transactions = []
    pay_cursor = db.mess_payments.find({"hostel_id": target_hostel}).sort("created_at", -1).limit(10)
    async for p in pay_cursor:
        recent_transactions.append(_serialize(p))

    recent_leaves = []
    lv_cursor = db.mess_leaves.find({"hostel_id": target_hostel}).sort("created_at", -1).limit(10)
    async for lv in lv_cursor:
        recent_leaves.append(_serialize(lv))

    open_disputes = await db.mess_disputes.count_documents({
        "hostel_id": target_hostel, "status": {"$in": ["OPEN", "UNDER_REVIEW"]}
    })
    pending_adjustments = await db.mess_adjustments.count_documents({
        "hostel_id": target_hostel, "status": "PENDING_APPROVAL"
    })

    return {
        "hostel_id": target_hostel,
        "total_mess_students": total_students,
        "total_generated_bills": total_generated,
        "pending_approval_amount": round(pending_approval_amt, 2),
        "approved_bill_amount": round(approved_amt, 2),
        "total_collected_amount": round(collected_amt, 2),
        "outstanding_amount": round(outstanding_amt, 2),
        "pending_submissions": pending_batches,
        "recent_transactions": recent_transactions,
        "recent_leave_deductions": recent_leaves,
        "open_disputes_count": open_disputes,
        "pending_adjustments_count": pending_adjustments,
        "student_billing_overview": student_overview[:50],
    }


@router.get("/dashboard/student")
async def get_student_my_mess(
    current_user: dict = Depends(require_roles(["student"])),
):
    db = get_database()
    student_id = str(current_user["id"])
    hostel_id = current_user.get("hostel_id")
    if not hostel_id:
        raise HTTPException(status_code=400, detail="Student is not assigned to any hostel.")

    today = utcnow().strftime("%Y-%m-%d")
    prices = await get_meal_prices_for_date(db, hostel_id, today)
    today_menu = await resolve_menu_for_date(db, hostel_id, today)

    # Student ONLY sees approved/payable/paid bills (NEVER DRAFT, PENDING_APPROVAL, REJECTED)
    bills = []
    b_cursor = db.mess_bills.find({
        "student_id": student_id,
        "status": {"$in": list(STUDENT_VISIBLE_BILL_STATUSES)},
    }).sort("generated_at", -1)
    async for b in b_cursor:
        bills.append(_serialize(b))

    current_bill = bills[0] if bills else None
    previous_bills = bills[1:] if len(bills) > 1 else []

    # Recent meal history (last 30 days)
    meal_history = []
    rec_cursor = db.mess_meal_records.find({"student_id": student_id, "hostel_id": hostel_id}).sort("meal_date", -1).limit(30)
    async for rec in rec_cursor:
        meal_history.append(_serialize(rec))

    # Leave history
    leave_history = []
    lv_cursor = db.mess_leaves.find({"student_id": student_id, "hostel_id": hostel_id}).sort("created_at", -1).limit(30)
    async for lv in lv_cursor:
        leave_history.append(_serialize(lv))

    # Payment receipts
    receipts = []
    pay_cursor = db.mess_payments.find({"student_id": student_id, "status": "captured"}).sort("created_at", -1).limit(30)
    async for p in pay_cursor:
        receipts.append(_serialize(p))

    # Disputes
    disputes = []
    disp_cursor = db.mess_disputes.find({"student_id": student_id}).sort("created_at", -1).limit(20)
    async for d in disp_cursor:
        disputes.append(_serialize(d))

    return {
        "hostel_id": hostel_id,
        "today": today,
        "todays_prices": prices,
        "todays_menu": today_menu,
        "current_bill": current_bill,
        "previous_bills": previous_bills,
        "meal_history": meal_history,
        "leave_history": leave_history,
        "payment_receipts": receipts,
        "disputes": disputes,
    }


# =============================================================================
# 3. MEAL CONFIGURATION & DAILY MENUS (Historical Price Snapshots)
# =============================================================================

@router.get("/meals")
async def get_meal_configs(
    hostel_id: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    db = get_database()
    target_hostel = hostel_id or current_user.get("hostel_id")
    if not target_hostel:
        raise HTTPException(status_code=400, detail="hostel_id is required.")

    configs = {}
    cursor = db.mess_meals.find({"hostel_id": target_hostel})
    async for doc in cursor:
        configs[doc["meal_type"]] = _serialize(doc)

    defaults = {
        "breakfast": ("Morning Breakfast", DEFAULT_MEAL_PRICES["breakfast"], "07:30 - 09:30"),
        "lunch": ("Afternoon Lunch", DEFAULT_MEAL_PRICES["lunch"], "12:30 - 14:30"),
        "dinner": ("Night Dinner", DEFAULT_MEAL_PRICES["dinner"], "19:30 - 21:30"),
    }
    result = []
    for mtype, (name, price, timings) in defaults.items():
        if mtype in configs:
            result.append(configs[mtype])
        else:
            result.append({
                "id": f"default-{mtype}",
                "hostel_id": target_hostel,
                "meal_type": mtype,
                "meal_name": name,
                "default_price": price,
                "timings": timings,
                "is_available": True,
                "is_active": True,
            })
    return result


@router.put("/meals")
async def upsert_meal_config(
    payload: MessMealConfigUpsert,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    _require_inspector_permission(current_user, "manage_mess_meals")
    target_hostel = _resolve_hostel_id(current_user, payload.hostel_id)
    db = get_database()

    doc = payload.model_dump()
    doc["hostel_id"] = target_hostel
    doc["updated_at"] = utcnow()
    doc["updated_by"] = current_user.get("full_name")

    await db.mess_meals.update_one(
        {"hostel_id": target_hostel, "meal_type": payload.meal_type},
        {"$set": doc},
        upsert=True,
    )
    saved = await db.mess_meals.find_one({"hostel_id": target_hostel, "meal_type": payload.meal_type})
    await log_mess_audit(
        db, "meal_config_updated", "mess_meal", str(saved["_id"]),
        current_user, target_hostel, {"meal_type": payload.meal_type, "default_price": payload.default_price}
    )
    return _serialize(saved)


@router.get("/menus")
async def get_daily_menus(
    hostel_id: Optional[str] = Query(None),
    meal_date: Optional[str] = Query(None),
    start_date: Optional[str] = Query(None),
    end_date: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    db = get_database()
    target_hostel = hostel_id or current_user.get("hostel_id")
    if not target_hostel:
        raise HTTPException(status_code=400, detail="hostel_id is required.")

    query: dict = {"hostel_id": target_hostel}
    if meal_date:
        query["meal_date"] = meal_date
    elif start_date and end_date:
        query["meal_date"] = {"$gte": start_date, "$lte": end_date}

    cursor = db.mess_daily_menus.find(query).sort("meal_date", 1)
    results = []
    async for doc in cursor:
        results.append(_serialize(doc))
    return results


@router.put("/menus")
async def upsert_daily_menu(
    payload: MessDailyMenuUpsert,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    _require_inspector_permission(current_user, "manage_mess_menu")
    target_hostel = _resolve_hostel_id(current_user, payload.hostel_id)
    db = get_database()

    locked = await is_date_in_finalized_period(db, target_hostel, payload.meal_date)
    if locked:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot modify menu/prices for {payload.meal_date}; it belongs to locked period '{locked['name']}'.",
        )

    doc = {
        "hostel_id": target_hostel,
        "meal_date": payload.meal_date,
        "meals": [m.model_dump() for m in payload.meals],
        "notes": payload.notes,
        "updated_by": current_user.get("full_name"),
        "updated_at": utcnow(),
    }
    existing = await db.mess_daily_menus.find_one({"hostel_id": target_hostel, "meal_date": payload.meal_date})
    if not existing:
        doc["created_by"] = current_user.get("full_name")

    await db.mess_daily_menus.update_one(
        {"hostel_id": target_hostel, "meal_date": payload.meal_date},
        {"$set": doc},
        upsert=True,
    )
    saved = await db.mess_daily_menus.find_one({"hostel_id": target_hostel, "meal_date": payload.meal_date})
    await log_mess_audit(
        db, "daily_menu_upserted", "mess_menu", str(saved["_id"]),
        current_user, target_hostel, {"meal_date": payload.meal_date}
    )
    return _serialize(saved)


@router.get("/weekly-schedule")
async def get_weekly_schedule(
    hostel_id: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    db = get_database()
    target_hostel = hostel_id or current_user.get("hostel_id")
    if not target_hostel:
        raise HTTPException(status_code=400, detail="hostel_id is required.")

    doc = await db.mess_weekly_schedules.find_one({"hostel_id": target_hostel})
    if doc:
        return _serialize(doc)

    # Return 7-day template with default prices if not yet configured
    defaults = await get_hostel_default_prices(db, target_hostel)
    return {
        "id": "default-weekly",
        "hostel_id": target_hostel,
        "days": [
            {
                "day": d,
                "meals": [
                    {"meal_type": "breakfast", "meal_name": "Breakfast", "items": ["Poha", "Tea", "Bread"], "price": defaults["breakfast"], "timings": "07:30 - 09:30", "is_available": True, "is_active": True},
                    {"meal_type": "lunch", "meal_name": "Lunch", "items": ["Rice", "Dal", "Roti", "Sabzi"], "price": defaults["lunch"], "timings": "12:30 - 14:30", "is_available": True, "is_active": True},
                    {"meal_type": "dinner", "meal_name": "Dinner", "items": ["Roti", "Rice", "Paneer", "Dal"], "price": defaults["dinner"], "timings": "19:30 - 21:30", "is_available": True, "is_active": True},
                ],
                "special_note": "Sunday Special" if d == "Sunday" else None,
            }
            for d in WEEK_DAYS
        ],
    }


@router.put("/weekly-schedule")
async def upsert_weekly_schedule(
    payload: MessWeeklyScheduleUpsert,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    _require_inspector_permission(current_user, "manage_mess_menu")
    target_hostel = _resolve_hostel_id(current_user, payload.hostel_id)
    db = get_database()

    doc = {
        "hostel_id": target_hostel,
        "days": [d.model_dump() for d in payload.days],
        "notes": payload.notes,
        "updated_by": current_user.get("full_name"),
        "updated_at": utcnow(),
    }
    await db.mess_weekly_schedules.update_one(
        {"hostel_id": target_hostel},
        {"$set": doc},
        upsert=True,
    )
    saved = await db.mess_weekly_schedules.find_one({"hostel_id": target_hostel})
    await log_mess_audit(
        db, "weekly_schedule_upserted", "mess_weekly_schedule", str(saved["_id"]),
        current_user, target_hostel, {"days_count": len(payload.days)}
    )
    return _serialize(saved)


# =============================================================================
# 4. STUDENT-WISE DAILY MESS PARTICIPATION
# =============================================================================

@router.get("/participation")
async def get_daily_participation(
    hostel_id: Optional[str] = Query(None),
    meal_date: str = Query(..., pattern=r"^\d{4}-\d{2}-\d{2}$"),
    q: Optional[str] = Query(None),
    course: Optional[str] = Query(None),
    department: Optional[str] = Query(None),
    academic_year: Optional[str] = Query(None),
    default_policy: str = Query("opt_in", pattern="^(opt_in|auto_consume)$"),
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    db = get_database()
    target_hostel = _resolve_hostel_id(current_user, hostel_id)
    prices = await get_meal_prices_for_date(db, target_hostel, meal_date)

    # Check if date falls inside an active period to inherit its policy
    period_policy = default_policy
    p_cursor = db.mess_billing_periods.find({"hostel_id": target_hostel})
    async for p in p_cursor:
        if p["start_date"] <= meal_date <= p["end_date"]:
            period_policy = p.get("default_participation_policy", default_policy)
            break

    student_query: dict = {
        "role": "student",
        "hostel_id": target_hostel,
        "is_deleted": {"$ne": True},
        "is_active": {"$ne": False},
    }
    student_query.update(build_student_academic_query(course=course, department=department, academic_year=academic_year))
    if q:
        regex = {"$regex": q.strip(), "$options": "i"}
        student_query["$or"] = [
            {"full_name": regex},
            {"student_id": regex},
            {"registration_number": regex},
            {"room_number": regex},
        ]

    records_map = {}
    rec_cursor = db.mess_meal_records.find({"hostel_id": target_hostel, "meal_date": meal_date})
    async for rec in rec_cursor:
        records_map[rec["student_id"]] = rec

    default_status = "consumed" if period_policy == "auto_consume" else "not_consumed"
    results = []
    s_cursor = db.users.find(student_query).sort("full_name", 1)
    async for stu in s_cursor:
        sid = str(stu["_id"])
        rec = records_map.get(sid)
        results.append({
            "id": str(rec["_id"]) if rec else None,
            "hostel_id": target_hostel,
            "student_id": sid,
            "student_name": stu.get("full_name"),
            "registration_number": stu.get("registration_number") or stu.get("student_id"),
            "room_number": stu.get("room_number"),
            "meal_date": meal_date,
            "breakfast_status": rec.get("breakfast_status", default_status) if rec else default_status,
            "lunch_status": rec.get("lunch_status", default_status) if rec else default_status,
            "dinner_status": rec.get("dinner_status", default_status) if rec else default_status,
            "breakfast_price": float(rec.get("breakfast_price", prices["breakfast"])) if rec else prices["breakfast"],
            "lunch_price": float(rec.get("lunch_price", prices["lunch"])) if rec else prices["lunch"],
            "dinner_price": float(rec.get("dinner_price", prices["dinner"])) if rec else prices["dinner"],
            "remarks": rec.get("remarks") if rec else None,
        })
    return results


@router.put("/participation")
async def upsert_daily_participation(
    payload: MessMealRecordUpsert,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    _require_inspector_permission(current_user, "record_mess_participation")
    target_hostel = _resolve_hostel_id(current_user, payload.hostel_id)
    db = get_database()

    locked = await is_date_in_finalized_period(db, target_hostel, payload.meal_date)
    if locked:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot modify meal records for {payload.meal_date}; period '{locked['name']}' is locked ({locked['status']}).",
        )

    student = await db.users.find_one({"_id": ObjectId(payload.student_id), "role": "student", "hostel_id": target_hostel})
    if not student:
        raise HTTPException(status_code=404, detail="Student not found in this hostel.")

    prices = await get_meal_prices_for_date(db, target_hostel, payload.meal_date)
    doc = {
        "hostel_id": target_hostel,
        "student_id": payload.student_id,
        "student_name": student.get("full_name"),
        "registration_number": student.get("registration_number") or student.get("student_id"),
        "room_number": student.get("room_number"),
        "meal_date": payload.meal_date,
        "breakfast_status": payload.breakfast_status,
        "lunch_status": payload.lunch_status,
        "dinner_status": payload.dinner_status,
        "breakfast_price": prices["breakfast"],
        "lunch_price": prices["lunch"],
        "dinner_price": prices["dinner"],
        "remarks": payload.remarks,
        "updated_by": current_user.get("full_name"),
        "updated_by_id": str(current_user["id"]),
        "updated_at": utcnow(),
    }

    await db.mess_meal_records.update_one(
        {"hostel_id": target_hostel, "student_id": payload.student_id, "meal_date": payload.meal_date},
        {"$set": doc},
        upsert=True,
    )
    saved = await db.mess_meal_records.find_one(
        {"hostel_id": target_hostel, "student_id": payload.student_id, "meal_date": payload.meal_date}
    )
    await log_mess_audit(
        db, "meal_participation_updated", "mess_meal_record", str(saved["_id"]),
        current_user, target_hostel,
        {"student_id": payload.student_id, "meal_date": payload.meal_date}
    )
    return _serialize(saved)


@router.post("/participation/bulk")
async def bulk_update_participation(
    payload: MessBulkParticipationRequest,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    _require_inspector_permission(current_user, "record_mess_participation")
    target_hostel = _resolve_hostel_id(current_user, payload.hostel_id)
    db = get_database()

    locked = await is_date_in_finalized_period(db, target_hostel, payload.meal_date)
    if locked:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot bulk-update records for {payload.meal_date}; period '{locked['name']}' is locked.",
        )

    prices = await get_meal_prices_for_date(db, target_hostel, payload.meal_date)
    items_to_update = list(payload.records or [])
    if payload.student_ids:
        for sid in payload.student_ids:
            items_to_update.append({
                "student_id": sid,
                "breakfast_status": payload.breakfast_status,
                "lunch_status": payload.lunch_status,
                "dinner_status": payload.dinner_status,
            })

    updated_count = 0
    for item in items_to_update:
        sid = item.student_id if hasattr(item, "student_id") else item["student_id"]
        bf = item.breakfast_status if hasattr(item, "breakfast_status") else item.get("breakfast_status")
        ln = item.lunch_status if hasattr(item, "lunch_status") else item.get("lunch_status")
        dn = item.dinner_status if hasattr(item, "dinner_status") else item.get("dinner_status")

        stu = await db.users.find_one({"_id": ObjectId(sid), "role": "student", "hostel_id": target_hostel})
        if not stu:
            continue

        existing = await db.mess_meal_records.find_one(
            {"hostel_id": target_hostel, "student_id": sid, "meal_date": payload.meal_date}
        )
        doc = {
            "hostel_id": target_hostel,
            "student_id": sid,
            "student_name": stu.get("full_name"),
            "registration_number": stu.get("registration_number") or stu.get("student_id"),
            "room_number": stu.get("room_number"),
            "meal_date": payload.meal_date,
            "breakfast_status": bf or (existing.get("breakfast_status") if existing else "not_consumed"),
            "lunch_status": ln or (existing.get("lunch_status") if existing else "not_consumed"),
            "dinner_status": dn or (existing.get("dinner_status") if existing else "not_consumed"),
            "breakfast_price": prices["breakfast"],
            "lunch_price": prices["lunch"],
            "dinner_price": prices["dinner"],
            "remarks": payload.remarks,
            "updated_by": current_user.get("full_name"),
            "updated_by_id": str(current_user["id"]),
            "updated_at": utcnow(),
        }
        await db.mess_meal_records.update_one(
            {"hostel_id": target_hostel, "student_id": sid, "meal_date": payload.meal_date},
            {"$set": doc},
            upsert=True,
        )
        updated_count += 1

    await log_mess_audit(
        db, "bulk_participation_updated", "mess_meal_record", payload.meal_date,
        current_user, target_hostel, {"updated_count": updated_count, "meal_date": payload.meal_date}
    )
    return {"success": True, "updated_count": updated_count}


# =============================================================================
# 5. STUDENT LEAVE & MESS DEDUCTIONS
# =============================================================================

@router.get("/leaves")
async def list_mess_leaves(
    hostel_id: Optional[str] = Query(None),
    student_id: Optional[str] = Query(None),
    leave_status: Optional[str] = Query(None, alias="status"),
    current_user: dict = Depends(get_current_user),
):
    db = get_database()
    role = current_user.get("role")
    query: dict = {}
    if role == "student":
        query["student_id"] = str(current_user["id"])
    else:
        query["hostel_id"] = _resolve_hostel_id(current_user, hostel_id)
        if student_id:
            query["student_id"] = student_id
    if leave_status:
        query["status"] = leave_status

    cursor = db.mess_leaves.find(query).sort("created_at", -1)
    results = []
    async for doc in cursor:
        results.append(_serialize(doc))
    return results


@router.post("/leaves", status_code=status.HTTP_201_CREATED)
async def create_mess_leave(
    payload: MessLeaveCreateRequest,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    _require_inspector_permission(current_user, "manage_mess_leave")
    target_hostel = _resolve_hostel_id(current_user, payload.hostel_id)
    db = get_database()

    try:
        days = date_range(payload.start_date, payload.end_date)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    student = await db.users.find_one({"_id": ObjectId(payload.student_id), "role": "student", "hostel_id": target_hostel})
    if not student:
        raise HTTPException(status_code=404, detail="Student not found in this hostel.")

    # Prevent duplicate leave deductions for overlapping dates & meals
    existing_cursor = db.mess_leaves.find({
        "hostel_id": target_hostel,
        "student_id": payload.student_id,
        "status": {"$in": ["pending", "approved"]},
    })
    requested_meals = set(payload.affected_meals)
    async for ex in existing_cursor:
        ex_days = set(date_range(ex["start_date"], ex["end_date"]))
        if ex_days.intersection(days):
            overlap_meals = requested_meals.intersection(set(ex.get("affected_meals", [])))
            if overlap_meals:
                raise HTTPException(
                    status_code=409,
                    detail=f"Duplicate leave detected for overlapping dates and meals: {sorted(overlap_meals)}.",
                )

    deduction_amount, eligible_count = await calculate_leave_deduction(
        db, target_hostel, payload.start_date, payload.end_date, list(payload.affected_meals)
    )

    leave_status = "approved" if payload.auto_approve else "pending"
    leave_doc = {
        "hostel_id": target_hostel,
        "student_id": payload.student_id,
        "student_name": student.get("full_name"),
        "registration_number": student.get("registration_number") or student.get("student_id"),
        "room_number": student.get("room_number"),
        "start_date": payload.start_date,
        "end_date": payload.end_date,
        "affected_meals": list(payload.affected_meals),
        "reason": payload.reason,
        "status": leave_status,
        "deduction_amount": deduction_amount,
        "eligible_meals_count": eligible_count,
        "post_approval_adjustment_id": None,
        "created_by": current_user.get("full_name"),
        "approved_by": current_user.get("full_name") if leave_status == "approved" else None,
        "created_at": utcnow(),
    }
    res = await db.mess_leaves.insert_one(leave_doc)
    leave_id = str(res.inserted_id)

    # Check if any affected date falls in an already-approved bill for this student
    post_approval_adj_id = None
    if leave_status == "approved":
        approved_bills = db.mess_bills.find({
            "hostel_id": target_hostel,
            "student_id": payload.student_id,
            "status": {"$in": ["APPROVED", "PAYMENT_PENDING", "PARTIALLY_PAID", "PAID", "OVERDUE"]},
        })
        async for bill in approved_bills:
            overlap_days = [d for d in days if bill["start_date"] <= d <= bill["end_date"]]
            if overlap_days:
                # Do NOT silently modify approved bill; create adjustment requiring Warden approval
                adj_amt, _ = await calculate_leave_deduction(
                    db, target_hostel, min(overlap_days), max(overlap_days), list(payload.affected_meals)
                )
                adj_amt = min(adj_amt, float(bill.get("final_amount", 0.0)))
                if adj_amt > 0:
                    adj_res = await db.mess_adjustments.insert_one({
                        "hostel_id": target_hostel,
                        "bill_id": str(bill["_id"]),
                        "student_id": payload.student_id,
                        "student_name": student.get("full_name"),
                        "adjustment_type": "credit",
                        "amount": adj_amt,
                        "reason": f"Post-approval leave deduction ({payload.start_date} to {payload.end_date}): {payload.reason}",
                        "leave_id": leave_id,
                        "status": "PENDING_APPROVAL",
                        "created_by": str(current_user["id"]),
                        "created_by_name": current_user.get("full_name"),
                        "created_at": utcnow(),
                    })
                    post_approval_adj_id = str(adj_res.inserted_id)
                    await db.mess_leaves.update_one(
                        {"_id": res.inserted_id},
                        {"$set": {"post_approval_adjustment_id": post_approval_adj_id}},
                    )
                    await notify_hostel_role(
                        db, target_hostel, ["warden"],
                        "Post-Approval Leave Adjustment",
                        f"Leave added after bill approval for {student.get('full_name')}. Credit adjustment of ₹{adj_amt:.0f} awaits your approval.",
                        "mess", post_approval_adj_id,
                    )

        # Also update daily participation records for unlocked dates
        for d in days:
            locked = await is_date_in_finalized_period(db, target_hostel, d)
            if not locked:
                prices = await get_meal_prices_for_date(db, target_hostel, d)
                existing_rec = await db.mess_meal_records.find_one(
                    {"hostel_id": target_hostel, "student_id": payload.student_id, "meal_date": d}
                )
                rec_updates = {
                    "hostel_id": target_hostel,
                    "student_id": payload.student_id,
                    "student_name": student.get("full_name"),
                    "registration_number": student.get("registration_number") or student.get("student_id"),
                    "room_number": student.get("room_number"),
                    "meal_date": d,
                    "breakfast_price": prices["breakfast"],
                    "lunch_price": prices["lunch"],
                    "dinner_price": prices["dinner"],
                    "updated_by": current_user.get("full_name"),
                    "updated_at": utcnow(),
                }
                for mtype in MEAL_TYPES:
                    if mtype in payload.affected_meals:
                        rec_updates[f"{mtype}_status"] = "on_leave"
                    elif existing_rec:
                        rec_updates[f"{mtype}_status"] = existing_rec.get(f"{mtype}_status", "not_consumed")
                    else:
                        rec_updates[f"{mtype}_status"] = "not_consumed"
                await db.mess_meal_records.update_one(
                    {"hostel_id": target_hostel, "student_id": payload.student_id, "meal_date": d},
                    {"$set": rec_updates},
                    upsert=True,
                )

    await log_mess_audit(
        db, "mess_leave_created", "mess_leave", leave_id,
        current_user, target_hostel,
        {"student_id": payload.student_id, "deduction_amount": deduction_amount, "status": leave_status}
    )
    saved = await db.mess_leaves.find_one({"_id": res.inserted_id})
    return _serialize(saved)


@router.post("/leaves/{leave_id}/approve")
async def approve_mess_leave(
    leave_id: str,
    payload: Optional[MessLeaveActionRequest] = None,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    _require_inspector_permission(current_user, "manage_mess_leave")
    db = get_database()
    leave = await db.mess_leaves.find_one({"_id": ObjectId(leave_id)})
    if not leave:
        raise HTTPException(status_code=404, detail="Mess leave record not found.")
    verify_hostel_access(current_user, leave["hostel_id"])

    await db.mess_leaves.update_one(
        {"_id": ObjectId(leave_id)},
        {"$set": {"status": "approved", "approved_by": current_user.get("full_name"), "remarks": payload.remarks if payload else None}},
    )
    await log_mess_audit(db, "mess_leave_approved", "mess_leave", leave_id, current_user, leave["hostel_id"])
    updated = await db.mess_leaves.find_one({"_id": ObjectId(leave_id)})
    return _serialize(updated)


@router.post("/leaves/{leave_id}/reject")
async def reject_mess_leave(
    leave_id: str,
    payload: Optional[MessLeaveActionRequest] = None,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    _require_inspector_permission(current_user, "manage_mess_leave")
    db = get_database()
    leave = await db.mess_leaves.find_one({"_id": ObjectId(leave_id)})
    if not leave:
        raise HTTPException(status_code=404, detail="Mess leave record not found.")
    verify_hostel_access(current_user, leave["hostel_id"])

    await db.mess_leaves.update_one(
        {"_id": ObjectId(leave_id)},
        {"$set": {"status": "rejected", "approved_by": current_user.get("full_name"), "remarks": payload.remarks if payload else None}},
    )
    await log_mess_audit(db, "mess_leave_rejected", "mess_leave", leave_id, current_user, leave["hostel_id"])
    updated = await db.mess_leaves.find_one({"_id": ObjectId(leave_id)})
    return _serialize(updated)


# =============================================================================
# 6. FLEXIBLE BILLING PERIODS & BILL GENERATION
# =============================================================================

@router.get("/periods")
async def list_billing_periods(
    hostel_id: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    db = get_database()
    target_hostel = hostel_id or current_user.get("hostel_id")
    if not target_hostel:
        raise HTTPException(status_code=400, detail="hostel_id is required.")
    if current_user.get("role") != "student":
        verify_hostel_access(current_user, target_hostel)

    cursor = db.mess_billing_periods.find({"hostel_id": target_hostel}).sort("start_date", -1)
    results = []
    async for doc in cursor:
        results.append(_serialize(doc))
    return results


@router.post("/periods", status_code=status.HTTP_201_CREATED)
async def create_billing_period(
    payload: MessBillingPeriodCreate,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    _require_inspector_permission(current_user, "generate_mess_bills")
    target_hostel = _resolve_hostel_id(current_user, payload.hostel_id)
    db = get_database()

    try:
        date_range(payload.start_date, payload.end_date)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    # Prevent exact duplicate period
    dup = await db.mess_billing_periods.find_one({
        "hostel_id": target_hostel,
        "start_date": payload.start_date,
        "end_date": payload.end_date,
    })
    if dup:
        raise HTTPException(status_code=409, detail="A billing period with these exact start and end dates already exists.")

    doc = payload.model_dump()
    doc["hostel_id"] = target_hostel
    doc["status"] = "OPEN"
    doc["created_by"] = current_user.get("full_name")
    doc["created_at"] = utcnow()

    res = await db.mess_billing_periods.insert_one(doc)
    saved = await db.mess_billing_periods.find_one({"_id": res.inserted_id})
    await log_mess_audit(
        db, "billing_period_created", "mess_billing_period", str(res.inserted_id),
        current_user, target_hostel, {"name": payload.name, "start_date": payload.start_date, "end_date": payload.end_date}
    )
    return _serialize(saved)


@router.post("/bills/generate")
async def generate_mess_bills(
    payload: MessBillGenerateRequest,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    _require_inspector_permission(current_user, "generate_mess_bills")
    target_hostel = _resolve_hostel_id(current_user, payload.hostel_id)
    db = get_database()

    period = await db.mess_billing_periods.find_one({"_id": ObjectId(payload.period_id), "hostel_id": target_hostel})
    if not period:
        raise HTTPException(status_code=404, detail="Billing period not found.")
    if period.get("status") in ("FINALIZED", "CLOSED"):
        raise HTTPException(status_code=400, detail="Cannot generate bills for a finalized or closed billing period.")

    stu_query: dict = {
        "role": "student",
        "hostel_id": target_hostel,
        "is_deleted": {"$ne": True},
        "is_active": {"$ne": False},
    }
    if payload.student_ids:
        stu_query["_id"] = {"$in": [ObjectId(s) for s in payload.student_ids]}

    generated_bills = []
    skipped_existing = 0

    cursor = db.users.find(stu_query)
    async for stu in cursor:
        sid = str(stu["_id"])
        existing_bill = await db.mess_bills.find_one({
            "hostel_id": target_hostel,
            "period_id": payload.period_id,
            "student_id": sid,
        })
        if existing_bill:
            # Never duplicate bills; only recalculate if DRAFT or REJECTED
            if existing_bill.get("status") not in ("DRAFT", "REJECTED"):
                skipped_existing += 1
                continue

        calc = await calculate_student_bill_for_period(db, target_hostel, period, stu)
        bill_doc = {
            "hostel_id": target_hostel,
            "period_id": payload.period_id,
            "period_name": period["name"],
            "start_date": period["start_date"],
            "end_date": period["end_date"],
            "due_date": period.get("due_date"),
            "student_id": sid,
            "student_name": stu.get("full_name", "Student"),
            "registration_number": stu.get("registration_number") or stu.get("student_id"),
            "room_number": stu.get("room_number"),
            "course": stu.get("course"),
            "department": stu.get("department"),
            "academic_year": stu.get("academic_year"),
            "breakfast_count": calc["counts"]["breakfast"],
            "lunch_count": calc["counts"]["lunch"],
            "dinner_count": calc["counts"]["dinner"],
            "breakfast_unit_price": calc["unit_prices"]["breakfast"],
            "lunch_unit_price": calc["unit_prices"]["lunch"],
            "dinner_unit_price": calc["unit_prices"]["dinner"],
            "breakfast_total": calc["totals"]["breakfast"],
            "lunch_total": calc["totals"]["lunch"],
            "dinner_total": calc["totals"]["dinner"],
            "gross_amount": calc["gross_amount"],
            "leave_deductions": calc["leave_deductions"],
            "other_adjustments": calc["other_adjustments"],
            "final_amount": calc["final_amount"],
            "paid_amount": 0.0,
            "outstanding_amount": calc["final_amount"],
            "status": "DRAFT",
            "generated_by": str(current_user["id"]),
            "generated_by_name": current_user.get("full_name"),
            "generated_at": utcnow(),
        }

        if existing_bill:
            bill_id = str(existing_bill["_id"])
            await db.mess_bills.update_one({"_id": existing_bill["_id"]}, {"$set": bill_doc})
            await db.mess_bill_items.delete_many({"bill_id": bill_id})
        else:
            res = await db.mess_bills.insert_one(bill_doc)
            bill_id = str(res.inserted_id)

        for item in calc["items"]:
            item_doc = dict(item)
            item_doc["bill_id"] = bill_id
            await db.mess_bill_items.insert_one(item_doc)

        saved_bill = await db.mess_bills.find_one({"_id": ObjectId(bill_id)})
        generated_bills.append(_serialize(saved_bill))

    await db.mess_billing_periods.update_one(
        {"_id": period["_id"]},
        {"$set": {"status": "DRAFT_GENERATED"}},
    )
    await log_mess_audit(
        db, "mess_bills_generated", "mess_billing_period", payload.period_id,
        current_user, target_hostel, {"generated_count": len(generated_bills), "skipped": skipped_existing}
    )
    return {
        "success": True,
        "generated_count": len(generated_bills),
        "skipped_existing": skipped_existing,
        "bills": generated_bills,
    }


@router.get("/bills")
async def list_mess_bills(
    hostel_id: Optional[str] = Query(None),
    period_id: Optional[str] = Query(None),
    student_id: Optional[str] = Query(None),
    bill_status: Optional[str] = Query(None, alias="status"),
    room_number: Optional[str] = Query(None),
    course: Optional[str] = Query(None),
    department: Optional[str] = Query(None),
    academic_year: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    db = get_database()
    role = current_user.get("role")
    query: dict = {}

    if role == "student":
        query["student_id"] = str(current_user["id"])
        query["status"] = {"$in": list(STUDENT_VISIBLE_BILL_STATUSES)}
        if bill_status:
            if bill_status not in STUDENT_VISIBLE_BILL_STATUSES:
                return []
            query["status"] = bill_status
    else:
        query["hostel_id"] = _resolve_hostel_id(current_user, hostel_id)
        if student_id:
            query["student_id"] = student_id
        if bill_status:
            query["status"] = bill_status
        if room_number:
            query["room_number"] = room_number
        acad_q = build_student_academic_query(course=course, department=department, academic_year=academic_year)
        if acad_q:
            stu_filter = {"role": "student", "hostel_id": query["hostel_id"], "is_deleted": {"$ne": True}, **acad_q}
            matching_ids = [str(s["_id"]) async for s in db.users.find(stu_filter)]
            query["student_id"] = {"$in": matching_ids}

    if period_id:
        query["period_id"] = period_id

    cursor = db.mess_bills.find(query).sort("generated_at", -1)
    results = []
    async for doc in cursor:
        results.append(_serialize(doc))
    return results


@router.get("/bills/{bill_id}")
async def get_mess_bill_detail(
    bill_id: str,
    current_user: dict = Depends(get_current_user),
):
    db = get_database()
    bill = await db.mess_bills.find_one({"_id": ObjectId(bill_id)})
    if not bill:
        raise HTTPException(status_code=404, detail="Mess bill not found.")

    role = current_user.get("role")
    if role == "student":
        if bill["student_id"] != str(current_user["id"]):
            raise HTTPException(status_code=403, detail="Access denied: You can only view your own mess bills.")
        if bill.get("status") not in STUDENT_VISIBLE_BILL_STATUSES:
            raise HTTPException(status_code=403, detail="This bill is not yet approved by the Hostel Warden.")
    else:
        verify_hostel_access(current_user, bill["hostel_id"])

    items = []
    async for it in db.mess_bill_items.find({"bill_id": bill_id}):
        items.append(_serialize(it))

    out = _serialize(bill)
    out["items"] = items
    return out


@router.put("/bills/{bill_id}")
async def update_draft_mess_bill(
    bill_id: str,
    payload: MessBillUpdateDraftRequest,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    db = get_database()
    bill = await db.mess_bills.find_one({"_id": ObjectId(bill_id)})
    if not bill:
        raise HTTPException(status_code=404, detail="Mess bill not found.")
    verify_hostel_access(current_user, bill["hostel_id"])

    if bill.get("status") not in ("DRAFT", "REJECTED"):
        raise HTTPException(
            status_code=400,
            detail=f"Cannot directly edit a bill in '{bill.get('status')}' status. Use an Adjustment after approval.",
        )

    updates: dict = {}
    if payload.other_adjustments is not None:
        adj = float(payload.other_adjustments)
        final_amt = max(0.0, round(float(bill["gross_amount"]) - float(bill["leave_deductions"]) + adj, 2))
        updates["other_adjustments"] = adj
        updates["final_amount"] = final_amt
        updates["outstanding_amount"] = max(0.0, round(final_amt - float(bill.get("paid_amount", 0.0)), 2))
    if payload.notes is not None:
        updates["notes"] = payload.notes

    if updates:
        await db.mess_bills.update_one({"_id": ObjectId(bill_id)}, {"$set": updates})
        await log_mess_audit(db, "draft_bill_updated", "mess_bill", bill_id, current_user, bill["hostel_id"], updates)

    updated = await db.mess_bills.find_one({"_id": ObjectId(bill_id)})
    return _serialize(updated)


# =============================================================================
# 7. WARDEN APPROVAL WORKFLOW (Batches & Individual Bills)
# =============================================================================

@router.post("/batches/submit", status_code=status.HTTP_201_CREATED)
async def submit_billing_batch(
    payload: MessBatchSubmitRequest,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    _require_inspector_permission(current_user, "generate_mess_bills")
    target_hostel = _resolve_hostel_id(current_user, payload.hostel_id)
    db = get_database()

    period = await db.mess_billing_periods.find_one({"_id": ObjectId(payload.period_id), "hostel_id": target_hostel})
    if not period:
        raise HTTPException(status_code=404, detail="Billing period not found.")

    bill_query: dict = {
        "hostel_id": target_hostel,
        "period_id": payload.period_id,
        "status": {"$in": ["DRAFT", "REJECTED"]},
    }
    if payload.bill_ids:
        bill_query["_id"] = {"$in": [ObjectId(bid) for bid in payload.bill_ids]}

    bills_to_submit = []
    async for b in db.mess_bills.find(bill_query):
        bills_to_submit.append(b)

    if not bills_to_submit:
        raise HTTPException(status_code=400, detail="No DRAFT or REJECTED bills found to submit for approval.")

    total_amount = round(sum(float(b.get("final_amount", 0.0)) for b in bills_to_submit), 2)
    now = utcnow()
    batch_doc = {
        "hostel_id": target_hostel,
        "period_id": payload.period_id,
        "period_name": period["name"],
        "bill_ids": [str(b["_id"]) for b in bills_to_submit],
        "total_bills": len(bills_to_submit),
        "total_amount": total_amount,
        "status": "PENDING_APPROVAL",
        "submitted_by": str(current_user["id"]),
        "submitted_by_name": current_user.get("full_name"),
        "submitted_at": now,
        "remarks": payload.remarks,
    }
    batch_res = await db.mess_bill_batches.insert_one(batch_doc)
    batch_id = str(batch_res.inserted_id)

    for b in bills_to_submit:
        await db.mess_bills.update_one(
            {"_id": b["_id"]},
            {
                "$set": {
                    "status": "PENDING_APPROVAL",
                    "batch_id": batch_id,
                    "submitted_by": str(current_user["id"]),
                    "submitted_at": now,
                }
            },
        )

    await db.mess_billing_periods.update_one(
        {"_id": period["_id"]},
        {"$set": {"status": "PENDING_APPROVAL"}},
    )

    await notify_hostel_role(
        db, target_hostel, ["warden"],
        "Mess Billing Batch Submitted",
        f"{current_user.get('full_name')} submitted {len(bills_to_submit)} mess bills (Total: ₹{total_amount:.0f}) for '{period['name']}'.",
        "mess", batch_id,
    )
    await log_mess_audit(
        db, "billing_batch_submitted", "mess_bill_batch", batch_id,
        current_user, target_hostel, {"total_bills": len(bills_to_submit), "total_amount": total_amount}
    )
    saved = await db.mess_bill_batches.find_one({"_id": batch_res.inserted_id})
    return _serialize(saved)


@router.get("/batches")
async def list_billing_batches(
    hostel_id: Optional[str] = Query(None),
    batch_status: Optional[str] = Query(None, alias="status"),
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    target_hostel = _resolve_hostel_id(current_user, hostel_id)
    db = get_database()
    query: dict = {"hostel_id": target_hostel}
    if batch_status:
        query["status"] = batch_status
    cursor = db.mess_bill_batches.find(query).sort("submitted_at", -1)
    results = []
    async for doc in cursor:
        results.append(_serialize(doc))
    return results


@router.post("/batches/{batch_id}/approve")
async def approve_billing_batch(
    batch_id: str,
    payload: Optional[MessApprovalActionRequest] = None,
    current_user: dict = Depends(require_roles(["super_admin", "warden"])),
):
    db = get_database()
    batch = await db.mess_bill_batches.find_one({"_id": ObjectId(batch_id)})
    if not batch:
        raise HTTPException(status_code=404, detail="Billing batch not found.")
    verify_hostel_access(current_user, batch["hostel_id"])

    if batch.get("status") != "PENDING_APPROVAL":
        raise HTTPException(status_code=400, detail=f"Batch is already in '{batch.get('status')}' status.")

    now = utcnow()
    await db.mess_bill_batches.update_one(
        {"_id": ObjectId(batch_id)},
        {
            "$set": {
                "status": "APPROVED",
                "reviewed_by": current_user.get("full_name"),
                "reviewed_by_id": str(current_user["id"]),
                "reviewed_at": now,
                "remarks": payload.remarks if payload else None,
            }
        },
    )

    approved_count = 0
    for bid in batch.get("bill_ids", []):
        bill = await db.mess_bills.find_one({"_id": ObjectId(bid)})
        if bill and bill.get("status") == "PENDING_APPROVAL":
            new_status = "PAID" if float(bill.get("final_amount", 0.0)) <= 0 else "APPROVED"
            await db.mess_bills.update_one(
                {"_id": ObjectId(bid)},
                {
                    "$set": {
                        "status": new_status,
                        "approved_by": str(current_user["id"]),
                        "approved_by_name": current_user.get("full_name"),
                        "approved_at": now,
                    }
                },
            )
            approved_count += 1
            await notify_user(
                db, bill["student_id"],
                "New Mess Bill Approved",
                f"Your mess bill for {bill['period_name']} (₹{bill['final_amount']:.0f}) has been approved and is ready for payment.",
                "mess", bid,
            )

    await db.mess_billing_periods.update_one(
        {"_id": ObjectId(batch["period_id"])},
        {"$set": {"status": "FINALIZED"}},
    )
    if batch.get("submitted_by"):
        await notify_user(
            db, batch["submitted_by"],
            "Billing Batch Approved",
            f"Your billing batch for '{batch['period_name']}' ({approved_count} bills) was approved by {current_user.get('full_name')}.",
            "mess", batch_id,
        )
    await log_mess_audit(
        db, "billing_batch_approved", "mess_bill_batch", batch_id,
        current_user, batch["hostel_id"], {"approved_count": approved_count}
    )
    updated = await db.mess_bill_batches.find_one({"_id": ObjectId(batch_id)})
    return _serialize(updated)


@router.post("/batches/{batch_id}/reject")
async def reject_billing_batch(
    batch_id: str,
    payload: Optional[MessApprovalActionRequest] = None,
    current_user: dict = Depends(require_roles(["super_admin", "warden"])),
):
    db = get_database()
    batch = await db.mess_bill_batches.find_one({"_id": ObjectId(batch_id)})
    if not batch:
        raise HTTPException(status_code=404, detail="Billing batch not found.")
    verify_hostel_access(current_user, batch["hostel_id"])

    if batch.get("status") != "PENDING_APPROVAL":
        raise HTTPException(status_code=400, detail=f"Batch is already in '{batch.get('status')}' status.")

    now = utcnow()
    reason = payload.remarks if payload and payload.remarks else "Rejected by Hostel Warden"
    await db.mess_bill_batches.update_one(
        {"_id": ObjectId(batch_id)},
        {
            "$set": {
                "status": "REJECTED",
                "reviewed_by": current_user.get("full_name"),
                "reviewed_by_id": str(current_user["id"]),
                "reviewed_at": now,
                "remarks": reason,
            }
        },
    )

    for bid in batch.get("bill_ids", []):
        await db.mess_bills.update_one(
            {"_id": ObjectId(bid), "status": "PENDING_APPROVAL"},
            {
                "$set": {
                    "status": "REJECTED",
                    "rejected_by": str(current_user["id"]),
                    "rejected_at": now,
                    "rejection_reason": reason,
                }
            },
        )

    await db.mess_billing_periods.update_one(
        {"_id": ObjectId(batch["period_id"])},
        {"$set": {"status": "OPEN"}},
    )
    if batch.get("submitted_by"):
        await notify_user(
            db, batch["submitted_by"],
            "Billing Batch Rejected",
            f"Your billing batch for '{batch['period_name']}' was rejected: {reason}",
            "mess", batch_id,
        )
    await log_mess_audit(
        db, "billing_batch_rejected", "mess_bill_batch", batch_id,
        current_user, batch["hostel_id"], {"reason": reason}
    )
    updated = await db.mess_bill_batches.find_one({"_id": ObjectId(batch_id)})
    return _serialize(updated)


@router.post("/bills/{bill_id}/approve")
async def approve_single_bill(
    bill_id: str,
    payload: Optional[MessApprovalActionRequest] = None,
    current_user: dict = Depends(require_roles(["super_admin", "warden"])),
):
    db = get_database()
    bill = await db.mess_bills.find_one({"_id": ObjectId(bill_id)})
    if not bill:
        raise HTTPException(status_code=404, detail="Mess bill not found.")
    verify_hostel_access(current_user, bill["hostel_id"])

    if bill.get("status") != "PENDING_APPROVAL":
        raise HTTPException(status_code=400, detail="Only PENDING_APPROVAL bills can be approved.")

    now = utcnow()
    new_status = "PAID" if float(bill.get("final_amount", 0.0)) <= 0 else "APPROVED"
    await db.mess_bills.update_one(
        {"_id": ObjectId(bill_id)},
        {
            "$set": {
                "status": new_status,
                "approved_by": str(current_user["id"]),
                "approved_by_name": current_user.get("full_name"),
                "approved_at": now,
            }
        },
    )
    await notify_user(
        db, bill["student_id"],
        "Mess Bill Approved",
        f"Your mess bill for {bill['period_name']} (₹{bill['final_amount']:.0f}) has been approved.",
        "mess", bill_id,
    )
    await log_mess_audit(db, "mess_bill_approved", "mess_bill", bill_id, current_user, bill["hostel_id"])
    updated = await db.mess_bills.find_one({"_id": ObjectId(bill_id)})
    return _serialize(updated)


@router.post("/bills/{bill_id}/reject")
async def reject_single_bill(
    bill_id: str,
    payload: Optional[MessApprovalActionRequest] = None,
    current_user: dict = Depends(require_roles(["super_admin", "warden"])),
):
    db = get_database()
    bill = await db.mess_bills.find_one({"_id": ObjectId(bill_id)})
    if not bill:
        raise HTTPException(status_code=404, detail="Mess bill not found.")
    verify_hostel_access(current_user, bill["hostel_id"])

    if bill.get("status") != "PENDING_APPROVAL":
        raise HTTPException(status_code=400, detail="Only PENDING_APPROVAL bills can be rejected.")

    reason = payload.remarks if payload and payload.remarks else "Rejected by Warden"
    await db.mess_bills.update_one(
        {"_id": ObjectId(bill_id)},
        {
            "$set": {
                "status": "REJECTED",
                "rejected_by": str(current_user["id"]),
                "rejected_at": utcnow(),
                "rejection_reason": reason,
            }
        },
    )
    if bill.get("submitted_by"):
        await notify_user(
            db, bill["submitted_by"],
            "Mess Bill Rejected",
            f"Bill for {bill['student_name']} ({bill['period_name']}) was rejected: {reason}",
            "mess", bill_id,
        )
    await log_mess_audit(db, "mess_bill_rejected", "mess_bill", bill_id, current_user, bill["hostel_id"], {"reason": reason})
    updated = await db.mess_bills.find_one({"_id": ObjectId(bill_id)})
    return _serialize(updated)


# =============================================================================
# 8. ADJUSTMENTS & DISPUTES
# =============================================================================

@router.get("/adjustments")
async def list_adjustments(
    hostel_id: Optional[str] = Query(None),
    adj_status: Optional[str] = Query(None, alias="status"),
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    target_hostel = _resolve_hostel_id(current_user, hostel_id)
    db = get_database()
    query: dict = {"hostel_id": target_hostel}
    if adj_status:
        query["status"] = adj_status
    cursor = db.mess_adjustments.find(query).sort("created_at", -1)
    return [_serialize(d) async for d in cursor]


@router.post("/adjustments", status_code=status.HTTP_201_CREATED)
async def create_adjustment(
    payload: MessAdjustmentCreateRequest,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    db = get_database()
    bill = await db.mess_bills.find_one({"_id": ObjectId(payload.bill_id)})
    if not bill:
        raise HTTPException(status_code=404, detail="Mess bill not found.")
    verify_hostel_access(current_user, bill["hostel_id"])

    doc = {
        "hostel_id": bill["hostel_id"],
        "bill_id": payload.bill_id,
        "student_id": bill["student_id"],
        "student_name": bill.get("student_name"),
        "adjustment_type": payload.adjustment_type,
        "amount": float(payload.amount),
        "reason": payload.reason,
        "leave_id": payload.leave_id,
        "status": "PENDING_APPROVAL",
        "created_by": str(current_user["id"]),
        "created_by_name": current_user.get("full_name"),
        "created_at": utcnow(),
    }
    res = await db.mess_adjustments.insert_one(doc)
    await notify_hostel_role(
        db, bill["hostel_id"], ["warden"],
        "Mess Billing Adjustment Pending",
        f"{payload.adjustment_type.title()} adjustment of ₹{payload.amount:.0f} for {bill.get('student_name')} awaits approval.",
        "mess", str(res.inserted_id),
    )
    await log_mess_audit(db, "adjustment_created", "mess_adjustment", str(res.inserted_id), current_user, bill["hostel_id"])
    saved = await db.mess_adjustments.find_one({"_id": res.inserted_id})
    return _serialize(saved)


@router.post("/adjustments/{adj_id}/approve")
async def approve_adjustment(
    adj_id: str,
    current_user: dict = Depends(require_roles(["super_admin", "warden"])),
):
    db = get_database()
    adj = await db.mess_adjustments.find_one({"_id": ObjectId(adj_id)})
    if not adj:
        raise HTTPException(status_code=404, detail="Adjustment not found.")
    verify_hostel_access(current_user, adj["hostel_id"])
    if adj.get("status") != "PENDING_APPROVAL":
        raise HTTPException(status_code=400, detail="Adjustment already processed.")

    bill = await db.mess_bills.find_one({"_id": ObjectId(adj["bill_id"])})
    if not bill:
        raise HTTPException(status_code=404, detail="Associated bill not found.")

    delta = -float(adj["amount"]) if adj["adjustment_type"] == "credit" else float(adj["amount"])
    new_other_adj = round(float(bill.get("other_adjustments", 0.0)) + delta, 2)
    new_final = max(0.0, round(float(bill["gross_amount"]) - float(bill["leave_deductions"]) + new_other_adj, 2))
    paid_amt = float(bill.get("paid_amount", 0.0))
    new_outstanding = max(0.0, round(new_final - paid_amt, 2))
    new_status = "PAID" if new_outstanding <= 0 and bill.get("status") in STUDENT_VISIBLE_BILL_STATUSES else bill.get("status")

    await db.mess_bills.update_one(
        {"_id": bill["_id"]},
        {
            "$set": {
                "other_adjustments": new_other_adj,
                "final_amount": new_final,
                "outstanding_amount": new_outstanding,
                "status": new_status,
            }
        },
    )
    await db.mess_adjustments.update_one(
        {"_id": ObjectId(adj_id)},
        {"$set": {"status": "APPROVED", "approved_by": current_user.get("full_name"), "approved_at": utcnow()}},
    )
    await notify_user(
        db, bill["student_id"],
        "Mess Billing Adjustment Approved",
        f"A {adj['adjustment_type']} adjustment of ₹{adj['amount']:.0f} was approved for your {bill['period_name']} bill.",
        "mess", adj_id,
    )
    await log_mess_audit(db, "adjustment_approved", "mess_adjustment", adj_id, current_user, adj["hostel_id"])
    updated = await db.mess_adjustments.find_one({"_id": ObjectId(adj_id)})
    return _serialize(updated)


@router.post("/adjustments/{adj_id}/reject")
async def reject_adjustment(
    adj_id: str,
    current_user: dict = Depends(require_roles(["super_admin", "warden"])),
):
    db = get_database()
    adj = await db.mess_adjustments.find_one({"_id": ObjectId(adj_id)})
    if not adj:
        raise HTTPException(status_code=404, detail="Adjustment not found.")
    verify_hostel_access(current_user, adj["hostel_id"])
    await db.mess_adjustments.update_one(
        {"_id": ObjectId(adj_id)},
        {"$set": {"status": "REJECTED", "approved_by": current_user.get("full_name"), "approved_at": utcnow()}},
    )
    await log_mess_audit(db, "adjustment_rejected", "mess_adjustment", adj_id, current_user, adj["hostel_id"])
    updated = await db.mess_adjustments.find_one({"_id": ObjectId(adj_id)})
    return _serialize(updated)


@router.get("/disputes")
async def list_disputes(
    hostel_id: Optional[str] = Query(None),
    dispute_status: Optional[str] = Query(None, alias="status"),
    current_user: dict = Depends(get_current_user),
):
    db = get_database()
    query: dict = {}
    if current_user.get("role") == "student":
        query["student_id"] = str(current_user["id"])
    else:
        query["hostel_id"] = _resolve_hostel_id(current_user, hostel_id)
    if dispute_status:
        query["status"] = dispute_status
    cursor = db.mess_disputes.find(query).sort("created_at", -1)
    return [_serialize(d) async for d in cursor]


@router.post("/disputes", status_code=status.HTTP_201_CREATED)
async def create_dispute(
    payload: MessDisputeCreateRequest,
    current_user: dict = Depends(require_roles(["student"])),
):
    db = get_database()
    bill = await db.mess_bills.find_one({"_id": ObjectId(payload.bill_id)})
    if not bill:
        raise HTTPException(status_code=404, detail="Mess bill not found.")
    if bill["student_id"] != str(current_user["id"]):
        raise HTTPException(status_code=403, detail="You can only dispute your own mess bills.")
    if bill.get("status") not in STUDENT_VISIBLE_BILL_STATUSES:
        raise HTTPException(status_code=400, detail="Only approved bills can be disputed.")

    doc = {
        "hostel_id": bill["hostel_id"],
        "bill_id": payload.bill_id,
        "period_name": bill.get("period_name"),
        "student_id": str(current_user["id"]),
        "student_name": current_user.get("full_name"),
        "reason": payload.reason,
        "description": payload.description,
        "disputed_amount": payload.disputed_amount,
        "status": "OPEN",
        "created_at": utcnow(),
    }
    res = await db.mess_disputes.insert_one(doc)
    dispute_id = str(res.inserted_id)

    await notify_hostel_role(
        db, bill["hostel_id"], ["warden", "mess_inspector"],
        "New Mess Billing Dispute",
        f"{current_user.get('full_name')} raised a billing dispute on {bill.get('period_name')}: {payload.reason}",
        "mess", dispute_id,
    )
    await log_mess_audit(db, "dispute_created", "mess_dispute", dispute_id, current_user, bill["hostel_id"])
    saved = await db.mess_disputes.find_one({"_id": res.inserted_id})
    return _serialize(saved)


@router.post("/disputes/{dispute_id}/resolve")
async def resolve_dispute(
    dispute_id: str,
    payload: MessDisputeResolveRequest,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    db = get_database()
    dispute = await db.mess_disputes.find_one({"_id": ObjectId(dispute_id)})
    if not dispute:
        raise HTTPException(status_code=404, detail="Dispute not found.")
    verify_hostel_access(current_user, dispute["hostel_id"])

    await db.mess_disputes.update_one(
        {"_id": ObjectId(dispute_id)},
        {
            "$set": {
                "status": payload.status,
                "resolution_notes": payload.resolution_notes,
                "resolved_by": current_user.get("full_name"),
                "resolved_at": utcnow(),
            }
        },
    )
    await notify_user(
        db, dispute["student_id"],
        "Mess Dispute Updated",
        f"Your dispute on {dispute.get('period_name')} is now {payload.status}: {payload.resolution_notes}",
        "mess", dispute_id,
    )
    await log_mess_audit(db, "dispute_resolved", "mess_dispute", dispute_id, current_user, dispute["hostel_id"])
    updated = await db.mess_disputes.find_one({"_id": ObjectId(dispute_id)})
    return _serialize(updated)


# =============================================================================
# 9. RAZORPAY PAYMENT INTEGRATION FOR MESS BILLS
# =============================================================================

@router.post("/payments/create-order")
async def create_mess_payment_order(
    payload: MessPaymentCreateOrderRequest,
    current_user: dict = Depends(require_roles(["student"])),
):
    db = get_database()
    bill = await db.mess_bills.find_one({"_id": ObjectId(payload.bill_id)})
    if not bill:
        raise HTTPException(status_code=404, detail="Mess bill not found.")
    if bill["student_id"] != str(current_user["id"]):
        raise HTTPException(status_code=403, detail="You can only pay your own mess bills.")
    if bill.get("status") not in ("APPROVED", "PAYMENT_PENDING", "PARTIALLY_PAID", "OVERDUE"):
        raise HTTPException(
            status_code=400,
            detail=f"Bill cannot be paid in '{bill.get('status')}' status. Only approved unpaid bills can be paid.",
        )

    outstanding = float(bill.get("outstanding_amount", 0.0))
    if outstanding <= 0:
        raise HTTPException(status_code=400, detail="This mess bill has already been paid in full.")

    pay_amount = outstanding
    if payload.amount is not None:
        period = await db.mess_billing_periods.find_one({"_id": ObjectId(bill["period_id"])})
        if payload.amount < outstanding and not (period and period.get("partial_payments_enabled")):
            raise HTTPException(status_code=400, detail="Partial payments are not enabled for this billing period.")
        pay_amount = min(float(payload.amount), outstanding)

    receipt_id = f"mess_{bill['_id']}_{uuid.uuid4().hex[:6]}"
    order = create_razorpay_order(
        amount_in_inr=pay_amount,
        receipt_id=receipt_id,
        notes={
            "mess_bill_id": payload.bill_id,
            "student_id": str(current_user["id"]),
            "hostel_id": bill["hostel_id"],
        },
    )

    await db.mess_payment_orders.insert_one({
        "order_id": order["id"],
        "bill_id": payload.bill_id,
        "student_id": str(current_user["id"]),
        "hostel_id": bill["hostel_id"],
        "amount": order["amount"],
        "amount_inr": pay_amount,
        "currency": order["currency"],
        "status": "created",
        "created_at": utcnow(),
    })

    return {
        "order_id": order["id"],
        "amount": order["amount"],
        "amount_inr": pay_amount,
        "currency": order["currency"],
        "bill_id": payload.bill_id,
        "key_id": order["key_id"],
        "is_mock": order.get("is_mock", False),
    }


@router.post("/payments/verify")
async def verify_mess_payment(
    payload: MessPaymentVerifyRequest,
    current_user: dict = Depends(require_roles(["student"])),
):
    db = get_database()
    bill = await db.mess_bills.find_one({"_id": ObjectId(payload.bill_id)})
    if not bill:
        raise HTTPException(status_code=404, detail="Mess bill not found.")
    if bill["student_id"] != str(current_user["id"]):
        raise HTTPException(status_code=403, detail="Access denied.")

    # Idempotency check
    existing_payment = await db.mess_payments.find_one({"razorpay_payment_id": payload.razorpay_payment_id})
    if existing_payment:
        return {
            "success": True,
            "message": "Payment already verified",
            "receipt_number": existing_payment.get("receipt_number"),
            "amount": existing_payment.get("amount"),
        }

    if bill.get("status") == "PAID" or float(bill.get("outstanding_amount", 0.0)) <= 0:
        raise HTTPException(status_code=400, detail="Mess bill is already paid in full.")

    is_valid = verify_payment_signature(
        razorpay_order_id=payload.razorpay_order_id,
        razorpay_payment_id=payload.razorpay_payment_id,
        razorpay_signature=payload.razorpay_signature,
    )
    if not is_valid:
        await notify_user(
            db, str(current_user["id"]),
            "Mess Payment Failed",
            f"Signature verification failed for mess bill {bill.get('period_name')}.",
            "mess", payload.bill_id,
        )
        raise HTTPException(status_code=400, detail="Invalid payment signature. Payment could not be verified.")

    order_doc = await db.mess_payment_orders.find_one({"order_id": payload.razorpay_order_id})
    paid_now = float(order_doc["amount_inr"]) if order_doc and order_doc.get("amount_inr") else float(bill["outstanding_amount"])
    paid_total = round(float(bill.get("paid_amount", 0.0)) + paid_now, 2)
    outstanding_after = max(0.0, round(float(bill["final_amount"]) - paid_total, 2))
    new_status = "PAID" if outstanding_after <= 0 else "PARTIALLY_PAID"

    receipt_number = f"MESS-RCPT-{utcnow().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
    now = utcnow()
    payment_doc = {
        "bill_id": payload.bill_id,
        "period_id": bill["period_id"],
        "period_name": bill.get("period_name"),
        "student_id": str(current_user["id"]),
        "student_name": current_user.get("full_name"),
        "hostel_id": bill["hostel_id"],
        "amount": paid_now,
        "currency": "INR",
        "razorpay_order_id": payload.razorpay_order_id,
        "razorpay_payment_id": payload.razorpay_payment_id,
        "status": "captured",
        "receipt_number": receipt_number,
        "created_at": now,
    }
    pay_res = await db.mess_payments.insert_one(payment_doc)

    await db.mess_bills.update_one(
        {"_id": bill["_id"]},
        {
            "$set": {
                "status": new_status,
                "paid_amount": paid_total,
                "outstanding_amount": outstanding_after,
                "paid_at": now if new_status == "PAID" else bill.get("paid_at"),
                "receipt_number": receipt_number,
                "payment_id": str(pay_res.inserted_id),
                "razorpay_payment_id": payload.razorpay_payment_id,
            }
        },
    )

    await notify_user(
        db, str(current_user["id"]),
        "Mess Payment Confirmed",
        f"Payment of ₹{paid_now:.0f} for {bill.get('period_name')} successful. Receipt: {receipt_number}.",
        "mess", payload.bill_id,
    )
    await notify_hostel_role(
        db, bill["hostel_id"], ["warden"],
        "Mess Bill Payment Received",
        f"{current_user.get('full_name')} paid ₹{paid_now:.0f} for {bill.get('period_name')} ({receipt_number}).",
        "mess", payload.bill_id,
    )
    await log_mess_audit(
        db, "mess_payment_verified", "mess_payment", str(pay_res.inserted_id),
        current_user, bill["hostel_id"], {"bill_id": payload.bill_id, "amount": paid_now, "receipt": receipt_number}
    )

    return {
        "success": True,
        "message": f"Payment verified successfully. Bill marked as {new_status}.",
        "receipt_number": receipt_number,
        "amount": paid_now,
        "status": new_status,
    }


@router.get("/payments")
async def list_mess_payments(
    hostel_id: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user),
):
    db = get_database()
    query: dict = {}
    if current_user.get("role") == "student":
        query["student_id"] = str(current_user["id"])
    else:
        query["hostel_id"] = _resolve_hostel_id(current_user, hostel_id)
    cursor = db.mess_payments.find(query).sort("created_at", -1)
    return [_serialize(p) async for p in cursor]


# =============================================================================
# 10. REPORTS (JSON / CSV / PDF) & AUDIT LOGS
# =============================================================================

@router.get("/reports/export")
async def export_mess_report(
    report_type: str = Query(
        ...,
        pattern="^(bills|consumption|collection|leaves|pending|payments|inspector_activity)$",
    ),
    export_format: str = Query("json", alias="format", pattern="^(json|csv|pdf)$"),
    hostel_id: Optional[str] = Query(None),
    period_id: Optional[str] = Query(None),
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    _require_inspector_permission(current_user, "view_mess_reports")
    target_hostel = _resolve_hostel_id(current_user, hostel_id)
    db = get_database()

    headers: List[str] = []
    rows: List[List] = []
    title = f"Mess Report ({report_type})"

    if report_type in ("bills", "pending", "collection"):
        title = {
            "bills": "Student-wise Mess Bill Report",
            "pending": "Pending Payment Report",
            "collection": "Monthly Collection Report",
        }[report_type]
        q: dict = {"hostel_id": target_hostel}
        if period_id:
            q["period_id"] = period_id
        if report_type == "pending":
            q["status"] = {"$in": ["APPROVED", "PAYMENT_PENDING", "PARTIALLY_PAID", "OVERDUE"]}
        elif report_type == "collection":
            q["status"] = {"$in": ["PAID", "PARTIALLY_PAID"]}

        headers = ["Student", "Reg No", "Room", "Period", "Gross", "Deductions", "Adjustments", "Final", "Paid", "Outstanding", "Status"]
        async for b in db.mess_bills.find(q).sort("generated_at", -1):
            rows.append([
                b.get("student_name"), b.get("registration_number"), b.get("room_number"),
                b.get("period_name"), b.get("gross_amount"), b.get("leave_deductions"),
                b.get("other_adjustments"), b.get("final_amount"), b.get("paid_amount"),
                b.get("outstanding_amount"), b.get("status"),
            ])
    elif report_type == "consumption":
        title = "Daily Meal Consumption Report"
        headers = ["Date", "Student", "Reg No", "Breakfast", "Lunch", "Dinner"]
        async for r in db.mess_meal_records.find({"hostel_id": target_hostel}).sort("meal_date", -1).limit(500):
            rows.append([
                r.get("meal_date"), r.get("student_name"), r.get("registration_number"),
                r.get("breakfast_status"), r.get("lunch_status"), r.get("dinner_status"),
            ])
    elif report_type == "leaves":
        title = "Leave Deduction Report"
        headers = ["Student", "Start Date", "End Date", "Meals", "Deduction (INR)", "Status", "Reason"]
        async for lv in db.mess_leaves.find({"hostel_id": target_hostel}).sort("created_at", -1):
            rows.append([
                lv.get("student_name"), lv.get("start_date"), lv.get("end_date"),
                ", ".join(lv.get("affected_meals", [])), lv.get("deduction_amount"),
                lv.get("status"), lv.get("reason"),
            ])
    elif report_type == "payments":
        title = "Payment Transaction Report"
        headers = ["Receipt", "Student", "Period", "Amount (INR)", "Razorpay Payment ID", "Status", "Date"]
        async for p in db.mess_payments.find({"hostel_id": target_hostel}).sort("created_at", -1):
            rows.append([
                p.get("receipt_number"), p.get("student_name"), p.get("period_name"),
                p.get("amount"), p.get("razorpay_payment_id"), p.get("status"),
                p.get("created_at").strftime("%Y-%m-%d %H:%M") if p.get("created_at") else "",
            ])
    elif report_type == "inspector_activity":
        title = "Inspector Activity Report"
        headers = ["Timestamp", "Actor", "Role", "Action", "Target Type", "Target ID"]
        async for log in db.mess_audit_logs.find({"hostel_id": target_hostel}).sort("timestamp", -1).limit(300):
            rows.append([
                log.get("timestamp").strftime("%Y-%m-%d %H:%M") if log.get("timestamp") else "",
                log.get("actor_name"), log.get("actor_role"), log.get("action"),
                log.get("target_type"), log.get("target_id"),
            ])

    if export_format == "csv":
        data = rows_to_csv_bytes(headers, rows)
        return Response(
            content=data,
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename=mess_{report_type}.csv"},
        )
    if export_format == "pdf":
        data = rows_to_pdf_bytes(title, headers, rows)
        return Response(
            content=data,
            media_type="application/pdf",
            headers={"Content-Disposition": f"attachment; filename=mess_{report_type}.pdf"},
        )

    return {"title": title, "headers": headers, "rows": rows, "count": len(rows)}


@router.get("/audit-logs")
async def get_mess_audit_logs(
    hostel_id: Optional[str] = Query(None),
    limit: int = Query(100, le=500),
    current_user: dict = Depends(require_roles(["super_admin", "warden", "mess_inspector"])),
):
    target_hostel = _resolve_hostel_id(current_user, hostel_id)
    db = get_database()
    cursor = db.mess_audit_logs.find({"hostel_id": target_hostel}).sort("timestamp", -1).limit(limit)
    return [_serialize(doc) async for doc in cursor]
