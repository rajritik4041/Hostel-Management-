import random
from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status, Query
from bson import ObjectId

from backend.app.core.database import get_database
from backend.app.core.security import require_roles, get_password_hash
from backend.app.schemas.staff import (
    StaffCreate, StaffUpdate, StaffPasswordReset, StaffApprovalAction, StaffResponse
)

router = APIRouter(prefix="/staff", tags=["Staff & Admin Control"])

DEFAULT_WARDEN_PERMISSIONS = [
    "manage_rooms", "manage_attendance", "set_attendance_schedule",
    "manage_complaints", "manage_leave", "manage_inventory",
    "manage_notices", "view_students", "manage_fines"
]

DEFAULT_ASSISTANT_PERMISSIONS = [
    "view_students", "mark_attendance", "view_attendance_reports"
]

DEFAULT_MESS_INSPECTOR_PERMISSIONS = [
    "manage_mess_menu", "manage_mess_meals", "record_mess_participation",
    "manage_mess_leave", "generate_mess_bills", "view_mess_reports", "view_students"
]

def _generate_staff_id(role: str) -> str:
    if role == "warden":
        prefix = "WRD"
    elif role == "mess_inspector":
        prefix = "MI"
    else:
        prefix = "AWRD"
    year = datetime.utcnow().year
    rand = random.randint(1000, 9999)
    return f"{prefix}-{year}-{rand}"

async def _log_audit(db, action: str, target_id: str, actor: dict, details: dict):
    await db.audit_logs.insert_one({
        "action": action,
        "target_type": "staff",
        "target_id": target_id,
        "actor_id": str(actor.get("id")),
        "actor_name": actor.get("full_name"),
        "actor_role": actor.get("role"),
        "details": details,
        "timestamp": datetime.utcnow()
    })

def _doc_to_staff_response(doc: dict) -> StaffResponse:
    return StaffResponse(
        id=str(doc["_id"]),
        staff_id=doc.get("staff_id") or doc.get("employee_id"),
        email=doc["email"],
        full_name=doc["full_name"],
        role=doc["role"],
        phone_number=doc.get("phone_number"),
        hostel_id=doc.get("hostel_id"),
        assigned_hostels=doc.get("assigned_hostels") or ([doc["hostel_id"]] if doc.get("hostel_id") else []),
        permissions=doc.get("permissions", []),
        approval_status=doc.get("approval_status", "approved"),
        is_active=doc.get("is_active", True),
        last_login_at=doc.get("last_login_at"),
        created_at=doc.get("created_at")
    )

@router.get("", response_model=List[StaffResponse])
async def list_staff(
    role: Optional[str] = Query(None),
    hostel_id: Optional[str] = Query(None),
    approval_status: Optional[str] = Query(None),
    current_user: dict = Depends(require_roles(["super_admin", "warden"]))
):
    db = get_database()
    query: dict = {
        "role": {"$in": ["warden", "assistant_warden", "mess_inspector"]},
        "is_deleted": {"$ne": True}
    }
    if role in ("warden", "assistant_warden", "mess_inspector"):
        query["role"] = role
    if current_user.get("role") == "warden" and current_user.get("hostel_id"):
        query["hostel_id"] = current_user.get("hostel_id")
    elif hostel_id:
        query["$or"] = [{"hostel_id": hostel_id}, {"assigned_hostels": hostel_id}]
    if approval_status:
        query["approval_status"] = approval_status

    cursor = db.users.find(query).sort("created_at", -1)
    results = []
    async for doc in cursor:
        results.append(_doc_to_staff_response(doc))
    return results

