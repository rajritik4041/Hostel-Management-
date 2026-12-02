import sys
import os
from pathlib import Path

# Ensure project root and backend dir are in python search path
CURRENT_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = CURRENT_DIR.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))
if str(CURRENT_DIR) not in sys.path:
    sys.path.insert(0, str(CURRENT_DIR))

import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

from backend.app.core.config import settings
from backend.app.core.database import connect_to_mongo, close_mongo_connection, db_instance
from backend.app.core.cloudinary import is_cloudinary_configured
from backend.app.core.razorpay_client import is_razorpay_configured

# Import API Routers
from backend.app.api.hostels import router as hostels_router
from backend.app.api.rooms import router as rooms_router
from backend.app.api.attendance import router as attendance_router
from backend.app.api.upload import router as upload_router
from backend.app.api.biometrics import router as biometrics_router
from backend.app.api.fines import router as fines_router
from backend.app.api.payments import router as payments_router
from backend.app.api.complaints import router as complaints_router
from backend.app.api.leave import router as leave_router
from backend.app.api.mess import router as mess_router
from backend.app.api.mess_billing import router as mess_billing_router
from backend.app.api.notices import router as notices_router
from backend.app.api.dashboard import router as dashboard_router
from backend.app.api.staff import router as staff_router
from backend.app.api.students import router as students_router
from backend.app.api.auth import router as auth_router

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("hostelos.main")

@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Initializing HostelOS Main Backend...")
    await connect_to_mongo()
    yield
    logger.info("Shutting down HostelOS Main Backend...")
    await close_mongo_connection()

app = FastAPI(
    title=settings.PROJECT_NAME,
    version=settings.VERSION,
    description="HostelOS – Smart College Hostel Management Platform Main Backend",
    lifespan=lifespan
)

# CORS Middleware
# allow_credentials=True with origin "*" is rejected by browsers and surfaces as Axios "Network Error".
_cors_origins = settings.BACKEND_CORS_ORIGINS or ["*"]
_allow_all = "*" in _cors_origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if _allow_all else _cors_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Health & Diagnostic Check
@app.get("/health", tags=["System Health"])
async def health_check():
    db_connected = False
    if db_instance.client is not None:
        try:
            await db_instance.client.admin.command('ping')
            db_connected = True
        except Exception:
            db_connected = False

    return {
        "status": "healthy",
        "service": "HostelOS FastAPI Main Backend",
        "version": settings.VERSION,
        "database_connected": db_connected,
        "cloudinary_configured": is_cloudinary_configured(),
        "razorpay_configured": is_razorpay_configured(),
        "face_verification_enabled": settings.FACE_VERIFICATION_ENABLED,
        "geofence_max_accuracy_meters": settings.GEOFENCE_MAX_ACCURACY_METERS
    }

@app.get("/", tags=["System Health"])
async def root():
    return {
        "message": "Welcome to HostelOS API",
        "documentation": "/docs",
        "health": "/health"
    }

# Auth and /api/v1 are served on this same host (production: https://api3.billnest.space).
app.include_router(auth_router)

# Mount API v1 Routers
api_v1_prefix = settings.API_V1_STR
app.include_router(hostels_router, prefix=api_v1_prefix)
app.include_router(rooms_router, prefix=api_v1_prefix)
app.include_router(attendance_router, prefix=api_v1_prefix)
app.include_router(upload_router, prefix=api_v1_prefix)
app.include_router(biometrics_router, prefix=api_v1_prefix)
app.include_router(fines_router, prefix=api_v1_prefix)
app.include_router(payments_router, prefix=api_v1_prefix)
app.include_router(complaints_router, prefix=api_v1_prefix)
app.include_router(leave_router, prefix=api_v1_prefix)
app.include_router(mess_router, prefix=api_v1_prefix)
app.include_router(mess_billing_router, prefix=api_v1_prefix)
app.include_router(notices_router, prefix=api_v1_prefix)
app.include_router(dashboard_router, prefix=api_v1_prefix)
app.include_router(staff_router, prefix=api_v1_prefix)
app.include_router(students_router, prefix=api_v1_prefix)

if __name__ == "__main__":
    listen_port = int(os.environ.get("PORT", settings.PORT or settings.PORT_BACKEND))
    uvicorn.run("backend.main:app", host="0.0.0.0", port=listen_port, reload=True)
