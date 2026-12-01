"""Auth routes served by the main API.

The mobile app used to call a separate host (api.billnest.space) that has no DNS
record, so every login failed with Axios "Network Error" before a response existed.
These routes match the Node auth service contract and use the same users collection.
"""
import hashlib
import logging
import re
import secrets
from datetime import datetime, timedelta, timezone

import bcrypt
import httpx
from bson import ObjectId
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from backend.app.core.config import settings
from backend.app.core.database import get_database
from backend.app.core.security import create_access_token, decode_access_token

logger = logging.getLogger("hostelos.auth")
router = APIRouter(prefix="/auth", tags=["Authentication"])


def _json(status_code: int, body: dict) -> JSONResponse:
    return JSONResponse(status_code=status_code, content=body)


def _db_or_error():
    db = get_database()
    if db is None:
        return None, _json(503, {
            "success": False,
            "message": "Database is unavailable. Please try again in a moment.",
        })
    return db, None


def _check_password(plain: str, hashed) -> bool:
    if not plain or not hashed:
        return False
    try:
        hashed_bytes = hashed.encode("utf-8") if isinstance(hashed, str) else hashed
        return bcrypt.checkpw(plain.encode("utf-8"), hashed_bytes)
    except Exception:
        return False


def _hash_password(plain: str) -> str:
    return bcrypt.hashpw(plain.encode("utf-8"), bcrypt.gensalt(12)).decode("utf-8")


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _exact_regex(value: str) -> dict:
    return {"$regex": f"^{re.escape(value)}$", "$options": "i"}


def public_user(user: dict) -> dict:
    return {
        "id": str(user["_id"]),
        "email": user.get("email"),
        "full_name": user.get("full_name"),
        "role": user.get("role"),
        "staff_id": user.get("staff_id"),
        "student_id": user.get("student_id"),
        "hostel_id": user.get("hostel_id"),
        "assigned_hostels": user.get("assigned_hostels") or [],
        "room_number": user.get("room_number"),
        "bed_number": user.get("bed_number"),
        "registration_number": user.get("registration_number"),
        "employee_id": user.get("employee_id"),
        "phone_number": user.get("phone_number"),
        "profile_photo_url": user.get("profile_photo_url"),
        "face_reference_photos": user.get("face_reference_photos") or [],
        "biometric_consent": bool(user.get("biometric_consent")),
        "permissions": user.get("permissions") or [],
        "approval_status": user.get("approval_status") or "approved",
    }


def _issue_access_token(user: dict) -> str:
    return create_access_token({
        "userId": str(user["_id"]),
        "email": user.get("email"),
        "role": user.get("role"),
        "hostelId": user.get("hostel_id"),
        "fullName": user.get("full_name"),
        "permissions": user.get("permissions") or [],
    })


async def _create_refresh_session(db, user_id, device_info: str, ip_address: str) -> str:
    raw = secrets.token_hex(40)
    await db.refresh_sessions.insert_one({
        "user_id": user_id if isinstance(user_id, ObjectId) else ObjectId(str(user_id)),
        "refresh_token_hash": _hash_token(raw),
        "device_info": device_info or "Mobile Device",
        "ip_address": ip_address or "",
        "is_revoked": False,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=settings.JWT_REFRESH_TOKEN_EXPIRE_DAYS),
        "created_at": datetime.now(timezone.utc),
        "last_used_at": datetime.now(timezone.utc),
    })
    return raw


def _client_meta(request: Request) -> tuple:
    forwarded = request.headers.get("x-forwarded-for", "")
    ip_address = forwarded.split(",")[0].strip() if forwarded else (request.client.host if request.client else "")
    device_info = request.headers.get("user-agent") or "Mobile Device"
    return device_info, ip_address


