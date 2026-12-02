import csv
import io
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple, Any
from bson import ObjectId

from backend.app.schemas.mess_billing import DEFAULT_MEAL_PRICES

MEAL_TYPES = ("breakfast", "lunch", "dinner")


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def date_range(start_date: str, end_date: str) -> List[str]:
    start = datetime.strptime(start_date, "%Y-%m-%d").date()
    end = datetime.strptime(end_date, "%Y-%m-%d").date()
    if end < start:
        raise ValueError("end_date cannot be earlier than start_date")
    days: List[str] = []
    cur = start
    while cur <= end:
        days.append(cur.strftime("%Y-%m-%d"))
        cur += timedelta(days=1)
    return days


async def log_mess_audit(
    db,
    action: str,
    target_type: str,
    target_id: str,
    actor: dict,
    hostel_id: Optional[str] = None,
    details: Optional[dict] = None,
) -> None:
    await db.mess_audit_logs.insert_one({
        "action": action,
        "target_type": target_type,
        "target_id": target_id,
        "hostel_id": hostel_id,
        "actor_id": str(actor.get("id")),
        "actor_name": actor.get("full_name"),
        "actor_role": actor.get("role"),
        "details": details or {},
        "timestamp": utcnow(),
    })


async def notify_user(
    db,
    user_id: str,
    title: str,
    message: str,
    notif_type: str = "mess",
    reference_id: Optional[str] = None,
) -> None:
    await db.notifications.insert_one({
        "user_id": str(user_id),
        "title": title,
        "message": message,
        "type": notif_type,
        "reference_id": reference_id,
        "is_read": False,
        "created_at": utcnow(),
    })


async def notify_hostel_role(
    db,
    hostel_id: str,
    roles: List[str],
    title: str,
    message: str,
    notif_type: str = "mess",
    reference_id: Optional[str] = None,
) -> None:
    cursor = db.users.find({
        "role": {"$in": roles},
        "is_deleted": {"$ne": True},
        "is_active": {"$ne": False},
        "$or": [{"hostel_id": hostel_id}, {"assigned_hostels": hostel_id}],
    })
    async for user_doc in cursor:
        await notify_user(db, str(user_doc["_id"]), title, message, notif_type, reference_id)


async def get_hostel_default_prices(db, hostel_id: str) -> Dict[str, float]:
    prices = dict(DEFAULT_MEAL_PRICES)
    cursor = db.mess_meals.find({"hostel_id": hostel_id, "is_active": {"$ne": False}})
    async for doc in cursor:
        mtype = doc.get("meal_type")
        if mtype in prices and doc.get("default_price") is not None:
            prices[mtype] = float(doc["default_price"])
    return prices


async def get_meal_prices_for_date(db, hostel_id: str, meal_date: str) -> Dict[str, float]:
    """Resolve historical price snapshot for a date: date override -> 7-day weekly schedule -> hostel defaults."""
    prices = await get_hostel_default_prices(db, hostel_id)

    # 1. Check 7-day weekly schedule for this weekday (Monday..Sunday)
    day_name = datetime.strptime(meal_date, "%Y-%m-%d").strftime("%A")
    weekly_col = getattr(db, "mess_weekly_schedules", None)
    if weekly_col is not None:
        weekly = await weekly_col.find_one({"hostel_id": hostel_id})
        if weekly and weekly.get("days"):
            day_entry = next((d for d in weekly["days"] if d.get("day") == day_name), None)
            if day_entry and day_entry.get("meals"):
                for meal in day_entry["meals"]:
                    mtype = meal.get("meal_type")
                    if mtype in prices and meal.get("price") is not None:
                        prices[mtype] = float(meal["price"])

    # 2. Date-specific menu override takes highest precedence
    menu = await db.mess_daily_menus.find_one({"hostel_id": hostel_id, "meal_date": meal_date})
    if menu and menu.get("meals"):
        for meal in menu["meals"]:
            mtype = meal.get("meal_type")
            if mtype in prices and meal.get("price") is not None:
                prices[mtype] = float(meal["price"])
    return prices


