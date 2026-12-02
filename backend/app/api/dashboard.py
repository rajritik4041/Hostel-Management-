import io
import csv
from typing import Optional
from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends, HTTPException, Response
from backend.app.core.database import get_database
from backend.app.core.security import get_current_user, require_roles
from backend.app.utils.fine_accounting import normalize_fine_doc, build_student_fine_query

router = APIRouter(prefix="/dashboard", tags=["Dashboards & Analytics"])

IST_TZ = timezone(timedelta(hours=5, minutes=30))

@router.get("/super-admin")
async def get_super_admin_dashboard(current_user: dict = Depends(require_roles(["super_admin"]))):
    db = get_database()
    
    total_hostels = await db.hostels.count_documents({})
    total_students = await db.users.count_documents({"role": "student", "is_deleted": {"$ne": True}})
    total_professors = await db.users.count_documents({"role": "professor", "is_deleted": {"$ne": True}})
    total_wardens = await db.users.count_documents({"role": "warden", "is_deleted": {"$ne": True}})
    total_assistants = await db.users.count_documents({"role": "assistant_warden", "is_deleted": {"$ne": True}})
    total_rooms = await db.rooms.count_documents({})
    pending_approvals = await db.users.count_documents({"approval_status": "pending_approval", "is_deleted": {"$ne": True}})
    
    # Capacity vs occupancy
    hostels_cursor = db.hostels.find({})
    total_capacity = 0
    total_occupied = 0
    async for h in hostels_cursor:
        total_capacity += h.get("total_capacity", 0)
        total_occupied += h.get("occupied_beds", 0)
    
    today_str = datetime.now(IST_TZ).strftime("%Y-%m-%d")
    today_present = await db.attendance_records.count_documents({"attendance_date": today_str, "status": "present"})
    today_late = await db.attendance_records.count_documents({"attendance_date": today_str, "status": "late"})
    today_absent = max(0, total_students - (today_present + today_late))

    pending_complaints = await db.complaints.count_documents({"status": {"$in": ["Submitted", "In Progress"]}})
    pending_leave = await db.leave_requests.count_documents({"status": "Submitted"})
    pending_fines_cursor = db.fines.find({})
    pending_fines = 0
    pending_dues_inr = 0.0
    async for f in pending_fines_cursor:
        norm = normalize_fine_doc(f)
        if norm["status"] in ("PENDING", "PARTIALLY_PAID", "OVERDUE"):
            pending_fines += 1
            pending_dues_inr += norm["outstanding_amount"]
    
    # Total revenue collected
    payments_cursor = db.payments.find({"status": "captured"})
    total_payments = 0.0
    async for p in payments_cursor:
        total_payments += p.get("amount", 0.0)
        
    return {
        "summary": {
            "total_hostels": total_hostels,
            "total_students": total_students,
            "total_professors": total_professors,
            "total_wardens": total_wardens,
            "total_assistants": total_assistants,
            "total_rooms": total_rooms,
            "total_capacity": total_capacity,
            "occupied_beds": total_occupied or total_students,
            "available_beds": max(0, total_capacity - (total_occupied or total_students)),
            "today_attendance": today_present,
            "today_present": today_present,
            "today_late": today_late,
            "today_absent": today_absent,
            "pending_approvals": pending_approvals,
            "pending_complaints": pending_complaints,
            "pending_leave_requests": pending_leave,
            "pending_fines": pending_fines,
            "pending_dues_inr": round(pending_dues_inr, 2),
            "total_payments_collected_inr": round(total_payments, 2)
        },
        "system_status": {
            "geofencing_active": True,
            "timestamp": datetime.utcnow().isoformat()
        }
    }

@router.get("/warden")
async def get_warden_dashboard(current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))):
    db = get_database()
    hostel_id = current_user.get("hostel_id") or "hostel-bh1"
    hostel = await db.hostels.find_one({"hostel_id": hostel_id})
    
    total_students = await db.users.count_documents({"hostel_id": hostel_id, "role": "student"})
    total_rooms = await db.rooms.count_documents({"hostel_id": hostel_id})
    
    today_str = datetime.now(IST_TZ).strftime("%Y-%m-%d")
    today_present = await db.attendance_records.count_documents({"hostel_id": hostel_id, "attendance_date": today_str, "status": "present"})
    today_late = await db.attendance_records.count_documents({"hostel_id": hostel_id, "attendance_date": today_str, "status": "late"})
    
    # Active attendance session
    active_session = await db.attendance_sessions.find_one({"hostel_id": hostel_id, "is_active": True})
    
    pending_complaints = await db.complaints.count_documents({"hostel_id": hostel_id, "status": {"$in": ["Submitted", "In Progress"]}})
    pending_leave = await db.leave_requests.count_documents({"hostel_id": hostel_id, "status": "Submitted"})
    
    # Boundary status
    geofence = await db.hostel_geofences.find_one({"hostel_id": hostel_id, "is_active": True})
    
    return {
        "hostel_id": hostel_id,
        "hostel_name": hostel.get("name") if hostel else hostel_id,
        "total_students": total_students,
        "total_rooms": total_rooms,
        "today_present": today_present,
        "today_late": today_late,
        "today_absent": max(0, total_students - (today_present + today_late)),
        "active_attendance_session": {
            "id": str(active_session["_id"]),
            "name": active_session.get("session_name"),
            "mode": active_session.get("mode")
        } if active_session else None,
        "pending_complaints": pending_complaints,
        "pending_leave_requests": pending_leave,
        "geofence_configured": bool(geofence)
    }

