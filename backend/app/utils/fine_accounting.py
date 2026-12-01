from datetime import datetime, timezone
from typing import Dict, List, Any


def normalize_fine_doc(fine_doc: Dict[str, Any], captured_payments: List[Dict[str, Any]] = None) -> Dict[str, Any]:
    """
    Single source of truth for fine financial accounting:
    Outstanding Amount = Fine Amount - Sum(Captured Payments).
    """
    doc = dict(fine_doc)
    doc["id"] = str(doc.get("_id") or doc.get("id"))
    amount = float(doc.get("amount", 0) or 0)

    paid_sum = 0.0
    if captured_payments is not None:
        paid_sum = sum(
            float(p.get("amount", 0) or 0)
            for p in captured_payments
            if str(p.get("status", "")).lower() == "captured"
        )
    elif doc.get("paid_amount") is not None:
        paid_sum = float(doc.get("paid_amount") or 0)
    elif str(doc.get("status", "")).lower() == "paid":
        paid_sum = amount

    paid_amount = round(min(amount, max(0.0, paid_sum)), 2)
    outstanding_amount = round(max(0.0, amount - paid_amount), 2)

    raw_status = str(doc.get("status", "PENDING")).strip().upper()
    due_date = doc.get("due_date")
    now_naive = datetime.now(timezone.utc).replace(tzinfo=None)
    is_past_due = False
    if isinstance(due_date, datetime):
        due_naive = due_date.replace(tzinfo=None) if due_date.tzinfo else due_date
        is_past_due = due_naive < now_naive

    if raw_status == "CANCELLED":
        canonical_status = "CANCELLED"
    elif outstanding_amount <= 0 and amount > 0:
        canonical_status = "PAID"
    elif paid_amount > 0:
        canonical_status = "PARTIALLY_PAID"
    elif raw_status == "UNDER REVIEW":
        canonical_status = "UNDER_REVIEW"
    elif is_past_due:
        canonical_status = "OVERDUE"
    else:
        canonical_status = "PENDING"

    doc["amount"] = round(amount, 2)
    doc["paid_amount"] = paid_amount
    doc["outstanding_amount"] = 0.0 if canonical_status == "CANCELLED" else outstanding_amount
    doc["status"] = canonical_status
    doc["category"] = doc.get("category") or "Other"
    doc["description"] = doc.get("description") or doc.get("reason") or ""
    doc["issued_by"] = doc.get("issued_by") or "Hostel Warden"
    doc["hostel_id"] = doc.get("hostel_id") or "hostel-bh1"
    return doc


def build_student_fine_query(current_user: Dict[str, Any]) -> Dict[str, Any]:
    """Match fines by MongoDB user _id OR institutional student_id."""
    candidates = [str(current_user["id"])]
    if current_user.get("student_id"):
        candidates.append(str(current_user["student_id"]))
    if len(candidates) == 1:
        return {"student_id": candidates[0]}
    return {"student_id": {"$in": candidates}}
