from typing import List, Optional, Dict, Any
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from bson import ObjectId

from backend.app.core.config import settings
from backend.app.core.database import get_database
from backend.app.core.security import get_current_user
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
                "updated_at": datetime.utcnow(),
            }
        },
    )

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

    return {
        "student_id": student_id,
        "enrolled": len(safe_photos) == 6 and bool(enrollment and enrollment.get("is_active", True)),
        "face_verification_enabled": True,
        "photo_count": len(safe_photos),
        "enrolled_at": enrollment.get("enrolled_at") if enrollment else None,
        "photos": safe_photos,
    }


@router.delete("/delete")
async def delete_biometric_data(current_user: dict = Depends(get_current_user)):
    db = get_database()
    student_id = str(current_user["id"])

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