@router.post("", response_model=StaffResponse, status_code=status.HTTP_201_CREATED)
async def create_staff(
    payload: StaffCreate,
    current_user: dict = Depends(require_roles(["super_admin"]))
):
    db = get_database()
    clean_email = payload.email.lower().strip()

    existing = await db.users.find_one({"email": clean_email, "is_deleted": {"$ne": True}})
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    staff_id = _generate_staff_id(payload.role)
    while await db.users.find_one({"staff_id": staff_id}):
        staff_id = _generate_staff_id(payload.role)

    assigned = list(payload.assigned_hostels)
    if payload.hostel_id and payload.hostel_id not in assigned:
        assigned.insert(0, payload.hostel_id)
    primary_hostel = payload.hostel_id or (assigned[0] if assigned else None)

    perms = payload.permissions or (
        DEFAULT_WARDEN_PERMISSIONS if payload.role == "warden"
        else DEFAULT_MESS_INSPECTOR_PERMISSIONS if payload.role == "mess_inspector"
        else DEFAULT_ASSISTANT_PERMISSIONS
    )

    approval_status = "approved" if payload.auto_approve else "pending_approval"
    is_active = True if payload.auto_approve else False

    staff_doc = {
        "email": clean_email,
        "password_hash": get_password_hash(payload.password),
        "full_name": payload.full_name.strip(),
        "role": payload.role,
        "staff_id": staff_id,
        "employee_id": staff_id,
        "phone_number": payload.phone_number,
        "hostel_id": primary_hostel,
        "assigned_hostels": assigned,
        "permissions": perms,
        "approval_status": approval_status,
        "is_active": is_active,
        "is_deleted": False,
        "is_email_verified": True,
        "login_history": [],
        "created_at": datetime.utcnow(),
        "updated_at": datetime.utcnow()
    }

    res = await db.users.insert_one(staff_doc)
    staff_doc["_id"] = res.inserted_id
    new_id = str(res.inserted_id)

    # Also update hostel warden/assistant assignment if primary_hostel is set
    if primary_hostel:
        if payload.role == "warden":
            await db.hostels.update_one({"hostel_id": primary_hostel}, {"$set": {"warden_id": new_id}})
        else:
            await db.hostels.update_one({"hostel_id": primary_hostel}, {"$addToSet": {"assistant_warden_ids": new_id}})

    await _log_audit(db, "staff_created", new_id, current_user, {
        "staff_id": staff_id, "role": payload.role, "email": clean_email, "hostel_id": primary_hostel
    })

    return _doc_to_staff_response(staff_doc)

@router.put("/{staff_user_id}", response_model=StaffResponse)
async def update_staff(
    staff_user_id: str,
    payload: StaffUpdate,
    current_user: dict = Depends(require_roles(["super_admin"]))
):
    db = get_database()
    staff = await db.users.find_one({"_id": ObjectId(staff_user_id), "role": {"$in": ["warden", "assistant_warden", "mess_inspector"]}})
    if not staff:
        raise HTTPException(status_code=404, detail="Staff member not found")

    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    if "assigned_hostels" in updates and not updates.get("hostel_id") and updates["assigned_hostels"]:
        updates["hostel_id"] = updates["assigned_hostels"][0]
    elif "hostel_id" in updates and updates["hostel_id"]:
        current_assigned = updates.get("assigned_hostels", staff.get("assigned_hostels", []))
        if updates["hostel_id"] not in current_assigned:
            updates["assigned_hostels"] = [updates["hostel_id"]] + current_assigned

    updates["updated_at"] = datetime.utcnow()
    await db.users.update_one({"_id": ObjectId(staff_user_id)}, {"$set": updates})

    await _log_audit(db, "staff_updated", staff_user_id, current_user, updates)

    updated = await db.users.find_one({"_id": ObjectId(staff_user_id)})
    return _doc_to_staff_response(updated)

@router.post("/{staff_user_id}/approve")
async def approve_staff(
    staff_user_id: str,
    payload: Optional[StaffApprovalAction] = None,
    current_user: dict = Depends(require_roles(["super_admin"]))
):
    db = get_database()
    staff = await db.users.find_one({"_id": ObjectId(staff_user_id)})
    if not staff:
        raise HTTPException(status_code=404, detail="Staff member not found")

    updates = {
        "approval_status": "approved",
        "is_active": True,
        "is_email_verified": True,
        "updated_at": datetime.utcnow()
    }
    if payload and payload.hostel_id:
        updates["hostel_id"] = payload.hostel_id
        updates["assigned_hostels"] = [payload.hostel_id]
    if payload and payload.permissions is not None:
        updates["permissions"] = payload.permissions

    await db.users.update_one({"_id": ObjectId(staff_user_id)}, {"$set": updates})
    await db.approval_requests.update_many(
        {"user_id": staff_user_id},
        {"$set": {"status": "approved", "reviewed_by": current_user.get("full_name"), "reviewed_at": datetime.utcnow()}}
    )
    await _log_audit(db, "staff_approved", staff_user_id, current_user, {"remarks": payload.remarks if payload else None})

    return {"success": True, "message": f"{staff.get('full_name')} approved and activated."}

@router.post("/{staff_user_id}/reject")
async def reject_staff(
    staff_user_id: str,
    payload: Optional[StaffApprovalAction] = None,
    current_user: dict = Depends(require_roles(["super_admin"]))
):
    db = get_database()
    staff = await db.users.find_one({"_id": ObjectId(staff_user_id)})
    if not staff:
        raise HTTPException(status_code=404, detail="Staff member not found")

    await db.users.update_one(
        {"_id": ObjectId(staff_user_id)},
        {"$set": {"approval_status": "rejected", "is_active": False, "updated_at": datetime.utcnow()}}
    )
    await db.approval_requests.update_many(
        {"user_id": staff_user_id},
        {"$set": {"status": "rejected", "reviewed_by": current_user.get("full_name"), "reviewed_at": datetime.utcnow()}}
    )
    await _log_audit(db, "staff_rejected", staff_user_id, current_user, {"remarks": payload.remarks if payload else None})

    return {"success": True, "message": f"{staff.get('full_name')} registration rejected."}

