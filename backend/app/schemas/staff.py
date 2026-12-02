from typing import Optional, List
from datetime import datetime
from pydantic import BaseModel, Field

class StaffCreate(BaseModel):
    full_name: str = Field(..., min_length=2)
    email: str = Field(..., pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(..., min_length=8)
    role: str = Field(..., pattern="^(warden|assistant_warden|mess_inspector)$")
    phone_number: Optional[str] = None
    hostel_id: Optional[str] = None
    assigned_hostels: List[str] = []
    permissions: List[str] = []
    auto_approve: bool = True

class StaffUpdate(BaseModel):
    full_name: Optional[str] = None
    phone_number: Optional[str] = None
    role: Optional[str] = Field(default=None, pattern="^(warden|assistant_warden|mess_inspector)$")
    hostel_id: Optional[str] = None
    assigned_hostels: Optional[List[str]] = None
    permissions: Optional[List[str]] = None
    is_active: Optional[bool] = None

class StaffPasswordReset(BaseModel):
    new_password: str = Field(..., min_length=8)

class StaffApprovalAction(BaseModel):
    remarks: Optional[str] = None
    hostel_id: Optional[str] = None
    permissions: Optional[List[str]] = None

class StaffResponse(BaseModel):
    id: str
    staff_id: Optional[str] = None
    email: str
    full_name: str
    role: str
    phone_number: Optional[str] = None
    hostel_id: Optional[str] = None
    assigned_hostels: List[str] = []
    permissions: List[str] = []
    approval_status: str = "approved"
    is_active: bool = True
    last_login_at: Optional[datetime] = None
    created_at: Optional[datetime] = None
