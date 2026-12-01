from typing import Optional, List, Dict
from datetime import datetime
from pydantic import BaseModel, Field

class MessMeal(BaseModel):
    items: List[str] = []
    timings: str = ""

class DailyMenu(BaseModel):
    day: str = Field(..., example="Monday")  # Monday .. Sunday
    breakfast: MessMeal
    lunch: MessMeal
    evening_snacks: Optional[MessMeal] = None
    dinner: MessMeal
    special_item: Optional[str] = None

class MessMenuCreate(BaseModel):
    hostel_id: str
    week_start_date: str = Field(..., example="2026-11-30")
    menu: List[DailyMenu]

class MessMenuResponse(BaseModel):
    id: str
    hostel_id: str
    week_start_date: str
    menu: List[DailyMenu]
    updated_at: datetime
    updated_by: Optional[str] = None

class NoticeCreate(BaseModel):
    hostel_id: Optional[str] = None  # None for all hostels (Super Admin)
    title: str = Field(..., example="Hostel Inspection Schedule")
    content: str = Field(..., example="Annual room and furniture inspection will be conducted this Friday.")
    category: str = Field(default="General", example="General")  # General, Urgent, Maintenance, Mess
    is_pinned: bool = False

class NoticeResponse(BaseModel):
    id: str
    hostel_id: Optional[str] = None
    title: str
    content: str
    category: str
    is_pinned: bool
    author_name: str
    author_role: str
    created_at: datetime

class NotificationResponse(BaseModel):
    id: str
    user_id: str
    title: str
    message: str
    type: str  # attendance, fine, leave, complaint, notice, mess
    is_read: bool
    created_at: datetime
