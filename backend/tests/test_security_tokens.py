from datetime import timedelta
import pytest
from fastapi import HTTPException
from backend.app.core.security import (
    get_password_hash,
    verify_password,
    create_access_token,
    decode_access_token
)

def test_password_hashing():
    raw_password = "SecureCollegePassword#2026"
    hashed = get_password_hash(raw_password)
    
    assert hashed != raw_password
    assert verify_password(raw_password, hashed) is True
    assert verify_password("WrongPassword", hashed) is False

def test_jwt_token_lifecycle():
    user_payload = {
        "userId": "6741b0f51234567890abcdef",
        "email": "student.test@college.edu",
        "role": "student",
        "hostelId": "hostel-bh1",
        "fullName": "Test Student"
    }
    
    token = create_access_token(user_payload, expires_delta=timedelta(minutes=15))
    assert isinstance(token, str)
    assert len(token) > 20

    decoded = decode_access_token(token)
    assert decoded["email"] == "student.test@college.edu"
    assert decoded["role"] == "student"
    assert decoded["hostelId"] == "hostel-bh1"

def test_expired_token_rejection():
    user_payload = {"userId": "123", "email": "expired@college.edu"}
    # Token expired 1 minute ago
    token = create_access_token(user_payload, expires_delta=timedelta(minutes=-1))
    
    with pytest.raises(HTTPException) as exc:
        decode_access_token(token)
    assert exc.value.status_code == 401
