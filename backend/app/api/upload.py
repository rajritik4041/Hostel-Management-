from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from typing import Optional
from backend.app.core.security import get_current_user
from backend.app.core.cloudinary import generate_upload_signature, generate_signed_private_url, is_cloudinary_configured

router = APIRouter(prefix="/upload", tags=["Secure Media & Cloudinary Storage"])

class SignatureRequest(BaseModel):
    folder: str = Field(..., example="HostelOS/student-profiles")
    tags: Optional[str] = None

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
