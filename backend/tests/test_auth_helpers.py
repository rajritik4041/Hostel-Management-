from backend.app.api.auth import _check_password, _hash_password, public_user


def test_password_round_trip_matches_bcrypt():
    hashed = _hash_password("Password@123")
    assert _check_password("Password@123", hashed) is True
    assert _check_password("wrong-password", hashed) is False
    assert _check_password("Password@123", None) is False


def test_public_user_shape():
    user = public_user({
        "_id": "abc123",
        "email": "student.alex@college.edu",
        "full_name": "Alex",
        "role": "student",
        "hostel_id": "h1",
    })
    assert user["id"] == "abc123"
    assert user["email"] == "student.alex@college.edu"
    assert user["assigned_hostels"] == []
    assert user["approval_status"] == "approved"
