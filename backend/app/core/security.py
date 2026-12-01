from datetime import datetime, timedelta, timezone
from typing import Optional, List
from jose import JWTError, jwt
from passlib.context import CryptContext
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from backend.app.core.config import settings
from backend.app.core.database import get_database

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
security_bearer = HTTPBearer(auto_error=True)

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)

def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
    return encoded_jwt

def decode_access_token(token: str) -> dict:
    try:
        payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
        return payload
    except JWTError as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid or expired token: {str(e)}",
            headers={"WWW-Authenticate": "Bearer"},
        )

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security_bearer)) -> dict:
    token = credentials.credentials
    payload = decode_access_token(token)
    
    user_id = payload.get("userId") or payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token payload missing user identification",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    db = get_database()
    if db is not None:
        from bson import ObjectId
        try:
            user = await db.users.find_one({"_id": ObjectId(user_id)})
            if user:
                if user.get("is_deleted") or not user.get("is_active", True):
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Account is deactivated or deleted."
                    )
                if user.get("approval_status") in ("pending_approval", "rejected"):
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail=f"Account status is '{user.get('approval_status')}'. Access denied."
                    )
                user["id"] = str(user["_id"])
                return user
        except HTTPException:
            raise
        except Exception:
            pass

    # Fallback to payload data if database offline or lookup by email
    return {
        "id": user_id,
        "email": payload.get("email"),
        "role": payload.get("role"),
        "hostel_id": payload.get("hostelId"),
        "full_name": payload.get("fullName"),
        "permissions": payload.get("permissions", [])
    }

def require_roles(allowed_roles: List[str]):
    async def role_checker(current_user: dict = Depends(get_current_user)):
        user_role = current_user.get("role")
        if user_role not in allowed_roles and user_role != "super_admin":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied: Role '{user_role}' not authorized. Required: {allowed_roles}"
            )
        return current_user
    return role_checker

def require_permission(permission_name: str):
    async def permission_checker(current_user: dict = Depends(get_current_user)):
        role = current_user.get("role")
        if role == "super_admin" or role == "warden":
            return current_user
        
        user_permissions = current_user.get("permissions", [])
        if permission_name not in user_permissions and "*" not in user_permissions:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied: Missing required permission '{permission_name}'"
            )
        return current_user
    return permission_checker


def verify_hostel_access(current_user: dict, target_hostel_id: str) -> None:
    """Ensure Wardens/Assistant Wardens can only act on their assigned hostel(s)."""
    role = current_user.get("role")
    if role == "super_admin":
        return
    assigned = list(current_user.get("assigned_hostels") or [])
    if current_user.get("hostel_id"):
        assigned.append(current_user["hostel_id"])
    if target_hostel_id not in assigned:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Access denied: You are not assigned to hostel '{target_hostel_id}'."
        )
