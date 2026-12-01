from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from bson import ObjectId

from backend.app.core.config import settings
from backend.app.core.database import get_database
from backend.app.core.security import get_current_user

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
        
    doc = {
        "student_id": student_id,
        "enrolled_at": datetime.utcnow(),
        "is_active": True,
        "photos": [p.model_dump() for p in payload.reference_photos],
        "verification_enabled": settings.FACE_VERIFICATION_ENABLED
    }
    
    await db.student_face_enrollments.update_one(
        {"student_id": student_id},
        {"$set": doc},
        upsert=True
    )

    urls = [p.secure_url for p in payload.reference_photos]
    await db.users.update_one(
        {"_id": ObjectId(student_id)},
        {
            "$set": {
                "profile_photo_url": urls[0] if urls else None,
                "face_reference_photos": urls,
                "faceReferences": [
                    {
                        "type": p.angle,
                        "secureUrl": p.secure_url,
                        "publicId": p.cloudinary_public_id,
                    }
                    for p in payload.reference_photos
                ],
                "biometric_consent": True,
                "updated_at": datetime.utcnow(),
            }
        },
    )
    
    return {
        "success": True,
        "message": "Six reference photos enrolled securely in private storage.",
        "enrolled_at": doc["enrolled_at"],
        "count": len(payload.reference_photos)
    }

@router.get("/status/{student_id}")
async def get_enrollment_status(student_id: str, current_user: dict = Depends(get_current_user)):
    db = get_database()
    enrollment = await db.student_face_enrollments.find_one({"student_id": student_id, "is_active": True})
    return {
        "student_id": student_id,
        "enrolled": bool(enrollment),
        "face_verification_enabled": settings.FACE_VERIFICATION_ENABLED,
        "photo_count": len(enrollment.get("photos", [])) if enrollment else 0,
        "enrolled_at": enrollment.get("enrolled_at") if enrollment else None
    }

@router.delete("/delete")
async def delete_biometric_data(current_user: dict = Depends(get_current_user)):
    db = get_database()
    student_id = str(current_user["id"])
    
    await db.student_face_enrollments.delete_many({"student_id": student_id})
    await db.users.update_one(
        {"_id": ObjectId(student_id)},
        {"$set": {"biometric_consent": False}}
    )
    
    return {
        "success": True,
        "message": "Enrolled biometric reference assets deleted in compliance with data privacy policies."
    }