@router.post("/{staff_user_id}/toggle-active")
async def toggle_staff_active(
    staff_user_id: str,
    current_user: dict = Depends(require_roles(["super_admin"]))
):
    db = get_database()
    staff = await db.users.find_one({"_id": ObjectId(staff_user_id)})
    if not staff:
        raise HTTPException(status_code=404, detail="Staff member not found")

    new_status = not staff.get("is_active", True)
    await db.users.update_one(
        {"_id": ObjectId(staff_user_id)},
        {"$set": {"is_active": new_status, "updated_at": datetime.utcnow()}}
    )
    await _log_audit(db, "staff_status_toggled", staff_user_id, current_user, {"is_active": new_status})

    return {"success": True, "is_active": new_status, "message": f"Account {'activated' if new_status else 'deactivated'}."}

@router.post("/{staff_user_id}/reset-password")
async def reset_staff_password(
    staff_user_id: str,
    payload: StaffPasswordReset,
    current_user: dict = Depends(require_roles(["super_admin"]))
):
    db = get_database()
    staff = await db.users.find_one({"_id": ObjectId(staff_user_id)})
    if not staff:
        raise HTTPException(status_code=404, detail="Staff member not found")

    await db.users.update_one(
        {"_id": ObjectId(staff_user_id)},
        {"$set": {"password_hash": get_password_hash(payload.new_password), "updated_at": datetime.utcnow()}}
    )
    await _log_audit(db, "staff_password_reset", staff_user_id, current_user, {"email": staff.get("email")})

    return {"success": True, "message": "Staff password reset successfully."}

@router.delete("/{staff_user_id}")
async def delete_staff(
    staff_user_id: str,
    hard_delete: bool = Query(False),
    current_user: dict = Depends(require_roles(["super_admin"]))
):
    db = get_database()
    staff = await db.users.find_one({"_id": ObjectId(staff_user_id), "role": {"$in": ["warden", "assistant_warden", "mess_inspector"]}})
    if not staff:
        raise HTTPException(status_code=404, detail="Staff member not found")

    if hard_delete:
        await db.users.delete_one({"_id": ObjectId(staff_user_id)})
    else:
        await db.users.update_one(
            {"_id": ObjectId(staff_user_id)},
            {"$set": {"is_active": False, "is_deleted": True, "updated_at": datetime.utcnow()}}
        )

    # Unassign from hostels
    await db.hostels.update_many({"warden_id": staff_user_id}, {"$set": {"warden_id": None}})
    await db.hostels.update_many({"assistant_warden_ids": staff_user_id}, {"$pull": {"assistant_warden_ids": staff_user_id}})

    await _log_audit(db, "staff_deleted", staff_user_id, current_user, {
        "email": staff.get("email"), "role": staff.get("role"), "hard_delete": hard_delete
    })

    return {"success": True, "message": f"Staff account {staff.get('full_name')} deleted."}

@router.get("/{staff_user_id}/login-history")
async def get_staff_login_history(
    staff_user_id: str,
    current_user: dict = Depends(require_roles(["super_admin"]))
):
    db = get_database()
    staff = await db.users.find_one({"_id": ObjectId(staff_user_id)})
    if not staff:
        raise HTTPException(status_code=404, detail="Staff member not found")

    logs_cursor = db.audit_logs.find({"$or": [{"target_id": staff_user_id}, {"actor_id": staff_user_id}]}).sort("timestamp", -1).limit(30)
    activity_logs = []
    async for log in logs_cursor:
        log["id"] = str(log["_id"])
        del log["_id"]
        activity_logs.append(log)

    return {
        "staff_id": staff.get("staff_id"),
        "full_name": staff.get("full_name"),
        "last_login_at": staff.get("last_login_at"),
        "login_history": staff.get("login_history", []),
        "activity_logs": activity_logs
    }

@router.get("/audit-logs/all")
async def get_all_audit_logs(
    limit: int = Query(50, le=200),
    current_user: dict = Depends(require_roles(["super_admin"]))
):
    db = get_database()
    cursor = db.audit_logs.find({}).sort("timestamp", -1).limit(limit)
    logs = []
    async for doc in cursor:
        doc["id"] = str(doc["_id"])
        del doc["_id"]
        logs.append(doc)
    return logs
