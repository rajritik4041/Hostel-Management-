from typing import List, Optional, Dict, Any
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status, Query
from pydantic import BaseModel, Field
from bson import ObjectId

from backend.app.core.config import settings
from backend.app.core.database import get_database
from backend.app.core.security import get_current_user, require_roles, verify_hostel_access
from backend.app.utils.face_verify import (
    _load_image_bytes,
    extract_single_face_embedding,
    encrypt_embedding,
    decrypt_embedding,
)

router = APIRouter(prefix="/biometrics", tags=["Biometric Identity & Face Enrollment"])


class ConsentRequest(BaseModel):
    consent_granted: bool
    guardian_authorization: Optional[bool] = False
    purpose_acknowledged: bool = True


class ReferencePhoto(BaseModel):
    photo_index: int = Field(..., ge=1, le=6)
    angle: str = Field(..., example="frontal")  # frontal, left_profile, right_profile, slight_up, slight_down, smile
    cloudinary_public_id: str
    secure_url: str


class EnrollReferencesRequest(BaseModel):
    reference_photos: List[ReferencePhoto]  # 6 photos


class ReplaceReferencePhotoRequest(BaseModel):
    angle: str
    cloudinary_public_id: str
    secure_url: str


class FaceChangeRequestCreate(BaseModel):
    reason: str = Field(..., min_length=5, max_length=500)


class FaceChangeReviewRequest(BaseModel):
    action: str = Field(..., pattern="^(approve|reject)$")
    note: Optional[str] = Field(default=None, max_length=400)


async def _get_student_face_lock_state(db, current_user: dict) -> Dict[str, Any]:
    student_id = str(current_user["id"])
    enrollment = await db.student_face_enrollments.find_one({"student_id": student_id})
    user_doc = await db.users.find_one({"_id": ObjectId(student_id)}) if ObjectId.is_valid(student_id) else None

    enrolled_photos = (enrollment.get("photos") if enrollment else None) or []
    user_photos = (user_doc.get("face_reference_photos") if user_doc else None) or []
    has_complete_enrollment = (len(enrolled_photos) == 6) or (len(user_photos) == 6)

    unlocked = bool(
        (user_doc and user_doc.get("face_change_unlocked"))
        or (enrollment and enrollment.get("face_change_unlocked"))
    )
    locked = has_complete_enrollment and not unlocked
    return {
        "locked": locked,
        "unlocked": unlocked,
        "has_complete_enrollment": has_complete_enrollment,
        "enrollment": enrollment,
        "user_doc": user_doc,
    }


async def _ensure_face_modification_allowed(db, current_user: dict):
    if current_user.get("role") != "student":
        return
    state = await _get_student_face_lock_state(db, current_user)
    if state["locked"]:
        raise HTTPException(
            status_code=403,
            detail="Your 6 face photos are locked after initial upload. Please request approval from your Hostel Warden or Admin to change them.",
        )


async def _consume_face_change_unlock(db, student_id: str):
    if ObjectId.is_valid(student_id):
        await db.users.update_one(
            {"_id": ObjectId(student_id)},
            {"$set": {"face_change_unlocked": False, "updated_at": datetime.utcnow()}},
        )
    await db.student_face_enrollments.update_one(
        {"student_id": student_id},
        {"$set": {"face_change_unlocked": False, "updated_at": datetime.utcnow()}},
    )
    await db.face_change_requests.update_many(
        {"student_id": student_id, "status": "approved"},
        {"$set": {"status": "completed", "completed_at": datetime.utcnow()}},
    )


