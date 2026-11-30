from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from bson import ObjectId

from backend.app.core.database import get_database
from backend.app.core.security import get_current_user, require_roles
from backend.app.schemas.complaint_leave import ComplaintCreate, ComplaintUpdateStatus, ComplaintResponse

router = APIRouter(prefix="/complaints", tags=["Complaints"])

@router.post("", response_model=ComplaintResponse, status_code=status.HTTP_201_CREATED)
async def create_complaint(
    payload: ComplaintCreate,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    hostel_id = current_user.get("hostel_id") or "hostel-bh1"
    room_number = payload.room_number or current_user.get("room_number")
    
    doc = payload.model_dump()
    doc["student_id"] = str(current_user["id"])
    doc["student_name"] = current_user.get("full_name")
    doc["hostel_id"] = hostel_id
    doc["room_number"] = room_number
    doc["status"] = "Submitted"
    doc["assigned_to"] = None
    doc["resolution_notes"] = None
    doc["created_at"] = datetime.utcnow()
    doc["updated_at"] = datetime.utcnow()
    
    res = await db.complaints.insert_one(doc)
    doc["id"] = str(res.inserted_id)
    return ComplaintResponse(**doc)

@router.get("", response_model=List[ComplaintResponse])
async def list_complaints(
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
        
    cursor = db.complaints.find(query).sort("created_at", -1)
    results = []
    async for c in cursor:
        c["id"] = str(c["_id"])
        results.append(ComplaintResponse(**c))
    return results

@router.get("/{complaint_id}", response_model=ComplaintResponse)
async def get_complaint(complaint_id: str, current_user: dict = Depends(get_current_user)):
    db = get_database()
    doc = await db.complaints.find_one({"_id": ObjectId(complaint_id)})
    if not doc:
        raise HTTPException(status_code=404, detail="Complaint not found")
        
    doc["id"] = str(doc["_id"])
    return ComplaintResponse(**doc)

@router.put("/{complaint_id}/status", response_model=ComplaintResponse)
async def update_complaint_status(
    complaint_id: str,
    payload: ComplaintUpdateStatus,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    complaint = await db.complaints.find_one({"_id": ObjectId(complaint_id)})
    if not complaint:
        raise HTTPException(status_code=404, detail="Complaint not found")
        
    updates = {
        "status": payload.status,
        "updated_at": datetime.utcnow()
    }
    if payload.resolution_notes:
        updates["resolution_notes"] = payload.resolution_notes
    if payload.assigned_to:
        updates["assigned_to"] = payload.assigned_to
        
    await db.complaints.update_one({"_id": ObjectId(complaint_id)}, {"$set": updates})
    
    # Notify student
    await db.notifications.insert_one({
        "user_id": complaint["student_id"],
        "title": "Complaint Status Update",
        "message": f"Your complaint regarding '{complaint['title']}' is now marked as {payload.status}.",
        "type": "complaint",
        "is_read": False,
        "created_at": datetime.utcnow()
    })
    
    updated = await db.complaints.find_one({"_id": ObjectId(complaint_id)})
    updated["id"] = str(updated["_id"])
    return ComplaintResponse(**updated)
