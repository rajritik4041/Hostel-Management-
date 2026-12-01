from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from bson import ObjectId

from backend.app.core.database import get_database
from backend.app.core.security import get_current_user, require_roles, verify_hostel_access
from backend.app.schemas.mess_notice import MessMenuCreate, MessMenuResponse

router = APIRouter(prefix="/mess", tags=["Mess Management"])

class FeedbackCreate(BaseModel):
    meal_type: str = Field(..., example="Lunch")
    rating: int = Field(..., ge=1, le=5)
    comments: Optional[str] = None

@router.get("/{hostel_id}", response_model=MessMenuResponse)
async def get_mess_menu(hostel_id: str, current_user: dict = Depends(get_current_user)):
    db = get_database()
    menu_doc = await db.mess_menus.find_one({"hostel_id": hostel_id})
    if not menu_doc:
        # Return standard weekly template
        return MessMenuResponse(
            id="default",
            hostel_id=hostel_id,
            week_start_date=datetime.utcnow().strftime("%Y-%m-%d"),
            menu=[
                {
                    "day": d,
                    "breakfast": {"items": ["Idli & Sambar", "Tea / Coffee", "Boiled Egg / Banana"], "timings": "07:30 - 09:30"},
                    "lunch": {"items": ["Steamed Rice", "Dal Tadka", "Seasonal Vegetable", "Curd", "Roti"], "timings": "12:30 - 14:30"},
                    "evening_snacks": {"items": ["Samosa", "Tea / Coffee"], "timings": "16:30 - 17:30"},
                    "dinner": {"items": ["Paneer Butter Masala", "Jeera Rice", "Chapati", "Gulab Jamun"], "timings": "19:30 - 21:30"},
                    "special_item": "Sunday Special Biryani" if d == "Sunday" else None
                }
                for d in ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
            ],
            updated_at=datetime.utcnow(),
            updated_by="Mess Committee"
        )
        
    menu_doc["id"] = str(menu_doc["_id"])
    return MessMenuResponse(**menu_doc)

@router.post("", response_model=MessMenuResponse)
async def update_mess_menu(
    payload: MessMenuCreate,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    if current_user.get("role") == "assistant_warden":
        perms = current_user.get("permissions", [])
        if "manage_mess" not in perms and "*" not in perms:
            raise HTTPException(status_code=403, detail="Assistant Warden does not have 'manage_mess' permission.")
    verify_hostel_access(current_user, payload.hostel_id)
    db = get_database()
    doc = payload.model_dump()
    doc["updated_at"] = datetime.utcnow()
    doc["updated_by"] = current_user.get("full_name") or "Hostel Warden"
    
    await db.mess_menus.update_one(
        {"hostel_id": payload.hostel_id},
        {"$set": doc},
        upsert=True
    )
    
    saved = await db.mess_menus.find_one({"hostel_id": payload.hostel_id})
    saved["id"] = str(saved["_id"])
    return MessMenuResponse(**saved)

@router.post("/{hostel_id}/feedback")
async def submit_mess_feedback(
    hostel_id: str,
    payload: FeedbackCreate,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    await db.mess_feedback.insert_one({
        "hostel_id": hostel_id,
        "student_id": str(current_user["id"]),
        "student_name": current_user.get("full_name"),
        "meal_type": payload.meal_type,
        "rating": payload.rating,
        "comments": payload.comments,
        "submitted_at": datetime.utcnow()
    })
    return {"success": True, "message": "Feedback submitted successfully"}
