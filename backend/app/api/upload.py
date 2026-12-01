import base64
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File, Form
from pydantic import BaseModel, Field
from typing import Optional, List
from backend.app.core.security import get_current_user
from backend.app.core.cloudinary import (
    generate_upload_signature,
    generate_signed_private_url,
    upload_base64_image_to_cloudinary,
)

router = APIRouter(prefix="/upload", tags=["Secure Media & Cloudinary Storage"])

class SignatureRequest(BaseModel):
    folder: str = Field(..., example="HostelOS/student-profiles")
    tags: Optional[str] = None

class ImageUploadRequest(BaseModel):
    image_base64: str = Field(..., min_length=50)
    folder: str = Field(default="HostelOS/face-enrollment")
    angle: Optional[str] = None
    student_id: Optional[str] = None
    public_id: Optional[str] = None

@router.post("/image")
async def upload_image(
    payload: ImageUploadRequest,
    current_user: dict = Depends(get_current_user)
):
    """
    Validate and upload a real captured image to Cloudinary (or validated JPEG fallback when Cloudinary env is unset).
    """
    tags: List[str] = []
    if payload.angle:
        tags.append(payload.angle)
    if payload.student_id:
        tags.append(f"student_{payload.student_id}")
    try:
        result = upload_base64_image_to_cloudinary(
            image_base64=payload.image_base64,
            folder=payload.folder,
            public_id=payload.public_id,
            tags=tags or None,
        )
        return {"success": True, **result}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Cloudinary upload failed: {str(e)}")


@router.post("/multipart")
async def upload_multipart_image(
    file: UploadFile = File(...),
    folder: str = Form(default="HostelOS/face-enrollment"),
    angle: Optional[str] = Form(default=None),
    student_id: Optional[str] = Form(default=None),
    current_user: dict = Depends(get_current_user),
):
    """
    Multipart/form-data image upload endpoint for Cloudinary or validated JPEG fallback.
    """
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    b64 = base64.b64encode(raw_bytes).decode("ascii")
    tags: List[str] = []
    if angle:
        tags.append(angle)
    if student_id:
        tags.append(f"student_{student_id}")
    try:
        result = upload_base64_image_to_cloudinary(
            image_base64=b64,
            folder=folder,
            tags=tags or None,
        )
        return {"success": True, **result}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Cloudinary upload failed: {str(e)}")

@router.post("/signature")
async def get_secure_upload_signature(
    payload: SignatureRequest,
    current_user: dict = Depends(get_current_user)
):
    """
    Issue secure Cloudinary signature.
    The mobile app sends photos directly to Cloudinary using this signature.
    Backend credentials and secrets are NEVER exposed to the mobile app.
    """
    try:
        sig_data = generate_upload_signature(folder=payload.folder, tags=payload.tags)
        return {
            "success": True,
            **sig_data
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@router.get("/signed-url")
async def get_signed_asset_url(
    public_id: str = Query(...),
    current_user: dict = Depends(get_current_user)
):
    """
    Generate an expiring signed URL for private/authenticated assets (such as face enrollment photos).
    """
    url = generate_signed_private_url(public_id=public_id)
    return {
        "success": True,
        "public_id": public_id,
        "signed_url": url
    }
