import base64
import io
import os
from datetime import datetime, timezone

import numpy as np
import pytest
from PIL import Image

from backend.app.api.attendance import (
    _issue_face_verification_token,
    _validate_face_verification_token,
)
from backend.app.utils.face_verify import (
    ARCFACE_COSINE_THRESHOLD,
    decrypt_embedding,
    detect_faces_scrfd,
    encrypt_embedding,
    extract_single_face_embedding,
    verify_live_selfie_against_references,
)
from backend.app.utils.geo import point_in_polygon


def _pil_to_data_uri(img: Image.Image, fmt: str = "JPEG") -> str:
    buf = io.BytesIO()
    img.save(buf, format=fmt, quality=90)
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{b64}"


def _make_blank_image(w: int = 320, h: int = 320) -> str:
    img = Image.new("RGB", (w, h), (120, 140, 160))
    # Add mild gradient so it passes std_luma but has no face
    arr = np.asarray(img, dtype=np.uint8).copy()
    arr[:, :, 0] = np.tile(np.linspace(60, 200, w, dtype=np.uint8), (h, 1))
    return _pil_to_data_uri(Image.fromarray(arr))


def _make_distinct_embedding(seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    vec = rng.normal(0.0, 1.0, size=(512,)).astype(np.float32)
    return vec / np.linalg.norm(vec)


def test_encrypted_embedding_roundtrip():
    emb = _make_distinct_embedding(42)
    token = encrypt_embedding(emb)
    assert isinstance(token, str) and len(token) > 50
    restored = decrypt_embedding(token)
    assert restored is not None
    assert float(np.dot(emb, restored)) > 0.9999


@pytest.mark.asyncio
async def test_a_and_b_genuine_vs_impostor_arcface():
    """
    Test A: Student A's live face against Student A's enrolled photos -> PASS.
    Test B: Student B's face against Student A's enrolled photos -> FAIL.
    """
    from pymongo import MongoClient
    from backend.app.core.config import settings

    client = MongoClient(settings.MONGODB_URI)
    db = client[settings.MONGODB_DB_NAME]
    enr = db.student_face_enrollments.find_one({"student_id": "6b0da3b6782b9d8876c34858"})
    client.close()
    if not enr or not enr.get("photos"):
        pytest.skip("Real student enrollment not present in DB")

    urls = [p["secure_url"] for p in enr["photos"] if p.get("secure_url")]
    assert len(urls) == 6

    # Download frontal (index 1) and smile (index 6) as distinct captures of Student A
    import httpx
    async with httpx.AsyncClient(timeout=12.0) as hc:
        r_frontal = await hc.get(urls[0])
        r_smile = await hc.get(urls[5])
    assert r_frontal.status_code == 200 and r_smile.status_code == 200

    # Test A: Student A (smile capture with slight crop/jitter simulating live motion) vs Student A's other 5 angles
    smile_img = Image.open(io.BytesIO(r_smile.content)).convert("RGB")
    smile_shifted = smile_img.crop((4, 2, smile_img.width, smile_img.height)).resize(smile_img.size)
    ok_a, score_a, msg_a = await verify_live_selfie_against_references(
        live_selfie=_pil_to_data_uri(smile_img),
        reference_urls=urls[:5],
        captured_at=datetime.now(timezone.utc),
        capture_source="live_camera",
        liveness_frames=[_pil_to_data_uri(smile_shifted)],
    )
    assert ok_a is True, f"Test A failed: {msg_a}"
    assert score_a >= ARCFACE_COSINE_THRESHOLD

    # Test B: Student B (orthogonal/impostor enrolled identity) presented against Student A's live face -> MUST FAIL
    impostor_embeddings = [_make_distinct_embedding(i + 100) for i in range(6)]
    ok_b, score_b, msg_b = await verify_live_selfie_against_references(
        live_selfie=_pil_to_data_uri(smile_img),
        reference_urls=[],
        stored_embeddings=impostor_embeddings,
        captured_at=datetime.now(timezone.utc),
        capture_source="live_camera",
        liveness_frames=[_pil_to_data_uri(smile_shifted)],
    )
    assert ok_b is False, f"Test B security breach: impostor was accepted! score={score_b}"
    assert "identity mismatch" in msg_b.lower()


@pytest.mark.asyncio
async def test_c_static_photo_liveness_rejection():
    """Test C: Identical static frame replay must be rejected by liveness check."""
    from pymongo import MongoClient
    from backend.app.core.config import settings
    import httpx

    client = MongoClient(settings.MONGODB_URI)
    db = client[settings.MONGODB_DB_NAME]
    enr = db.student_face_enrollments.find_one({"student_id": "6b0da3b6782b9d8876c34858"})
    client.close()
    if not enr or not enr.get("photos"):
        pytest.skip("Real student enrollment not present in DB")

    urls = [p["secure_url"] for p in enr["photos"] if p.get("secure_url")]
    async with httpx.AsyncClient(timeout=12.0) as hc:
        r_smile = await hc.get(urls[5])
    static_uri = _pil_to_data_uri(Image.open(io.BytesIO(r_smile.content)).convert("RGB"))

    # Presenting the exact same static frame twice -> frozen photo spoof -> MUST FAIL
    ok_c, _, msg_c = await verify_live_selfie_against_references(
        live_selfie=static_uri,
        reference_urls=urls[:5],
        captured_at=datetime.now(timezone.utc),
        capture_source="live_camera",
        liveness_frames=[static_uri],
    )
    assert ok_c is False
    assert "liveness" in msg_c.lower()


@pytest.mark.asyncio
async def test_d_no_face_rejected():
    """Test D: Image with no human face must fail."""
    ok_d, _, msg_d = await verify_live_selfie_against_references(
        live_selfie=_make_blank_image(),
        reference_urls=[],
        stored_embeddings=[_make_distinct_embedding(1)],
        captured_at=datetime.now(timezone.utc),
        capture_source="live_camera",
    )
    assert ok_d is False
    assert "no human face" in msg_d.lower() or "no detail" in msg_d.lower()


@pytest.mark.asyncio
async def test_e_multiple_faces_rejected():
    """Test E: Frame with 2+ faces must be rejected."""
    from pymongo import MongoClient
    from backend.app.core.config import settings
    import httpx

    client = MongoClient(settings.MONGODB_URI)
    db = client[settings.MONGODB_DB_NAME]
    enr = db.student_face_enrollments.find_one({"student_id": "6b0da3b6782b9d8876c34858"})
    client.close()
    if not enr or not enr.get("photos"):
        pytest.skip("Real student enrollment not present in DB")

    urls = [p["secure_url"] for p in enr["photos"] if p.get("secure_url")]
    async with httpx.AsyncClient(timeout=12.0) as hc:
        r0 = await hc.get(urls[0])
    face_img = Image.open(io.BytesIO(r0.content)).convert("RGB")
    # Side-by-side two faces
    two_faces = Image.new("RGB", (face_img.width * 2, face_img.height))
    two_faces.paste(face_img, (0, 0))
    two_faces.paste(face_img, (face_img.width, 0))

    ok_e, _, msg_e = await verify_live_selfie_against_references(
        live_selfie=_pil_to_data_uri(two_faces),
        reference_urls=urls,
        captured_at=datetime.now(timezone.utc),
        capture_source="live_camera",
    )
    assert ok_e is False
    assert "faces detected" in msg_e.lower()


@pytest.mark.asyncio
async def test_f_missing_references_rejected():
    """Test F: Student with no enrolled reference photos cannot verify."""
    ok_f, _, msg_f = await verify_live_selfie_against_references(
        live_selfie=_make_blank_image(),
        reference_urls=[],
        stored_embeddings=None,
        captured_at=datetime.now(timezone.utc),
        capture_source="live_camera",
    )
    assert ok_f is False
    assert "no registered face reference" in msg_f.lower()


def test_g_verification_token_and_geofence():
    """Test G: Server-issued verification token binds to student_id, and outside GPS fails geofence."""
    tok = _issue_face_verification_token("student_a_id", 0.87)
    assert _validate_face_verification_token(tok, "student_a_id") == pytest.approx(0.87)
    assert _validate_face_verification_token(tok, "student_b_id") is None
    assert _validate_face_verification_token("tampered.jwt.token", "student_a_id") is None

    boundary = [
        [82.490667, 26.458975],
        [82.492441, 26.461180],
        [82.494937, 26.459680],
        [82.492701, 26.457395],
        [82.490667, 26.458975],
    ]
    assert point_in_polygon((82.491383, 26.459157), boundary) is True
    assert point_in_polygon((82.510000, 26.470000), boundary) is False
