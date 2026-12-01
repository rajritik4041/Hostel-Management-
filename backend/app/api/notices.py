from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from bson import ObjectId

from backend.app.core.database import get_database
from backend.app.core.security import get_current_user, require_roles
from backend.app.schemas.mess_notice import NoticeCreate, NoticeResponse, NotificationResponse

router = APIRouter(prefix="", tags=["Notices & Notifications"])

@router.get("/notices", response_model=List[NoticeResponse])
async def list_notices(
    hostel_id: Optional[str] = None,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    user_hostel = current_user.get("hostel_id")
    target_hostel = hostel_id or user_hostel
    
    # Show global notices (hostel_id == None) AND notices for user's hostel
    query = {"$or": [{"hostel_id": None}, {"hostel_id": target_hostel}]}
    cursor = db.notices.find(query).sort([("is_pinned", -1), ("created_at", -1)])
    
    results = []
    async for n in cursor:
        n["id"] = str(n["_id"])
        results.append(NoticeResponse(**n))
    return results

@router.post("/notices", response_model=NoticeResponse, status_code=status.HTTP_201_CREATED)
async def create_notice(
    payload: NoticeCreate,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden", "professor"]))
):
    db = get_database()
    doc = payload.model_dump()
    if current_user.get("role") in ("warden", "assistant_warden") and not doc.get("hostel_id"):
        doc["hostel_id"] = current_user.get("hostel_id")
    doc["author_name"] = current_user.get("full_name") or "Hostel Admin"
    doc["author_role"] = current_user.get("role") or "admin"
    doc["created_at"] = datetime.utcnow()
    
    res = await db.notices.insert_one(doc)
    doc["id"] = str(res.inserted_id)
    return NoticeResponse(**doc)

@router.get("/notifications", response_model=List[NotificationResponse])
async def get_my_notifications(current_user: dict = Depends(get_current_user)):
    db = get_database()
    cursor = db.notifications.find({"user_id": str(current_user["id"])}).sort("created_at", -1).limit(50)
    results = []
    async for notif in cursor:
        notif["id"] = str(notif["_id"])
        results.append(NotificationResponse(**notif))
    return results

@router.put("/notifications/{notification_id}/read")
async def mark_notification_read(notification_id: str, current_user: dict = Depends(get_current_user)):
    db = get_database()
    await db.notifications.update_one(
        {"_id": ObjectId(notification_id), "user_id": str(current_user["id"])},
        {"$set": {"is_read": True}}
    )
    return {"success": True}

@router.put("/notifications/read-all")
async def mark_all_notifications_read(current_user: dict = Depends(get_current_user)):
    db = get_database()
    await db.notifications.update_many(
        {"user_id": str(current_user["id"]), "is_read": False},
        {"$set": {"is_read": True}}
    )
    return {"success": True}