async def _find_login_user(db, raw_id: str):
    return await db.users.find_one({
        "$or": [
            {"email": raw_id.lower()},
            {"registration_number": _exact_regex(raw_id)},
            {"student_id": _exact_regex(raw_id)},
            {"staff_id": _exact_regex(raw_id)},
        ]
    })


@router.post("/login")
async def login(request: Request):
    db, err = _db_or_error()
    if err:
        return err
    body = await request.json()
    raw_id = str(body.get("identifier") or body.get("email") or "").strip()
    password = body.get("password") or ""
    if not raw_id or not password:
        return _json(400, {"success": False, "message": "Email/Registration Number and password are required"})

    user = await _find_login_user(db, raw_id)
    if not user or user.get("is_deleted"):
        return _json(401, {"success": False, "message": "Invalid email or password"})

    if user.get("approval_status") == "pending_approval":
        return _json(403, {
            "success": False,
            "code": "PENDING_APPROVAL",
            "message": "Your staff account is pending Super Admin approval. You cannot log in until approved.",
        })
    if user.get("approval_status") == "rejected":
        return _json(403, {
            "success": False,
            "code": "ACCOUNT_REJECTED",
            "message": "Your registration request was rejected by administration.",
        })
    if user.get("is_active") is False:
        return _json(403, {
            "success": False,
            "code": "ACCOUNT_INACTIVE",
            "message": "Account has been deactivated or suspended. Please contact hostel administration.",
        })
    if not _check_password(password, user.get("password_hash")):
        return _json(401, {"success": False, "message": "Invalid email or password"})

    device_info, ip_address = _client_meta(request)
    history = list(user.get("login_history") or [])
    history.insert(0, {
        "timestamp": datetime.now(timezone.utc),
        "ip_address": ip_address,
        "device_info": device_info,
    })
    await db.users.update_one(
        {"_id": user["_id"]},
        {"$set": {"last_login_at": datetime.now(timezone.utc), "login_history": history[:25]}},
    )

    access_token = _issue_access_token(user)
    refresh_token = await _create_refresh_session(db, user["_id"], device_info, ip_address)
    return _json(200, {
        "success": True,
        "message": "Login successful",
        "access_token": access_token,
        "refresh_token": refresh_token,
        "user": public_user(user),
    })


@router.post("/refresh")
async def refresh_token(request: Request):
    db, err = _db_or_error()
    if err:
        return err
    body = await request.json()
    raw = body.get("refresh_token")
    if not raw:
        return _json(400, {"success": False, "message": "Refresh token is required"})

    now = datetime.now(timezone.utc)
    session = await db.refresh_sessions.find_one({
        "refresh_token_hash": _hash_token(raw),
        "is_revoked": False,
        "expires_at": {"$gt": now},
    })
    if not session:
        return _json(401, {"success": False, "message": "Invalid or expired refresh token"})

    await db.refresh_sessions.update_one({"_id": session["_id"]}, {"$set": {"is_revoked": True}})
    user = await db.users.find_one({"_id": session["user_id"]})
    if not user or user.get("is_deleted") or user.get("is_active") is False:
        return _json(401, {"success": False, "message": "User not found, inactive, or not approved"})
    if user.get("approval_status") in ("pending_approval", "rejected"):
        return _json(401, {"success": False, "message": "User not found, inactive, or not approved"})

    device_info, ip_address = _client_meta(request)
    new_refresh = await _create_refresh_session(db, user["_id"], device_info, ip_address)
    return _json(200, {
        "success": True,
        "access_token": _issue_access_token(user),
        "refresh_token": new_refresh,
    })


@router.post("/logout")
async def logout(request: Request):
    db, err = _db_or_error()
    if err:
        return err
    body = {}
    try:
        body = await request.json()
    except Exception:
        body = {}
    raw = (body or {}).get("refresh_token")
    if raw:
        await db.refresh_sessions.update_one(
            {"refresh_token_hash": _hash_token(raw)},
            {"$set": {"is_revoked": True}},
        )
    return _json(200, {"success": True, "message": "Logged out successfully"})


