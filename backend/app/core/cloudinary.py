import time
import hashlib
from typing import Dict, Any, Optional, List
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


def upload_base64_image_to_cloudinary(
    image_base64: str,
    folder: str,
    public_id: Optional[str] = None,
    tags: Optional[List[str]] = None,
) -> Dict[str, Any]:
    """
    Validate and upload a base64-encoded image to Cloudinary.
    If Cloudinary is not configured in .env, validates the image with Pillow
    and returns a compressed JPEG data URI fallback so face verification still works.
    """
    import base64
    import io
    from PIL import Image

    if folder not in ALLOWED_FOLDERS:
        raise ValueError(f"Folder '{folder}' is not in allowed secure folders: {ALLOWED_FOLDERS}")

    raw_b64 = image_base64.strip()
    if raw_b64.startswith("data:") and "," in raw_b64:
        raw_b64 = raw_b64.split(",", 1)[1]

    try:
        img_bytes = base64.b64decode(raw_b64, validate=True)
        img = Image.open(io.BytesIO(img_bytes))
        img.verify()
        img = Image.open(io.BytesIO(img_bytes)).convert("RGB")
    except Exception as exc:
        raise ValueError(f"Invalid or corrupted image file: {exc}")

    width, height = img.size
    if width < 100 or height < 100:
        raise ValueError(f"Image resolution too low ({width}x{height}). Minimum 100x100 required.")

    if is_cloudinary_configured():
        import cloudinary
        import cloudinary.uploader

        cloudinary.config(
            cloud_name=settings.CLOUDINARY_CLOUD_NAME,
            api_key=settings.CLOUDINARY_API_KEY,
            api_secret=settings.CLOUDINARY_API_SECRET,
        )
        data_uri = f"data:image/jpeg;base64,{raw_b64}"
        upload_opts: Dict[str, Any] = {
            "folder": folder,
            "resource_type": "image",
        }
        if public_id:
            upload_opts["public_id"] = public_id
        if tags:
            upload_opts["tags"] = tags

        result = cloudinary.uploader.upload(data_uri, **upload_opts)
        return {
            "configured": True,
            "uploaded_to_cloudinary": True,
            "secure_url": result["secure_url"],
            "public_id": result["public_id"],
            "width": result.get("width", width),
            "height": result.get("height", height),
        }

    # Offline / unconfigured fallback: normalize & compress to <= 320x320 JPEG data URI
    img.thumbnail((320, 320))
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=78)
    compressed_b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    fallback_id = public_id or f"{folder}/local_{int(time.time() * 1000)}"
    return {
        "configured": False,
        "uploaded_to_cloudinary": False,
        "secure_url": f"data:image/jpeg;base64,{compressed_b64}",
        "public_id": fallback_id,
        "width": img.size[0],
        "height": img.size[1],
    }
