from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from bson import ObjectId

from backend.app.core.database import get_database
from backend.app.core.security import get_current_user, require_roles
from backend.app.schemas.complaint_leave import LeaveCreate, LeaveUpdateStatus, LeaveResponse

router = APIRouter(prefix="/leave", tags=["Leave & Outpass"])

@router.post("", response_model=LeaveResponse, status_code=status.HTTP_201_CREATED)
async def request_leave(
    payload: LeaveCreate,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    hostel_id = current_user.get("hostel_id") or "hostel-bh1"
    room_number = current_user.get("room_number")
    
    doc = payload.model_dump()
    doc["student_id"] = str(current_user["id"])
    doc["student_name"] = current_user.get("full_name")
    doc["hostel_id"] = hostel_id
    doc["room_number"] = room_number
    doc["status"] = "Submitted"
    doc["reviewed_by"] = None
    doc["review_remarks"] = None
    doc["created_at"] = datetime.utcnow()
    
    res = await db.leave_requests.insert_one(doc)
    doc["id"] = str(res.inserted_id)
    return LeaveResponse(**doc)

@router.get("", response_model=List[LeaveResponse])
async def list_leave_requests(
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
        
    cursor = db.leave_requests.find(query).sort("created_at", -1)
    results = []
    async for l in cursor:
        l["id"] = str(l["_id"])
        results.append(LeaveResponse(**l))
    return results

@router.put("/{leave_id}/review", response_model=LeaveResponse)
async def review_leave_request(
    leave_id: str,
    payload: LeaveUpdateStatus,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    leave = await db.leave_requests.find_one({"_id": ObjectId(leave_id)})
    if not leave:
        raise HTTPException(status_code=404, detail="Leave request not found")
        
    updates = {
        "status": payload.status,
        "reviewed_by": current_user.get("full_name"),
        "review_remarks": payload.remarks,
        "reviewed_at": datetime.utcnow()
    }
    
    await db.leave_requests.update_one({"_id": ObjectId(leave_id)}, {"$set": updates})
    
    # Notify student
    await db.notifications.insert_one({
        "user_id": leave["student_id"],
        "title": f"Leave Request {payload.status}",
        "message": f"Your outpass/leave request from {leave['departure_date'].strftime('%d %b')} has been {payload.status.lower()}.",
        "type": "leave",
        "is_read": False,
        "created_at": datetime.utcnow()
    })
    
    updated = await db.leave_requests.find_one({"_id": ObjectId(leave_id)})
    updated["id"] = str(updated["_id"])
    return LeaveResponse(**updated)