@router.get("/me")
async def get_me(request: Request):
    db, err = _db_or_error()
    if err:
        return err
    header = request.headers.get("authorization") or ""
    if not header.startswith("Bearer "):
        return _json(401, {"success": False, "message": "Authentication token missing or invalid format (Bearer token required)"})
    try:
        payload = decode_access_token(header.split(" ", 1)[1])
    except Exception:
        return _json(401, {"success": False, "message": "Invalid token"})
    user_id = payload.get("userId") or payload.get("sub")
    try:
        user = await db.users.find_one({"_id": ObjectId(str(user_id))})
    except Exception:
        user = None
    if not user or user.get("is_active") is False:
        return _json(401, {"success": False, "message": "Account not found or has been deactivated"})
    profile = public_user(user)
    created_at = user.get("created_at")
    if isinstance(created_at, datetime):
        profile["created_at"] = created_at.isoformat()
    elif created_at is not None:
        profile["created_at"] = str(created_at)
    return _json(200, {"success": True, "user": profile})


async def _send_otp_email(to_email: str, otp: str, purpose: str):
    if not settings.RESEND_API_KEY:
        raise RuntimeError("EMAIL_NOT_CONFIGURED")
    minutes = max(1, round(settings.OTP_EXPIRY_SECONDS / 60))
    async with httpx.AsyncClient(timeout=12) as client:
        response = await client.post(
            "https://api.resend.com/emails",
            headers={"Authorization": f"Bearer {settings.RESEND_API_KEY}"},
            json={
                "from": settings.EMAIL_FROM,
                "to": [to_email],
                "subject": f"HostelOS - {otp} is your {purpose} code",
                "text": f"Your HostelOS {purpose} code is {otp}. It expires in {minutes} minutes.",
            },
        )
    if response.status_code >= 400:
        logger.warning("Resend rejected OTP email: %s", response.text[:300])
        raise RuntimeError("EMAIL_DELIVERY_FAILED")


async def _issue_email_otp(db, email: str, purpose: str):
    clean = email.lower().strip()
    if "@" not in clean:
        return _json(400, {"success": False, "message": "Valid official email address is required"})

    if purpose == "registration":
        approved = await db.approved_users.find_one({"official_email": clean})
        if not approved:
            return _json(403, {
                "success": False,
                "code": "NOT_APPROVED",
                "message": "This email is not approved by the college administration for registration.",
            })
        if approved.get("account_status") == "registered":
            return _json(409, {
                "success": False,
                "code": "ALREADY_REGISTERED",
                "message": "An account is already registered with this email. Please log in.",
            })
    elif purpose in ("password_reset", "login_otp"):
        existing = await db.users.find_one({"email": clean})
        if not existing:
            return _json(404, {"success": False, "message": "No active account found with this email address."})

    latest = await db.otp_verifications.find_one(
        {"identifier": clean, "type": "email"},
        sort=[("created_at", -1)],
    )
    if latest and latest.get("created_at"):
        created = latest["created_at"]
        if created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        elapsed = (datetime.now(timezone.utc) - created).total_seconds()
        if elapsed < settings.OTP_RESEND_COOLDOWN:
            wait_sec = int(settings.OTP_RESEND_COOLDOWN - elapsed) + 1
            return _json(429, {
                "success": False,
                "code": "COOLDOWN_ACTIVE",
                "message": f"Please wait {wait_sec} seconds before requesting a new verification code.",
            })

    raw_otp = f"{secrets.randbelow(900000) + 100000}"
    otp_hash = _hash_token(raw_otp)
    now = datetime.now(timezone.utc)
    await db.otp_verifications.delete_many({"identifier": clean, "type": "email", "is_verified": False})
    await db.otp_verifications.insert_one({
        "identifier": clean,
        "type": "email",
        "otp_hash": otp_hash,
        "attempts": 0,
        "is_verified": False,
        "expires_at": now + timedelta(seconds=settings.OTP_EXPIRY_SECONDS),
        "created_at": now,
    })
    purpose_text = "Password Reset" if purpose == "password_reset" else "Account Verification"
    try:
        await _send_otp_email(clean, raw_otp, purpose_text)
    except RuntimeError as exc:
        await db.otp_verifications.delete_one({"identifier": clean, "type": "email", "otp_hash": otp_hash})
        if str(exc) == "EMAIL_NOT_CONFIGURED":
            return _json(503, {
                "success": False,
                "code": "EMAIL_NOT_CONFIGURED",
                "message": "Email service is not configured on the server. Set RESEND_API_KEY and EMAIL_FROM.",
            })
        return _json(502, {
            "success": False,
            "code": "EMAIL_DELIVERY_FAILED",
            "message": "Unable to deliver verification email right now. Please try again later.",
        })
    return _json(200, {
        "success": True,
        "message": "Verification code sent to your official email.",
        "expiry_seconds": settings.OTP_EXPIRY_SECONDS,
    })


