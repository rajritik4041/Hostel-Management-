import asyncio
import os
import sys
from datetime import datetime, timedelta
from dotenv import load_dotenv
from passlib.context import CryptContext
from motor.motor_asyncio import AsyncIOMotorClient

# Add project root to sys.path and load environment variables
root_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, root_dir)
load_dotenv(os.path.join(root_dir, ".env"))
load_dotenv(".env")

MONGODB_URI = os.getenv("MONGODB_URI", "mongodb://localhost:27017/hostelos")
DB_NAME = os.getenv("MONGODB_DB_NAME", "hostelos")

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

def hash_pw(pw: str) -> str:
    return pwd_context.hash(pw)

DEFAULT_PW = hash_pw("Password@123")

HOSTELS = [
    {
        "hostel_id": "hostel-bh1",
        "name": "Kaveri Boys Hostel",
        "code": "BH-1",
        "type": "Boys",
        "address": "North Campus, Engineering Block A",
        "location": {"latitude": 26.459162, "longitude": 82.4931548},
        "total_floors": 3,
        "total_rooms": 60,
        "total_capacity": 120,
        "occupied_beds": 1,
        "available_beds": 119,
        "warden_id": "warden.kaveri@college.edu",
        "assistant_warden_ids": ["asst.kaveri1@college.edu", "asst.kaveri2@college.edu"],
        "status": "active",
        "created_at": datetime.utcnow(),
        "updated_at": datetime.utcnow()
    },
    {
        "hostel_id": "hostel-gh1",
        "name": "Ganga Girls Hostel",
        "code": "GH-1",
        "type": "Girls",
        "address": "South Campus, Medical Block B",
        "location": {"latitude": 26.459162, "longitude": 82.4931548},
        "total_floors": 4,
        "total_rooms": 80,
        "total_capacity": 160,
        "occupied_beds": 1,
        "available_beds": 159,
        "warden_id": "warden.ganga@college.edu",
        "assistant_warden_ids": ["asst.ganga1@college.edu"],
        "status": "active",
        "created_at": datetime.utcnow(),
        "updated_at": datetime.utcnow()
    },
    {
        "hostel_id": "hostel-pg1",
        "name": "Yamuna Postgraduate Hostel",
        "code": "PG-1",
        "type": "Co-Ed",
        "address": "East Campus, Research Block C",
        "location": {"latitude": 26.459162, "longitude": 82.4931548},
        "total_floors": 2,
        "total_rooms": 40,
        "total_capacity": 80,
        "occupied_beds": 0,
        "available_beds": 80,
        "warden_id": "warden.yamuna@college.edu",
        "assistant_warden_ids": [],
        "status": "active",
        "created_at": datetime.utcnow(),
        "updated_at": datetime.utcnow()
    }
]

# Distinct 4-point geofences for each hostel
# Coordinates format: [longitude, latitude]
GEOFENCES = [
    {
        "hostel_id": "hostel-bh1",
        "is_active": True,
        "points": [
            {"point_number": 1, "latitude": 26.4636536, "longitude": 82.4881377},
            {"point_number": 2, "latitude": 26.4636536, "longitude": 82.4981719},
            {"point_number": 3, "latitude": 26.4546704, "longitude": 82.4981719},
            {"point_number": 4, "latitude": 26.4546704, "longitude": 82.4881377}
        ],
        "geofence": {
            "type": "Polygon",
            "coordinates": [[
                [82.4881377, 26.4636536],
                [82.4981719, 26.4636536],
                [82.4981719, 26.4546704],
                [82.4881377, 26.4546704],
                [82.4881377, 26.4636536]
            ]]
        },
        "last_updated": datetime.utcnow(),
        "updated_by": "System Seeder"
    },
    {
        "hostel_id": "hostel-gh1",
        "is_active": True,
        "points": [
            {"point_number": 1, "latitude": 26.4636536, "longitude": 82.4881377},
            {"point_number": 2, "latitude": 26.4636536, "longitude": 82.4981719},
            {"point_number": 3, "latitude": 26.4546704, "longitude": 82.4981719},
            {"point_number": 4, "latitude": 26.4546704, "longitude": 82.4881377}
        ],
        "geofence": {
            "type": "Polygon",
            "coordinates": [[
                [82.4881377, 26.4636536],
                [82.4981719, 26.4636536],
                [82.4981719, 26.4546704],
                [82.4881377, 26.4546704],
                [82.4881377, 26.4636536]
            ]]
        },
        "last_updated": datetime.utcnow(),
        "updated_by": "System Seeder"
    },
    {
        "hostel_id": "hostel-pg1",
        "is_active": True,
        "points": [
            {"point_number": 1, "latitude": 26.4636536, "longitude": 82.4881377},
            {"point_number": 2, "latitude": 26.4636536, "longitude": 82.4981719},
            {"point_number": 3, "latitude": 26.4546704, "longitude": 82.4981719},
            {"point_number": 4, "latitude": 26.4546704, "longitude": 82.4881377}
        ],
        "geofence": {
            "type": "Polygon",
            "coordinates": [[
                [82.4881377, 26.4636536],
                [82.4981719, 26.4636536],
                [82.4981719, 26.4546704],
                [82.4881377, 26.4546704],
                [82.4881377, 26.4636536]
            ]]
        },
        "last_updated": datetime.utcnow(),
        "updated_by": "System Seeder"
    }
]

