from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from bson import ObjectId

from backend.app.core.database import get_database
from backend.app.core.security import get_current_user, require_roles, verify_hostel_access
from backend.app.schemas.fine_payment import FineCreate, FineResponse
from backend.app.utils.fine_accounting import normalize_fine_doc, build_student_fine_query
from backend.app.utils.academic_catalog import build_student_academic_query

router = APIRouter(prefix="/fines", tags=["Fines & Penalties"])

class DisputeRequest(BaseModel):
    dispute_reason: str = Field(..., example="I was on approved medical leave on this date.")

class CancelFineRequest(BaseModel):
    reason: str = Field(..., example="Incorrect room number entered.")

@router.post("", response_model=FineResponse, status_code=status.HTTP_201_CREATED)
async def create_fine(
    payload: FineCreate,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    verify_hostel_access(current_user, payload.hostel_id)

    # Verify student
    try:
        student = await db.users.find_one({"_id": ObjectId(payload.student_id), "role": "student"})
    except Exception:
        student = None
    if not student:
        raise HTTPException(status_code=404, detail="Target student not found.")

    doc = payload.model_dump()
    doc["student_name"] = student.get("full_name") or "Student"
    doc["registration_number"] = student.get("registration_number")
    doc["course"] = student.get("course")
    doc["department"] = student.get("department")
    doc["academic_year"] = student.get("academic_year")
    doc["hostel_id"] = student.get("hostel_id") or payload.hostel_id
    doc["room_number"] = payload.room_number or student.get("room_number")
    doc["issued_by"] = current_user.get("full_name") or "Hostel Warden"
    doc["issued_by_id"] = str(current_user.get("id"))
    doc["issue_date"] = payload.issue_date or datetime.utcnow()
    doc["paid_amount"] = 0.0
    doc["outstanding_amount"] = round(float(payload.amount), 2)
    doc["status"] = "PENDING"
    doc["created_at"] = datetime.utcnow()
    
    res = await db.fines.insert_one(doc)
    doc["id"] = str(res.inserted_id)

    await db.audit_logs.insert_one({
        "action": "fine_issued",
        "fine_id": doc["id"],
        "student_id": payload.student_id,
        "amount": payload.amount,
        "category": payload.category,
        "actor_id": str(current_user.get("id")),
        "actor_name": current_user.get("full_name"),
        "timestamp": datetime.utcnow()
    })
    
    # Create notification for student
    await db.notifications.insert_one({
        "user_id": payload.student_id,
        "title": "New Hostel Fine Issued",
        "message": f"A fine of ₹{payload.amount:.0f} was issued for {payload.category}. Due date: {payload.due_date.strftime('%Y-%m-%d')}.",
        "type": "fine",
        "reference_id": doc["id"],
        "is_read": False,
        "created_at": datetime.utcnow()
    })
    
    return FineResponse(**normalize_fine_doc(doc, []))

async def _fetch_payments_by_fine(db, fine_ids: List[str]) -> dict:
    if not fine_ids:
        return {}
    payments_map: dict = {}
    cursor = db.payments.find({"fine_id": {"$in": fine_ids}, "status": "captured"})
    async for p in cursor:
        fid = str(p.get("fine_id"))
        payments_map.setdefault(fid, []).append(p)
    return payments_map

@router.get("/summary")
async def get_fines_summary(
    hostel_id: Optional[str] = None,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    query: dict = {}
    role = current_user.get("role")
    if role == "student":
        query.update(build_student_fine_query(current_user))
    elif role in ("warden", "assistant_warden") and current_user.get("hostel_id"):
        query["hostel_id"] = current_user.get("hostel_id")
    elif hostel_id:
        query["hostel_id"] = hostel_id

    raw_fines = []
    async for f in db.fines.find(query):
        raw_fines.append(f)
    payments_map = await _fetch_payments_by_fine(db, [str(f["_id"]) for f in raw_fines])

    total_fines = 0
    total_amount = 0.0
    paid_amount = 0.0
    pending_amount = 0.0
    overdue_amount = 0.0

    for f in raw_fines:
        norm = normalize_fine_doc(f, payments_map.get(str(f["_id"]), []))
        if norm["status"] == "CANCELLED":
            continue
        total_fines += 1
        total_amount += norm["amount"]
        paid_amount += norm["paid_amount"]
        pending_amount += norm["outstanding_amount"]
        if norm["status"] == "OVERDUE":
            overdue_amount += norm["outstanding_amount"]

    return {
        "total_fines": total_fines,
        "total_amount": round(total_amount, 2),
        "paid_amount": round(paid_amount, 2),
        "pending_amount": round(pending_amount, 2),
        "overdue_amount": round(overdue_amount, 2),
    }

@router.get("", response_model=List[FineResponse])
async def list_fines(
    hostel_id: Optional[str] = None,
    room_number: Optional[str] = None,
    student_id: Optional[str] = None,
    status: Optional[str] = None,
    course: Optional[str] = None,
    department: Optional[str] = None,
    academic_year: Optional[str] = None,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    query: dict = {}
    
    if current_user.get("role") == "student":
        query.update(build_student_fine_query(current_user))
    else:
        if current_user.get("role") in ("warden", "assistant_warden") and current_user.get("hostel_id"):
            query["hostel_id"] = current_user.get("hostel_id")
        elif hostel_id:
            query["hostel_id"] = hostel_id
        if student_id:
            query["student_id"] = student_id
        if room_number:
            query["room_number"] = room_number
        acad_q = build_student_academic_query(course=course, department=department, academic_year=academic_year)
        if acad_q:
            stu_filter = {"role": "student", "is_deleted": {"$ne": True}, **acad_q}
            if "hostel_id" in query:
                stu_filter["hostel_id"] = query["hostel_id"]
            matching_ids = []
            async for s in db.users.find(stu_filter):
                matching_ids.append(str(s["_id"]))
            query["student_id"] = {"$in": matching_ids}
        
    raw_fines = []
    async for f in db.fines.find(query).sort("issue_date", -1):
        raw_fines.append(f)
    payments_map = await _fetch_payments_by_fine(db, [str(f["_id"]) for f in raw_fines])

    results = []
    filter_status = status.strip().upper() if status else None
    for f in raw_fines:
        norm = normalize_fine_doc(f, payments_map.get(str(f["_id"]), []))
        if filter_status and norm["status"] != filter_status:
            continue
        results.append(FineResponse(**norm))
    return results

@router.get("/{fine_id}", response_model=FineResponse)
async def get_fine(fine_id: str, current_user: dict = Depends(get_current_user)):
    db = get_database()
    doc = await db.fines.find_one({"_id": ObjectId(fine_id)})
    if not doc:
        raise HTTPException(status_code=404, detail="Fine record not found")
        
    doc["id"] = str(doc["_id"])
    return FineResponse(**doc)

@router.put("/{fine_id}/cancel")
async def cancel_fine(
    fine_id: str,
    payload: CancelFineRequest,
    current_user: dict = Depends(require_roles(["super_admin", "warden"]))
):
    db = get_database()
    fine = await db.fines.find_one({"_id": ObjectId(fine_id)})
    if not fine:
        raise HTTPException(status_code=404, detail="Fine not found")
        
    await db.fines.update_one(
        {"_id": ObjectId(fine_id)},
        {"$set": {"status": "Cancelled", "cancellation_reason": payload.reason, "cancelled_by": current_user.get("full_name")}}
    )
    
    # Audit log
    await db.audit_logs.insert_one({
        "action": "fine_cancelled",
        "fine_id": fine_id,
        "reason": payload.reason,
        "user": current_user.get("full_name"),
        "timestamp": datetime.utcnow()
    })
    
    return {"success": True, "message": "Fine has been cancelled"}

@router.post("/{fine_id}/dispute")
async def dispute_fine(
    fine_id: str,
    payload: DisputeRequest,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    fine = await db.fines.find_one({"_id": ObjectId(fine_id), "student_id": str(current_user["id"])})
    if not fine:
        raise HTTPException(status_code=404, detail="Fine record not found")
        
    await db.fines.update_one(
        {"_id": ObjectId(fine_id)},
        {"$set": {"status": "Under Review", "dispute_reason": payload.dispute_reason, "disputed_at": datetime.utcnow()}}
    )
    return {"success": True, "message": "Dispute submitted to hostel warden for review"}