@router.post("/send-email-otp")
async def send_email_otp(request: Request):
    db, err = _db_or_error()
    if err:
        return err
    body = await request.json()
    return await _issue_email_otp(db, str(body.get("email") or ""), str(body.get("purpose") or "registration"))


@router.post("/forgot-password")
async def forgot_password(request: Request):
    db, err = _db_or_error()
    if err:
        return err
    body = await request.json()
    return await _issue_email_otp(db, str(body.get("email") or ""), "password_reset")


@router.post("/verify-email-otp")
async def verify_email_otp(request: Request):
    db, err = _db_or_error()
    if err:
        return err
    body = await request.json()
    email = str(body.get("email") or "").lower().strip()
    otp = str(body.get("otp") or "").strip()
    if not email or not otp:
        return _json(400, {"success": False, "message": "Email and 6-digit OTP code are required"})

    record = await db.otp_verifications.find_one(
        {"identifier": email, "type": "email", "is_verified": False},
        sort=[("created_at", -1)],
    )
    if not record:
        return _json(400, {
            "success": False,
            "code": "OTP_NOT_FOUND",
            "message": "No active verification code found or code already used. Please request a new one.",
        })
    expires_at = record.get("expires_at")
    if expires_at and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if not expires_at or datetime.now(timezone.utc) > expires_at:
        await db.otp_verifications.delete_one({"_id": record["_id"]})
        return _json(400, {"success": False, "code": "OTP_EXPIRED", "message": "Verification code has expired. Please request a new one."})
    if int(record.get("attempts") or 0) >= settings.OTP_MAX_ATTEMPTS:
        await db.otp_verifications.delete_one({"_id": record["_id"]})
        return _json(429, {"success": False, "code": "MAX_ATTEMPTS_EXCEEDED", "message": "Maximum verification attempts exceeded. Code has been invalidated."})
    if _hash_token(otp) != record.get("otp_hash"):
        attempts = int(record.get("attempts") or 0) + 1
        await db.otp_verifications.update_one({"_id": record["_id"]}, {"$set": {"attempts": attempts}})
        remaining = settings.OTP_MAX_ATTEMPTS - attempts
        return _json(400, {"success": False, "code": "INVALID_OTP", "message": f"Invalid verification code. {remaining} attempt(s) remaining."})
    await db.otp_verifications.update_one({"_id": record["_id"]}, {"$set": {"is_verified": True}})
    return _json(200, {"success": True, "message": "Email verified successfully."})


