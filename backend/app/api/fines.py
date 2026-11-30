from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from bson import ObjectId

from backend.app.core.database import get_database
from backend.app.core.security import get_current_user, require_roles
from backend.app.schemas.fine_payment import FineCreate, FineResponse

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
    
    # Verify student
    student = await db.users.find_one({"_id": ObjectId(payload.student_id)})
    student_name = student.get("full_name") if student else "Student"
    
    doc = payload.model_dump()
    doc["student_name"] = student_name
    doc["issued_by"] = current_user.get("full_name") or "Hostel Warden"
    doc["issue_date"] = datetime.utcnow()
    doc["status"] = "Pending"
    doc["created_at"] = datetime.utcnow()
    
    res = await db.fines.insert_one(doc)
    doc["id"] = str(res.inserted_id)
    
    # Create notification for student
    await db.notifications.insert_one({
        "user_id": payload.student_id,
        "title": "New Hostel Fine Issued",
        "message": f"A fine of ₹{payload.amount:.0f} was issued for {payload.category}. Due date: {payload.due_date.strftime('%Y-%m-%d')}.",
        "type": "fine",
        "is_read": False,
        "created_at": datetime.utcnow()
    })
    
    return FineResponse(**doc)

@router.get("", response_model=List[FineResponse])
async def list_fines(
    hostel_id: Optional[str] = None,
    status: Optional[str] = None,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    query = {}
    
    if current_user.get("role") == "student":
        query["student_id"] = str(current_user["id"])
    elif current_user.get("role") == "warden" and current_user.get("hostel_id"):
        query["hostel_id"] = current_user.get("hostel_id")
    elif hostel_id:
        query["hostel_id"] = hostel_id
        
    if status:
        query["status"] = status
        
    cursor = db.fines.find(query).sort("issue_date", -1)
    results = []
    async for f in cursor:
        f["id"] = str(f["_id"])
        results.append(FineResponse(**f))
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
