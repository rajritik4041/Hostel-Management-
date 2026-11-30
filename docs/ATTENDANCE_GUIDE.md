# HostelOS – Smart Face & Geo-Fenced Fixed-Window Attendance Guide

The attendance module operates across college hostels independently, replacing unreliable QR codes with **Face Biometric Verification + Fixed Admin Roll Call Time Window + 4-Point GPS Geofencing**.

---

## 1. 6-Photo Signup & Face Enrollment

### Photo Allocation:
1. **Photo 1 (Official Profile Picture)**:
   - Displayed permanently on the student's Profile screen and Dashboard avatar.
   - Saved as `user.profile_photo_url`.
2. **Photos 2–6 (Biometric Reference Angles)**:
   - Angle 1: Frontal Neutral
   - Angle 2: Left Profile
   - Angle 3: Right Profile
   - Angle 4: Dynamic Smile / Expression
   - Angle 5: Upward Tilt
3. All 6 photos are securely stored in `user.face_reference_photos` and `student_face_enrollments` for roll call verification.

---

## 2. Fixed Admin Roll Call Time Window

Instead of relying on wardens projecting QR codes:
1. The **Super Admin** or **Hostel Warden** establishes a fixed roll call window (e.g. `20:00` to `22:30`, with late cutoff at `21:30`).
2. The FastAPI backend verifies the time window on every attendance submission:
   - Before `start_time`: Check-in rejected (`"Attendance has not started yet. Window opens at {start_time}."`).
   - After `end_time`: Check-in rejected (`"Attendance window closed. Attendance was only permitted between {start_time} and {end_time}."`).
   - Between `start_time` and `end_time`: Allowed. If time exceeds `late_time`, record is automatically flagged as `"late"`.

---

## 3. 4-Point GPS Geofencing System

### Boundary Setup:
1. Four corner GPS coordinates are configured per hostel:
   - **Point 1 (NW)**: Latitude & Longitude
   - **Point 2 (NE)**: Latitude & Longitude
   - **Point 3 (SE)**: Latitude & Longitude
   - **Point 4 (SW)**: Latitude & Longitude
2. Stored as a GeoJSON Polygon in MongoDB:
   ```json
   {
     "type": "Polygon",
     "coordinates": [
       [
         [lon1, lat1],
         [lon2, lat2],
         [lon3, lat3],
         [lon4, lat4],
         [lon1, lat1]
       ]
     ]
   }
   ```
3. Backend performs pure-Python Ray-Casting Point-in-Polygon validation. If student GPS coordinates fall outside the polygon or if accuracy $> 30$m, the check-in is rejected with HTTP 403.

---

## 4. Student Check-in Workflow

1. Student opens **HostelOS &rarr; Roll Call Attendance**.
2. App queries `GET /api/v1/attendance/sessions/active` and checks if current time is inside the admin fixed window (`start_time` to `end_time`).
3. GPS coordinates are validated inside the 4-point geofence.
4. Student snaps a live face selfie.
5. Payload sent to `POST /api/v1/attendance/mark`:
   ```json
   {
     "session_id": "6740ad613a...",
     "hostel_id": "KAVERI-01",
     "latitude": 28.5450,
     "longitude": 77.1920,
     "accuracy": 12.5,
     "face_image": "data:image/jpeg;base64,...",
     "face_verified": true
   }
   ```
6. Backend records attendance with status `"present"` and method `"face_geofence"`.
