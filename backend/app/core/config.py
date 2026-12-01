import os
from typing import Optional, List
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import Field

class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore"
    )

    PROJECT_NAME: str = "HostelOS API"
    VERSION: str = "1.0.0"
    API_V1_STR: str = "/api/v1"
    PORT_BACKEND: int = 8000
    PORT: Optional[int] = None
    
    # MongoDB
    MONGODB_URI: str = "mongodb://localhost:27017/hostelos"
    MONGODB_DB_NAME: str = "hostelos"
    
    # JWT
    JWT_SECRET_KEY: str = "hostelos-super-secret-jwt-signing-key-min-32-chars-long-2026"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    JWT_REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    
    # Cloudinary
    CLOUDINARY_CLOUD_NAME: Optional[str] = None
    CLOUDINARY_API_KEY: Optional[str] = None
    CLOUDINARY_API_SECRET: Optional[str] = None
    CLOUDINARY_UPLOAD_PRESET: str = "hostelos_secure"
    
    # Razorpay
    RAZORPAY_KEY_ID: str = "rzp_test_placeholder_key"
    RAZORPAY_KEY_SECRET: str = "placeholder_secret_key"
    RAZORPAY_WEBHOOK_SECRET: str = "placeholder_webhook_secret"
    
    # Geofence & Attendance
    GEOFENCE_MAX_ACCURACY_METERS: float = 150.0
    GEOFENCE_MAX_RADIUS_METERS: float = 2000.0
    GEOFENCE_LOCATION_MAX_AGE_SECONDS: int = 30
    ATTENDANCE_QR_EXPIRY_SECONDS: int = 45
    
    # Biometrics
    FACE_VERIFICATION_ENABLED: bool = False
    FACE_ENROLLMENT_REQUIRED: bool = False
    
    # Email OTP (Resend). Login does not need this.
    RESEND_API_KEY: Optional[str] = None
    EMAIL_FROM: str = "HostelOS <onboarding@resend.dev>"
    OTP_EXPIRY_SECONDS: int = 300
    OTP_MAX_ATTEMPTS: int = 5
    OTP_RESEND_COOLDOWN: int = 60

    # CORS. Bearer tokens, not cookies — wildcard origin must not use credentials.
    BACKEND_CORS_ORIGINS: List[str] = ["*"]

settings = Settings()