APPROVED_USERS = [
    {
        "full_name": "Chief Administrative Officer",
        "official_email": "admin@college.edu",
        "user_type": "super_admin",
        "employee_id": "EMP-ADMIN-01",
        "account_status": "registered",
        "assigned_hostel": None
    },
    {
        "full_name": "Dr. R. K. Verma (Kaveri Warden)",
        "official_email": "warden.kaveri@college.edu",
        "user_type": "warden",
        "employee_id": "EMP-WRD-01",
        "account_status": "registered",
        "assigned_hostel": "hostel-bh1"
    },
    {
        "full_name": "Dr. Sunita Rao (Ganga Warden)",
        "official_email": "warden.ganga@college.edu",
        "user_type": "warden",
        "employee_id": "EMP-WRD-02",
        "account_status": "registered",
        "assigned_hostel": "hostel-gh1"
    },
    {
        "full_name": "Vikram Singh (Assistant Warden)",
        "official_email": "asst.kaveri1@college.edu",
        "user_type": "assistant_warden",
        "employee_id": "EMP-AST-01",
        "account_status": "registered",
        "assigned_hostel": "hostel-bh1"
    },
    {
        "full_name": "Alex Johnson (Student)",
        "official_email": "student.alex@college.edu",
        "user_type": "student",
        "registration_number": "REG2026001",
        "account_status": "registered",
        "assigned_hostel": "hostel-bh1",
        "room_number": "101"
    },
    {
        "full_name": "Priya Sharma (Student)",
        "official_email": "student.priya@college.edu",
        "user_type": "student",
        "registration_number": "REG2026002",
        "account_status": "registered",
        "assigned_hostel": "hostel-gh1",
        "room_number": "201"
    },
    {
        "full_name": "Prof. A. N. Sharma",
        "official_email": "prof.sharma@college.edu",
        "user_type": "professor",
        "employee_id": "EMP-PRF-01",
        "account_status": "registered",
        "assigned_hostel": None
    },
    # Sample un-registered approved student for testing registration OTP flow
    {
        "full_name": "Rahul Verma (New Student)",
        "official_email": "student.rahul@college.edu",
        "user_type": "student",
        "registration_number": "REG2026099",
        "account_status": "approved",
        "assigned_hostel": "hostel-bh1",
        "room_number": "102"
    }
]

USERS = [
    {
        "email": "admin@college.edu",
        "password_hash": DEFAULT_PW,
        "full_name": "Chief Administrative Officer",
        "role": "super_admin",
        "hostel_id": None,
        "is_active": True,
        "is_email_verified": True,
        "permissions": ["*"],
        "created_at": datetime.utcnow()
    },
    {
        "email": "warden.kaveri@college.edu",
        "password_hash": DEFAULT_PW,
        "full_name": "Dr. R. K. Verma",
        "role": "warden",
        "hostel_id": "hostel-bh1",
        "is_active": True,
        "is_email_verified": True,
        "permissions": ["manage_rooms", "manage_attendance", "manage_fines", "manage_inventory"],
        "created_at": datetime.utcnow()
    },
    {
        "email": "asst.kaveri1@college.edu",
        "password_hash": DEFAULT_PW,
        "full_name": "Vikram Singh",
        "role": "assistant_warden",
        "hostel_id": "hostel-bh1",
        "is_active": True,
        "is_email_verified": True,
        "permissions": ["view_students", "mark_attendance", "view_attendance", "manage_complaints", "update_inventory"],
        "created_at": datetime.utcnow()
    },
    {
        "email": "student.alex@college.edu",
        "password_hash": DEFAULT_PW,
        "full_name": "Alex Johnson",
        "role": "student",
        "hostel_id": "hostel-bh1",
        "room_number": "101",
        "registration_number": "REG2026001",
        "is_active": True,
        "is_email_verified": True,
        "biometric_consent": True,
        "permissions": [],
        "created_at": datetime.utcnow()
    },
    {
        "email": "student.priya@college.edu",
        "password_hash": DEFAULT_PW,
        "full_name": "Priya Sharma",
        "role": "student",
        "hostel_id": "hostel-gh1",
        "room_number": "201",
        "registration_number": "REG2026002",
        "is_active": True,
        "is_email_verified": True,
        "biometric_consent": False,
        "permissions": [],
        "created_at": datetime.utcnow()
    },
    {
        "email": "prof.sharma@college.edu",
        "password_hash": DEFAULT_PW,
        "full_name": "Prof. A. N. Sharma",
        "role": "professor",
        "employee_id": "EMP-PRF-01",
        "hostel_id": None,
        "is_active": True,
        "is_email_verified": True,
        "permissions": ["view_notices"],
        "created_at": datetime.utcnow()
    }
]

