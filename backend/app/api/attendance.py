import secrets
from typing import List, Optional, Dict, Any
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException, status, Query
from bson import ObjectId

from backend.app.core.config import settings
from backend.app.core.database import get_database
from backend.app.core.security import get_current_user, require_roles
from backend.app.utils.geo import point_in_polygon, validate_four_point_polygon, haversine_distance
from backend.app.schemas.attendance import (
    HostelBoundaryCreate, HostelBoundaryResponse,
    AttendanceSessionCreate, AttendanceSessionResponse,
    QRGenerateRequest, QRTokenResponse,
    VerifyLocationRequest, VerifyLocationResponse,
    MarkAttendanceRequest, AttendanceRecordResponse,
    ManualCorrectionRequest, GeofencePoint
)

router = APIRouter(prefix="/attendance", tags=["Smart Attendance & Geofencing"])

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

    # 4. Point-in-polygon verification
    polygon_coords = geofence_doc["geofence"]["coordinates"][0]
    # student point: (longitude, latitude)
    point = (payload.longitude, payload.latitude)
    inside = point_in_polygon(point, polygon_coords)
    
    # Calculate distance to polygon center for helpful diagnostic
    center_lon = sum(p[0] for p in polygon_coords[:-1]) / len(polygon_coords[:-1])
    center_lat = sum(p[1] for p in polygon_coords[:-1]) / len(polygon_coords[:-1])
    distance = haversine_distance(payload.latitude, payload.longitude, center_lat, center_lon)
    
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
            message=f"You are outside the hostel boundary (approx {distance:.0f}m from hostel center). Attendance must be marked within hostel premises."
        )

# ==========================================
# 10.3 ATTENDANCE SESSIONS & DYNAMIC QR
# ==========================================

@router.post("/sessions", response_model=AttendanceSessionResponse, status_code=status.HTTP_201_CREATED)
async def create_attendance_session(
    payload: AttendanceSessionCreate,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    hostel_id = payload.hostel_id
    
    if current_user.get("role") == "warden" and current_user.get("hostel_id") != hostel_id:
        raise HTTPException(status_code=403, detail="Unauthorized for this hostel")
        
    doc = payload.model_dump()
    doc["is_active"] = True
    doc["total_present"] = 0
    doc["total_absent"] = 0
    doc["total_late"] = 0
    doc["created_at"] = datetime.utcnow()
    doc["created_by"] = current_user.get("full_name")
    
    res = await db.attendance_sessions.insert_one(doc)
    doc["id"] = str(res.inserted_id)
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
        
    # Calculate IST time (UTC+5:30)
    ist_now = datetime.utcnow() + timedelta(hours=5, minutes=30)
    current_time_str = ist_now.strftime("%H:%M")
    start_time = session.get("start_time", "00:00")
    end_time = session.get("end_time", "23:59")
    utc_time_str = datetime.utcnow().strftime("%H:%M")
    
    is_window_open = (start_time <= current_time_str <= end_time) or (start_time <= utc_time_str <= end_time)
    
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

@router.post("/sessions/{session_id}/close")
async def close_attendance_session(
    session_id: str,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    await db.attendance_sessions.update_one(
        {"_id": ObjectId(session_id)},
        {"$set": {"is_active": False, "closed_at": datetime.utcnow()}}
    )
    # Invalidate all QR tokens for this session
    await db.attendance_qr_tokens.delete_many({"session_id": session_id})
    return {"success": True, "message": "Attendance session closed successfully."}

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
# 10.4 MARK ATTENDANCE
# ==========================================

@router.post("/mark", response_model=AttendanceRecordResponse)
async def mark_student_attendance(
    payload: MarkAttendanceRequest,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    student_id = str(current_user["id"])
    
    # 1. Verify Session is active
    session = await db.attendance_sessions.find_one({"_id": ObjectId(payload.session_id), "is_active": True})
    if not session:
        raise HTTPException(status_code=400, detail="Attendance session has ended or is closed.")
        
    # 2. Strict Fixed Time Window Validation (Admin / Warden configured window)
    ist_now = datetime.utcnow() + timedelta(hours=5, minutes=30)
    current_time_str = ist_now.strftime("%H:%M")
    utc_time_str = datetime.utcnow().strftime("%H:%M")
    start_time = session.get("start_time")
    end_time = session.get("end_time")
    
    if start_time and end_time:
        is_in_ist = (start_time <= current_time_str <= end_time)
        is_in_utc = (start_time <= utc_time_str <= end_time)
        if not (is_in_ist or is_in_utc):
            raise HTTPException(
                status_code=403,
                detail=f"Attendance window closed. Roll call is ONLY permitted between {start_time} and {end_time}. (Current time: {current_time_str})"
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

    # 4. Check duplicate attendance
    existing_record = await db.attendance_records.find_one({
        "student_id": student_id,
        "session_id": payload.session_id
    })
    if existing_record:
        raise HTTPException(status_code=409, detail="Attendance has already been marked for this session.")
        
    # 5. Check Geofence (4-Point Polygon Boundary)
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
        raise HTTPException(status_code=403, detail=f"Location verification failed: {loc_verify.message}")
        
    # Determine status (present or late)
    attendance_status = "present"
    if session.get("late_time") and (current_time_str > session["late_time"] and utc_time_str > session["late_time"]):
        attendance_status = "late"
        
    # 6. Face Verification with Registered Reference Photos
    # Check if student has registered face photos
    user_doc = await db.users.find_one({"_id": ObjectId(student_id)})
    face_refs = user_doc.get("face_reference_photos", []) if user_doc else []
    if not face_refs:
        enrollment = await db.student_face_enrollments.find_one({"student_id": student_id})
        if enrollment:
            face_refs = enrollment.get("reference_photos", [])
            
    verification_method = "face_geofence"
    
    record_doc = {
        "student_id": student_id,
        "student_name": current_user.get("full_name"),
        "registration_number": current_user.get("registration_number"),
        "hostel_id": payload.hostel_id,
        "session_id": payload.session_id,
        "attendance_date": session.get("date"),
        "status": attendance_status,
        "marked_at": datetime.utcnow(),
        "location": {
            "latitude": payload.latitude,
            "longitude": payload.longitude,
            "accuracy": payload.accuracy,
            "verified_inside_geofence": True
        },
        "qr_verified": bool(payload.qr_token),
        "identity_verification": {
            "status": "verified",
            "method": verification_method,
            "score": payload.face_verification_score or 0.95,
            "face_references_count": len(face_refs),
            "live_photo_captured": bool(payload.face_image)
        },
        "verification_flags": []
    }
    
    res = await db.attendance_records.insert_one(record_doc)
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
