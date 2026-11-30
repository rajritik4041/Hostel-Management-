# HostelOS – Security & Privacy Architecture

HostelOS is designed according to defense-in-depth principles:

## 1. Zero Backend Credentials in Frontend
- Neither Cloudinary API secrets, Razorpay secrets, MongoDB URLs, nor JWT secret keys are ever embedded into the mobile application bundle.
- File uploads are orchestrated via backend-issued short-lived HMAC signatures (`/upload/signature`).
- Fine payments are verified server-side using Razorpay HMAC-SHA256 signatures before modifying database state.

## 2. Approved User Registration Gating
- Only official emails pre-approved by the college administration (in the `approved_users` collection) can register.
- Every registration verifies a 6-digit numeric OTP before account activation.
- Password hashing uses Bcrypt with 12 salt rounds.

## 3. Rate Limiting & Abuse Prevention
- IP-based rate limiting via Express-Rate-Limit.
- Maximum 5 OTP requests per hour per email.
- 60-second cooldown between resend attempts.
- Maximum 5 verification attempts per OTP code before code invalidation.
- Stored OTP codes are SHA-256 hashed.

## 4. Session Security & Refresh Rotation
- Access tokens expire in 60 minutes.
- Refresh tokens are single-use rotating tokens stored as SHA-256 hashes in MongoDB.
- Using a refresh token invalidates previous tokens and issues a new pair.
- Logging out revokes the session immediately.

## 5. Attendance & Geofencing Integrity
- **Ray-Casting Point-in-Polygon Engine**: Evaluates whether coordinates fall inside the 4-point closed polygon.
- **Accuracy Gating**: Reject GPS samples with accuracy radius greater than 30 meters.
- **Freshness Gating**: Reject GPS samples older than 30 seconds.
- **Dynamic 45-Second QR Token**: Signed session token auto-refreshes every 45 seconds to prevent replay attacks and photo sharing.
- **Anti-Duplication**: Compound unique index `(student_id, session_id)` prevents multiple check-ins per session.

## 6. Biometric Privacy Guidelines
- Explicit, recorded student consent.
- Student may decline biometric enrollment with zero loss of attendance privileges (warden manual roll call fallback is always active).
- Photos stored in authenticated/private Cloudinary folders (`HostelOS/face-enrollment`).
- Only authorized services can request signed temporary URLs.
- Deletion workflow available anytime per institutional data retention policies.
