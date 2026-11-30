# HostelOS – System Architecture Documentation

## 1. Overview
HostelOS is a college hostel management and geo-fenced attendance platform architected as a distributed microservice ecosystem:
- **Mobile Frontend**: React Native CLI (TypeScript) native Android client.
- **Authentication & Communications Microservice**: Node.js (Express.js, Nodemailer, Rate-Limiting, OAuth state engine).
- **Core Operations Backend**: Python FastAPI (Pydantic v2, Motor Async MongoDB, Argon2id/Bcrypt RBAC, Ray-Casting Geofence, Razorpay, Cloudinary signed asset management).
- **Database**: MongoDB Atlas (multi-collection document store with unique indexes and TTL auto-expiry).
- **Media Delivery**: Cloudinary Private/Authenticated Asset Delivery.
- **Payment Gateway**: Razorpay (Test Mode & Production Webhooks).

---

## 2. Architecture Diagram

```
+---------------------------------------------------------------------------------+
|                               HostelOS Mobile App                               |
|              (React Native CLI Android - TypeScript, Reanimated, Maps)           |
+------------------------------------+--------------------------------------------+
                                     |
              +----------------------+----------------------+
              |                                             |
              v (Auth, OTP, OAuth, Tokens)                  v (Operations, Geo, Fines)
+--------------------------------------------+  +--------------------------------------------+
|            Node.js Auth Service            |  |             FastAPI Main Backend           |
|                (Port 5001)                 |  |                 (Port 8000)                |
|  - Cryptographic OTP Generation            |  |  - 3-Hostel Isolated Management            |
|  - Nodemailer SMTP Email Delivery          |  |  - Room-Wise Furniture Inventory Tracking  |
|  - Google & GitHub OAuth Verification      |  |  - 4-Point GPS Polygon Geofencing Engine   |
|  - Rate Limiting & Cooldown Engine         |  |  - 45s Cryptographic Dynamic QR Codes      |
|  - JWT Access & Refresh Token Rotation     |  |  - Cloudinary Upload Signature Generation  |
|                                            |  |  - Razorpay Order & Signature Verification |
+---------------------+----------------------+  +---------------------+----------------------+
                      |                                               |
                      +----------------------+------------------------+
                                             |
                                             v
                      +-----------------------------------------------+
                      |                 MongoDB Atlas                 |
                      |  - users                 - hostel_geofences   |
                      |  - approved_users        - attendance_records |
                      |  - hostels & rooms       - fines & payments   |
                      |  - room_inventory        - complaints & leave |
                      +-----------------------------------------------+
```

---

## 3. Security Boundary & Service Responsibilities

### Node.js Auth Service (Port 5001)
- Verifies registration requests strictly against the `approved_users` administrative pre-approval catalog.
- Manages 6-digit numeric OTP generation (`crypto.randomInt`), SHA-256 OTP hashing, 5-minute expiry, and 60-second cooldown.
- Enforces strict rate limits (maximum 5 OTP requests/hour per email).
- Manages JWT access tokens and rotating refresh tokens with automatic invalidation.

### FastAPI Main Backend (Port 8000)
- Enforces Role-Based Access Control (RBAC) across:
  1. `Super Admin`: Campus-wide control over all 3 hostels, wardens, financial totals, and exports.
  2. `Hostel Warden`: Scoped strictly to assigned hostel (data isolation).
  3. `Assistant Warden`: Granular assigned permissions (inspection, roll call verification, complaints).
  4. `Student`: Profile, attendance scanner, fine settlement, leave outpass, complaints, mess feedback.
  5. `Professor`: Authorized circulars and campus directory.
- Executes pure-Python Ray-Casting point-in-polygon verification against 4-point geofences.
- Generates 45-second cryptographically signed dynamic QR session tokens.
- Generates signed upload authorizations for Cloudinary (API secrets are never sent to mobile).
- Validates Razorpay payments using HMAC-SHA256 signature verification.
