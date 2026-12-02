import logging
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from backend.app.core.config import settings

logger = logging.getLogger("hostelos.database")

class Database:
    client: AsyncIOMotorClient = None
    db: AsyncIOMotorDatabase = None

db_instance = Database()

async def connect_to_mongo():
    try:
        logger.info(f"Connecting to MongoDB at {settings.MONGODB_URI}...")
        db_instance.client = AsyncIOMotorClient(
            settings.MONGODB_URI,
            serverSelectionTimeoutMS=5000,
            uuidRepresentation="standard"
        )
        # Parse database name from URI if present, otherwise default
        db_instance.db = db_instance.client.get_default_database(default=settings.MONGODB_DB_NAME)
        
        # Ping
        await db_instance.client.admin.command('ping')
        logger.info(f"Connected to MongoDB database: '{db_instance.db.name}' successfully.")
        await init_db_indexes()
    except Exception as e:
        logger.warning(f"Could not connect to MongoDB: {e}. FastAPI will run with retry logic.")

async def close_mongo_connection():
    if db_instance.client:
        db_instance.client.close()
        logger.info("MongoDB connection closed.")

def get_database() -> AsyncIOMotorDatabase:
    return db_instance.db

async def init_db_indexes():
    """Ensure essential indexes for performance, security, and unique constraints"""
    try:
        db = db_instance.db
        if db is None:
            return

        # Users & Approved Users
        await db.users.create_index("email", unique=True)
        await db.users.create_index("staff_id", unique=True, sparse=True)
        await db.users.create_index("student_id", unique=True, sparse=True)
        await db.users.create_index("role")
        await db.users.create_index("hostel_id")
        await db.users.create_index("approval_status")
        await db.approved_users.create_index("official_email", unique=True)

        # Hostels & Rooms
        await db.hostels.create_index("hostel_id", unique=True)
        await db.hostels.create_index("code", unique=True)
        await db.rooms.create_index([("hostel_id", 1), ("room_number", 1)], unique=True)
        await db.room_inventory.create_index([("room_id", 1), ("item_name", 1)])
        await db.room_allocations.create_index([("student_id", 1), ("is_active", 1)])

        # Geofences & Attendance Schedules
        await db.hostel_geofences.create_index("hostel_id", unique=True)
        await db.attendance_schedules.create_index("hostel_id", unique=True)
        await db.audit_logs.create_index([("timestamp", -1)])

        # Attendance Sessions & Records
        await db.attendance_sessions.create_index([("hostel_id", 1), ("date", 1)])
        try:
            indexes = await db.attendance_records.index_information()
            if "student_id_1_session_id_1" in indexes:
                await db.attendance_records.drop_index("student_id_1_session_id_1")
            if "student_id_1_session_id_1_attendance_date_1" in indexes:
                await db.attendance_records.drop_index("student_id_1_session_id_1_attendance_date_1")
        except Exception:
            pass
        await db.attendance_records.create_index(
            [("student_id", 1), ("hostel_id", 1), ("session_id", 1), ("attendance_date", 1)],
            unique=True
        )
        await db.attendance_records.create_index([("hostel_id", 1), ("attendance_date", 1)])

        # Fines, Payments & Notifications
        await db.fines.create_index([("student_id", 1), ("status", 1)])
        await db.fines.create_index([("hostel_id", 1), ("status", 1)])
        await db.payments.create_index("fine_id")
        await db.payments.create_index("razorpay_order_id", unique=True, sparse=True)
        await db.payments.create_index("razorpay_payment_id", unique=True, sparse=True)
        await db.notifications.create_index([("user_id", 1), ("is_read", 1)])

        # Complaints & Leave
        await db.complaints.create_index([("hostel_id", 1), ("status", 1)])
        await db.leave_requests.create_index([("student_id", 1), ("status", 1)])

        # Mess Management & Billing
        await db.mess_inspector_assignments.create_index([("user_id", 1), ("hostel_id", 1)], unique=True)
        await db.mess_meals.create_index([("hostel_id", 1), ("meal_type", 1)], unique=True)
        await db.mess_weekly_schedules.create_index("hostel_id", unique=True)
        await db.mess_daily_menus.create_index([("hostel_id", 1), ("meal_date", 1)], unique=True)
        await db.mess_meal_records.create_index(
            [("hostel_id", 1), ("student_id", 1), ("meal_date", 1)],
            unique=True
        )
        await db.mess_leaves.create_index([("hostel_id", 1), ("student_id", 1), ("status", 1)])
        await db.mess_billing_periods.create_index(
            [("hostel_id", 1), ("start_date", 1), ("end_date", 1)],
            unique=True
        )
        await db.mess_bills.create_index(
            [("hostel_id", 1), ("period_id", 1), ("student_id", 1)],
            unique=True
        )
        await db.mess_bills.create_index([("student_id", 1), ("status", 1)])
        await db.mess_bill_items.create_index([("bill_id", 1), ("meal_date", 1)])
        await db.mess_bill_batches.create_index([("hostel_id", 1), ("period_id", 1), ("status", 1)])
        await db.mess_payments.create_index("bill_id")
        await db.mess_payments.create_index("razorpay_order_id", unique=True, sparse=True)
        await db.mess_payments.create_index("razorpay_payment_id", unique=True, sparse=True)
        await db.mess_adjustments.create_index([("hostel_id", 1), ("bill_id", 1), ("status", 1)])
        await db.mess_disputes.create_index([("hostel_id", 1), ("student_id", 1), ("status", 1)])
        await db.mess_audit_logs.create_index([("hostel_id", 1), ("timestamp", -1)])

        logger.info("MongoDB indexes verified successfully.")
    except Exception as e:
        logger.warning(f"Error initializing indexes: {e}")