async def _get_live_student_photos(db, student_id: str) -> List[Dict[str, Any]]:
    enrollment = await db.student_face_enrollments.find_one({"student_id": student_id})
    photos = (enrollment.get("photos") if enrollment else None) or []
    if not photos and ObjectId.is_valid(student_id):
        user_doc = await db.users.find_one({"_id": ObjectId(student_id)})
        if user_doc:
            refs = user_doc.get("faceReferences") or []
            if refs:
                photos = [
                    {
                        "photo_index": idx + 1,
                        "angle": r.get("type", f"angle_{idx + 1}"),
                        "secure_url": r.get("secureUrl", ""),
                        "cloudinary_public_id": r.get("publicId", ""),
                    }
                    for idx, r in enumerate(refs)
                ]
            elif user_doc.get("face_reference_photos"):
                angles = ["frontal", "left_profile", "right_profile", "slight_up", "slight_down", "smile"]
                photos = [
                    {
                        "photo_index": idx + 1,
                        "angle": angles[idx] if idx < len(angles) else f"angle_{idx + 1}",
                        "secure_url": url,
                        "cloudinary_public_id": "",
                    }
                    for idx, url in enumerate(user_doc["face_reference_photos"])
                ]
    return [
        {
            "photo_index": p.get("photo_index"),
            "angle": p.get("angle"),
            "secure_url": p.get("secure_url"),
            "cloudinary_public_id": p.get("cloudinary_public_id", ""),
        }
        for p in photos
        if p.get("secure_url")
    ]


async def _compute_encrypted_embeddings_for_photos(photos: List[dict]) -> List[Dict[str, Any]]:
    """Download each reference photo and extract an encrypted 512-D ArcFace embedding."""
    encrypted_items: List[Dict[str, Any]] = []
    for p in photos:
        url = p.get("secure_url") or ""
        img_bytes = await _load_image_bytes(url)
        if not img_bytes:
            raise HTTPException(
                status_code=400,
                detail=f"Unable to fetch reference photo #{p.get('photo_index')} ({p.get('angle')}).",
            )
        emb, msg = extract_single_face_embedding(img_bytes)
        if emb is None:
            raise HTTPException(
                status_code=400,
                detail=f"Reference photo #{p.get('photo_index')} ({p.get('angle')}): {msg}",
            )
        encrypted_items.append(
            {
                "photo_index": p.get("photo_index"),
                "angle": p.get("angle"),
                "embedding_enc": encrypt_embedding(emb),
                "model": "arcface_w600k_mbf",
            }
        )
    return encrypted_items


async def get_or_sync_student_embeddings(db, student_id: str):
    """
    Retrieve the authenticated student's reference URLs and decrypted 512-D ArcFace embeddings.
    If an existing enrollment has 6 photos but no ArcFace embeddings yet, generate & store them
    from the existing stored photographs without modifying the URLs.
    """
    enrollment = await db.student_face_enrollments.find_one({"student_id": student_id, "is_active": True})
    user_doc = await db.users.find_one({"_id": ObjectId(student_id)}) if ObjectId.is_valid(student_id) else None

    photos = (enrollment.get("photos") if enrollment else None) or []
    face_refs = [p.get("secure_url") for p in photos if p.get("secure_url")]
    if not face_refs and user_doc:
        face_refs = user_doc.get("face_reference_photos") or []

    stored_enc = (enrollment.get("encrypted_embeddings") if enrollment else None) or []
    decrypted = []
    for item in stored_enc:
        if item.get("model") == "arcface_w600k_mbf" and item.get("embedding_enc"):
            vec = decrypt_embedding(item["embedding_enc"])
            if vec is not None:
                decrypted.append(vec)

    # Backfill encrypted ArcFace embeddings from existing photos if missing
    if photos and len(decrypted) < len(photos):
        new_enc: List[Dict[str, Any]] = []
        new_dec = []
        for p in photos:
            url = p.get("secure_url")
            if not url:
                continue
            img_bytes = await _load_image_bytes(url)
            if not img_bytes:
                continue
            emb, _ = extract_single_face_embedding(img_bytes)
            if emb is not None:
                new_dec.append(emb)
                new_enc.append(
                    {
                        "photo_index": p.get("photo_index"),
                        "angle": p.get("angle"),
                        "embedding_enc": encrypt_embedding(emb),
                        "model": "arcface_w600k_mbf",
                    }
                )
        if new_enc and enrollment:
            await db.student_face_enrollments.update_one(
                {"_id": enrollment["_id"]},
                {
                    "$set": {
                        "encrypted_embeddings": new_enc,
                        "embedding_model": "arcface_w600k_mbf",
                        "embeddings_synced_at": datetime.utcnow(),
                    }
                },
            )
            decrypted = new_dec

    return face_refs, decrypted