async def seed():
    print(f"Connecting to MongoDB at: {MONGODB_URI}")
    client = AsyncIOMotorClient(MONGODB_URI, serverSelectionTimeoutMS=5000)
    db = client[DB_NAME]
    
    try:
        await client.admin.command('ping')
        print("MongoDB connection verified successfully.")
    except Exception as e:
        print(f"ERROR: Cannot connect to MongoDB: {e}")
        print("Please check MONGODB_URI in .env file.")
        return

    print("Clearing previous seed data...")
    for col in ["hostels", "hostel_geofences", "approved_users", "users", "rooms", "room_inventory", "attendance_sessions", "fines"]:
        await db[col].delete_many({})

    # 1. Seed Hostels
    print("Seeding 3 Hostels...")
    await db.hostels.insert_many(HOSTELS)

    # 2. Seed Geofences
    print("Seeding 4-point Geofences...")
    await db.hostel_geofences.insert_many(GEOFENCES)

    # 3. Seed Approved Users
    print("Seeding Approved Users catalog...")
    await db.approved_users.insert_many(APPROVED_USERS)

    # 4. Seed User Accounts
    print("Seeding User Accounts across 5 roles...")
    inserted_users = await db.users.insert_many(USERS)
    user_ids = {u["email"]: str(uid) for u, uid in zip(USERS, inserted_users.inserted_ids)}

    # 5. Seed Rooms and Furniture Inventory
    print("Seeding Rooms and default Furniture Inventory...")
    for hostel in HOSTELS:
        h_id = hostel["hostel_id"]
        for r_num in ["101", "102", "103", "201", "202"]:
            floor = int(r_num[0])
            is_occupied = (h_id == "hostel-bh1" and r_num == "101")
            assigned = [user_ids["student.alex@college.edu"]] if is_occupied else []
            
            room_res = await db.rooms.insert_one({
                "room_number": r_num,
                "hostel_id": h_id,
                "floor": floor,
                "capacity": 2,
                "occupied_beds": 1 if is_occupied else 0,
                "available_beds": 1 if is_occupied else 2,
                "assigned_students": assigned,
                "status": "available",
                "created_at": datetime.utcnow(),
                "updated_at": datetime.utcnow()
            })
            room_id = str(room_res.inserted_id)

            # Furniture Inventory for this individual room
            inv_items = [
                {"item_name": "Ceiling Fan", "quantity": 2, "condition": "Good", "remarks": "High-speed ceiling fan"},
                {"item_name": "Study Table", "quantity": 2, "condition": "Good", "remarks": "Wooden table"},
                {"item_name": "Study Chair", "quantity": 2, "condition": "Good" if r_num != "102" else "Damaged", "remarks": "Ergonomic chair"},
                {"item_name": "Bed Frame", "quantity": 2, "condition": "Good", "remarks": "Single steel bed frame"},
                {"item_name": "Wardrobe Locker", "quantity": 2, "condition": "Good", "remarks": "Personal locker with key"}
            ]
            for item in inv_items:
                item["room_id"] = room_id
                item["hostel_id"] = h_id
                item["date_added"] = datetime.utcnow()
                item["last_inspection_date"] = datetime.utcnow()
                item["updated_by"] = "Hostel Warden"
                await db.room_inventory.insert_one(item)

    # 6. Seed Sample Attendance Session
    today_str = datetime.utcnow().strftime("%Y-%m-%d")
    print(f"Seeding active Attendance Session for today ({today_str})...")
    await db.attendance_sessions.insert_one({
        "hostel_id": "hostel-bh1",
        "session_name": "Evening Roll Call",
        "date": today_str,
        "start_time": "20:00",
        "end_time": "22:30",
        "late_time": "21:30",
        "qr_expiry_seconds": 45,
        "mode": "check-in",
        "is_active": True,
        "total_present": 0,
        "total_absent": 0,
        "total_late": 0,
        "created_at": datetime.utcnow()
    })

    # 7. Seed Sample Fine
    print("Seeding sample Fine for testing payments...")
    await db.fines.insert_one({
        "student_id": user_ids["student.alex@college.edu"],
        "student_name": "Alex Johnson",
        "hostel_id": "hostel-bh1",
        "room_number": "101",
        "category": "Furniture Damage",
        "description": "Repairs for chipped study table surface in Room 101",
        "amount": 450.0,
        "issued_by": "Dr. R. K. Verma",
        "issue_date": datetime.utcnow() - timedelta(days=2),
        "due_date": datetime.utcnow() + timedelta(days=5),
        "status": "Pending",
        "created_at": datetime.utcnow()
    })

    print("\n=======================================================")
    print("HostelOS Database Seed Completed Successfully!")
    print("Sample Credentials (Password for all: Password@123):")
    print(" - Super Admin:        admin@college.edu")
    print(" - Kaveri Warden:      warden.kaveri@college.edu")
    print(" - Assistant Warden:   asst.kaveri1@college.edu")
    print(" - Student 1 (Kaveri): student.alex@college.edu")
    print(" - Student 2 (Ganga):  student.priya@college.edu")
    print(" - Professor:          prof.sharma@college.edu")
    print("=======================================================\n")
    client.close()

if __name__ == "__main__":
    asyncio.run(seed())
