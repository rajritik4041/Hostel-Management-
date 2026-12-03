import random
import re
from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status, Query
from bson import ObjectId

from backend.app.core.database import get_database
from backend.app.core.security import require_roles, get_password_hash, verify_hostel_access
from backend.app.schemas.student import (
    StudentCreate, StudentUpdate, StudentPhotosUpdate,
    StudentTransferRequest, StudentPasswordReset, StudentResponse
)
from backend.app.utils.academic_catalog import (
    MCAET_COURSES, MCAET_DEPARTMENTS, ACADEMIC_YEARS,
    normalize_academic_year, build_student_academic_query
)

router = APIRouter(prefix="/students", tags=["Student Account Management"])

def _generate_student_id() -> str:
    year = datetime.utcnow().year
    rand = random.randint(1000, 9999)
    return f"STU-{year}-{rand}"

async def _log_student_audit(db, action: str, student_id: str, actor: dict, details: dict):
    await db.audit_logs.insert_one({
        "action": action,
        "target_type": "student",
        "target_id": student_id,
        "actor_id": str(actor.get("id")),
        "actor_name": actor.get("full_name"),
        "actor_role": actor.get("role"),
        "details": details,
        "timestamp": datetime.utcnow()
    })

def _doc_to_student(doc: dict) -> StudentResponse:
    photos = doc.get("face_reference_photos") or []
    adm_date = doc.get("admission_date")
    if isinstance(adm_date, datetime):
        adm_date = adm_date.strftime("%Y-%m-%d")
    return StudentResponse(
        id=str(doc["_id"]),
        student_id=doc.get("student_id"),
        registration_number=doc.get("registration_number"),
        full_name=doc["full_name"],
        email=doc["email"],
        phone_number=doc.get("phone_number"),
        course=doc.get("course"),
        department=doc.get("department"),
        academic_year=doc.get("academic_year"),
        hostel_id=doc.get("hostel_id"),
        floor_number=doc.get("floor_number"),
        room_number=doc.get("room_number"),
        bed_number=doc.get("bed_number"),
        guardian_name=doc.get("guardian_name"),
        guardian_contact=doc.get("guardian_contact"),
        emergency_contact=doc.get("emergency_contact"),
        admission_date=adm_date,
        profile_photo_url=doc.get("profile_photo_url") or (photos[0] if photos else None),
        face_reference_photos_count=len(photos),
        biometric_consent=doc.get("biometric_consent", False),
        is_active=doc.get("is_active", True),
        created_at=doc.get("created_at")
    )

@router.get("/academic-catalog")
async def get_academic_catalog():
    return {
        "institution": "Mahamaya College of Agricultural Engineering & Technology (MCAET)",
        "courses": MCAET_COURSES,
        "departments": MCAET_DEPARTMENTS,
        "academic_years": ACADEMIC_YEARS,
    }


@router.get("", response_model=List[StudentResponse])
async def list_students(
    q: Optional[str] = Query(None, description="Search by name, student_id, or registration_number"),
    hostel_id: Optional[str] = Query(None),
    floor: Optional[int] = Query(None),
    room_number: Optional[str] = Query(None),
    course: Optional[str] = Query(None),
    department: Optional[str] = Query(None),
    academic_year: Optional[str] = Query(None),
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden", "mess_inspector", "professor"]))
):
    db = get_database()
    query: dict = {"role": "student", "is_deleted": {"$ne": True}}

    if current_user.get("role") in ("warden", "assistant_warden", "mess_inspector") and current_user.get("hostel_id"):
        query["hostel_id"] = current_user.get("hostel_id")
    elif hostel_id:
        query["hostel_id"] = hostel_id

    if floor is not None:
        query["floor_number"] = floor
    if room_number:
        query["room_number"] = room_number
    query.update(build_student_academic_query(course=course, department=department, academic_year=academic_year))
    if q:
        regex = {"$regex": q.strip(), "$options": "i"}
        query["$or"] = [
            {"full_name": regex},
            {"student_id": regex},
            {"registration_number": regex},
            {"email": regex}
        ]

    cursor = db.users.find(query).sort("created_at", -1).limit(200)
    results = []
    async for doc in cursor:
        results.append(_doc_to_student(doc))
    return results

