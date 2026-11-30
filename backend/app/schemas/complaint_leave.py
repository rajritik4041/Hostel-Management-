from typing import Optional, List
from datetime import datetime
from pydantic import BaseModel, Field

# Complaints
class ComplaintCreate(BaseModel):
    category: str = Field(..., example="Fan")  # Electricity, Water, Fan, Furniture, Cleanliness, Internet, Room Maintenance, Other
    title: str = Field(..., example="Ceiling fan making clicking noise")
    description: str = Field(..., example="The ceiling fan in Room 101 rotates very slowly and makes loud noise.")
    photo_url: Optional[str] = None
    room_number: Optional[str] = None

class ComplaintUpdateStatus(BaseModel):
    status: str = Field(..., example="In Progress")  # Submitted, In Progress, Resolved, Rejected
    resolution_notes: Optional[str] = None
    assigned_to: Optional[str] = None

class ComplaintResponse(BaseModel):
    id: str
    student_id: str
    student_name: Optional[str] = None
    hostel_id: str
    room_number: Optional[str] = None
    category: str
    title: str
    description: str
    photo_url: Optional[str] = None
    status: str
    assigned_to: Optional[str] = None
    resolution_notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime

# Leave & Outpass
class LeaveCreate(BaseModel):
    leave_type: str = Field(..., example="Weekend Outpass")  # Weekend Outpass, Emergency Leave, Medical Leave, Vacation
    reason: str = Field(..., example="Family function")
    departure_date: datetime
    expected_return_date: datetime
    parent_contact: str = Field(..., example="+91 9876543210")
    additional_notes: Optional[str] = None

class LeaveUpdateStatus(BaseModel):
    status: str = Field(..., example="Approved")  # Approved, Rejected, Clarification Needed
    remarks: Optional[str] = None

class LeaveResponse(BaseModel):
    id: str
    student_id: str
    student_name: Optional[str] = None
    hostel_id: str
    room_number: Optional[str] = None
    leave_type: str
    reason: str
    departure_date: datetime
    expected_return_date: datetime
    parent_contact: str
    additional_notes: Optional[str] = None
    status: str
    reviewed_by: Optional[str] = None
    review_remarks: Optional[str] = None
    created_at: datetime
