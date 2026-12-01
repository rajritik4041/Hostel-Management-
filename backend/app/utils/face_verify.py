import base64
import hashlib
import io
import math
from datetime import datetime, timezone
from typing import List, Optional, Tuple
import httpx
from PIL import Image, ImageStat


BLOCKED_STOCK_DOMAINS = ("unsplash.com", "picsum.photos", "placeholder.com")


def _is_stock_url(val: str) -> bool:
    low = (val or "").lower()
    return any(d in low for d in BLOCKED_STOCK_DOMAINS)


async def _load_image_bytes(source: str) -> Optional[bytes]:
    if not source:
        return None
    s = source.strip()
    if s.startswith("data:") and "," in s:
        b64 = s.split(",", 1)[1]
        return base64.b64decode(b64)
    if s.startswith("http://") or s.startswith("https://"):
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.get(s)
                if resp.status_code == 200 and len(resp.content) > 200:
                    return resp.content
        except Exception:
            return None
        return None
    # Raw base64
    try:
        return base64.b64decode(s)
    except Exception:
        return None


def _center_face_vector(img: Image.Image) -> List[float]:
    w, h = img.size
    left = int(w * 0.2)
    top = int(h * 0.15)
    right = int(w * 0.8)
    bottom = int(h * 0.85)
    cropped = img.crop((left, top, max(left + 1, right), max(top + 1, bottom))).convert("L").resize((32, 32))
    pixels = list(cropped.getdata())
    mean = sum(pixels) / len(pixels)
    centered = [p - mean for p in pixels]
    norm = math.sqrt(sum(v * v for v in centered)) or 1.0
    return [v / norm for v in centered]


def _hist_vector(img: Image.Image) -> List[float]:
    gray = img.convert("L").resize((64, 64))
    hist = gray.histogram()  # 256 bins
    bins = [sum(hist[i * 16 : (i + 1) * 16]) for i in range(16)]
    norm = math.sqrt(sum(b * b for b in bins)) or 1.0
    return [b / norm for b in bins]


def _cosine(a: List[float], b: List[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


async def verify_live_selfie_against_references(
    live_selfie: Optional[str],
    reference_urls: List[str],
    captured_at: Optional[datetime] = None,
    capture_source: Optional[str] = None,
) -> Tuple[bool, float, str]:
    """
    Validate live selfie quality, liveness metadata, anti-replay, and 1-to-1 similarity
    against ONLY the logged-in student's registered reference photos.
    Returns (verified, best_score, message).
    """
    if not live_selfie or not live_selfie.strip():
        return False, 0.0, "Live selfie is required. Please snap a fresh live selfie using the front camera."

    if _is_stock_url(live_selfie):
        return False, 0.0, "Stock or placeholder images are not permitted for live attendance."

    if capture_source and capture_source != "live_camera":
        return False, 0.0, "Gallery images are not accepted. Attendance requires a live front-camera capture."

    if captured_at is not None:
        now_utc = datetime.now(timezone.utc)
        cap_utc = captured_at if captured_at.tzinfo else captured_at.replace(tzinfo=timezone.utc)
        age = (now_utc - cap_utc).total_seconds()
        if age > 120:
            return False, 0.0, "Captured selfie has expired (>120s old). Please snap a fresh live selfie."

    valid_refs = [u for u in (reference_urls or []) if u and not _is_stock_url(u)]
    if not valid_refs:
        return False, 0.0, "No valid registered face reference photos found for your account. Please enroll 6 face photos first."

    selfie_bytes = await _load_image_bytes(live_selfie)
    if not selfie_bytes:
        return False, 0.0, "Unable to decode live selfie image. Please retake the photo."

    try:
        selfie_img = Image.open(io.BytesIO(selfie_bytes)).convert("RGB")
    except Exception:
        return False, 0.0, "Invalid live selfie image format. Please retake using the camera."

    w, h = selfie_img.size
    if w < 100 or h < 100:
        return False, 0.0, f"Selfie resolution too low ({w}x{h}). Please retake in good lighting."

    stat = ImageStat.Stat(selfie_img.convert("L"))
    mean_luma = stat.mean[0]
    std_luma = stat.stddev[0]
    if mean_luma < 15 or mean_luma > 245:
        return False, 0.0, "Camera frame too dark or overexposed. Ensure your face is clearly lit."
    if std_luma < 10.0:
        return False, 0.0, "No face detail detected (blank or covered camera frame). Please uncover camera and look at the screen."

    selfie_hash = hashlib.sha256(selfie_bytes).hexdigest()
    selfie_vec = _center_face_vector(selfie_img)
    selfie_hist = _hist_vector(selfie_img)

    best_score = -1.0
    compared_count = 0

    for ref_url in valid_refs[:6]:
        ref_bytes = await _load_image_bytes(ref_url)
        if not ref_bytes:
            continue
        if hashlib.sha256(ref_bytes).hexdigest() == selfie_hash:
            return False, 0.0, "Replay detected: Live selfie cannot be identical to a stored reference file. Snap a fresh photo."
        try:
            ref_img = Image.open(io.BytesIO(ref_bytes)).convert("RGB")
        except Exception:
            continue

        compared_count += 1
        ncc = _cosine(selfie_vec, _center_face_vector(ref_img))
        hcorr = _cosine(selfie_hist, _hist_vector(ref_img))
        combined = max(0.0, min(1.0, 0.55 * ((ncc + 1.0) / 2.0) + 0.45 * hcorr))
        if combined > best_score:
            best_score = combined

    if compared_count == 0:
        return False, 0.0, "Could not retrieve your registered reference photos for comparison. Please re-enroll your 6 photos."

    if best_score < 0.40:
        return (
            False,
            round(best_score, 3),
            f"Face verification failed (match score {best_score:.2f} < 0.40). Please align your face inside the guide ring in good lighting."
        )

    return True, round(best_score, 3), f"Face verified against {compared_count} registered reference(s) (score: {best_score:.2f})."