@router.get("/student")
async def get_student_dashboard(current_user: dict = Depends(get_current_user)):
    db = get_database()
    student_id = str(current_user["id"])
    hostel_id = current_user.get("hostel_id") or "hostel-bh1"
    
    today_str = datetime.now(IST_TZ).strftime("%Y-%m-%d")
    today_record = await db.attendance_records.find_one({"student_id": student_id, "attendance_date": today_str})
    
    # Attendance percentage calculation
    total_sessions = await db.attendance_sessions.count_documents({"hostel_id": hostel_id, "date": {"$lte": today_str}})
    attended_sessions = await db.attendance_records.count_documents({"student_id": student_id, "status": {"$in": ["present", "late", "excused"]}})
    attendance_pct = (attended_sessions / total_sessions * 100) if total_sessions > 0 else 100.0
    
    student_fines = []
    async for f in db.fines.find(build_student_fine_query(current_user)):
        student_fines.append(f)
    fine_ids = [str(f["_id"]) for f in student_fines]
    payments_map: dict = {}
    if fine_ids:
        async for p in db.payments.find({"fine_id": {"$in": fine_ids}, "status": "captured"}):
            payments_map.setdefault(str(p.get("fine_id")), []).append(p)

    pending_fine_amount = 0.0
    for f in student_fines:
        norm = normalize_fine_doc(f, payments_map.get(str(f["_id"]), []))
        if norm["status"] not in ("PAID", "CANCELLED"):
            pending_fine_amount += norm["outstanding_amount"]
    pending_fine_amount = round(pending_fine_amount, 2)
        
    my_complaints_count = await db.complaints.count_documents({"student_id": student_id, "status": {"$in": ["Submitted", "In Progress"]}})
    my_active_leave = await db.leave_requests.find_one({"student_id": student_id, "status": "Approved", "expected_return_date": {"$gte": datetime.utcnow()}})
    
    # Check if there is an active attendance session right now
    active_session = await db.attendance_sessions.find_one({"hostel_id": hostel_id, "is_active": True})
    
    return {
        "student_name": current_user.get("full_name"),
        "registration_number": current_user.get("registration_number"),
        "hostel_id": hostel_id,
        "room_number": current_user.get("room_number"),
        "today_attendance": {
            "marked": bool(today_record),
            "status": today_record.get("status") if today_record else "Not Marked",
            "marked_at": today_record.get("marked_at") if today_record else None
        },
        "active_attendance_session_available": bool(active_session),
        "monthly_attendance_percentage": round(attendance_pct, 1),
        "pending_fine_amount_inr": pending_fine_amount,
        "active_complaints_count": my_complaints_count,
        "active_outpass": {
            "leave_type": my_active_leave.get("leave_type"),
            "expected_return": my_active_leave.get("expected_return_date")
        } if my_active_leave else None
    }

@router.get("/export/attendance.csv")
async def export_attendance_csv(
    hostel_id: Optional[str] = None,
    current_user: dict = Depends(require_roles(["super_admin", "warden"]))
):
    db = get_database()
    query = {}
    if hostel_id:
        query["hostel_id"] = hostel_id
        
    cursor = db.attendance_records.find(query).sort("marked_at", -1).limit(500)
    
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Record ID", "Student Name", "Registration Number", "Hostel ID", 
        "Date", "Status", "Marked At UTC", "Location Verified", "Identity Method"
    ])
    
    async for r in cursor:
        writer.writerow([
            str(r["_id"]),
            r.get("student_name", "N/A"),
            r.get("registration_number", "N/A"),
            r.get("hostel_id", "N/A"),
            r.get("attendance_date", "N/A"),
            r.get("status", "N/A"),
            r.get("marked_at", "").isoformat() if r.get("marked_at") else "",
            "YES" if r.get("location", {}).get("verified_inside_geofence") else "NO",
            r.get("identity_verification", {}).get("method", "qr_geofence")
        ])
        
    return Response(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=hostel_attendance_{datetime.utcnow().strftime('%Y%m%d')}.csv"}
    )
