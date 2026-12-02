import base64
import hashlib
from datetime import datetime, timezone
from typing import List, Optional, Tuple
import cv2
import httpx
import numpy as np


BLOCKED_STOCK_DOMAINS = ("unsplash.com", "picsum.photos", "placeholder.com")
FACE_MATCH_THRESHOLD = 0.58

_CASCADE_CLS = getattr(cv2, "CascadeClassifier", None) or getattr(getattr(cv2, "objdetect", None), "CascadeClassifier", None)
_HAAR_DIR = getattr(getattr(cv2, "data", None), "haarcascades", None)
_FACE_CASCADE = (
    _CASCADE_CLS(_HAAR_DIR + "haarcascade_frontalface_default.xml")
    if (_CASCADE_CLS is not None and _HAAR_DIR)
    else None
)
_CLAHE = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))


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
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(s)
                if resp.status_code == 200 and len(resp.content) > 200:
                    return resp.content
        except Exception:
            return None
        return None
    try:
        return base64.b64decode(s)
    except Exception:
        return None


def _decode_bgr(img_bytes: bytes) -> Optional[np.ndarray]:
    arr = np.frombuffer(img_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    return img


def detect_faces_in_image(bgr_img: np.ndarray) -> List[Tuple[int, int, int, int]]:
    if _FACE_CASCADE is None:
        return []
    gray = cv2.cvtColor(bgr_img, cv2.COLOR_BGR2GRAY)
    gray = cv2.equalizeHist(gray)
    faces = _FACE_CASCADE.detectMultiScale(
        gray,
        scaleFactor=1.1,
        minNeighbors=5,
        minSize=(50, 50),
    )
    if len(faces) == 0:
        return []
    return [(int(x), int(y), int(w), int(h)) for (x, y, w, h) in faces]


def _extract_aligned_face(bgr_img: np.ndarray, box: Optional[Tuple[int, int, int, int]] = None) -> np.ndarray:
    h_img, w_img = bgr_img.shape[:2]
    if box is not None:
        x, y, w, h = box
        pad_x = int(w * 0.08)
        pad_y = int(h * 0.08)
        x1 = max(0, x - pad_x)
        y1 = max(0, y - pad_y)
        x2 = min(w_img, x + w + pad_x)
        y2 = min(h_img, y + h + pad_y)
        crop = bgr_img[y1:y2, x1:x2]
    else:
        # Center crop fallback for angled reference photos (left/right/up/down)
        crop = bgr_img[int(h_img * 0.15):int(h_img * 0.85), int(w_img * 0.2):int(w_img * 0.8)]
    gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
    resized = cv2.resize(gray, (64, 64), interpolation=cv2.INTER_AREA)
    return _CLAHE.apply(resized)


def _cosine_nonneg(a: np.ndarray, b: np.ndarray) -> float:
    na = float(np.linalg.norm(a))
    nb = float(np.linalg.norm(b))
    if na == 0.0 or nb == 0.0:
        return 0.0
    sim = float(np.dot(a, b) / (na * nb))
    return max(0.0, min(1.0, sim))


def _score_pair(face_a: np.ndarray, face_b: np.ndarray) -> float:
    # Smooth slightly to reduce camera sensor noise while preserving facial geometry
    sa = cv2.GaussianBlur(face_a, (3, 3), 0)
    sb = cv2.GaussianBlur(face_b, (3, 3), 0)

    # 1. Zero-mean structural similarity on 32x32 downsampled crop
    va = cv2.resize(sa, (32, 32), interpolation=cv2.INTER_AREA).astype(np.float32).flatten()
    vb = cv2.resize(sb, (32, 32), interpolation=cv2.INTER_AREA).astype(np.float32).flatten()
    va -= va.mean()
    vb -= vb.mean()
    struct_sim = _cosine_nonneg(va, vb)

    # 2. Sobel edge-gradient similarity (facial contours: eyes, nose, mouth)
    ga_x = cv2.Sobel(sa, cv2.CV_32F, 1, 0, ksize=3)
    ga_y = cv2.Sobel(sa, cv2.CV_32F, 0, 1, ksize=3)
    gb_x = cv2.Sobel(sb, cv2.CV_32F, 1, 0, ksize=3)
    gb_y = cv2.Sobel(sb, cv2.CV_32F, 0, 1, ksize=3)
    mag_a = cv2.resize(cv2.magnitude(ga_x, ga_y), (32, 32), interpolation=cv2.INTER_AREA).flatten()
    mag_b = cv2.resize(cv2.magnitude(gb_x, gb_y), (32, 32), interpolation=cv2.INTER_AREA).flatten()
    edge_sim = _cosine_nonneg(mag_a, mag_b)

    # 3. 4x4 spatial grid intensity histogram similarity
    hist_a = []
    hist_b = []
    for r in range(4):
        for c in range(4):
            cell_a = sa[r * 16:(r + 1) * 16, c * 16:(c + 1) * 16]
            cell_b = sb[r * 16:(r + 1) * 16, c * 16:(c + 1) * 16]
            ha = cv2.calcHist([cell_a], [0], None, [8], [0, 256]).flatten()
            hb = cv2.calcHist([cell_b], [0], None, [8], [0, 256]).flatten()
            hist_a.extend(ha)
            hist_b.extend(hb)
    grid_sim = _cosine_nonneg(np.array(hist_a, dtype=np.float32), np.array(hist_b, dtype=np.float32))

    return round(0.40 * struct_sim + 0.40 * edge_sim + 0.20 * grid_sim, 3)


def _compare_face_crops(face_a: np.ndarray, face_b: np.ndarray) -> float:
    # Handle front-camera horizontal mirroring, slight +/-3px head shift, and +/-10% distance scale
    h, w = face_a.shape[:2]
    candidates = [face_a, cv2.flip(face_a, 1)]
    best = 0.0
    for base in candidates:
        for scale in (0.90, 1.0, 1.10):
            if scale != 1.0:
                nh, nw = int(h * scale), int(w * scale)
                scaled = cv2.resize(base, (nw, nh), interpolation=cv2.INTER_AREA)
                if scale > 1.0:
                    y0 = (nh - h) // 2
                    x0 = (nw - w) // 2
                    proc = scaled[y0 : y0 + h, x0 : x0 + w]
                else:
                    pad_y = (h - nh) // 2
                    pad_x = (w - nw) // 2
                    proc = cv2.copyMakeBorder(
                        scaled, pad_y, h - nh - pad_y, pad_x, w - nw - pad_x, cv2.BORDER_REPLICATE
                    )
            else:
                proc = base

            for dy in (-3, 0, 3):
                for dx in (-3, 0, 3):
                    if dx == 0 and dy == 0:
                        s = _score_pair(proc, face_b)
                    else:
                        M = np.float32([[1, 0, dx], [0, 1, dy]])
                        shifted = cv2.warpAffine(proc, M, (w, h), borderMode=cv2.BORDER_REPLICATE)
                        s = _score_pair(shifted, face_b)
                    if s > best:
                        best = s
    return best


async def verify_live_selfie_against_references(
    live_selfie: Optional[str],
    reference_urls: List[str],
    captured_at: Optional[datetime] = None,
    capture_source: Optional[str] = None,
    require_face_detection: bool = True,
) -> Tuple[bool, float, str]:
    """
    Validate live selfie quality, single human face detection, anti-replay,
    and 1-to-1 facial similarity against ONLY the logged-in student's registered photos.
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
        if (now_utc - cap_utc).total_seconds() > 180:
            return False, 0.0, "Captured selfie has expired (>3 min old). Please snap a fresh live selfie."

    valid_refs = [u for u in (reference_urls or []) if u and not _is_stock_url(u)]
    if not valid_refs:
        return False, 0.0, "No registered face reference photos found for your account. Please enroll 6 face photos first."

    selfie_bytes = await _load_image_bytes(live_selfie)
    if not selfie_bytes:
        return False, 0.0, "Unable to decode live selfie image. Please retake the photo."

    selfie_bgr = _decode_bgr(selfie_bytes)
    if selfie_bgr is None:
        return False, 0.0, "Invalid live selfie image format. Please retake using the camera."

    h, w = selfie_bgr.shape[:2]
    if w < 100 or h < 100:
        return False, 0.0, f"Selfie resolution too low ({w}x{h}). Please retake in good lighting."

    gray = cv2.cvtColor(selfie_bgr, cv2.COLOR_BGR2GRAY)
    mean_luma = float(gray.mean())
    std_luma = float(gray.std())
    if mean_luma < 18 or mean_luma > 242:
        return False, 0.0, "Camera frame too dark or overexposed. Ensure your face is clearly lit."
    if std_luma < 10.0:
        return False, 0.0, "No detail detected (covered or blank camera). Uncover camera and look at the screen."

    selfie_box: Optional[Tuple[int, int, int, int]] = None
    if require_face_detection and _FACE_CASCADE is not None:
        faces = detect_faces_in_image(selfie_bgr)
        if len(faces) == 0:
            return False, 0.0, "No human face detected in live selfie. Look directly at the front camera."
        if len(faces) > 1:
            return False, 0.0, f"{len(faces)} faces detected in frame! Only one student is allowed in the attendance selfie."
        selfie_box = faces[0]

    selfie_face = _extract_aligned_face(selfie_bgr, selfie_box)
    sharpness = float(cv2.Laplacian(selfie_face, cv2.CV_64F).var())
    if sharpness < 12.0:
        return False, 0.0, "Selfie is too blurry. Hold the phone steady and retake."

    selfie_hash = hashlib.sha256(selfie_bytes).hexdigest()
    best_score = 0.0
    compared_count = 0

    for ref_url in valid_refs[:6]:
        ref_bytes = await _load_image_bytes(ref_url)
        if not ref_bytes:
            continue
        if hashlib.sha256(ref_bytes).hexdigest() == selfie_hash:
            return False, 0.0, "Replay detected: Live selfie cannot be identical to a stored reference file."
        ref_bgr = _decode_bgr(ref_bytes)
        if ref_bgr is None:
            continue

        ref_faces = detect_faces_in_image(ref_bgr) if require_face_detection else []
        ref_box = max(ref_faces, key=lambda b: b[2] * b[3]) if ref_faces else None
        ref_face = _extract_aligned_face(ref_bgr, ref_box)

        compared_count += 1
        score = _compare_face_crops(selfie_face, ref_face)
        if score > best_score:
            best_score = score

    if compared_count == 0:
        return False, 0.0, "Could not retrieve your registered reference photos for comparison. Please re-enroll."

    if best_score < FACE_MATCH_THRESHOLD:
        return (
            False,
            best_score,
            f"Face mismatch! Live selfie does not match your registered photos (score {best_score:.2f} < {FACE_MATCH_THRESHOLD:.2f})."
        )

    return True, best_score, f"Face verified against {compared_count} reference photo(s) (Match: {int(best_score * 100)}%)."
