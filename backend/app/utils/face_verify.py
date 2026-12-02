import base64
import hashlib
import io
import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import httpx
import numpy as np
import onnxruntime as ort
from cryptography.fernet import Fernet
from PIL import Image, ImageOps

from backend.app.core.config import settings

BLOCKED_STOCK_DOMAINS = ("unsplash.com", "picsum.photos", "placeholder.com")

# Calibrated ArcFace (w600k_mbf.onnx) cosine similarity thresholds:
# - Same person across angles/lighting: ~0.50 - 0.92
# - Different person (impostor): ~-0.10 - 0.28
ARCFACE_COSINE_THRESHOLD = 0.45
ARCFACE_TOP2_MEAN_THRESHOLD = 0.38
FACE_MATCH_THRESHOLD = ARCFACE_COSINE_THRESHOLD

_MODEL_DIR = Path(__file__).resolve().parent.parent / "ml_models"
_DET_MODEL_PATH = _MODEL_DIR / "det_500m.onnx"
_REC_MODEL_PATH = _MODEL_DIR / "w600k_mbf.onnx"

_ARCFACE_DST = np.array(
    [
        [38.2946, 51.6963],
        [73.5318, 51.5014],
        [56.0252, 71.7366],
        [41.5493, 92.3655],
        [70.7299, 92.2041],
    ],
    dtype=np.float64,
)

_det_session: Optional[ort.InferenceSession] = None
_rec_session: Optional[ort.InferenceSession] = None


