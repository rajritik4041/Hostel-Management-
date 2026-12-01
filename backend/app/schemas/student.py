from typing import Optional, List
from datetime import datetime
from pydantic import BaseModel, Field

class FaceReferenceItem(BaseModel):
    type: str = Field(..., example="front")  # front, left, right, up, down, natural
    secureUrl: str
    publicId: Optional[str] = None

class StudentCreate(BaseModel):
    full_name: str = Field(..., min_length=2)
    registration_number: str = Field(..., min_length=2)
    email: str = Field(..., pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(default="Student@123", min_length=8)
    phone_number: Optional[str] = None
    course: Optional[str] = None
    department: Optional[str] = None
    academic_year: Optional[str] = None
    hostel_id: str
    floor_number: Optional[int] = None
    room_number: Optional[str] = None
    bed_number: Optional[str] = None
    guardian_name: Optional[str] = None
    guardian_contact: Optional[str] = None
    emergency_contact: Optional[str] = None
    admission_date: Optional[str] = None
    biometric_consent: bool = False
    face_reference_photos: List[str] = [] # Up to 6 reference photos
    face_references: List[FaceReferenceItem] = [] # Structured 6-angle Cloudinary references

class StudentUpdate(BaseModel):
    full_name: Optional[str] = None
    phone_number: Optional[str] = None
    course: Optional[str] = None
    department: Optional[str] = None
    academic_year: Optional[str] = None
    guardian_name: Optional[str] = None
    guardian_contact: Optional[str] = None
    emergency_contact: Optional[str] = None
    is_active: Optional[bool] = None

class StudentPhotosUpdate(BaseModel):
    biometric_consent: bool = True
    photos: List[str] = Field(..., min_length=6, max_length=6)

class StudentTransferRequest(BaseModel):
    target_hostel_id: str
    target_room_id: str
    target_bed_number: Optional[str] = None
    remarks: Optional[str] = None

class StudentPasswordReset(BaseModel):
    new_password: str = Field(..., min_length=8)

class StudentResponse(BaseModel):
    id: str
    student_id: Optional[str] = None
    registration_number: Optional[str] = None
    full_name: str
    email: str
    phone_number: Optional[str] = None
    course: Optional[str] = None
    department: Optional[str] = None
    academic_year: Optional[str] = None
    hostel_id: Optional[str] = None
    floor_number: Optional[int] = None
    room_number: Optional[str] = None
    bed_number: Optional[str] = None
    guardian_name: Optional[str] = None
    guardian_contact: Optional[str] = None
    emergency_contact: Optional[str] = None
    admission_date: Optional[str] = None
    profile_photo_url: Optional[str] = None
    face_reference_photos_count: int = 0
    biometric_consent: bool = False
    is_active: bool = True
    created_at: Optional[datetime] = None
