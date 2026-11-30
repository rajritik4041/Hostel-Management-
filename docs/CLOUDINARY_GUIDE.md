# HostelOS – Cloudinary Secure Media Storage Guide

HostelOS integrates Cloudinary using authenticated private delivery to protect student privacy and ensure sensitive documents (especially biometric reference photos) are never made publicly accessible.

---

## 1. Directory Structure

Hostel assets are organized into dedicated folders:
```
HostelOS/
  ├── student-profiles/     # Profile pictures
  ├── face-enrollment/      # 6 biometric reference photos (Private/Authenticated)
  ├── complaints/           # Maintenance attachment photos
  ├── room-inventory/       # Damaged furniture inspection pictures
  └── documents/            # Medical certificates, outpass documents
```

---

## 2. Secure Upload Architecture

**Rule**: The Cloudinary API Secret is NEVER embedded in the mobile application.

```
+------------+                    +-------------------+                    +--------------+
| Mobile App |                    |  FastAPI Backend  |                    |  Cloudinary  |
+-----+------+                    +---------+---------+                    +-------+------+
      |                                     |                                      |
      | 1. Request Signature                |                                      |
      |    POST /upload/signature --------->|                                      |
      |                                     | 2. Generate SHA-1 HMAC               |
      |                                     |    timestamp + folder + API Secret   |
      | 3. Returns signature & API Key <----+                                      |
      |                                                                            |
      | 4. Upload photo directly with signature ---------------------------------->|
      |                                                                            |
      | 5. Cloudinary returns public_id & secure_url <-----------------------------+
      |                                     |                                      |
      | 6. Save asset metadata              |                                      |
      |    POST /biometrics/enroll -------->|                                      |
      |                                     | 7. Store public_id in MongoDB        |
      v                                     v                                      v
```

---

## 3. Authenticated Asset Delivery

For sensitive photos (such as face enrollment reference images):
- Delivery type is set to `authenticated`.
- Direct URL access without a valid signature returns `401 Unauthorized`.
- Authorized services request expiring signed URLs via `/upload/signed-url?public_id=...` which expire after 3600 seconds.
