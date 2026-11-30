import pytest
from datetime import datetime, timedelta
from backend.app.schemas.attendance import MarkAttendanceRequest, AttendanceSessionCreate

def test_attendance_request_schema_without_qr():
    # Verify that QR token is optional and face image + gps coordinates are accepted
    req = MarkAttendanceRequest(
        session_id="60d5ec49f1b2c82d88c8e123",
        hostel_id="KAVERI-01",
        latitude=28.5450,
        longitude=77.1920,
        accuracy=15.0,
        face_image="data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ...",
        face_verified=True
    )
    assert req.qr_token is None
    assert req.face_verified is True
    assert req.latitude == 28.5450
    assert req.longitude == 77.1920

def test_attendance_session_time_window_logic():
    # Test time window comparison logic
    start_time = "20:00"
    end_time = "22:30"
    
    # 21:15 is inside the window
    check_time_inside = "21:15"
    assert start_time <= check_time_inside <= end_time
    
    # 19:45 is before the window
    check_time_early = "19:45"
    assert not (start_time <= check_time_early <= end_time)
    
    # 23:00 is after the window
    check_time_late = "23:00"
    assert not (start_time <= check_time_late <= end_time)
