import io
import secrets
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException, status, Query, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from backend.app.core.config import settings
from backend.app.core.database import get_database
from backend.app.core.security import get_current_user, require_roles, verify_hostel_access
from backend.app.utils.geo import point_in_polygon, validate_four_point_polygon, haversine_distance
from backend.app.utils.academic_catalog import build_student_academic_query
from backend.app.schemas.attendance import (
    HostelBoundaryCreate, HostelBoundaryResponse,
    AttendanceSessionCreate, AttendanceSessionResponse,
    AttendanceScheduleUpdate, AttendanceScheduleResponse,
    QRGenerateRequest, QRTokenResponse,
    VerifyLocationRequest, VerifyLocationResponse,
    MarkAttendanceRequest, AttendanceRecordResponse,
    ManualCorrectionRequest, GeofencePoint
)

router = APIRouter(prefix="/attendance", tags=["Smart Attendance & Geofencing"])

IST_TZ = timezone(timedelta(hours=5, minutes=30))

def get_ist_now() -> datetime:
    return datetime.now(IST_TZ)

def is_time_in_window(current_hhmm: str, start_hhmm: str, end_hhmm: str) -> bool:
    """Handle both same-day windows (e.g. 20:00-22:30) and overnight/midnight windows (e.g. 22:00-02:00)."""
    if start_hhmm <= end_hhmm:
        return start_hhmm <= current_hhmm <= end_hhmm
    # Overnight wrap-around
    return current_hhmm >= start_hhmm or current_hhmm <= end_hhmm

def is_time_late(current_hhmm: str, start_hhmm: str, late_hhmm: Optional[str]) -> bool:
    if not late_hhmm:
        return False
    if start_hhmm <= late_hhmm:
        # Same-day cutoff
        if current_hhmm < start_hhmm:
            # Past midnight in an overnight session
            return True
        return current_hhmm > late_hhmm
    # Late cutoff is after midnight (e.g. start=22:00, late=00:30)
    if current_hhmm >= start_hhmm:
        return False
    return current_hhmm > late_hhmm

# ==========================================
# 10.1 WARDEN HOSTEL BOUNDARY SETUP
# ==========================================

@router.post("/boundaries", response_model=HostelBoundaryResponse)
@router.put("/boundaries/{hostel_id}", response_model=HostelBoundaryResponse)
async def set_hostel_boundary(
    payload: HostelBoundaryCreate,
    current_user: dict = Depends(require_roles(["super_admin", "warden"]))
):
    db = get_database()
    hostel_id = payload.hostel_id
    
    if current_user.get("role") == "warden" and current_user.get("hostel_id") != hostel_id:
        raise HTTPException(status_code=403, detail="Wardens can only configure boundaries for their assigned hostel")
        
    if len(payload.points) != 4:
        raise HTTPException(status_code=400, detail="Exactly 4 boundary points are required")
        
    # GeoJSON format: coordinates are [longitude, latitude]
    raw_coords = [[p.longitude, p.latitude] for p in payload.points]
    # Close polygon by appending first point at end
    closed_coords = raw_coords + [raw_coords[0]]
    
    # Geometry validation (no self-intersection, 4 distinct points, non-zero area)
    is_valid, validation_msg = validate_four_point_polygon(raw_coords)
    if not is_valid:
        raise HTTPException(status_code=400, detail=f"Invalid Boundary: {validation_msg}")
        
    geofence_doc = {
        "hostel_id": hostel_id,
        "is_active": True,
        "points": [p.model_dump() for p in payload.points],
        "geofence": {
            "type": "Polygon",
            "coordinates": [closed_coords]
        },
        "last_updated": datetime.utcnow(),
        "updated_by": current_user.get("full_name") or "Administrator"
    }
    
    # Upsert geofence
    await db.hostel_geofences.update_one(
        {"hostel_id": hostel_id},
        {"$set": geofence_doc},
        upsert=True
    )
    
    # Record history
    await db.boundary_history.insert_one({
        "hostel_id": hostel_id,
        "points": [p.model_dump() for p in payload.points],
        "updated_by": current_user.get("full_name"),
        "timestamp": datetime.utcnow()
    })
    
    return HostelBoundaryResponse(
        hostel_id=hostel_id,
        is_active=True,
        points=payload.points,
        geofence_geojson=geofence_doc["geofence"],
        last_updated=geofence_doc["last_updated"],
        updated_by=geofence_doc["updated_by"]
    )

@router.get("/boundaries/{hostel_id}", response_model=HostelBoundaryResponse)
async def get_hostel_boundary(hostel_id: str, current_user: dict = Depends(get_current_user)):
    db = get_database()
    doc = await db.hostel_geofences.find_one({"hostel_id": hostel_id})
    if not doc:
        raise HTTPException(status_code=404, detail="Boundary not configured for this hostel")
        
    points = [GeofencePoint(**p) for p in doc.get("points", [])]
    return HostelBoundaryResponse(
        hostel_id=hostel_id,
        is_active=doc.get("is_active", True),
        points=points,
        geofence_geojson=doc.get("geofence", {}),
        last_updated=doc.get("last_updated", datetime.utcnow()),
        updated_by=doc.get("updated_by")
    )