async def resolve_menu_for_date(db, hostel_id: str, meal_date: str) -> Optional[dict]:
    """Return effective menu for a date: date override if present, else matching day from 7-day weekly schedule."""
    menu = await db.mess_daily_menus.find_one({"hostel_id": hostel_id, "meal_date": meal_date})
    if menu:
        out = dict(menu)
        if "_id" in out:
            out["id"] = str(out.pop("_id"))
        out["source"] = "daily_override"
        return out

    day_name = datetime.strptime(meal_date, "%Y-%m-%d").strftime("%A")
    weekly_col = getattr(db, "mess_weekly_schedules", None)
    if weekly_col is not None:
        weekly = await weekly_col.find_one({"hostel_id": hostel_id})
        if weekly and weekly.get("days"):
            day_entry = next((d for d in weekly["days"] if d.get("day") == day_name), None)
            if day_entry:
                return {
                    "id": f"weekly-{day_name.lower()}",
                    "hostel_id": hostel_id,
                    "meal_date": meal_date,
                    "day": day_name,
                    "meals": day_entry.get("meals", []),
                    "notes": day_entry.get("special_note") or weekly.get("notes"),
                    "source": "weekly_schedule",
                }
    return None


async def is_date_in_finalized_period(db, hostel_id: str, target_date: str) -> Optional[dict]:
    """Return finalized/pending period if target_date falls inside a locked billing period."""
    cursor = db.mess_billing_periods.find({
        "hostel_id": hostel_id,
        "status": {"$in": ["PENDING_APPROVAL", "FINALIZED", "CLOSED"]},
    })
    async for period in cursor:
        if period["start_date"] <= target_date <= period["end_date"]:
            return period
    return None


async def calculate_leave_deduction(
    db,
    hostel_id: str,
    start_date: str,
    end_date: str,
    affected_meals: List[str],
) -> Tuple[float, int]:
    """Calculate total eligible meal deduction across the leave date range using historical prices."""
    days = date_range(start_date, end_date)
    total = 0.0
    count = 0
    for d in days:
        prices = await get_meal_prices_for_date(db, hostel_id, d)
        for m in affected_meals:
            if m in prices:
                total += float(prices[m])
                count += 1
    return round(total, 2), count