@router.post("/consent")
async def record_biometric_consent(
    payload: ConsentRequest,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    student_id = str(current_user["id"])

    await db.users.update_one(
        {"_id": ObjectId(student_id)},
        {"$set": {"biometric_consent": payload.consent_granted}}
    )

    await db.audit_logs.insert_one({
        "action": "biometric_consent_update",
        "user_id": student_id,
        "consent": payload.consent_granted,
        "guardian_auth": payload.guardian_authorization,
        "timestamp": datetime.utcnow()
    })

    return {
        "success": True,
        "consent_granted": payload.consent_granted,
        "message": "Consent status recorded. Alternative manual verification is always available."
    }


@router.post("/enroll-references")
async def enroll_six_reference_photos(
    payload: EnrollReferencesRequest,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    student_id = str(current_user["id"])
    await _ensure_face_modification_allowed(db, current_user)
    await _ensure_face_modification_allowed(db, current_user)

    if len(payload.reference_photos) != 6:
        raise HTTPException(
            status_code=400,
            detail="Exactly six reference angles (frontal, left, right, up, down, neutral) are required for complete enrollment."
        )

    photos_dicts = [p.model_dump() for p in sorted(payload.reference_photos, key=lambda x: x.photo_index)]
    encrypted_embeddings = await _compute_encrypted_embeddings_for_photos(photos_dicts)

    doc = {
        "student_id": student_id,
        "enrolled_at": datetime.utcnow(),
        "is_active": True,
        "photos": photos_dicts,
        "encrypted_embeddings": encrypted_embeddings,
        "embedding_model": "arcface_w600k_mbf",
        "verification_enabled": True,
    }

    await db.student_face_enrollments.update_one(
        {"student_id": student_id},
        {"$set": doc},
        upsert=True
    )

    urls = [p["secure_url"] for p in photos_dicts]
    await db.users.update_one(
        {"_id": ObjectId(student_id)},
        {
            "$set": {
                "profile_photo_url": urls[0] if urls else None,
                "face_reference_photos": urls,
                "faceReferences": [
                    {
                        "type": p["angle"],
                        "secureUrl": p["secure_url"],
                        "publicId": p["cloudinary_public_id"],
                    }
                    for p in photos_dicts
                ],
                "biometric_consent": True,
                "face_change_unlocked": False,
                "updated_at": datetime.utcnow(),
            }
        },
    )
    await _consume_face_change_unlock(db, student_id)

    return {
        "success": True,
        "message": "Six reference photos enrolled and ArcFace embeddings generated securely.",
        "enrolled_at": doc["enrolled_at"],
        "count": len(photos_dicts)
    }


@router.put("/reference-photo/{photo_index}")
async def replace_single_reference_photo(
    photo_index: int,
    payload: ReplaceReferencePhotoRequest,
    current_user: dict = Depends(get_current_user),
):
    if photo_index < 1 or photo_index > 6:
        raise HTTPException(status_code=400, detail="photo_index must be between 1 and 6.")

    db = get_database()
    student_id = str(current_user["id"])
    await _ensure_face_modification_allowed(db, current_user)

    photo_dict = {
        "photo_index": photo_index,
        "angle": payload.angle,
        "cloudinary_public_id": payload.cloudinary_public_id,
        "secure_url": payload.secure_url,
    }
    new_emb_list = await _compute_encrypted_embeddings_for_photos([photo_dict])

    enrollment = await db.student_face_enrollments.find_one({"student_id": student_id})
    existing_photos = list((enrollment.get("photos") if enrollment else None) or [])
    existing_embs = list((enrollment.get("encrypted_embeddings") if enrollment else None) or [])

    existing_photos = [p for p in existing_photos if p.get("photo_index") != photo_index]
    existing_photos.append(photo_dict)
    existing_photos.sort(key=lambda x: x.get("photo_index", 0))

    existing_embs = [e for e in existing_embs if e.get("photo_index") != photo_index]
    existing_embs.extend(new_emb_list)
    existing_embs.sort(key=lambda x: x.get("photo_index", 0))

    is_complete = len(existing_photos) == 6
    await db.student_face_enrollments.update_one(
        {"student_id": student_id},
        {
            "$set": {
                "student_id": student_id,
                "photos": existing_photos,
                "encrypted_embeddings": existing_embs,
                "embedding_model": "arcface_w600k_mbf",
                "is_active": is_complete,
                "updated_at": datetime.utcnow(),
                **({"enrolled_at": datetime.utcnow()} if is_complete and not (enrollment or {}).get("enrolled_at") else {}),
            }
        },
        upsert=True,
    )

    urls = [p["secure_url"] for p in existing_photos]
    await db.users.update_one(
        {"_id": ObjectId(student_id)},
        {
            "$set": {
                "face_reference_photos": urls,
                "faceReferences": [
                    {
                        "type": p["angle"],
                        "secureUrl": p["secure_url"],
                        "publicId": p["cloudinary_public_id"],
                    }
                    for p in existing_photos
                ],
                "updated_at": datetime.utcnow(),
            }
        },
    )

    if is_complete:
        await _consume_face_change_unlock(db, student_id)

    return {
        "success": True,
        "photo": photo_dict,
        "photo_count": len(existing_photos),
        "enrolled": is_complete,
    }


@router.delete("/reference-photo/{photo_index}")
async def delete_single_reference_photo(
    photo_index: int,
    current_user: dict = Depends(get_current_user),
):
    if photo_index < 1 or photo_index > 6:
        raise HTTPException(status_code=400, detail="photo_index must be between 1 and 6.")

    db = get_database()
    student_id = str(current_user["id"])
    await _ensure_face_modification_allowed(db, current_user)
    enrollment = await db.student_face_enrollments.find_one({"student_id": student_id})
    if not enrollment:
        return {"success": True, "photo_count": 0, "enrolled": False}

    remaining_photos = [p for p in enrollment.get("photos", []) if p.get("photo_index") != photo_index]
    remaining_embs = [e for e in enrollment.get("encrypted_embeddings", []) if e.get("photo_index") != photo_index]
    is_complete = len(remaining_photos) == 6

    await db.student_face_enrollments.update_one(
        {"_id": enrollment["_id"]},
        {
            "$set": {
                "photos": remaining_photos,
                "encrypted_embeddings": remaining_embs,
                "is_active": is_complete,
                "updated_at": datetime.utcnow(),
            }
        },
    )

    urls = [p["secure_url"] for p in remaining_photos]
    await db.users.update_one(
        {"_id": ObjectId(student_id)},
        {
            "$set": {
                "face_reference_photos": urls,
                "faceReferences": [
                    {
                        "type": p["angle"],
                        "secureUrl": p["secure_url"],
                        "publicId": p["cloudinary_public_id"],
                    }
                    for p in remaining_photos
                ],
                "updated_at": datetime.utcnow(),
            }
        },
    )

    return {
        "success": True,
        "photo_count": len(remaining_photos),
        "enrolled": is_complete,
    }


@router.get("/status/{student_id}")
async def get_enrollment_status(student_id: str, current_user: dict = Depends(get_current_user)):
    # Strict authorization: student may only inspect their own biometric status
    requester_id = str(current_user["id"])
    requester_role = current_user.get("role")
    if requester_id != student_id and requester_role not in ("warden", "super_admin"):
        raise HTTPException(status_code=403, detail="Not authorized to access another student's biometric status.")

    db = get_database()
    enrollment = await db.student_face_enrollments.find_one({"student_id": student_id})
    photos = (enrollment.get("photos") if enrollment else None) or []

    # Fallback to user document if enrollment photos are empty
    if not photos and ObjectId.is_valid(student_id):
        user_doc = await db.users.find_one({"_id": ObjectId(student_id)})
        if user_doc:
            refs = user_doc.get("faceReferences") or []
            if refs:
                photos = [
                    {
                        "photo_index": idx + 1,
                        "angle": r.get("type", f"angle_{idx + 1}"),
                        "secure_url": r.get("secureUrl", ""),
                        "cloudinary_public_id": r.get("publicId", ""),
                    }
                    for idx, r in enumerate(refs)
                ]
            elif user_doc.get("face_reference_photos"):
                angles = ["frontal", "left_profile", "right_profile", "slight_up", "slight_down", "smile"]
                photos = [
                    {
                        "photo_index": idx + 1,
                        "angle": angles[idx] if idx < len(angles) else f"angle_{idx + 1}",
                        "secure_url": url,
                        "cloudinary_public_id": "",
                    }
                    for idx, url in enumerate(user_doc["face_reference_photos"])
                ]

    # Never expose encrypted_embeddings in public/status API responses
    safe_photos = [
        {
            "photo_index": p.get("photo_index"),
            "angle": p.get("angle"),
            "secure_url": p.get("secure_url"),
            "cloudinary_public_id": p.get("cloudinary_public_id", ""),
        }
        for p in photos
        if p.get("secure_url")
    ]

    user_doc = await db.users.find_one({"_id": ObjectId(student_id)}) if ObjectId.is_valid(student_id) else None
    is_enrolled = len(safe_photos) == 6 and bool((enrollment and enrollment.get("is_active", True)) or (user_doc and len(user_doc.get("face_reference_photos") or []) == 6))
    face_change_unlocked = bool(
        (user_doc and user_doc.get("face_change_unlocked"))
        or (enrollment and enrollment.get("face_change_unlocked"))
    )
    face_locked = is_enrolled and not face_change_unlocked

    latest_req = None
    if hasattr(db, "face_change_requests"):
        latest_doc = await db.face_change_requests.find_one(
            {"student_id": student_id},
            sort=[("created_at", -1)],
        )
        if latest_doc:
            latest_req = {
                "id": str(latest_doc["_id"]),
                "status": latest_doc.get("status"),
                "reason": latest_doc.get("reason"),
                "request_number": latest_doc.get("request_number", 1),
                "review_note": latest_doc.get("review_note"),
                "reviewed_by_name": latest_doc.get("reviewed_by_name"),
                "reviewed_by_role": latest_doc.get("reviewed_by_role"),
                "created_at": latest_doc.get("created_at"),
                "reviewed_at": latest_doc.get("reviewed_at"),
            }

    return {
        "student_id": student_id,
        "enrolled": is_enrolled,
        "face_locked": face_locked,
        "face_change_unlocked": face_change_unlocked,
        "latest_change_request": latest_req,
        "face_verification_enabled": True,
        "photo_count": len(safe_photos),
        "enrolled_at": enrollment.get("enrolled_at") if enrollment else None,
        "photos": safe_photos,
    }


@router.delete("/delete")
async def delete_biometric_data(current_user: dict = Depends(get_current_user)):
    db = get_database()
    student_id = str(current_user["id"])
    await _ensure_face_modification_allowed(db, current_user)

    await db.student_face_enrollments.delete_many({"student_id": student_id})
    await db.users.update_one(
        {"_id": ObjectId(student_id)},
        {
            "$set": {
                "biometric_consent": False,
                "face_reference_photos": [],
                "faceReferences": [],
            }
        },
    )

    return {
        "success": True,
        "message": "Enrolled biometric reference assets deleted in compliance with data privacy policies."
    }


@router.post("/request-change")
async def request_face_photo_change(
    payload: FaceChangeRequestCreate,
    current_user: dict = Depends(require_roles(["student"])),
):
    db = get_database()
    student_id = str(current_user["id"])

    existing_pending = await db.face_change_requests.find_one(
        {"student_id": student_id, "status": "pending"}
    )
    if existing_pending:
        raise HTTPException(
            status_code=409,
            detail="You already have a pending photo change request awaiting Admin or Warden approval.",
        )

    user_doc = await db.users.find_one({"_id": ObjectId(student_id)}) if ObjectId.is_valid(student_id) else current_user
    if not user_doc:
        raise HTTPException(status_code=404, detail="Student record not found.")

    live_photos = await _get_live_student_photos(db, student_id)
    total_previous = await db.face_change_requests.count_documents({"student_id": student_id})
    request_number = total_previous + 1

    req_doc = {
        "student_id": student_id,
        "institutional_student_id": user_doc.get("student_id"),
        "student_name": user_doc.get("full_name", "Student"),
        "student_email": user_doc.get("email"),
        "registration_number": user_doc.get("registration_number"),
        "hostel_id": user_doc.get("hostel_id"),
        "room_number": user_doc.get("room_number"),
        "course": user_doc.get("course"),
        "department": user_doc.get("department"),
        "academic_year": user_doc.get("academic_year"),
        "reason": payload.reason.strip(),
        "request_number": request_number,
        "snapshot_photos": live_photos,
        "status": "pending",
        "reviewed_by": None,
        "reviewed_by_name": None,
        "reviewed_by_role": None,
        "review_note": None,
        "reviewed_at": None,
        "completed_at": None,
        "created_at": datetime.utcnow(),
        "updated_at": datetime.utcnow(),
    }

    res = await db.face_change_requests.insert_one(req_doc)
    req_id = str(res.inserted_id)

    # Notify hostel warden and super admins
    if hasattr(db, "notifications"):
        hostel_id = user_doc.get("hostel_id")
        target_users = await db.users.find(
            {
                "is_deleted": {"$ne": True},
                "is_active": True,
                "$or": [
                    {"role": "super_admin"},
                    {"role": {"$in": ["warden", "assistant_warden"]}, "hostel_id": hostel_id},
                    {"role": {"$in": ["warden", "assistant_warden"]}, "assigned_hostels": hostel_id},
                ],
            }
        ).to_list(length=50)
        now = datetime.utcnow()
        notif_docs = [
            {
                "user_id": str(u["_id"]),
                "title": "Face Photo Change Request",
                "message": f"{req_doc['student_name']} ({req_doc.get('registration_number') or 'Student'}) requested approval to change their 6 face photos.",
                "type": "face_change_request",
                "reference_id": req_id,
                "hostel_id": hostel_id,
                "is_read": False,
                "created_at": now,
            }
            for u in target_users
        ]
        if notif_docs:
            await db.notifications.insert_many(notif_docs)

    return {
        "success": True,
        "request_id": req_id,
        "status": "pending",
        "request_number": request_number,
        "message": "Your photo change request has been sent to your Hostel Warden and Super Admin for approval.",
    }


@router.get("/my-change-requests")
async def get_my_face_change_requests(
    current_user: dict = Depends(require_roles(["student"])),
):
    db = get_database()
    student_id = str(current_user["id"])
    docs = await db.face_change_requests.find({"student_id": student_id}).sort("created_at", -1).to_list(length=50)
    return {
        "requests": [
            {
                "id": str(d["_id"]),
                "reason": d.get("reason"),
                "status": d.get("status"),
                "request_number": d.get("request_number", 1),
                "review_note": d.get("review_note"),
                "reviewed_by_name": d.get("reviewed_by_name"),
                "reviewed_by_role": d.get("reviewed_by_role"),
                "created_at": d.get("created_at"),
                "reviewed_at": d.get("reviewed_at"),
                "completed_at": d.get("completed_at"),
            }
            for d in docs
        ]
    }


@router.get("/change-requests")
async def list_face_change_requests(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    hostel_id: Optional[str] = Query(default=None),
    academic_year: Optional[str] = Query(default=None),
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"])),
):
    db = get_database()
    query: Dict[str, Any] = {}

    if current_user.get("role") in ("warden", "assistant_warden"):
        assigned = list(current_user.get("assigned_hostels") or [])
        if current_user.get("hostel_id") and current_user["hostel_id"] not in assigned:
            assigned.append(current_user["hostel_id"])
        if hostel_id:
            verify_hostel_access(current_user, hostel_id)
            query["hostel_id"] = hostel_id
        else:
            query["hostel_id"] = {"$in": assigned}
    elif hostel_id:
        query["hostel_id"] = hostel_id

    if status_filter and status_filter != "all":
        query["status"] = status_filter
    if academic_year:
        query["academic_year"] = academic_year

    docs = await db.face_change_requests.find(query).sort("created_at", -1).to_list(length=200)

    # Compute total request count per student across all history
    counts_by_student: Dict[str, int] = {}
    for d in docs:
        sid = d.get("student_id")
        if sid and sid not in counts_by_student:
            counts_by_student[sid] = await db.face_change_requests.count_documents({"student_id": sid})

    results = []
    for d in docs:
        sid = d.get("student_id")
        live_photos = await _get_live_student_photos(db, sid) if sid else []
        if not live_photos:
            live_photos = d.get("snapshot_photos") or []

        results.append({
            "id": str(d["_id"]),
            "student_id": sid,
            "institutional_student_id": d.get("institutional_student_id"),
            "student_name": d.get("student_name"),
            "student_email": d.get("student_email"),
            "registration_number": d.get("registration_number"),
            "hostel_id": d.get("hostel_id"),
            "room_number": d.get("room_number"),
            "course": d.get("course"),
            "department": d.get("department"),
            "academic_year": d.get("academic_year"),
            "reason": d.get("reason"),
            "status": d.get("status"),
            "request_number": d.get("request_number", 1),
            "total_requests_by_student": counts_by_student.get(sid, d.get("request_number", 1)),
            "live_photos": live_photos,
            "snapshot_photos": d.get("snapshot_photos") or [],
            "reviewed_by_name": d.get("reviewed_by_name"),
            "reviewed_by_role": d.get("reviewed_by_role"),
            "review_note": d.get("review_note"),
            "created_at": d.get("created_at"),
            "reviewed_at": d.get("reviewed_at"),
            "completed_at": d.get("completed_at"),
        })

    return {"requests": results, "total": len(results)}


@router.post("/change-requests/{request_id}/review")
async def review_face_change_request(
    request_id: str,
    payload: FaceChangeReviewRequest,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"])),
):
    if not ObjectId.is_valid(request_id):
        raise HTTPException(status_code=400, detail="Invalid request ID.")

    db = get_database()
    req_doc = await db.face_change_requests.find_one({"_id": ObjectId(request_id)})
    if not req_doc:
        raise HTTPException(status_code=404, detail="Photo change request not found.")

    if current_user.get("role") in ("warden", "assistant_warden"):
        verify_hostel_access(current_user, req_doc.get("hostel_id"))

    if req_doc.get("status") != "pending":
        raise HTTPException(status_code=400, detail=f"Request has already been {req_doc.get('status')}.")

    new_status = "approved" if payload.action == "approve" else "rejected"
    now = datetime.utcnow()
    reviewer_name = current_user.get("full_name") or current_user.get("email") or "Administrator"
    reviewer_role = current_user.get("role")

    await db.face_change_requests.update_one(
        {"_id": ObjectId(request_id)},
        {
            "$set": {
                "status": new_status,
                "reviewed_by": str(current_user["id"]),
                "reviewed_by_name": reviewer_name,
                "reviewed_by_role": reviewer_role,
                "review_note": payload.note.strip() if payload.note else None,
                "reviewed_at": now,
                "updated_at": now,
            }
        },
    )

    student_id = req_doc.get("student_id")
    if new_status == "approved" and student_id and ObjectId.is_valid(student_id):
        await db.users.update_one(
            {"_id": ObjectId(student_id)},
            {"$set": {"face_change_unlocked": True, "updated_at": now}},
        )
        await db.student_face_enrollments.update_one(
            {"student_id": student_id},
            {"$set": {"face_change_unlocked": True, "updated_at": now}},
        )

    if hasattr(db, "notifications") and student_id:
        await db.notifications.insert_one({
            "user_id": student_id,
            "title": f"Photo Change Request {new_status.title()}",
            "message": (
                "Your request to update your 6 face photos has been approved. You may now delete & upload new photos."
                if new_status == "approved"
                else f"Your photo change request was rejected.{f' Note: {payload.note.strip()}' if payload.note else ''}"
            ),
            "type": "face_change_review",
            "reference_id": request_id,
            "is_read": False,
            "created_at": now,
        })

    return {
        "success": True,
        "status": new_status,
        "message": f"Request {new_status} successfully.",
    }
