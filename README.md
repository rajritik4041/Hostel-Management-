# HostelOS – Smart College Hostel Management & Geo-Fenced Attendance Platform

**HostelOS** is a comprehensive college hostel management and GPS-fenced attendance platform built with:
- **Mobile Client**: React Native CLI (TypeScript, React Navigation, Deep Navy & Indigo Theme)
- **Core Operations Backend**: Python FastAPI (PyMongo Async, Pydantic v2, Ray-Casting Geofence, Razorpay, Cloudinary)
- **Authentication Microservice**: Node.js (Express.js, Nodemailer SMTP, Rate-Limiting, OAuth state engine)
- **Database**: MongoDB Atlas

---

## Key Features

1. **Independent 3-Hostel Architecture**:
   - Manages **Kaveri Boys Hostel** (`hostel-bh1`), **Ganga Girls Hostel** (`hostel-gh1`), and **Yamuna Postgraduate Hostel** (`hostel-pg1`) with total isolation.
   - Wardens only manage their assigned hostel, while Super Admins oversee campus-wide metrics.
2. **Room & Furniture Inventory Tracking**:
   - Granular inventory per room (Ceiling Fans, Study Tables, Study Chairs, Bed Frames, Lockers).
   - Condition tracking (`Good`, `Damaged`, `Missing`, `Under Maintenance`). Changes in Room 101 never affect Room 102.
3. **Smart 4-Point GPS Geofencing**:
   - Wardens configure 4-point GPS polygons on the interactive map.
   - Pure-Python Ray-Casting point-in-polygon verification enforces physical presence inside the hostel boundary.
   - Rejects GPS accuracy > 30 meters or stale coordinate samples.
4. **Dynamic 45-Second QR Attendance**:
   - Cryptographic session tokens auto-refresh every 45 seconds to defeat proxy and replay attacks.
   - Anti-duplication compound unique indexes guarantee one check-in per student per session.
5. **Six-Photo Student Biometric Enrollment**:
   - Clear student consent and opt-out options (manual warden verification fallback always available).
   - Six reference angles stored in authenticated/private Cloudinary storage.
6. **Razorpay Fine & Dues Settlement**:
   - Test Mode payment gateway integration.
   - Server-side HMAC-SHA256 signature verification and official receipt generation.
7. **Hostel Operations Suite**:
   - Maintenance Complaints with photo attachment and status tracking.
   - Leave & Outpass management with parent emergency contacts and warden approvals.
   - Daily and weekly breakfast, lunch, and dinner mess menus with student rating feedback.
   - Campus broadcast notices and real-time in-app alerts.

---

## Project Structure

```
HostelOS/
├── mobile/                   # React Native CLI Mobile App (TypeScript)
│   ├── android/              # Native Android project configuration
│   ├── src/
│   │   ├── components/       # Header, Card, Button, Input, Badge, StatWidget
│   │   ├── config/           # App constants & host IP configuration
│   │   ├── contexts/         # AuthContext (state, login, register, OTP)
│   │   ├── navigation/       # RootNavigator (all 27 screens registered)
│   │   ├── screens/          # Dashboards, Geofence Map, QR Gen/Scanner, Fines, Mess
│   │   ├── services/         # Axios API clients & AuthStorage
│   │   ├── theme/            # Deep navy blue, white, light grey, indigo accents
│   │   └── types/            # TypeScript interfaces & RootStackParamList
│   └── App.tsx
│
├── backend/                  # FastAPI Main Backend (Port 8000)
│   ├── app/
│   │   ├── api/              # Hostels, Rooms, Attendance, Upload, Fines, Payments, Leave
│   │   ├── core/             # Config, Database, Security, Cloudinary, Razorpay
│   │   ├── schemas/          # Pydantic v2 validation models
│   │   └── utils/            # Pure-Python Ray-Casting Geo Engine
│   ├── tests/                # Automated Pytest suite (11 passing tests)
│   ├── main.py
│   ├── requirements.txt
│   └── .env.example
│
├── auth-service/             # Node.js Auth & OTP Microservice (Port 5001)
│   ├── src/
│   │   ├── config/           # Database & environment loaders
│   │   ├── controllers/      # Auth, OTP, OAuth controllers
│   │   ├── middleware/       # Rate limiting & token verification
│   │   ├── models/           # Mongoose schemas (users, approved_users, otp)
│   │   └── services/         # Nodemailer email & SMS services
│   ├── test/                 # Node test suite (2 passing tests)
│   ├── server.js
│   ├── package.json
│   └── .env.example
│
├── docs/                     # Technical Guides & Architectural Specs
│   ├── ARCHITECTURE.md       # Microservice topology and security boundaries
│   ├── DATABASE.md           # MongoDB schemas, indexes, and relationships
│   ├── API_DOCUMENTATION.md  # Complete REST API reference
│   ├── SETUP_GUIDE.md        # Step-by-step setup guide
│   ├── SECURITY.md           # Security policies and defense-in-depth rules
│   ├── ATTENDANCE_GUIDE.md   # Geofence polygon math and dynamic QR protocol
│   ├── CLOUDINARY_GUIDE.md   # Signed upload and private asset delivery guide
│   └── RAZORPAY_GUIDE.md     # Razorpay test mode and webhook verification guide
│
├── scripts/
│   └── seed_database.py      # Seeds 3 hostels, rooms, inventory, and demo users
├── .env.example              # Central configuration template
└── README.md
```

---

## Quick Start Guide

### 1. Configure `.env`
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
Ensure `MONGODB_URI` points to your local MongoDB or Atlas instance.

### 2. Seed Database
```bash
python scripts/seed_database.py
```

### 3. Start Backends
```bash
# Terminal 1: Auth Service (Port 5001)
cd auth-service && npm install && node server.js

# Terminal 2: FastAPI Backend (Port 8000)
python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```

### 4. Run Automated Tests
```bash
python -m pytest backend/tests -v
cd auth-service && npm test
```

### 5. Launch Android Mobile App
```bash
cd mobile
npm start
# In another terminal:
npm run android
```

---

## Pre-Configured Test Accounts (Password: `Password@123`)

| Role | Email | Assigned Hostel |
|---|---|---|
| **Super Admin** | `admin@college.edu` | Campus-Wide (All 3) |
| **Hostel Warden** | `warden.kaveri@college.edu` | Kaveri Boys Hostel |
| **Hostel Warden** | `warden.ganga@college.edu` | Ganga Girls Hostel |
| **Assistant Warden**| `asst.kaveri1@college.edu` | Kaveri Boys Hostel |
| **Student** | `student.alex@college.edu` | Kaveri Boys Hostel (Room 101) |
| **Student** | `student.priya@college.edu` | Ganga Girls Hostel (Room 201) |
| **Professor** | `prof.sharma@college.edu` | Campus-Wide |
| **Unregistered Student** | `student.rahul@college.edu` | Pre-approved for testing registration OTP |
