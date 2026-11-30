import time
import hashlib
from typing import Dict, Any, Optional
from backend.app.core.config import settings

def is_cloudinary_configured() -> bool:
    return bool(
        settings.CLOUDINARY_CLOUD_NAME and 
        settings.CLOUDINARY_API_KEY and 
        settings.CLOUDINARY_API_SECRET
    )

ALLOWED_FOLDERS = [
    "HostelOS/student-profiles",
    "HostelOS/face-enrollment",
    "HostelOS/complaints",
    "HostelOS/room-inventory",
    "HostelOS/documents"
]

def generate_upload_signature(folder: str, tags: Optional[str] = None) -> Dict[str, Any]:
    """
    Generate secure signed upload parameters for Cloudinary.
    The client mobile app uses these to upload directly without knowing the API secret.
    """
    if folder not in ALLOWED_FOLDERS:
        raise ValueError(f"Folder '{folder}' is not in allowed secure folders: {ALLOWED_FOLDERS}")

    timestamp = int(time.time())
    
    if not is_cloudinary_configured():
        return {
            "configured": False,
            "cloud_name": "mock-cloud",
            "api_key": "mock-key",
            "timestamp": timestamp,
            "signature": "mock_signature_set_cloudinary_credentials_in_env",
            "folder": folder,
            "message": "Cloudinary is not configured in .env. Mock signature returned for offline testing."
        }

    # Parameters to sign (sorted alphabetically by key)
    params_to_sign = {
        "folder": folder,
        "timestamp": str(timestamp)
    }
    if tags:
        params_to_sign["tags"] = tags

    # Cloudinary signature formula: sha1 of 'key1=val1&key2=val2' + api_secret
    sorted_items = sorted(params_to_sign.items())
    query_string = "&".join(f"{k}={v}" for k, v in sorted_items)
    to_hash = f"{query_string}{settings.CLOUDINARY_API_SECRET}"
    signature = hashlib.sha1(to_hash.encode('utf-8')).hexdigest()

    return {
        "configured": True,
        "cloud_name": settings.CLOUDINARY_CLOUD_NAME,
        "api_key": settings.CLOUDINARY_API_KEY,
        "timestamp": timestamp,
        "signature": signature,
        "folder": folder,
        "tags": tags
    }

def generate_signed_private_url(public_id: str, format: str = "jpg", expires_in_seconds: int = 3600) -> str:
    """
    Generate signed URL for private/authenticated assets (such as face enrollment reference photos).
    """
    if not is_cloudinary_configured():
        return f"https://res.cloudinary.com/mock-cloud/image/upload/private/{public_id}.{format}"

    import cloudinary.utils
    cloudinary.config(
        cloud_name=settings.CLOUDINARY_CLOUD_NAME,
        api_key=settings.CLOUDINARY_API_KEY,
        api_secret=settings.CLOUDINARY_API_SECRET
    )

    url, _ = cloudinary.utils.cloudinary_url(
        public_id,
        format=format,
        type="authenticated",
        sign_url=True,
        secure=True
    )
    return url
