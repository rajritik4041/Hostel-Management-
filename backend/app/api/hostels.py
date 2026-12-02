from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from bson import ObjectId
from backend.app.core.database import get_database
from backend.app.core.security import get_current_user, require_roles
from backend.app.schemas.hostel import HostelCreate, HostelUpdate, HostelResponse

router = APIRouter(prefix="/hostels", tags=["Hostels"])

@router.get("", response_model=List[HostelResponse])
async def list_hostels(current_user: dict = Depends(get_current_user)):
    db = get_database()
    query = {}
    
    # If warden, filter to their assigned hostel unless super admin
    if current_user.get("role") == "warden" and current_user.get("hostel_id"):
        query = {"hostel_id": current_user.get("hostel_id")}
    
    cursor = db.hostels.find(query)
    hostels = []
    async for doc in cursor:
        doc["id"] = str(doc["_id"])
        
        # Check if geofence is configured
        geofence = await db.hostel_geofences.find_one({"hostel_id": doc["hostel_id"], "is_active": True})
        doc["has_geofence"] = bool(geofence)
        
        hostels.append(HostelResponse(**doc))
    return hostels

@router.get("/{hostel_id}", response_model=HostelResponse)
async def get_hostel(hostel_id: str, current_user: dict = Depends(get_current_user)):
    db = get_database()
    doc = await db.hostels.find_one({"hostel_id": hostel_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Hostel not found")
    
    doc["id"] = str(doc["_id"])
    geofence = await db.hostel_geofences.find_one({"hostel_id": doc["hostel_id"], "is_active": True})
    doc["has_geofence"] = bool(geofence)
    return HostelResponse(**doc)

@router.post("", response_model=HostelResponse, status_code=status.HTTP_201_CREATED)
async def create_hostel(payload: HostelCreate, current_user: dict = Depends(require_roles(["super_admin"]))):
    db = get_database()
    existing = await db.hostels.find_one({"$or": [{"hostel_id": payload.hostel_id}, {"code": payload.code}]})
    if existing:
        raise HTTPException(status_code=400, detail="Hostel ID or code already exists")
    
    doc = payload.model_dump()
    doc["occupied_beds"] = 0
    doc["available_beds"] = payload.total_capacity
    doc["status"] = "active"
    doc["created_at"] = datetime.utcnow()
    doc["updated_at"] = datetime.utcnow()
    
    res = await db.hostels.insert_one(doc)
    doc["id"] = str(res.inserted_id)
    doc["has_geofence"] = False
    return HostelResponse(**doc)

@router.put("/{hostel_id}", response_model=HostelResponse)
async def update_hostel(hostel_id: str, payload: HostelUpdate, current_user: dict = Depends(require_roles(["super_admin", "warden"]))):
    db = get_database()
    
    # If warden, verify assigned to this hostel
    if current_user.get("role") == "warden" and current_user.get("hostel_id") != hostel_id:
        raise HTTPException(status_code=403, detail="Wardens can only update their own hostel")
        
    doc = await db.hostels.find_one({"hostel_id": hostel_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Hostel not found")
        
    update_data = {k: v for k, v in payload.model_dump().items() if v is not None}
    if "code" in update_data and update_data["code"] != doc.get("code"):
        dup = await db.hostels.find_one({"code": update_data["code"], "hostel_id": {"$ne": hostel_id}})
        if dup:
            raise HTTPException(status_code=400, detail="Hostel code already exists")
    if "total_capacity" in update_data:
        occupied = doc.get("occupied_beds", 0)
        update_data["available_beds"] = max(0, update_data["total_capacity"] - occupied)
    update_data["updated_at"] = datetime.utcnow()
    
    await db.hostels.update_one({"hostel_id": hostel_id}, {"$set": update_data})
    updated_doc = await db.hostels.find_one({"hostel_id": hostel_id})
    updated_doc["id"] = str(updated_doc["_id"])
    
    geofence = await db.hostel_geofences.find_one({"hostel_id": hostel_id, "is_active": True})
    updated_doc["has_geofence"] = bool(geofence)
    return HostelResponse(**updated_doc)

@router.post("/{hostel_id}/assign-assistants")
async def assign_assistants(
    hostel_id: str, 
    assistant_ids: List[str], 
    current_user: dict = Depends(require_roles(["super_admin", "warden"]))
):
    db = get_database()
    if current_user.get("role") == "warden" and current_user.get("hostel_id") != hostel_id:
        raise HTTPException(status_code=403, detail="Unauthorized for this hostel")
        
    await db.hostels.update_one(
        {"hostel_id": hostel_id},
        {"$set": {"assistant_warden_ids": assistant_ids, "updated_at": datetime.utcnow()}}
    )
    return {"success": True, "message": f"Assigned {len(assistant_ids)} assistant wardens to {hostel_id}"}

@router.get("/{hostel_id}/stats")
async def get_hostel_stats(hostel_id: str, current_user: dict = Depends(get_current_user)):
    db = get_database()
    hostel = await db.hostels.find_one({"hostel_id": hostel_id})
    if not hostel:
        raise HTTPException(status_code=404, detail="Hostel not found")
        
    total_rooms = await db.rooms.count_documents({"hostel_id": hostel_id})
    total_students = await db.users.count_documents({"hostel_id": hostel_id, "role": "student"})
    pending_complaints = await db.complaints.count_documents({"hostel_id": hostel_id, "status": {"$in": ["Submitted", "In Progress"]}})
    pending_leave = await db.leave_requests.count_documents({"hostel_id": hostel_id, "status": "Submitted"})
    
    return {
        "hostel_id": hostel_id,
        "name": hostel.get("name"),
        "total_rooms": total_rooms,
        "total_capacity": hostel.get("total_capacity", 0),
        "occupied_beds": hostel.get("occupied_beds", total_students),
        "available_beds": max(0, hostel.get("total_capacity", 0) - total_students),
        "total_students": total_students,
        "pending_complaints": pending_complaints,
        "pending_leave_requests": pending_leave
    }
