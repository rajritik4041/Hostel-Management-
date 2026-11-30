# HostelOS – Installation & Setup Guide

This guide covers prerequisites, environment configuration, database seeding, and running the services locally or in production.

---

## 1. Prerequisites
- **Node.js**: v18.0.0 or later (v20+ recommended)
- **Python**: v3.11, v3.12, or v3.15
- **MongoDB**: Local MongoDB instance (`mongodb://localhost:27017/hostelos`) or MongoDB Atlas connection string.
- **Android Studio / SDK**: Android SDK 34+ for React Native CLI build.

---

## 2. Environment Variables Configuration

Copy `.env.example` to `.env` in the project root:
```bash
cp .env.example .env
```

Open `.env` and configure:
```env
# MongoDB Connection URL (Local or Atlas)
MONGODB_URI=mongodb://localhost:27017/hostelos

# JWT Keys (Change to secure random 32+ character strings)
JWT_SECRET_KEY=hostelos-super-secret-jwt-signing-key-min-32-chars-long-2026
JWT_REFRESH_SECRET=hostelos-super-secret-refresh-token-signing-key-32-chars-2026

# Email Notifications (Optional for testing, logs to console if unset)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=admin@college.edu
SMTP_PASSWORD=your-app-password

# Cloudinary (Optional, returns signed test credentials if unset)
CLOUDINARY_CLOUD_NAME=your-cloud-name
CLOUDINARY_API_KEY=your-api-key
CLOUDINARY_API_SECRET=your-api-secret

# Razorpay Test Mode
RAZORPAY_KEY_ID=rzp_test_placeholder_key
RAZORPAY_KEY_SECRET=placeholder_secret_key
RAZORPAY_WEBHOOK_SECRET=placeholder_webhook_secret
```

---

## 3. Seed the Database

Run the database seed script to populate sample hostels, approved users, rooms, and geofences:
```bash
python scripts/seed_database.py
```

### Pre-Configured Test Accounts (Password: `Password@123` for all)
- **Super Admin**: `admin@college.edu`
- **Hostel Warden (Kaveri Boys)**: `warden.kaveri@college.edu`
- **Hostel Warden (Ganga Girls)**: `warden.ganga@college.edu`
- **Assistant Warden**: `asst.kaveri1@college.edu`
- **Student (Kaveri)**: `student.alex@college.edu`
- **Student (Ganga)**: `student.priya@college.edu`
- **Professor**: `prof.sharma@college.edu`

---

## 4. Run the Backends

### Terminal 1: Node.js Auth Service (Port 5001)
```bash
cd auth-service
npm install
node server.js
```
Health Check: `http://localhost:5001/health`

### Terminal 2: FastAPI Main Backend (Port 8000)
```bash
python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```
Interactive Swagger API Docs: `http://localhost:8000/docs`
Health Check: `http://localhost:8000/health`

---

## 5. Run the Automated Tests

### Python Backend Tests (Geofence, QR, Tokens, Razorpay HMAC)
```bash
python -m pytest backend/tests -v
```

### Node.js Auth Service Tests
```bash
cd auth-service
npm test
```

---

## 6. Run the React Native Mobile Application

### Start Metro Bundler
```bash
cd mobile
npm start
```

### Run on Android Device / Emulator
```bash
cd mobile
npm run android
```

> **Tip for Android Emulator**: The app connects automatically to `10.0.2.2:5001` and `10.0.2.2:8000`. If running on a physical phone, open the **Settings** screen in the app and set your computer's Wi-Fi IP address.
