from typing import Optional, List, Dict, Any
from datetime import datetime
from pydantic import BaseModel, Field

class GeofencePoint(BaseModel):
    point_number: int = Field(..., ge=1, le=4)
    latitude: float
    longitude: float

class HostelBoundaryCreate(BaseModel):
    hostel_id: str
    points: List[GeofencePoint]  # Exactly 4 points

class HostelBoundaryResponse(BaseModel):
    hostel_id: str
    is_active: bool = True
    points: List[GeofencePoint]
    geofence_geojson: Dict[str, Any]
    last_updated: datetime
    updated_by: Optional[str] = None

class AttendanceSessionCreate(BaseModel):
    hostel_id: str
    session_name: str = Field(..., example="Evening Roll Call")
    date: str = Field(..., example="2026-11-30")
    start_time: str = Field(..., example="21:00")
    end_time: str = Field(..., example="22:00")
    late_time: Optional[str] = Field(default="21:30")
    qr_expiry_seconds: int = Field(default=45, ge=10, le=120)
    mode: str = Field(default="check-in")  # check-in, check-out

class AttendanceSessionResponse(BaseModel):
    id: str
    hostel_id: str
    session_name: str
    date: str
    start_time: str
    end_time: str
    late_time: Optional[str] = None
    is_active: bool = True
    mode: str
    total_present: int = 0
    total_absent: int = 0
    total_late: int = 0
    created_at: datetime

class QRGenerateRequest(BaseModel):
    session_id: str
    hostel_id: str

class QRTokenResponse(BaseModel):
    token: str
    session_id: str
    hostel_id: str
    expires_at: datetime
    expires_in_seconds: int

class VerifyLocationRequest(BaseModel):
    hostel_id: str
    latitude: float
    longitude: float
    accuracy: float
    timestamp: Optional[datetime] = None

class VerifyLocationResponse(BaseModel):
    is_inside: bool
    status: str  # inside_boundary, outside_boundary, accuracy_insufficient, stale_location, boundary_not_configured
    distance_to_boundary_meters: Optional[float] = None
    accuracy_ok: bool
    message: str

class MarkAttendanceRequest(BaseModel):
    session_id: str
    hostel_id: str
    latitude: float
    longitude: float
    accuracy: float
    qr_token: Optional[str] = None  # Optional / legacy, no longer mandatory
    face_image: Optional[str] = None  # Base64 or URL of live selfie capture
    location_timestamp: Optional[datetime] = None
    face_verified: bool = True
    face_verification_score: Optional[float] = 0.95

class AttendanceRecordResponse(BaseModel):
    id: str
    student_id: str
    student_name: Optional[str] = None
    registration_number: Optional[str] = None
    hostel_id: str
    session_id: str
    attendance_date: str
    status: str  # present, late, absent, pending_verification, rejected, excused, manually_corrected
    marked_at: datetime
    location_verified: bool
    qr_verified: bool
    identity_method: str
    verification_flags: List[str] = []

class ManualCorrectionRequest(BaseModel):
    record_id: str
    new_status: str  # present, excused, rejected, late
    remarks: str