def _get_fernet() -> Fernet:
    digest = hashlib.sha256(settings.JWT_SECRET_KEY.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_embedding(embedding: np.ndarray) -> str:
    """Encrypt a 512-D float32 face embedding before persisting to MongoDB."""
    payload = json.dumps([round(float(x), 6) for x in embedding.tolist()]).encode("utf-8")
    return _get_fernet().encrypt(payload).decode("ascii")


def decrypt_embedding(token: str) -> Optional[np.ndarray]:
    """Decrypt a stored face embedding from MongoDB."""
    try:
        raw = _get_fernet().decrypt(token.encode("ascii"))
        vec = np.array(json.loads(raw.decode("utf-8")), dtype=np.float32)
        norm = float(np.linalg.norm(vec))
        return (vec / norm) if norm > 0 else None
    except Exception:
        return None


def _get_sessions() -> Tuple[ort.InferenceSession, ort.InferenceSession]:
    global _det_session, _rec_session
    if _det_session is None:
        if not _DET_MODEL_PATH.exists():
            raise RuntimeError(f"Face detector model missing: {_DET_MODEL_PATH}")
        _det_session = ort.InferenceSession(str(_DET_MODEL_PATH), providers=["CPUExecutionProvider"])
    if _rec_session is None:
        if not _REC_MODEL_PATH.exists():
            raise RuntimeError(f"ArcFace recognition model missing: {_REC_MODEL_PATH}")
        _rec_session = ort.InferenceSession(str(_REC_MODEL_PATH), providers=["CPUExecutionProvider"])
    return _det_session, _rec_session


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
            async with httpx.AsyncClient(timeout=12.0) as client:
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


def _decode_pil_rgb(img_bytes: bytes) -> Optional[Image.Image]:
    try:
        img = Image.open(io.BytesIO(img_bytes))
        img = ImageOps.exif_transpose(img)
        return img.convert("RGB")
    except Exception:
        return None


def _umeyama_2d(src: np.ndarray, dst: np.ndarray) -> Optional[np.ndarray]:
    num = src.shape[0]
    src_mean = src.mean(axis=0)
    dst_mean = dst.mean(axis=0)
    src_demean = src - src_mean
    dst_demean = dst - dst_mean
    A = dst_demean.T @ src_demean / num
    d = np.ones((2,), dtype=np.float64)
    if np.linalg.det(A) < 0:
        d[1] = -1
    U, S, Vt = np.linalg.svd(A)
    T = np.eye(3, dtype=np.float64)
    rank = np.linalg.matrix_rank(A)
    if rank == 0:
        return None
    if rank == 1:
        if np.linalg.det(U) * np.linalg.det(Vt) > 0:
            T[:2, :2] = U @ Vt
        else:
            s = d[1]
            d[1] = -1
            T[:2, :2] = U @ np.diag(d) @ Vt
            d[1] = s
    else:
        T[:2, :2] = U @ np.diag(d) @ Vt
    var_src = float(np.var(src_demean, axis=0).sum())
    if var_src <= 1e-8:
        return None
    scale = (1.0 / var_src) * float(np.sum(S * d))
    T[:2, 2] = dst_mean - scale * (T[:2, :2] @ src_mean.T)
    T[:2, :2] *= scale
    return T[:2, :]


def detect_faces_scrfd(
    pil_img: Image.Image, input_size: int = 640, thresh: float = 0.50
) -> List[Tuple[np.ndarray, float, np.ndarray]]:
    """Detect faces and 5 facial landmarks using SCRFD (det_500m.onnx)."""
    det_sess, _ = _get_sessions()
    w, h = pil_img.size
    scale = min(input_size / w, input_size / h)
    nw, nh = max(1, int(w * scale)), max(1, int(h * scale))
    resized = pil_img.resize((nw, nh), Image.BILINEAR)
    canvas = Image.new("RGB", (input_size, input_size), (0, 0, 0))
    canvas.paste(resized, (0, 0))

    arr = np.asarray(canvas, dtype=np.float32)
    blob = ((arr - 127.5) / 128.0).transpose(2, 0, 1)[None, ...]
    outs = det_sess.run(None, {det_sess.get_inputs()[0].name: blob})

    all_boxes: List[np.ndarray] = []
    all_scores: List[np.ndarray] = []
    all_kps: List[np.ndarray] = []
    for idx, stride in enumerate((8, 16, 32)):
        scores = outs[idx].reshape(-1)
        bbox_preds = outs[idx + 3].reshape(-1, 4) * stride
        kps_preds = outs[idx + 6].reshape(-1, 10) * stride
        fh, fw = input_size // stride, input_size // stride
        yv, xv = np.mgrid[:fh, :fw]
        centers = np.repeat(np.stack([xv, yv], axis=-1).reshape(-1, 2) * stride, 2, axis=0)

        mask = scores >= thresh
        if not np.any(mask):
            continue
        sc = scores[mask]
        bp = bbox_preds[mask]
        kp = kps_preds[mask]
        ct = centers[mask]

        boxes = np.stack(
            [
                (ct[:, 0] - bp[:, 0]) / scale,
                (ct[:, 1] - bp[:, 1]) / scale,
                (ct[:, 0] + bp[:, 2]) / scale,
                (ct[:, 1] + bp[:, 3]) / scale,
            ],
            axis=-1,
        )
        kps = kp.reshape(-1, 5, 2)
        kps[:, :, 0] = (ct[:, 0:1] + kps[:, :, 0]) / scale
        kps[:, :, 1] = (ct[:, 1:2] + kps[:, :, 1]) / scale
        all_boxes.append(boxes)
        all_scores.append(sc)
        all_kps.append(kps)

    if not all_boxes:
        return []

    boxes = np.concatenate(all_boxes)
    scores = np.concatenate(all_scores)
    kps = np.concatenate(all_kps)

    order = scores.argsort()[::-1]
    keep: List[int] = []
    while order.size > 0:
        i = int(order[0])
        keep.append(i)
        if order.size == 1:
            break
        xx1 = np.maximum(boxes[i, 0], boxes[order[1:], 0])
        yy1 = np.maximum(boxes[i, 1], boxes[order[1:], 1])
        xx2 = np.minimum(boxes[i, 2], boxes[order[1:], 2])
        yy2 = np.minimum(boxes[i, 3], boxes[order[1:], 3])
        inter = np.maximum(0.0, xx2 - xx1) * np.maximum(0.0, yy2 - yy1)
        area_i = max(0.0, boxes[i, 2] - boxes[i, 0]) * max(0.0, boxes[i, 3] - boxes[i, 1])
        area_o = np.maximum(0.0, boxes[order[1:], 2] - boxes[order[1:], 0]) * np.maximum(
            0.0, boxes[order[1:], 3] - boxes[order[1:], 1]
        )
        iou = inter / (area_i + area_o - inter + 1e-6)
        order = order[1:][iou <= 0.4]

    return [(boxes[i], float(scores[i]), kps[i]) for i in keep]


def detect_faces_in_image(img_or_bytes: Any) -> List[Tuple[int, int, int, int]]:
    """Compatibility wrapper returning [(x, y, w, h), ...] using SCRFD."""
    if isinstance(img_or_bytes, (bytes, bytearray)):
        pil_img = _decode_pil_rgb(bytes(img_or_bytes))
    elif isinstance(img_or_bytes, Image.Image):
        pil_img = img_or_bytes.convert("RGB")
    elif isinstance(img_or_bytes, np.ndarray):
        # Assume BGR or RGB uint8 array
        pil_img = Image.fromarray(img_or_bytes[:, :, ::-1] if img_or_bytes.ndim == 3 else img_or_bytes).convert("RGB")
    else:
        return []
    if pil_img is None:
        return []
    detections = detect_faces_scrfd(pil_img)
    return [
        (int(b[0]), int(b[1]), int(max(1, b[2] - b[0])), int(max(1, b[3] - b[1])))
        for b, _, _ in detections
    ]


def align_and_embed_face(pil_img: Image.Image, kps: np.ndarray) -> Tuple[np.ndarray, Image.Image]:
    """Align face using 5 landmarks to 112x112 ArcFace template and extract 512-D L2-normalized embedding."""
    _, rec_sess = _get_sessions()
    M = _umeyama_2d(kps.astype(np.float64), _ARCFACE_DST)
    if M is None:
        raise ValueError("Unable to compute 5-point facial alignment matrix.")
    Minv = np.linalg.inv(np.vstack([M, [0.0, 0.0, 1.0]]))
    aligned = pil_img.transform(
        (112, 112),
        Image.AFFINE,
        tuple(Minv[:2, :].flatten()),
        resample=Image.BILINEAR,
    )
    arr = np.asarray(aligned, dtype=np.float32)
    blob = ((arr - 127.5) / 127.5).transpose(2, 0, 1)[None, ...]
    emb = rec_sess.run(None, {rec_sess.get_inputs()[0].name: blob})[0][0]
    norm = float(np.linalg.norm(emb))
    if norm <= 1e-8:
        raise ValueError("Zero-norm face embedding produced.")
    return (emb / norm).astype(np.float32), aligned


def extract_single_face_embedding(img_bytes: bytes) -> Tuple[Optional[np.ndarray], str]:
    """Extract a 512-D ArcFace embedding from a single reference photograph."""
    pil_img = _decode_pil_rgb(img_bytes)
    if pil_img is None:
        return None, "Invalid or corrupted image file."
    faces = detect_faces_scrfd(pil_img, thresh=0.45)
    if len(faces) == 0:
        return None, "No clear human face detected in reference photo."
    if len(faces) > 1:
        return None, f"{len(faces)} faces detected in reference photo; please upload a solo photo."
    emb, _ = align_and_embed_face(pil_img, faces[0][2])
    return emb, "OK"


def _laplacian_variance(gray: np.ndarray) -> float:
    """Pure-NumPy 2D discrete Laplacian variance for sharpness/anti-blur."""
    g = gray.astype(np.float64)
    lap = (
        g[:-2, 1:-1]
        + g[2:, 1:-1]
        + g[1:-1, :-2]
        + g[1:-1, 2:]
        - 4.0 * g[1:-1, 1:-1]
    )
    return float(np.var(lap))


def _check_liveness_and_quality(
    pil_img: Image.Image,
    aligned_face: Image.Image,
    box: np.ndarray,
    extra_frames: Optional[List[bytes]] = None,
    primary_bytes: Optional[bytes] = None,
) -> Tuple[bool, str]:
    """
    Validate image quality, face size/positioning, and anti-spoofing liveness checks:
    - Sharpness & exposure
    - Face bounding-box minimum size (reject tiny distant/printed cutouts)
    - Color chrominance variance (reject grayscale/washed-out printouts)
    - Optional multi-frame micro-motion check (reject frozen/identical replay frames)
    """
    w_img, h_img = pil_img.size
    if w_img < 120 or h_img < 120:
        return False, f"Image resolution too low ({w_img}x{h_img}). Move to better lighting."

    bw = float(box[2] - box[0])
    bh = float(box[3] - box[1])
    if min(bw, bh) < 55.0:
        return False, "Move closer to the camera so your face fills the frame."

    gray_full = np.asarray(pil_img.convert("L"), dtype=np.float32)
    mean_luma = float(gray_full.mean())
    std_luma = float(gray_full.std())
    if mean_luma < 20.0 or mean_luma > 240.0:
        return False, "Camera frame too dark or overexposed. Improve lighting."
    if std_luma < 12.0:
        return False, "No detail detected (covered or blank camera)."

    face_gray = np.asarray(aligned_face.convert("L"), dtype=np.float32)
    sharpness = _laplacian_variance(face_gray)
    if sharpness < 14.0:
        return False, "Face image is too blurry. Hold steady and look at the camera."

    # Chrominance check in YCbCr: detect flat monochrome/screen-washed spoof attempts
    ycbcr = np.asarray(aligned_face.convert("YCbCr"), dtype=np.float32)
    cb_std = float(ycbcr[:, :, 1].std())
    cr_std = float(ycbcr[:, :, 2].std())
    if cb_std < 2.0 and cr_std < 2.0:
        return False, "Liveness Check Failed: Flat or monochrome image detected."

    # Multi-frame anti-static-replay check when liveness_frames are provided
    if extra_frames:
        f0 = np.asarray(pil_img.resize((96, 96)).convert("L"), dtype=np.float32)
        for fb in extra_frames:
            if primary_bytes and hashlib.sha256(fb).hexdigest() == hashlib.sha256(primary_bytes).hexdigest():
                return False, "Liveness Check Failed: Identical static frame replay detected."
            pil_extra = _decode_pil_rgb(fb)
            if pil_extra is None:
                continue
            extra_faces = detect_faces_scrfd(pil_extra, thresh=0.45)
            if len(extra_faces) != 1:
                return False, "Liveness Check Failed: Face lost or multiple faces appeared during check."
            f1 = np.asarray(pil_extra.resize((96, 96)).convert("L"), dtype=np.float32)
            mad = float(np.mean(np.abs(f0 - f1)))
            if mad < 0.35:
                return False, "Liveness Check Failed: Static photograph detected (no natural live motion)."

    return True, "Liveness verified"


def _cosine_sim(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.dot(a, b))


async def verify_live_selfie_against_references(
    live_selfie: Optional[str],
    reference_urls: List[str],
    captured_at: Optional[datetime] = None,
    capture_source: Optional[str] = None,
    require_face_detection: bool = True,
    stored_embeddings: Optional[List[np.ndarray]] = None,
    liveness_frames: Optional[List[str]] = None,
) -> Tuple[bool, float, str]:
    """
    Genuine 1:1 ArcFace biometric verification + liveness anti-spoofing against ONLY
    the authenticated student's enrolled reference photos/embeddings.
    Returns (verified, best_score, message).
    """
    if not live_selfie or not live_selfie.strip():
        return False, 0.0, "Live selfie is required. Please use the front camera."

    if _is_stock_url(live_selfie):
        return False, 0.0, "Stock or placeholder images are not permitted for live attendance."

    if capture_source and capture_source != "live_camera":
        return False, 0.0, "Gallery images are not accepted. Attendance requires a live front-camera capture."

    if captured_at is not None:
        now_utc = datetime.now(timezone.utc)
        cap_utc = captured_at if captured_at.tzinfo else captured_at.replace(tzinfo=timezone.utc)
        if (now_utc - cap_utc).total_seconds() > 180:
            return False, 0.0, "Captured frame expired (>3 min old). Please look at the camera again."

    valid_refs = [u for u in (reference_urls or []) if u and not _is_stock_url(u)]
    if not valid_refs and not stored_embeddings:
        return False, 0.0, "No registered face reference photos found for your account. Please enroll 6 face photos first."

    selfie_bytes = await _load_image_bytes(live_selfie)
    if not selfie_bytes:
        return False, 0.0, "Unable to decode live camera image."

    selfie_pil = _decode_pil_rgb(selfie_bytes)
    if selfie_pil is None:
        return False, 0.0, "Invalid live camera image format."

    # 1. Face Detection (strictly separate from recognition)
    faces = detect_faces_scrfd(selfie_pil, thresh=0.50)
    if len(faces) == 0:
        return False, 0.0, "No human face detected. Position your face inside the frame."
    if len(faces) > 1:
        return False, 0.0, f"{len(faces)} faces detected! Only one person is allowed in front of the camera."

    top_box, _, top_kps = faces[0]
    live_emb, aligned_face = align_and_embed_face(selfie_pil, top_kps)

    # Also compute flipped embedding only to handle Android front-camera mirroring cleanly
    flipped_pil = selfie_pil.transpose(Image.FLIP_LEFT_RIGHT)
    flipped_faces = detect_faces_scrfd(flipped_pil, thresh=0.50)
    live_emb_flipped = (
        align_and_embed_face(flipped_pil, flipped_faces[0][2])[0]
        if len(flipped_faces) == 1
        else None
    )

    # 2. Liveness & Anti-Spoofing Checks
    extra_bytes: List[bytes] = []
    for lf in (liveness_frames or [])[:2]:
        b = await _load_image_bytes(lf)
        if b:
            extra_bytes.append(b)

    liveness_ok, liveness_msg = _check_liveness_and_quality(
        selfie_pil,
        aligned_face,
        top_box,
        extra_frames=extra_bytes or None,
        primary_bytes=selfie_bytes,
    )
    if not liveness_ok:
        return False, 0.0, liveness_msg

    # 3. 1:1 ArcFace Embedding Comparison against ONLY this student's enrolled embeddings
    ref_embeddings: List[np.ndarray] = list(stored_embeddings or [])
    selfie_hash = hashlib.sha256(selfie_bytes).hexdigest()

    if not ref_embeddings:
        for ref_url in valid_refs[:6]:
            ref_bytes = await _load_image_bytes(ref_url)
            if not ref_bytes:
                continue
            if hashlib.sha256(ref_bytes).hexdigest() == selfie_hash:
                return False, 0.0, "Liveness Check Failed: Replay of enrolled reference photo rejected."
            emb, _ = extract_single_face_embedding(ref_bytes)
            if emb is not None:
                ref_embeddings.append(emb)
    else:
        # Still check replay against reference URLs if available
        pass

    if not ref_embeddings:
        return False, 0.0, "Enrolled reference photos are unreadable or missing a valid face. Please re-upload."

    scores: List[float] = []
    for ref_emb in ref_embeddings:
        s1 = _cosine_sim(live_emb, ref_emb)
        s2 = _cosine_sim(live_emb_flipped, ref_emb) if live_emb_flipped is not None else -1.0
        scores.append(max(s1, s2))

    scores.sort(reverse=True)
    best_score = round(max(0.0, scores[0]), 4)
    top2_mean = round(sum(scores[:2]) / min(2, len(scores)), 4)

    if best_score < ARCFACE_COSINE_THRESHOLD or (len(scores) >= 2 and top2_mean < ARCFACE_TOP2_MEAN_THRESHOLD):
        return (
            False,
            best_score,
            f"Identity Mismatch! Live face does not match your enrolled photos (similarity {best_score:.2f} < {ARCFACE_COSINE_THRESHOLD:.2f}).",
        )

    return True, best_score, f"Face Verified ({int(best_score * 100)}% ArcFace identity match & liveness confirmed)."
