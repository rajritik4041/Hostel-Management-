import pytest
from fastapi import HTTPException
from backend.app.api.attendance import is_time_in_window, is_time_late
from backend.app.core.security import verify_hostel_access, get_password_hash, verify_password
from backend.app.api.staff import _generate_staff_id
from backend.app.api.students import _generate_student_id
from backend.app.core.razorpay_client import get_razorpay_mode

def test_same_day_attendance_window():
    assert is_time_in_window("21:00", "20:00", "22:30") is True
    assert is_time_in_window("19:59", "20:00", "22:30") is False
    assert is_time_in_window("22:31", "20:00", "22:30") is False

def test_overnight_midnight_attendance_window():
    # Overnight window: 22:00 to 02:00
    assert is_time_in_window("23:30", "22:00", "02:00") is True
    assert is_time_in_window("00:45", "22:00", "02:00") is True
    assert is_time_in_window("02:00", "22:00", "02:00") is True
    assert is_time_in_window("02:01", "22:00", "02:00") is False
    assert is_time_in_window("21:59", "22:00", "02:00") is False

def test_late_cutoff_with_overnight():
    # Start 22:00, Late 00:30
    assert is_time_late("23:15", "22:00", "00:30") is False
    assert is_time_late("00:20", "22:00", "00:30") is False
    assert is_time_late("00:45", "22:00", "00:30") is True

def test_rbac_hostel_isolation():
    super_admin = {"role": "super_admin", "hostel_id": None}
    verify_hostel_access(super_admin, "hostel-gh1")  # Should not raise

    warden_bh1 = {"role": "warden", "hostel_id": "hostel-bh1", "assigned_hostels": ["hostel-bh1"]}
    verify_hostel_access(warden_bh1, "hostel-bh1")  # Allowed

    with pytest.raises(HTTPException) as exc:
        verify_hostel_access(warden_bh1, "hostel-gh1")
    assert exc.value.status_code == 403

def test_staff_and_student_id_generation():
    w_id = _generate_staff_id("warden")
    aw_id = _generate_staff_id("assistant_warden")
    s_id = _generate_student_id()
    assert w_id.startswith("WRD-")
    assert aw_id.startswith("AWRD-")
    assert s_id.startswith("STU-")

def test_password_hashing_and_razorpay_mode():
    hashed = get_password_hash("StrongPass@123")
    assert verify_password("StrongPass@123", hashed) is True
    assert verify_password("WrongPass", hashed) is False
    assert get_razorpay_mode() in ("unconfigured", "test", "live")