async def calculate_student_bill_for_period(
    db,
    hostel_id: str,
    period: dict,
    student: dict,
) -> dict:
    """Compute a student's mess bill for a billing period from actual records & historical prices."""
    student_id = str(student["_id"])
    days = date_range(period["start_date"], period["end_date"])
    policy = period.get("default_participation_policy", "opt_in")

    # Fetch all participation records for this student in the period
    records_by_date: Dict[str, dict] = {}
    rec_cursor = db.mess_meal_records.find({
        "hostel_id": hostel_id,
        "student_id": student_id,
    })
    async for rec in rec_cursor:
        md = rec.get("meal_date")
        if md and period["start_date"] <= md <= period["end_date"]:
            records_by_date[md] = rec

    # Fetch all approved mess leaves overlapping the period
    approved_leave_meals: Dict[Tuple[str, str], str] = {}
    leave_cursor = db.mess_leaves.find({
        "hostel_id": hostel_id,
        "student_id": student_id,
        "status": "approved",
    })
    async for lv in leave_cursor:
        lv_days = date_range(lv["start_date"], lv["end_date"])
        for d in lv_days:
            if period["start_date"] <= d <= period["end_date"]:
                for m in lv.get("affected_meals", []):
                    # Keyed by (date, meal_type) to prevent duplicate leave deductions
                    approved_leave_meals[(d, m)] = str(lv["_id"])

    counts = {"breakfast": 0, "lunch": 0, "dinner": 0}
    totals = {"breakfast": 0.0, "lunch": 0.0, "dinner": 0.0}
    price_samples: Dict[str, List[float]] = {"breakfast": [], "lunch": [], "dinner": []}
    gross_amount = 0.0
    leave_deductions = 0.0
    items: List[dict] = []

    for d in days:
        rec = records_by_date.get(d)
        fallback_prices = await get_meal_prices_for_date(db, hostel_id, d)

        for mtype in MEAL_TYPES:
            # Prefer historical price snapshot saved on the meal record, else date menu/config
            if rec and rec.get(f"{mtype}_price") is not None:
                unit_price = float(rec[f"{mtype}_price"])
            else:
                unit_price = float(fallback_prices[mtype])

            if rec and rec.get(f"{mtype}_status"):
                status = rec[f"{mtype}_status"]
            else:
                status = "consumed" if policy == "auto_consume" else "not_consumed"

            has_approved_leave = (d, mtype) in approved_leave_meals
            chargeable = 0.0
            deduction = 0.0

            if status == "consumed":
                chargeable = unit_price
                counts[mtype] += 1
                totals[mtype] += unit_price
                price_samples[mtype].append(unit_price)
                if has_approved_leave:
                    deduction = unit_price
            elif status == "on_leave":
                if policy == "auto_consume" and has_approved_leave:
                    # Scheduled meal offset by approved leave deduction
                    chargeable = unit_price
                    counts[mtype] += 1
                    totals[mtype] += unit_price
                    price_samples[mtype].append(unit_price)
                    deduction = unit_price
                else:
                    chargeable = 0.0
                    deduction = 0.0
            else:
                # not_consumed or exempted
                chargeable = 0.0
                deduction = 0.0

            gross_amount += chargeable
            leave_deductions += deduction
            net_amount = max(0.0, round(chargeable - deduction, 2))

            if chargeable > 0 or deduction > 0 or status != "not_consumed":
                items.append({
                    "meal_date": d,
                    "meal_type": mtype,
                    "status": status,
                    "unit_price": round(unit_price, 2),
                    "deduction_amount": round(deduction, 2),
                    "net_amount": net_amount,
                })

    gross_amount = round(gross_amount, 2)
    leave_deductions = min(round(leave_deductions, 2), gross_amount)
    final_amount = max(0.0, round(gross_amount - leave_deductions, 2))

    default_prices = await get_hostel_default_prices(db, hostel_id)
    avg_prices = {
        m: round(sum(price_samples[m]) / len(price_samples[m]), 2)
        if price_samples[m]
        else default_prices[m]
        for m in MEAL_TYPES
    }

    return {
        "counts": counts,
        "totals": {m: round(totals[m], 2) for m in MEAL_TYPES},
        "unit_prices": avg_prices,
        "gross_amount": gross_amount,
        "leave_deductions": leave_deductions,
        "other_adjustments": 0.0,
        "final_amount": final_amount,
        "items": items,
    }


def rows_to_csv_bytes(headers: List[str], rows: List[List[Any]]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(headers)
    for row in rows:
        writer.writerow(row)
    return buf.getvalue().encode("utf-8-sig")


def rows_to_pdf_bytes(title: str, headers: List[str], rows: List[List[Any]]) -> bytes:
    from reportlab.lib import colors as rl_colors
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(A4), topMargin=28, bottomMargin=28)
    styles = getSampleStyleSheet()
    elements = [
        Paragraph(f"<b>HostelOS — {title}</b>", styles["Title"]),
        Paragraph(f"Generated: {utcnow().strftime('%Y-%m-%d %H:%M UTC')}", styles["Normal"]),
        Spacer(1, 12),
    ]

    table_data = [headers] + [[str(cell) if cell is not None else "" for cell in r] for r in rows]
    table = Table(table_data, repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), rl_colors.HexColor("#1E293B")),
        ("TEXTCOLOR", (0, 0), (-1, 0), rl_colors.whitesmoke),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("GRID", (0, 0), (-1, -1), 0.5, rl_colors.HexColor("#CBD5E1")),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [rl_colors.white, rl_colors.HexColor("#F8FAFC")]),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]))
    elements.append(table)
    doc.build(elements)
    return buf.getvalue()