@router.post("", response_model=StudentResponse, status_code=status.HTTP_201_CREATED)
async def create_student(
    payload: StudentCreate,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    verify_hostel_access(current_user, payload.hostel_id)

    clean_email = payload.email.lower().strip()
    existing = await db.users.find_one({"email": clean_email, "is_deleted": {"$ne": True}})
    if existing:
        raise HTTPException(
            status_code=409,
            detail=f"An account with this email already exists ({existing.get('role', 'user')})."
        )

    clean_reg = payload.registration_number.strip()
    existing_reg = await db.users.find_one({
        "registration_number": {"$regex": f"^{re.escape(clean_reg)}$", "$options": "i"},
        "is_deleted": {"$ne": True}
    })
    if existing_reg:
        raise HTTPException(
            status_code=409,
            detail="A student with this registration number already exists."
        )

    if payload.face_references and not payload.face_reference_photos:
        photos_list = [r.secureUrl for r in payload.face_references]
        structured_refs = [r.model_dump() for r in payload.face_references]
    else:
        photos_list = payload.face_reference_photos or []
        angle_names = ["front", "left", "right", "up", "down", "natural"]
        structured_refs = [
            payload.face_references[idx].model_dump() if idx < len(payload.face_references)
            else {"type": angle_names[idx] if idx < 6 else f"angle_{idx+1}", "secureUrl": url, "publicId": None}
            for idx, url in enumerate(photos_list)
        ]

    if photos_list and not payload.biometric_consent:
        raise HTTPException(status_code=400, detail="Biometric consent is required before collecting face reference photos.")

    if photos_list and len(photos_list) != 6:
        raise HTTPException(status_code=400, detail="Exactly 6 face reference photos are required when enrolling biometrics.")

    for url in photos_list:
        lower_url = (url or "").lower()
        if "unsplash.com" in lower_url or "picsum.photos" in lower_url:
            raise HTTPException(
                status_code=400,
                detail="Stock or placeholder photos (unsplash/picsum) are not allowed. Capture or upload real student photos."
            )

    # Check room availability if room_number is provided
    target_room = None
    if payload.room_number:
        target_room = await db.rooms.find_one({
            "hostel_id": payload.hostel_id,
            "room_number": payload.room_number
        })
        if not target_room:
            raise HTTPException(status_code=404, detail=f"Room {payload.room_number} not found in hostel {payload.hostel_id}")
        if target_room.get("occupied_beds", 0) >= target_room.get("capacity", 0):
            raise HTTPException(status_code=400, detail=f"Room {payload.room_number} in {payload.hostel_id} is already full")

    student_id = _generate_student_id()
    while await db.users.find_one({"student_id": student_id}):
        student_id = _generate_student_id()

    photos = photos_list
    profile_photo = photos[0] if photos else None

    verified_otp = None
    if hasattr(db, "otp_verifications"):
        verified_otp = await db.otp_verifications.find_one(
            {"identifier": clean_email, "type": "email", "is_verified": True}
        )

    student_doc = {
        "email": clean_email,
        "password_hash": get_password_hash(payload.password),
        "full_name": payload.full_name.strip(),
        "role": "student",
        "student_id": student_id,
        "registration_number": payload.registration_number.strip(),
        "phone_number": payload.phone_number,
        "course": payload.course,
        "department": payload.department,
        "academic_year": normalize_academic_year(payload.academic_year),
        "hostel_id": payload.hostel_id,
        "floor_number": payload.floor_number if payload.floor_number is not None else (target_room.get("floor") if target_room else None),
        "room_number": payload.room_number,
        "bed_number": payload.bed_number or (f"B{(target_room.get('occupied_beds', 0) + 1)}" if target_room else None),
        "guardian_name": payload.guardian_name,
        "guardian_contact": payload.guardian_contact,
        "emergency_contact": payload.emergency_contact,
        "admission_date": payload.admission_date or datetime.utcnow().strftime("%Y-%m-%d"),
        "profile_photo_url": profile_photo,
        "face_reference_photos": photos,
        "faceReferences": structured_refs,
        "biometric_consent": payload.biometric_consent,
        "approval_status": "approved",
        "is_active": True,
        "is_deleted": False,
        "is_email_verified": bool(verified_otp),
        "permissions": [],
        "created_at": datetime.utcnow(),
        "updated_at": datetime.utcnow()
    }

    res = await db.users.insert_one(student_doc)
    new_uid = str(res.inserted_id)
    student_doc["_id"] = res.inserted_id

    if verified_otp and hasattr(db, "otp_verifications"):
        await db.otp_verifications.delete_many({"identifier": clean_email, "type": "email"})

    # Upsert approved_users for consistency
    await db.approved_users.update_one(
        {"official_email": clean_email},
        {"$set": {
            "full_name": student_doc["full_name"],
            "official_email": clean_email,
            "registration_number": student_doc["registration_number"],
            "user_type": "student",
            "assigned_hostel": payload.hostel_id,
            "room_number": payload.room_number,
            "account_status": "registered"
        }},
        upsert=True
    )

    # Save biometric enrollment if 6 photos provided
    if photos:
        await db.student_face_enrollments.update_one(
            {"student_id": new_uid},
            {"$set": {
                "student_id": new_uid,
                "institutional_student_id": student_id,
                "enrolled_at": datetime.utcnow(),
                "is_active": True,
                "biometric_consent": True,
                "photos": [
                    {
                        "photo_index": idx + 1,
                        "angle": "frontal_profile" if idx == 0 else f"angle_{idx + 1}",
                        "secure_url": p
                    } for idx, p in enumerate(photos)
                ]
            }},
            upsert=True
        )

    # Allocate room & bed if room exists
    if target_room:
        new_occ = target_room.get("occupied_beds", 0) + 1
        new_avail = max(0, target_room.get("capacity", 0) - new_occ)
        await db.rooms.update_one(
            {"_id": target_room["_id"]},
            {
                "$push": {"assigned_students": new_uid},
                "$set": {
                    "occupied_beds": new_occ,
                    "available_beds": new_avail,
                    "status": "full" if new_avail == 0 else "available",
                    "updated_at": datetime.utcnow()
                }
            }
        )
        await db.room_allocations.insert_one({
            "student_id": new_uid,
            "institutional_student_id": student_id,
            "hostel_id": payload.hostel_id,
            "room_id": str(target_room["_id"]),
            "room_number": payload.room_number,
            "bed_number": student_doc["bed_number"],
            "is_active": True,
            "allocated_at": datetime.utcnow(),
            "allocated_by": current_user.get("full_name")
        })
        await db.hostels.update_one({"hostel_id": payload.hostel_id}, {"$inc": {"occupied_beds": 1, "available_beds": -1}})

    await _log_student_audit(db, "student_created", new_uid, current_user, {
        "student_id": student_id, "hostel_id": payload.hostel_id, "room_number": payload.room_number
    })

    return _doc_to_student(student_doc)

@router.get("/{student_user_id}")
async def get_student_profile_full(
    student_user_id: str,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden", "professor"]))
):
    db = get_database()
    student = await db.users.find_one({"_id": ObjectId(student_user_id), "role": "student"})
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    if current_user.get("role") in ("warden", "assistant_warden"):
        verify_hostel_access(current_user, student.get("hostel_id", ""))

    # Fetch attendance history, fines, leave history
    att_cursor = db.attendance_records.find({"student_id": student_user_id}).sort("marked_at", -1).limit(30)
    attendance_history = []
    async for a in att_cursor:
        a["id"] = str(a["_id"])
        del a["_id"]
        attendance_history.append(a)

    fines_cursor = db.fines.find({"student_id": student_user_id}).sort("created_at", -1)
    fines = []
    async for f in fines_cursor:
        f["id"] = str(f["_id"])
        del f["_id"]
        fines.append(f)

    leave_cursor = db.leave_requests.find({"student_id": student_user_id}).sort("created_at", -1)
    leaves = []
    async for l in leave_cursor:
        l["id"] = str(l["_id"])
        del l["_id"]
        leaves.append(l)

    return {
        "student": _doc_to_student(student),
        "face_reference_photos": student.get("face_reference_photos", []),
        "attendance_history": attendance_history,
        "fines": fines,
        "leave_history": leaves
    }

@router.put("/{student_user_id}", response_model=StudentResponse)
async def update_student(
    student_user_id: str,
    payload: StudentUpdate,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    student = await db.users.find_one({"_id": ObjectId(student_user_id), "role": "student"})
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    verify_hostel_access(current_user, student.get("hostel_id", ""))

    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    updates["updated_at"] = datetime.utcnow()
    await db.users.update_one({"_id": ObjectId(student_user_id)}, {"$set": updates})
    await _log_student_audit(db, "student_updated", student_user_id, current_user, updates)

    updated = await db.users.find_one({"_id": ObjectId(student_user_id)})
    return _doc_to_student(updated)

@router.post("/{student_user_id}/photos")
async def update_student_face_photos(
    student_user_id: str,
    payload: StudentPhotosUpdate,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    student = await db.users.find_one({"_id": ObjectId(student_user_id), "role": "student"})
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")
    if not payload.biometric_consent:
        raise HTTPException(status_code=400, detail="Biometric consent is mandatory.")

    await db.users.update_one(
        {"_id": ObjectId(student_user_id)},
        {"$set": {
            "profile_photo_url": payload.photos[0],
            "face_reference_photos": payload.photos,
            "biometric_consent": True,
            "updated_at": datetime.utcnow()
        }}
    )
    await db.student_face_enrollments.update_one(
        {"student_id": student_user_id},
        {"$set": {
            "student_id": student_user_id,
            "enrolled_at": datetime.utcnow(),
            "is_active": True,
            "biometric_consent": True,
            "photos": [
                {"photo_index": i + 1, "angle": "frontal_profile" if i == 0 else f"angle_{i+1}", "secure_url": p}
                for i, p in enumerate(payload.photos)
            ]
        }},
        upsert=True
    )
    await _log_student_audit(db, "student_biometrics_updated", student_user_id, current_user, {"photo_count": 6})
    return {"success": True, "message": "All 6 face reference photos updated securely."}

@router.post("/{student_user_id}/transfer")
async def transfer_student_room(
    student_user_id: str,
    payload: StudentTransferRequest,
    current_user: dict = Depends(require_roles(["super_admin", "warden"]))
):
    db = get_database()
    student = await db.users.find_one({"_id": ObjectId(student_user_id), "role": "student"})
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    target_room = await db.rooms.find_one({"_id": ObjectId(payload.target_room_id), "hostel_id": payload.target_hostel_id})
    if not target_room:
        raise HTTPException(status_code=404, detail="Target room not found in target hostel")
    if target_room.get("occupied_beds", 0) >= target_room.get("capacity", 0):
        raise HTTPException(status_code=400, detail="Target room is already at full capacity")

    # Remove from old room if any
    old_hostel = student.get("hostel_id")
    old_room_num = student.get("room_number")
    if old_hostel and old_room_num:
        old_room = await db.rooms.find_one({"hostel_id": old_hostel, "room_number": old_room_num})
        if old_room and student_user_id in old_room.get("assigned_students", []):
            new_old_occ = max(0, old_room.get("occupied_beds", 1) - 1)
            new_old_avail = old_room.get("capacity", 0) - new_old_occ
            await db.rooms.update_one(
                {"_id": old_room["_id"]},
                {
                    "$pull": {"assigned_students": student_user_id},
                    "$set": {"occupied_beds": new_old_occ, "available_beds": new_old_avail, "status": "available"}
                }
            )
            await db.hostels.update_one({"hostel_id": old_hostel}, {"$inc": {"occupied_beds": -1, "available_beds": 1}})

    # Deactivate old allocation
    await db.room_allocations.update_many({"student_id": student_user_id, "is_active": True}, {"$set": {"is_active": False, "ended_at": datetime.utcnow()}})

    # Assign to target room
    new_occ = target_room.get("occupied_beds", 0) + 1
    new_avail = max(0, target_room.get("capacity", 0) - new_occ)
    bed_num = payload.target_bed_number or f"B{new_occ}"

    await db.rooms.update_one(
        {"_id": target_room["_id"]},
        {
            "$push": {"assigned_students": student_user_id},
            "$set": {
                "occupied_beds": new_occ,
                "available_beds": new_avail,
                "status": "full" if new_avail == 0 else "available",
                "updated_at": datetime.utcnow()
            }
        }
    )
    await db.hostels.update_one({"hostel_id": payload.target_hostel_id}, {"$inc": {"occupied_beds": 1, "available_beds": -1}})

    await db.users.update_one(
        {"_id": ObjectId(student_user_id)},
        {"$set": {
            "hostel_id": payload.target_hostel_id,
            "floor_number": target_room.get("floor"),
            "room_number": target_room.get("room_number"),
            "bed_number": bed_num,
            "updated_at": datetime.utcnow()
        }}
    )
    await db.room_allocations.insert_one({
        "student_id": student_user_id,
        "hostel_id": payload.target_hostel_id,
        "room_id": str(target_room["_id"]),
        "room_number": target_room.get("room_number"),
        "bed_number": bed_num,
        "is_active": True,
        "allocated_at": datetime.utcnow(),
        "allocated_by": current_user.get("full_name"),
        "remarks": payload.remarks
    })

    await _log_student_audit(db, "student_transferred", student_user_id, current_user, {
        "from_hostel": old_hostel, "from_room": old_room_num,
        "to_hostel": payload.target_hostel_id, "to_room": target_room.get("room_number"), "bed": bed_num
    })

    return {"success": True, "message": f"Student transferred to {payload.target_hostel_id} Room {target_room.get('room_number')} ({bed_num})"}

@router.post("/{student_user_id}/reset-password")
async def reset_student_password(
    student_user_id: str,
    payload: StudentPasswordReset,
    current_user: dict = Depends(require_roles(["super_admin", "warden"]))
):
    db = get_database()
    student = await db.users.find_one({"_id": ObjectId(student_user_id), "role": "student"})
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    await db.users.update_one(
        {"_id": ObjectId(student_user_id)},
        {"$set": {"password_hash": get_password_hash(payload.new_password), "updated_at": datetime.utcnow()}}
    )
    await _log_student_audit(db, "student_password_reset", student_user_id, current_user, {"email": student.get("email")})
    return {"success": True, "message": "Student password reset successfully."}

@router.delete("/{student_user_id}")
async def delete_or_deactivate_student(
    student_user_id: str,
    hard_delete: bool = Query(False),
    current_user: dict = Depends(require_roles(["super_admin", "warden"]))
):
    db = get_database()
    student = await db.users.find_one({"_id": ObjectId(student_user_id), "role": "student"})
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    # Free room bed if occupied
    if student.get("hostel_id") and student.get("room_number"):
        room = await db.rooms.find_one({"hostel_id": student["hostel_id"], "room_number": student["room_number"]})
        if room and student_user_id in room.get("assigned_students", []):
            new_occ = max(0, room.get("occupied_beds", 1) - 1)
            new_avail = room.get("capacity", 0) - new_occ
            await db.rooms.update_one(
                {"_id": room["_id"]},
                {"$pull": {"assigned_students": student_user_id}, "$set": {"occupied_beds": new_occ, "available_beds": new_avail, "status": "available"}}
            )
            await db.hostels.update_one({"hostel_id": student["hostel_id"]}, {"$inc": {"occupied_beds": -1, "available_beds": 1}})

    await db.room_allocations.update_many({"student_id": student_user_id, "is_active": True}, {"$set": {"is_active": False, "ended_at": datetime.utcnow()}})

    if hard_delete:
        await db.users.delete_one({"_id": ObjectId(student_user_id)})
        await db.student_face_enrollments.delete_many({"student_id": student_user_id})
    else:
        await db.users.update_one(
            {"_id": ObjectId(student_user_id)},
            {"$set": {"is_active": False, "is_deleted": True, "room_number": None, "bed_number": None, "updated_at": datetime.utcnow()}}
        )

    await _log_student_audit(db, "student_deleted", student_user_id, current_user, {
        "student_id": student.get("student_id"), "hard_delete": hard_delete
    })
    return {"success": True, "message": f"Student {student.get('full_name')} removed and bed freed."}