@router.get("/boundaries/{hostel_id}/validate")
async def validate_boundary(hostel_id: str, current_user: dict = Depends(get_current_user)):
    db = get_database()
    doc = await db.hostel_geofences.find_one({"hostel_id": hostel_id})
    if not doc:
        return {"configured": False, "valid": False, "message": "No geofence configured"}
    coords = doc.get("geofence", {}).get("coordinates", [[]])[0]
    is_valid, msg = validate_four_point_polygon(coords[:-1] if len(coords) > 4 else coords)
    return {"configured": True, "valid": is_valid, "message": msg}

# ==========================================
# 10.2 STUDENT LIVE LOCATION VERIFICATION
# ==========================================

@router.post("/verify-location", response_model=VerifyLocationResponse)
async def verify_student_location(
    payload: VerifyLocationRequest,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    
    # 1. Fetch hostel boundary
    geofence_doc = await db.hostel_geofences.find_one({"hostel_id": payload.hostel_id, "is_active": True})
    if not geofence_doc:
        return VerifyLocationResponse(
            is_inside=False,
            status="boundary_not_configured",
            accuracy_ok=False,
            message="Hostel boundary has not been configured by the warden yet."
        )
        
    # 2. Check GPS accuracy
    if payload.accuracy > settings.GEOFENCE_MAX_ACCURACY_METERS:
        return VerifyLocationResponse(
            is_inside=False,
            status="accuracy_insufficient",
            accuracy_ok=False,
            message=f"GPS accuracy insufficient ({payload.accuracy:.1f}m). Required accuracy is within {settings.GEOFENCE_MAX_ACCURACY_METERS}m. Please step outdoors or enable high-accuracy GPS."
        )

    # 3. Check location freshness
    if payload.timestamp:
        age_seconds = (datetime.utcnow() - payload.timestamp.replace(tzinfo=None)).total_seconds()
        if age_seconds > settings.GEOFENCE_LOCATION_MAX_AGE_SECONDS:
            return VerifyLocationResponse(
                is_inside=False,
                status="stale_location",
                accuracy_ok=True,
                message="GPS location sample is stale. Please fetch a fresh location."
            )

    # 4. Strict 4-Point Polygon Verification (no circular radius override)
    polygon_coords = geofence_doc["geofence"]["coordinates"][0]
    # student point: (longitude, latitude)
    point = (payload.longitude, payload.latitude)
    
    # Calculate distance to polygon center for diagnostic display
    unique_pts = polygon_coords[:-1] if len(polygon_coords) > 1 and polygon_coords[0] == polygon_coords[-1] else polygon_coords
    center_lon = sum(p[0] for p in unique_pts) / len(unique_pts)
    center_lat = sum(p[1] for p in unique_pts) / len(unique_pts)
    distance = haversine_distance(payload.latitude, payload.longitude, center_lat, center_lon)

    inside = point_in_polygon(point, polygon_coords)
    
    if inside:
        return VerifyLocationResponse(
            is_inside=True,
            status="inside_boundary",
            distance_to_boundary_meters=0.0,
            accuracy_ok=True,
            message="Location verified: You are inside the hostel perimeter."
        )
    else:
        return VerifyLocationResponse(
            is_inside=False,
            status="outside_boundary",
            distance_to_boundary_meters=distance,
            accuracy_ok=True,
            message=f"You are outside the 4-point hostel boundary (approx {distance:.0f}m from hostel center). Attendance must be marked within hostel premises."
        )

# ==========================================
# 10.3 FLEXIBLE ATTENDANCE SCHEDULES & SESSIONS
# ==========================================

@router.get("/schedules/{hostel_id}", response_model=AttendanceScheduleResponse)
async def get_hostel_schedule(
    hostel_id: str,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    sched = await db.attendance_schedules.find_one({"hostel_id": hostel_id})
    if not sched:
        return AttendanceScheduleResponse(
            hostel_id=hostel_id,
            start_time="20:00",
            end_time="22:30",
            late_time="21:30",
            timezone="Asia/Kolkata",
            require_face_verification=True,
            allow_manual_fallback=True,
            is_override=False,
            updated_by="System Default"
        )
    return AttendanceScheduleResponse(
        hostel_id=hostel_id,
        start_time=sched.get("start_time", "20:00"),
        end_time=sched.get("end_time", "22:30"),
        late_time=sched.get("late_time"),
        timezone="Asia/Kolkata",
        require_face_verification=sched.get("require_face_verification", True),
        allow_manual_fallback=sched.get("allow_manual_fallback", True),
        is_override=sched.get("is_override", False),
        updated_by=sched.get("updated_by"),
        updated_at=sched.get("updated_at")
    )

@router.put("/schedules/{hostel_id}", response_model=AttendanceScheduleResponse)
async def update_hostel_schedule(
    hostel_id: str,
    payload: AttendanceScheduleUpdate,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    role = current_user.get("role")
    if role in ("warden", "assistant_warden"):
        verify_hostel_access(current_user, hostel_id)
    if role == "assistant_warden":
        perms = current_user.get("permissions", [])
        if "manage_attendance" not in perms and "set_attendance_schedule" not in perms and "*" not in perms:
            raise HTTPException(status_code=403, detail="Assistant Warden lacks permission to modify attendance schedule.")

    prev = await db.attendance_schedules.find_one({"hostel_id": hostel_id})
    sched_doc = {
        "hostel_id": hostel_id,
        "start_time": payload.start_time,
        "end_time": payload.end_time,
        "late_time": payload.late_time,
        "timezone": "Asia/Kolkata",
        "require_face_verification": payload.require_face_verification,
        "allow_manual_fallback": payload.allow_manual_fallback,
        "is_override": payload.is_override if role == "super_admin" else False,
        "updated_by": current_user.get("full_name"),
        "updated_by_role": role,
        "updated_at": datetime.utcnow()
    }
    await db.attendance_schedules.update_one({"hostel_id": hostel_id}, {"$set": sched_doc}, upsert=True)

    # Sync any currently active session for this hostel to reflect updated schedule
    await db.attendance_sessions.update_many(
        {"hostel_id": hostel_id, "is_active": True},
        {"$set": {
            "start_time": payload.start_time,
            "end_time": payload.end_time,
            "late_time": payload.late_time,
            "updated_at": datetime.utcnow()
        }}
    )

    # Audit log for schedule change
    await db.audit_logs.insert_one({
        "action": "attendance_schedule_updated",
        "target_type": "attendance_schedule",
        "target_id": hostel_id,
        "actor_id": str(current_user.get("id")),
        "actor_name": current_user.get("full_name"),
        "actor_role": role,
        "details": {
            "previous": {"start_time": prev.get("start_time"), "end_time": prev.get("end_time")} if prev else None,
            "new": {"start_time": payload.start_time, "end_time": payload.end_time, "late_time": payload.late_time},
            "remarks": payload.remarks
        },
        "timestamp": datetime.utcnow()
    })

    return AttendanceScheduleResponse(**sched_doc)

@router.post("/sessions", response_model=AttendanceSessionResponse, status_code=status.HTTP_201_CREATED)
async def create_attendance_session(
    payload: AttendanceSessionCreate,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    hostel_id = payload.hostel_id
    role = current_user.get("role")
    if role in ("warden", "assistant_warden"):
        verify_hostel_access(current_user, hostel_id)
    if role == "assistant_warden":
        perms = current_user.get("permissions", [])
        if "manage_attendance" not in perms and "mark_attendance" not in perms and "*" not in perms:
            raise HTTPException(status_code=403, detail="Assistant Warden lacks permission to start attendance sessions.")

    # Resolve schedule defaults if custom times were not explicitly entered
    sched = await db.attendance_schedules.find_one({"hostel_id": hostel_id})
    ist_now = get_ist_now()

    start_time = payload.start_time or (sched.get("start_time") if sched else "20:00")
    end_time = payload.end_time or (sched.get("end_time") if sched else "22:30")
    late_time = payload.late_time if payload.late_time is not None else (sched.get("late_time") if sched else None)
    session_date = payload.date or ist_now.strftime("%Y-%m-%d")

    doc = {
        "hostel_id": hostel_id,
        "session_name": payload.session_name,
        "date": session_date,
        "start_time": start_time,
        "end_time": end_time,
        "late_time": late_time,
        "qr_expiry_seconds": payload.qr_expiry_seconds,
        "mode": payload.mode,
        "is_active": True,
        "total_present": 0,
        "total_absent": 0,
        "total_late": 0,
        "created_at": datetime.utcnow(),
        "created_by": current_user.get("full_name")
    }

    res = await db.attendance_sessions.insert_one(doc)
    doc["id"] = str(res.inserted_id)

    await db.audit_logs.insert_one({
        "action": "attendance_session_created",
        "target_type": "attendance_session",
        "target_id": doc["id"],
        "actor_id": str(current_user.get("id")),
        "actor_name": current_user.get("full_name"),
        "details": {"hostel_id": hostel_id, "start_time": start_time, "end_time": end_time, "date": session_date},
        "timestamp": datetime.utcnow()
    })
    return AttendanceSessionResponse(**doc)

@router.get("/sessions", response_model=List[AttendanceSessionResponse])
async def list_attendance_sessions(
    hostel_id: Optional[str] = None,
    date: Optional[str] = None,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    query = {}
    if current_user.get("role") == "warden" and current_user.get("hostel_id"):
        query["hostel_id"] = current_user.get("hostel_id")
    elif hostel_id:
        query["hostel_id"] = hostel_id
        
    if date:
        query["date"] = date
        
    cursor = db.attendance_sessions.find(query).sort("created_at", -1)
    results = []
    async for s in cursor:
        s["id"] = str(s["_id"])
        results.append(AttendanceSessionResponse(**s))
    return results

@router.get("/sessions/active")
async def get_active_session(
    hostel_id: Optional[str] = None,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    hid = hostel_id or current_user.get("hostel_id")
    if not hid:
        raise HTTPException(status_code=400, detail="Hostel ID is required")
        
    session = await db.attendance_sessions.find_one({
        "hostel_id": hid,
        "is_active": True
    }, sort=[("created_at", -1)])
    
    if not session:
        return {"has_active_session": False, "session": None, "message": "No active roll call session currently."}
        
    # Calculate IST time (Asia/Kolkata) with midnight wrap-around support
    ist_now = get_ist_now()
    current_time_str = ist_now.strftime("%H:%M")
    start_time = session.get("start_time", "00:00")
    end_time = session.get("end_time", "23:59")
    
    is_window_open = is_time_in_window(current_time_str, start_time, end_time)
    
    session_data = dict(session)
    session_data["id"] = str(session_data["_id"])
    del session_data["_id"]
    
    return {
        "has_active_session": True,
        "is_window_open": is_window_open,
        "current_time": current_time_str,
        "start_time": start_time,
        "end_time": end_time,
        "session": session_data
    }

def _get_business_attendance_date(session: dict, ist_now: datetime) -> str:
    """Compute Asia/Kolkata business date, keeping overnight sessions (e.g. 22:00-02:00) on the start date."""
    start_time = session.get("start_time", "00:00")
    end_time = session.get("end_time", "23:59")
    cur_hm = ist_now.strftime("%H:%M")
    if start_time > end_time and cur_hm <= end_time:
        return (ist_now - timedelta(days=1)).strftime("%Y-%m-%d")
    return ist_now.strftime("%Y-%m-%d")


async def finalize_absent_for_session(db, session: dict) -> dict:
    """Idempotently mark absent (or excused if on approved leave) for students who did not check in."""
    session_id = str(session["_id"])
    hostel_id = session.get("hostel_id")
    att_date = session.get("date") or get_ist_now().strftime("%Y-%m-%d")

    existing_ids = set()
    async for rec in db.attendance_records.find({"session_id": session_id, "attendance_date": att_date}):
        existing_ids.add(str(rec.get("student_id")))

    marked_absent = 0
    marked_excused = 0
    async for stu in db.users.find({"role": "student", "hostel_id": hostel_id, "is_deleted": {"$ne": True}, "is_active": {"$ne": False}}):
        sid = str(stu["_id"])
        if sid in existing_ids:
            continue  # Never overwrite PRESENT, LATE, or EXCUSED

        # Check approved leave
        leave_doc = await db.leave_requests.find_one({
            "student_id": sid,
            "status": "Approved",
        })
        rec_status = "excused" if leave_doc else "absent"
        doc = {
            "student_id": sid,
            "student_name": stu.get("full_name"),
            "registration_number": stu.get("registration_number"),
            "hostel_id": hostel_id,
            "session_id": session_id,
            "attendance_date": att_date,
            "timezone": "Asia/Kolkata",
            "status": rec_status,
            "marked_at": datetime.utcnow(),
            "marked_at_ist": get_ist_now().strftime("%Y-%m-%d %H:%M:%S"),
            "marked_by": "System Auto-Finalize",
            "location": {"verified_inside_geofence": False},
            "qr_verified": False,
            "identity_verification": {"status": "not_applicable", "method": "session_close_finalize", "score": 0.0},
            "verification_flags": ["auto_finalized_on_session_close"],
        }
        try:
            await db.attendance_records.update_one(
                {"student_id": sid, "hostel_id": hostel_id, "session_id": session_id, "attendance_date": att_date},
                {"$setOnInsert": doc},
                upsert=True,
            )
            if rec_status == "excused":
                marked_excused += 1
            else:
                marked_absent += 1
        except DuplicateKeyError:
            pass

    if marked_absent > 0:
        await db.attendance_sessions.update_one(
            {"_id": ObjectId(session_id)},
            {"$inc": {"total_absent": marked_absent}},
        )
    return {"marked_absent": marked_absent, "marked_excused": marked_excused}


@router.post("/sessions/{session_id}/close")
async def close_attendance_session(
    session_id: str,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    session = await db.attendance_sessions.find_one({"_id": ObjectId(session_id)})
    if not session:
        raise HTTPException(status_code=404, detail="Attendance session not found")

    await db.attendance_sessions.update_one(
        {"_id": ObjectId(session_id)},
        {"$set": {"is_active": False, "closed_at": datetime.utcnow()}}
    )
    # Invalidate all QR tokens for this session
    await db.attendance_qr_tokens.delete_many({"session_id": session_id})
    finalize_res = await finalize_absent_for_session(db, session)
    return {
        "success": True,
        "message": "Attendance session closed and absent/excused statuses finalized.",
        **finalize_res,
    }

@router.post("/qr/generate", response_model=QRTokenResponse)
async def generate_attendance_qr(
    payload: QRGenerateRequest,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    session = await db.attendance_sessions.find_one({"_id": ObjectId(payload.session_id)})
    if not session or not session.get("is_active"):
        raise HTTPException(status_code=400, detail="Active attendance session not found")
        
    # Generate cryptographic token
    raw_token = secrets.token_urlsafe(32)
    expiry_sec = session.get("qr_expiry_seconds", settings.ATTENDANCE_QR_EXPIRY_SECONDS)
    expires_at = datetime.utcnow() + timedelta(seconds=expiry_sec)
    
    # Store token with auto-expiry
    await db.attendance_qr_tokens.insert_one({
        "token": raw_token,
        "session_id": payload.session_id,
        "hostel_id": payload.hostel_id,
        "expires_at": expires_at,
        "used": False,
        "created_at": datetime.utcnow()
    })
    
    return QRTokenResponse(
        token=raw_token,
        session_id=payload.session_id,
        hostel_id=payload.hostel_id,
        expires_at=expires_at,
        expires_in_seconds=expiry_sec
    )

# ==========================================
# 10.4 FACE PRE-VERIFICATION & MARK ATTENDANCE
# ==========================================

class VerifyFaceRequest(BaseModel):
    face_image: str
    liveness_frames: Optional[List[str]] = None
    capture_source: Optional[str] = "live_camera"
    captured_at: Optional[datetime] = None


def _issue_face_verification_token(student_id: str, match_score: float) -> str:
    from jose import jwt
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {
            "purpose": "attendance_face_verify",
            "student_id": student_id,
            "liveness_passed": True,
            "match_score": float(match_score),
            "iat": int(now.timestamp()),
            "exp": int((now + timedelta(seconds=180)).timestamp()),
        },
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )


def _validate_face_verification_token(token: str, expected_student_id: str) -> Optional[float]:
    from jose import jwt
    try:
        payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except Exception:
        return None
    if payload.get("purpose") != "attendance_face_verify":
        return None
    if payload.get("student_id") != expected_student_id:
        return None
    if not payload.get("liveness_passed"):
        return None
    return float(payload.get("match_score") or 0.0)


@router.post("/verify-face")
async def verify_student_face_endpoint(
    payload: VerifyFaceRequest,
    current_user: dict = Depends(get_current_user)
):
    """
    Verify live front-camera selfie against ONLY the logged-in student's 6 registered photos
    using ArcFace 1:1 embeddings and anti-spoofing liveness checks BEFORE attendance is marked.
    """
    db = get_database()
    student_id = str(current_user["id"])

    from backend.app.api.biometrics import get_or_sync_student_embeddings
    from backend.app.utils.face_verify import verify_live_selfie_against_references

    face_refs, stored_embs = await get_or_sync_student_embeddings(db, student_id)
    verified, face_score, verify_msg = await verify_live_selfie_against_references(
        live_selfie=payload.face_image,
        reference_urls=face_refs,
        captured_at=payload.captured_at,
        capture_source=payload.capture_source,
        stored_embeddings=stored_embs or None,
        liveness_frames=payload.liveness_frames,
    )
    if not verified:
        raise HTTPException(status_code=403, detail=verify_msg)

    verification_token = _issue_face_verification_token(student_id, face_score)
    return {
        "verified": True,
        "liveness_verified": True,
        "match_score": face_score,
        "match_percent": int(face_score * 100),
        "verification_token": verification_token,
        "message": verify_msg,
    }


@router.get("/status/me")
async def get_my_session_attendance_status(
    hostel_id: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user)
):
    """Check if the logged-in student already marked attendance for today's active session (IST)."""
    db = get_database()
    student_id = str(current_user["id"])
    hid = hostel_id or current_user.get("hostel_id")
    if not hid:
        return {"already_marked": False, "session_id": None, "record": None}

    session = await db.attendance_sessions.find_one(
        {"hostel_id": hid, "is_active": True},
        sort=[("created_at", -1)],
    )
    if not session:
        return {"already_marked": False, "session_id": None, "record": None}

    ist_now = get_ist_now()
    business_date = _get_business_attendance_date(session, ist_now)
    session_id = str(session["_id"])

    existing = await db.attendance_records.find_one({
        "student_id": student_id,
        "hostel_id": hid,
        "session_id": session_id,
        "attendance_date": business_date,
    })
    if not existing:
        return {
            "already_marked": False,
            "session_id": session_id,
            "attendance_date": business_date,
            "record": None,
        }
    return {
        "already_marked": True,
        "session_id": session_id,
        "attendance_date": business_date,
        "record": {
            "id": str(existing["_id"]),
            "status": existing.get("status", "present"),
            "marked_at": existing.get("marked_at"),
            "marked_at_ist": existing.get("marked_at_ist"),
            "attendance_date": existing.get("attendance_date"),
        },
    }


@router.post("/mark", response_model=AttendanceRecordResponse)
async def mark_student_attendance(
    payload: MarkAttendanceRequest,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    student_id = str(current_user["id"])
    
    # 1. Verify Session is active
    try:
        session = await db.attendance_sessions.find_one({"_id": ObjectId(payload.session_id), "is_active": True})
    except Exception:
        session = None
    if not session:
        return JSONResponse(
            status_code=400,
            content={"code": "SESSION_NOT_ACTIVE", "detail": "Attendance session has ended or is closed."},
        )
        
    # 2. Flexible Time Window Validation (Asia/Kolkata + Midnight Wrap Support)
    ist_now = get_ist_now()
    current_time_str = ist_now.strftime("%H:%M")
    start_time = session.get("start_time")
    end_time = session.get("end_time")

    if start_time and end_time:
        if not is_time_in_window(current_time_str, start_time, end_time):
            return JSONResponse(
                status_code=403,
                content={
                    "code": "WINDOW_CLOSED",
                    "detail": f"Attendance window closed. Roll call is permitted between {start_time} and {end_time} IST. (Current IST time: {current_time_str})",
                },
            )
            
    # 3. If optional QR token was provided, verify it (legacy fallback)
    if payload.qr_token:
        token_doc = await db.attendance_qr_tokens.find_one({
            "token": payload.qr_token,
            "session_id": payload.session_id,
            "hostel_id": payload.hostel_id
        })
        if not token_doc:
            raise HTTPException(status_code=400, detail="Invalid QR code.")
        if datetime.utcnow() > token_doc["expires_at"]:
            raise HTTPException(status_code=400, detail="This QR code has expired.")

    # 4. Face Verification FIRST (before duplicate check) so wrong/multi-face selfies are always caught.
    # Never trust client-side face_verified boolean; require a valid server-issued verification_token OR live re-verification.
    face_score = None
    face_refs = current_user.get("face_reference_photos") or []
    liveness_method = "manual_fallback"
    if payload.manual_fallback:
        verification_method = "manual_fallback"
        verification_status = "pending_verification" if not payload.manual_verified_by else "verified"
    else:
        token_score = (
            _validate_face_verification_token(payload.verification_token, student_id)
            if payload.verification_token
            else None
        )
        if token_score is not None:
            face_score = token_score
            verification_method = "face_geofence"
            verification_status = "verified"
            liveness_method = "arcface_1to1_and_liveness_token"
        else:
            from backend.app.api.biometrics import get_or_sync_student_embeddings
            from backend.app.utils.face_verify import verify_live_selfie_against_references

            face_refs, stored_embs = await get_or_sync_student_embeddings(db, student_id)
            verified, face_score, verify_msg = await verify_live_selfie_against_references(
                live_selfie=payload.face_image,
                reference_urls=face_refs,
                captured_at=payload.captured_at,
                capture_source=payload.capture_source,
                stored_embeddings=stored_embs or None,
                liveness_frames=payload.liveness_frames,
            )
            if not verified:
                return JSONResponse(
                    status_code=403,
                    content={"code": "FACE_MISMATCH", "detail": verify_msg},
                )
            verification_method = "face_geofence"
            verification_status = "verified"
            liveness_method = "arcface_1to1_and_liveness"

    # 5. Check duplicate attendance for (student_id, hostel_id, session_id, business_date)
    local_date_str = _get_business_attendance_date(session, ist_now)
    existing_record = await db.attendance_records.find_one({
        "student_id": student_id,
        "hostel_id": payload.hostel_id,
        "session_id": payload.session_id,
        "attendance_date": local_date_str,
    })
    if existing_record:
        return JSONResponse(
            status_code=409,
            content={
                "code": "ALREADY_MARKED",
                "detail": f"Your attendance for this session has already been recorded ({existing_record.get('status', 'present').upper()} at {existing_record.get('marked_at_ist', '')} IST).",
                "existing_record": {
                    "status": existing_record.get("status"),
                    "marked_at_ist": existing_record.get("marked_at_ist"),
                    "attendance_date": existing_record.get("attendance_date"),
                },
            },
        )
        
    # 6. Check Geofence (Strict 4-Point Polygon Boundary)
    loc_verify = await verify_student_location(
        VerifyLocationRequest(
            hostel_id=payload.hostel_id,
            latitude=payload.latitude,
            longitude=payload.longitude,
            accuracy=payload.accuracy,
            timestamp=payload.location_timestamp
        ),
        current_user=current_user
    )
    
    if not loc_verify.is_inside:
        return JSONResponse(
            status_code=403,
            content={
                "code": "OUTSIDE_GEOFENCE",
                "detail": f"Location verification failed: {loc_verify.message}",
            },
        )
        
    # Determine status (present or late) using IST and overnight awareness
    attendance_status = "present"
    if session.get("late_time") and start_time and is_time_late(current_time_str, start_time, session["late_time"]):
        attendance_status = "late"

    record_doc = {
        "student_id": student_id,
        "student_name": current_user.get("full_name"),
        "registration_number": current_user.get("registration_number"),
        "hostel_id": payload.hostel_id,
        "session_id": payload.session_id,
        "attendance_date": local_date_str,
        "timezone": "Asia/Kolkata",
        "status": attendance_status,
        "marked_at": datetime.utcnow(),
        "marked_at_ist": ist_now.strftime("%Y-%m-%d %H:%M:%S"),
        "marked_by": payload.manual_verified_by or current_user.get("full_name"),
        "location": {
            "latitude": payload.latitude,
            "longitude": payload.longitude,
            "accuracy": payload.accuracy,
            "verified_inside_geofence": True
        },
        "qr_verified": bool(payload.qr_token),
        "identity_verification": {
            "status": verification_status,
            "method": verification_method,
            "liveness_method": liveness_method,
            "liveness_verified": not payload.manual_fallback,
            "score": face_score if face_score is not None else (0.0 if payload.manual_fallback else 0.95),
            "face_references_count": len(face_refs),
            "live_photo_captured": bool(payload.face_image)
        },
        "verification_flags": ["manual_fallback_used"] if payload.manual_fallback else [],
        "created_at": datetime.utcnow(),
        "updated_at": datetime.utcnow(),
    }
    
    try:
        res = await db.attendance_records.insert_one(record_doc)
    except DuplicateKeyError:
        return JSONResponse(
            status_code=409,
            content={
                "code": "ALREADY_MARKED",
                "detail": "Your attendance for this session has already been recorded.",
            },
        )
    record_doc["id"] = str(res.inserted_id)
    
    # Increment session counters
    inc_field = "total_late" if attendance_status == "late" else "total_present"
    await db.attendance_sessions.update_one({"_id": ObjectId(payload.session_id)}, {"$inc": {inc_field: 1}})
    
    return AttendanceRecordResponse(
        id=record_doc["id"],
        student_id=student_id,
        student_name=record_doc["student_name"],
        registration_number=record_doc["registration_number"],
        hostel_id=record_doc["hostel_id"],
        session_id=record_doc["session_id"],
        attendance_date=record_doc["attendance_date"],
        status=record_doc["status"],
        marked_at=record_doc["marked_at"],
        location_verified=True,
        qr_verified=record_doc["qr_verified"],
        identity_method=record_doc["identity_verification"]["method"],
        verification_flags=record_doc["verification_flags"]
    )

# ==========================================
# 10.10 ATTENDANCE REPORTS & MANUAL REVIEWS
# ==========================================

@router.get("/student/me", response_model=List[AttendanceRecordResponse])
async def get_my_attendance(current_user: dict = Depends(get_current_user)):
    db = get_database()
    cursor = db.attendance_records.find({"student_id": str(current_user["id"])}).sort("marked_at", -1)
    results = []
    async for r in cursor:
        r["id"] = str(r["_id"])
        r["location_verified"] = r.get("location", {}).get("verified_inside_geofence", True)
        r["identity_method"] = r.get("identity_verification", {}).get("method", "qr_geofence")
        results.append(AttendanceRecordResponse(**r))
    return results

@router.get("/session/{session_id}/report")
async def get_session_attendance_report(session_id: str, current_user: dict = Depends(get_current_user)):
    db = get_database()
    session = await db.attendance_sessions.find_one({"_id": ObjectId(session_id)})
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
        
    records_cursor = db.attendance_records.find({"session_id": session_id})
    present_students = []
    async for rec in records_cursor:
        rec["id"] = str(rec["_id"])
        present_students.append(rec)
        
    return {
        "session_id": session_id,
        "session_name": session.get("session_name"),
        "date": session.get("date"),
        "hostel_id": session.get("hostel_id"),
        "total_marked": len(present_students),
        "records": present_students
    }

@router.post("/manual-correction")
async def manual_attendance_correction(
    payload: ManualCorrectionRequest,
    current_user: dict = Depends(require_roles(["super_admin", "warden"]))
):
    db = get_database()
    record = await db.attendance_records.find_one({"_id": ObjectId(payload.record_id)})
    if not record:
        raise HTTPException(status_code=404, detail="Attendance record not found")
        
    await db.attendance_records.update_one(
        {"_id": ObjectId(payload.record_id)},
        {
            "$set": {
                "status": payload.new_status,
                "manually_corrected": True,
                "corrected_by": current_user.get("full_name"),
                "correction_remarks": payload.remarks,
                "corrected_at": datetime.utcnow()
            }
        }
    )
    
    # Audit log
    await db.audit_logs.insert_one({
        "action": "attendance_manual_correction",
        "record_id": payload.record_id,
        "previous_status": record.get("status"),
        "new_status": payload.new_status,
        "remarks": payload.remarks,
        "user": current_user.get("full_name"),
        "timestamp": datetime.utcnow()
    })
    
    return {"success": True, "message": f"Attendance record updated to '{payload.new_status}'"}

@router.get("/reports/summary")
async def get_attendance_summary_report(
    hostel_id: Optional[str] = Query(None),
    period: str = Query("daily", pattern="^(daily|weekly|monthly)$"),
    date: Optional[str] = Query(None, description="Specific IST date YYYY-MM-DD"),
    status_filter: Optional[str] = Query(None, alias="status"),
    q: Optional[str] = Query(None),
    course: Optional[str] = Query(None),
    department: Optional[str] = Query(None),
    academic_year: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    limit: int = Query(100, ge=1, le=500),
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    ist_now = get_ist_now()
    if date:
        start_date = date
        end_date = date
        query: Dict[str, Any] = {"attendance_date": date}
    else:
        if period == "daily":
            start_date = ist_now.strftime("%Y-%m-%d")
        elif period == "weekly":
            start_date = (ist_now - timedelta(days=7)).strftime("%Y-%m-%d")
        else:
            start_date = (ist_now - timedelta(days=30)).strftime("%Y-%m-%d")
        end_date = ist_now.strftime("%Y-%m-%d")
        query = {"attendance_date": {"$gte": start_date}}

    if current_user.get("role") in ("warden", "assistant_warden") and current_user.get("hostel_id"):
        query["hostel_id"] = current_user.get("hostel_id")
    elif hostel_id:
        query["hostel_id"] = hostel_id

    if status_filter:
        query["status"] = status_filter.lower()
    if q and q.strip():
        regex = {"$regex": q.strip(), "$options": "i"}
        query["$or"] = [{"student_name": regex}, {"registration_number": regex}]

    acad_q = build_student_academic_query(course=course, department=department, academic_year=academic_year)
    if acad_q:
        stu_filter = {"role": "student", "is_deleted": {"$ne": True}, **acad_q}
        if "hostel_id" in query:
            stu_filter["hostel_id"] = query["hostel_id"]
        matching_ids = []
        async for s in db.users.find(stu_filter):
            matching_ids.append(str(s["_id"]))
        query["student_id"] = {"$in": matching_ids}

    cursor = db.attendance_records.find(query).sort("marked_at", -1)
    records = []
    counts = {"present": 0, "late": 0, "absent": 0, "pending_verification": 0, "excused": 0}
    async for r in cursor:
        st = str(r.get("status", "present")).lower()
        counts[st] = counts.get(st, 0) + 1
        r["id"] = str(r["_id"])
        del r["_id"]
        records.append(r)

    start_idx = (page - 1) * limit
    paged = records[start_idx : start_idx + limit]

    return {
        "period": period,
        "from_date": start_date,
        "to_date": end_date,
        "hostel_id": query.get("hostel_id", "ALL"),
        "counts": counts,
        "total_records": len(records),
        "page": page,
        "limit": limit,
        "records": paged
    }


@router.get("/reports/date-wise")
async def get_date_wise_attendance_table(
    date: Optional[str] = Query(None, description="IST date YYYY-MM-DD"),
    hostel_id: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    q: Optional[str] = Query(None),
    course: Optional[str] = Query(None),
    department: Optional[str] = Query(None),
    academic_year: Optional[str] = Query(None),
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    """Return full student roster for a given date with check-in time and Present/Late/Absent/Excused status."""
    db = get_database()
    target_date = date or get_ist_now().strftime("%Y-%m-%d")

    stu_query: Dict[str, Any] = {"role": "student", "is_deleted": {"$ne": True}}
    if current_user.get("role") in ("warden", "assistant_warden") and current_user.get("hostel_id"):
        stu_query["hostel_id"] = current_user.get("hostel_id")
    elif hostel_id:
        stu_query["hostel_id"] = hostel_id

    stu_query.update(build_student_academic_query(course=course, department=department, academic_year=academic_year))

    if q and q.strip():
        regex = {"$regex": q.strip(), "$options": "i"}
        stu_query["$or"] = [{"full_name": regex}, {"registration_number": regex}, {"student_id": regex}]

    rec_query: Dict[str, Any] = {"attendance_date": target_date}
    if "hostel_id" in stu_query:
        rec_query["hostel_id"] = stu_query["hostel_id"]

    rec_by_student: Dict[str, dict] = {}
    async for r in db.attendance_records.find(rec_query):
        rec_by_student[str(r.get("student_id"))] = r

    rows = []
    counts = {"present": 0, "late": 0, "absent": 0, "excused": 0}
    async for stu in db.users.find(stu_query).sort("full_name", 1):
        sid = str(stu["_id"])
        rec = rec_by_student.get(sid)
        st = str(rec.get("status", "absent")).lower() if rec else "absent"
        counts[st] = counts.get(st, 0) + 1
        if status_filter and st != status_filter.lower():
            continue
        rows.append({
            "id": str(rec["_id"]) if rec else f"absent_{sid}_{target_date}",
            "student_id": sid,
            "roll_number": stu.get("registration_number") or stu.get("student_id") or "-",
            "student_name": stu.get("full_name"),
            "hostel_id": stu.get("hostel_id"),
            "attendance_date": target_date,
            "check_in_time": rec.get("marked_at_ist") if rec else "--",
            "status": st,
            "has_record": bool(rec),
        })

    return {
        "date": target_date,
        "hostel_id": stu_query.get("hostel_id", "ALL"),
        "counts": counts,
        "total_students": len(rows),
        "rows": rows,
    }

@router.get("/reports/export.pdf")
async def export_attendance_pdf(
    hostel_id: Optional[str] = Query(None),
    period: str = Query("daily", pattern="^(daily|weekly|monthly)$"),
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    from reportlab.lib.pagesizes import letter
    from reportlab.pdfgen import canvas

    summary = await get_attendance_summary_report(hostel_id=hostel_id, period=period, current_user=current_user)
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    width, height = letter

    c.setFont("Helvetica-Bold", 16)
    c.drawString(40, height - 50, f"HostelOS Attendance Report ({period.upper()})")
    c.setFont("Helvetica", 10)
    c.drawString(40, height - 70, f"Hostel: {summary['hostel_id']} | Range: {summary['from_date']} to {summary['to_date']} (IST)")
    c.drawString(40, height - 86, f"Present: {summary['counts'].get('present', 0)} | Late: {summary['counts'].get('late', 0)} | Excused: {summary['counts'].get('excused', 0)} | Total: {summary['total_records']}")

    y = height - 115
    c.setFont("Helvetica-Bold", 9)
    c.drawString(40, y, "Date")
    c.drawString(110, y, "Student Name")
    c.drawString(240, y, "Reg No")
    c.drawString(330, y, "Hostel")
    c.drawString(410, y, "Status")
    c.drawString(480, y, "Method")
    y -= 14

    c.setFont("Helvetica", 8)
    for rec in summary["records"][:40]:
        if y < 50:
            c.showPage()
            y = height - 50
            c.setFont("Helvetica", 8)
        c.drawString(40, y, str(rec.get("attendance_date", ""))[:10])
        c.drawString(110, y, str(rec.get("student_name", ""))[:22])
        c.drawString(240, y, str(rec.get("registration_number", ""))[:14])
        c.drawString(330, y, str(rec.get("hostel_id", ""))[:12])
        c.drawString(410, y, str(rec.get("status", "")).upper())
        c.drawString(480, y, str(rec.get("identity_verification", {}).get("method", "face_geofence"))[:16])
        y -= 14

    c.save()
    buf.seek(0)
    return Response(
        content=buf.getvalue(),
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=hostelos_attendance_{period}.pdf"}
    )
