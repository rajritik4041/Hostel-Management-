# HostelOS – API Documentation

HostelOS exposes two microservice APIs:
1. **Node.js Auth & OTP Service** on `http://localhost:5001`
2. **FastAPI Main Backend** on `http://localhost:8000/api/v1`

---

## 1. Authentication & OTP APIs (Node.js - Port 5001)

### `POST /auth/send-email-otp`
Sends 6-digit numeric OTP to official email with rate-limiting and 60-second cooldown.
- **Request Body**:
```json
{
  "email": "student.rahul@college.edu",
  "purpose": "registration"
}
```
- **Response** (200 OK):
```json
{
  "success": true,
  "message": "Verification code sent to your official email.",
  "expiry_seconds": 300,
  "mode": "smtp"
}
```

### `POST /auth/verify-email-otp`
Verifies 6-digit OTP code against SHA-256 hash in MongoDB.
- **Request Body**:
```json
{
  "email": "student.rahul@college.edu",
  "otp": "123456"
}
```

### `POST /auth/register`
Activates an approved user account after OTP verification.
- **Request Body**:
```json
{
  "email": "student.rahul@college.edu",
  "password": "Password@123",
  "phone_number": "+91 9876543210",
  "biometric_consent": true
}
```

### `POST /auth/login`
Authenticates via email and password; returns JWT access token and rotating refresh token.
- **Request Body**:
```json
{
  "email": "warden.kaveri@college.edu",
  "password": "Password@123"
}
```

### `POST /auth/refresh`
Rotates refresh token and issues a new access token.
- **Request Body**:
```json
{
  "refresh_token": "raw_refresh_token_hex"
}
```

---

## 2. Main Backend APIs (FastAPI - Port 8000)

### Hostels Management
- `GET /api/v1/hostels`: List hostels (filtered by role).
- `GET /api/v1/hostels/{hostel_id}`: Get hostel details and geofence status.
- `POST /api/v1/hostels`: Create hostel (Super Admin).
- `PUT /api/v1/hostels/{hostel_id}`: Update hostel configuration.
- `POST /api/v1/hostels/{hostel_id}/assign-assistants`: Assign multiple assistant wardens.

### Room & Inventory Management
- `GET /api/v1/rooms?hostel_id={id}`: List rooms with occupancy and inventory.
- `POST /api/v1/rooms`: Create room with default inventory (2 fans, 2 tables, 2 chairs).
- `POST /api/v1/rooms/{room_id}/allocate-student`: Allocate bed to approved student.
- `PUT /api/v1/rooms/{room_id}/inventory/{item_id}`: Update individual furniture condition (`Good`, `Damaged`, `Missing`, `Under Maintenance`).
- `GET /api/v1/rooms/reports/damaged-items`: Damaged furniture audit report.

### Smart Attendance & Geofencing
- `POST /api/v1/attendance/boundaries`: Save 4-point GPS polygon boundary.
- `GET /api/v1/attendance/boundaries/{hostel_id}`: Fetch boundary points.
- `POST /api/v1/attendance/verify-location`: Point-in-polygon verification check.
- `POST /api/v1/attendance/sessions`: Start roll call session.
- `POST /api/v1/attendance/sessions/{session_id}/close`: Conclude roll call.
- `POST /api/v1/attendance/qr/generate`: Generate 45-second dynamic QR token.
- `POST /api/v1/attendance/mark`: Student marks attendance with QR token and live GPS.
- `GET /api/v1/attendance/student/me`: Personal attendance history.
- `POST /api/v1/attendance/manual-correction`: Warden manual override with audit log.

### Payments & Razorpay
- `POST /api/v1/payments/create-order`: Create Razorpay order for fine.
- `POST /api/v1/payments/verify`: Verify payment signature via HMAC-SHA256 and settle fine.
- `POST /api/v1/payments/webhook`: Handle incoming Razorpay webhooks.
- `GET /api/v1/payments/receipt/{payment_id}`: Retrieve official digital receipt.

### Media & Cloudinary
- `POST /api/v1/upload/signature`: Issue backend-signed upload authorization parameters.
- `GET /api/v1/upload/signed-url`: Generate signed expiring URL for private assets.

### Biometrics
- `POST /api/v1/biometrics/consent`: Record explicit consent status.
- `POST /api/v1/biometrics/enroll-references`: Enroll 6 reference photographs.
- `DELETE /api/v1/biometrics/delete`: Delete biometric references (privacy policy).
