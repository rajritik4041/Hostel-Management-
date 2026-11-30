# HostelOS – MongoDB Database Architecture

HostelOS stores all institutional records in MongoDB with indexes for uniqueness, security, and query performance.

## 1. Collections & Schemas

### `approved_users`
Stores pre-approved college rosters for registration gating.
- `official_email`: String (Unique, Lowercase)
- `full_name`: String
- `user_type`: String (`super_admin`, `warden`, `assistant_warden`, `student`, `professor`)
- `registration_number`: String (Unique sparse)
- `employee_id`: String (Sparse)
- `assigned_hostel`: String (`hostel-bh1`, `hostel-gh1`, `hostel-pg1`)
- `room_number`: String
- `account_status`: String (`approved`, `registered`, `revoked`)

### `users`
Active user accounts with hashed credentials.
- `email`: String (Unique, Indexed)
- `password_hash`: String (Bcrypt Salt 12)
- `full_name`: String
- `role`: String
- `hostel_id`: String (Indexed)
- `room_number`: String
- `is_active`: Boolean
- `biometric_consent`: Boolean
- `permissions`: Array of strings

### `otp_verifications`
Hashed one-time passwords for verification.
- `identifier`: String (Email or Phone)
- `type`: String (`email`, `mobile`, `password_reset`)
- `otp_hash`: String (SHA-256 hash of OTP)
- `attempts`: Integer (Max 5 attempts before lock)
- `is_verified`: Boolean
- `expires_at`: Date (TTL Index: auto-deletes when expired)

### `refresh_sessions`
Active login refresh tokens enforcing token rotation.
- `user_id`: ObjectId ref `users`
- `refresh_token_hash`: String (SHA-256)
- `is_revoked`: Boolean
- `expires_at`: Date (TTL Index)

### `hostels`
Managed hostel records (3 sample hostels initially).
- `hostel_id`: String (Unique, e.g. `hostel-bh1`)
- `name`: String (e.g. `Kaveri Boys Hostel`)
- `code`: String (Unique, e.g. `BH-1`)
- `type`: String (`Boys`, `Girls`, `Co-Ed`)
- `address`: String
- `location`: `{ latitude: Float, longitude: Float }`
- `warden_id`: String
- `assistant_warden_ids`: Array of Strings
- `total_floors`: Integer
- `total_rooms`: Integer
- `total_capacity`: Integer
- `occupied_beds`: Integer
- `available_beds`: Integer

### `rooms` & `room_inventory`
Independent room and furniture inventory records.
- Unique Index: `(hostel_id, room_number)`
- Inventory fields: `room_id`, `hostel_id`, `item_name`, `quantity`, `condition` (`Good`, `Damaged`, `Missing`, `Under Maintenance`), `last_inspection_date`, `updated_by`
- **Data Isolation**: A change in Room 101 never alters Room 102.

### `hostel_geofences`
Four-point GPS polygon boundary definitions.
- `hostel_id`: String (Unique)
- `is_active`: Boolean
- `points`: Array of 4 coordinate objects `{ point_number, latitude, longitude }`
- `geofence`: GeoJSON Polygon `[[[lon1, lat1], [lon2, lat2], [lon3, lat3], [lon4, lat4], [lon1, lat1]]]`

### `attendance_sessions` & `attendance_records`
Dynamic roll call sessions and attendance records.
- Unique Index on `attendance_records`: `(student_id, session_id)` ensures zero duplicate check-ins.
- Verification flags: `location.verified_inside_geofence`, `qr_verified`, `identity_verification.method`.

### `fines` & `payments`
Penalties and Razorpay transaction records.
- Unique Index on `payments`: `razorpay_order_id`, `razorpay_payment_id`.
- Fine status transitions: `Pending` -> `Paid` or `Cancelled` or `Under Review`.