@router.post("/reset-password")
async def reset_password(request: Request):
    db, err = _db_or_error()
    if err:
        return err
    body = await request.json()
    email = str(body.get("email") or "").lower().strip()
    otp = str(body.get("otp") or "").strip()
    new_password = body.get("new_password") or ""
    if not email or not otp or not new_password:
        return _json(400, {"success": False, "message": "Email, OTP, and new password are required"})
    if len(new_password) < 8:
        return _json(400, {"success": False, "message": "Password must be at least 8 characters long"})

    record = await db.otp_verifications.find_one({"identifier": email, "type": "email"}, sort=[("created_at", -1)])
    expires_at = record.get("expires_at") if record else None
    if expires_at and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if not record or not expires_at or datetime.now(timezone.utc) > expires_at or _hash_token(otp) != record.get("otp_hash"):
        return _json(400, {"success": False, "message": "Invalid or expired OTP"})

    user = await db.users.find_one({"email": email})
    if not user:
        return _json(404, {"success": False, "message": "User not found"})
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"password_hash": _hash_password(new_password)}})
    await db.otp_verifications.delete_one({"_id": record["_id"]})
    await db.refresh_sessions.update_many({"user_id": user["_id"], "is_revoked": False}, {"$set": {"is_revoked": True}})
    return _json(200, {"success": True, "message": "Password reset successful. Please log in with your new password."})


@router.post("/register")
async def register(request: Request):
    db, err = _db_or_error()
    if err:
        return err
    body = await request.json()
    email = str(body.get("email") or "").lower().strip()
    password = body.get("password") or ""
    if not email or not password:
        return _json(400, {"success": False, "message": "Email and password are required"})
    if len(password) < 8:
        return _json(400, {"success": False, "message": "Password must be at least 8 characters long"})

    approved = await db.approved_users.find_one({"official_email": email})
    if not approved:
        return _json(403, {
            "success": False,
            "code": "NOT_APPROVED",
            "message": "This email is not approved for registration by the college administration.",
        })
    if approved.get("account_status") == "registered":
        return _json(409, {
            "success": False,
            "code": "ALREADY_REGISTERED",
            "message": "An account is already registered with this email. Please log in.",
        })
    verified = await db.otp_verifications.find_one(
        {"identifier": email, "type": "email", "is_verified": True},
        sort=[("created_at", -1)],
    )
    if not verified:
        return _json(400, {
            "success": False,
            "code": "OTP_NOT_VERIFIED",
            "message": "Email verification code has not been verified yet.",
        })
    if await db.users.find_one({"email": email}):
        return _json(409, {"success": False, "message": "User account already exists."})

    photos = body.get("photos") if isinstance(body.get("photos"), list) else []
    now = datetime.now(timezone.utc)
    doc = {
        "email": email,
        "password_hash": _hash_password(password),
        "full_name": approved.get("full_name"),
        "role": approved.get("user_type") or "student",
        "hostel_id": approved.get("assigned_hostel"),
        "room_number": approved.get("room_number"),
        "registration_number": approved.get("registration_number"),
        "employee_id": approved.get("employee_id"),
        "phone_number": body.get("phone_number") or approved.get("phone_number"),
        "profile_photo_url": photos[0] if photos else None,
        "face_reference_photos": photos,
        "is_active": True,
        "is_deleted": False,
        "is_email_verified": True,
        "is_phone_verified": bool(body.get("phone_number")),
        "biometric_consent": body.get("biometric_consent") is not False,
        "permissions": ["*"] if approved.get("user_type") == "super_admin" else [],
        "approval_status": "approved",
        "created_at": now,
        "updated_at": now,
    }
    result = await db.users.insert_one(doc)
    doc["_id"] = result.inserted_id
    await db.approved_users.update_one({"_id": approved["_id"]}, {"$set": {"account_status": "registered"}})
    await db.otp_verifications.delete_many({"identifier": email})
    device_info, ip_address = _client_meta(request)
    return _json(201, {
        "success": True,
        "message": "Account registered and activated successfully.",
        "access_token": _issue_access_token(doc),
        "refresh_token": await _create_refresh_session(db, doc["_id"], device_info, ip_address),
        "user": public_user(doc),
    })
