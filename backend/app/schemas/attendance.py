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
    session_name: str = Field(default="Hostel Roll Call")
    date: Optional[str] = None
    start_time: Optional[str] = None  # HH:MM, falls back to hostel schedule if omitted
    end_time: Optional[str] = None    # HH:MM, falls back to hostel schedule if omitted
    late_time: Optional[str] = None
    qr_expiry_seconds: int = Field(default=45, ge=10, le=120)
    mode: str = Field(default="check-in")  # check-in, check-out

class AttendanceScheduleUpdate(BaseModel):
    start_time: str = Field(..., pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    end_time: str = Field(..., pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    late_time: Optional[str] = Field(default=None, pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    require_face_verification: bool = True
    allow_manual_fallback: bool = True
    is_override: bool = False
    remarks: Optional[str] = None

class AttendanceScheduleResponse(BaseModel):
    hostel_id: str
    start_time: str
    end_time: str
    late_time: Optional[str] = None
    timezone: str = "Asia/Kolkata"
    require_face_verification: bool = True
    allow_manual_fallback: bool = True
    is_override: bool = False
    updated_by: Optional[str] = None
    updated_at: Optional[datetime] = None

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
    liveness_frames: Optional[List[str]] = None
    verification_token: Optional[str] = None
    capture_source: Optional[str] = None  # Must be 'live_camera'
    captured_at: Optional[datetime] = None
    location_timestamp: Optional[datetime] = None
    face_verified: bool = True
    face_verification_score: Optional[float] = None
    manual_fallback: bool = False
    manual_verified_by: Optional[str] = None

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
