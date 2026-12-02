from typing import List, Optional, Dict, Any, Literal
from datetime import datetime
from pydantic import BaseModel, Field

MealType = Literal["breakfast", "lunch", "dinner"]
ParticipationStatus = Literal["consumed", "on_leave", "not_consumed", "exempted"]
BillStatus = Literal[
    "DRAFT",
    "PENDING_APPROVAL",
    "APPROVED",
    "REJECTED",
    "PAYMENT_PENDING",
    "PARTIALLY_PAID",
    "PAID",
    "OVERDUE",
    "CANCELLED",
]

DEFAULT_MEAL_PRICES: Dict[str, float] = {
    "breakfast": 20.0,
    "lunch": 50.0,
    "dinner": 55.0,
}


# 1. Mess Inspector Assignment
class MessInspectorAssignRequest(BaseModel):
    user_id: Optional[str] = None
    full_name: Optional[str] = None
    email: Optional[str] = Field(default=None, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: Optional[str] = Field(default=None, min_length=8)
    phone_number: Optional[str] = None
    hostel_id: str
    permissions: List[str] = Field(default_factory=lambda: [
        "manage_mess_menu",
        "manage_mess_meals",
        "record_mess_participation",
        "manage_mess_leave",
        "generate_mess_bills",
        "view_mess_reports",
        "view_students",
    ])


class MessInspectorUpdateRequest(BaseModel):
    permissions: Optional[List[str]] = None
    is_active: Optional[bool] = None
    hostel_id: Optional[str] = None


class MessInspectorResponse(BaseModel):
    id: str
    user_id: str
    staff_id: Optional[str] = None
    full_name: str
    email: str
    phone_number: Optional[str] = None
    hostel_id: str
    permissions: List[str] = []
    is_active: bool = True
    assigned_by: Optional[str] = None
    assigned_by_name: Optional[str] = None
    assigned_at: Optional[datetime] = None


# 2. Mess Meal (Default Meal Configuration & Pricing)
class MessMealConfigUpsert(BaseModel):
    hostel_id: str
    meal_type: MealType
    meal_name: str = Field(..., min_length=2)
    default_price: float = Field(..., ge=0)
    description: Optional[str] = None
    timings: Optional[str] = None
    is_available: bool = True
    is_active: bool = True


class MessMealConfigResponse(BaseModel):
    id: str
    hostel_id: str
    meal_type: MealType
    meal_name: str
    default_price: float
    description: Optional[str] = None
    timings: Optional[str] = None
    is_available: bool = True
    is_active: bool = True
    updated_at: Optional[datetime] = None
    updated_by: Optional[str] = None


# 3. Daily Mess Menu (Date-wise with Historical Price Snapshots)
class DailyMealEntry(BaseModel):
    meal_type: MealType
    meal_name: str
    items: List[str] = []
    price: float = Field(..., ge=0)
    is_available: bool = True
    is_active: bool = True
    description: Optional[str] = None
    timings: Optional[str] = None


class MessDailyMenuUpsert(BaseModel):
    hostel_id: str
    meal_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    meals: List[DailyMealEntry]
    notes: Optional[str] = None


class MessDailyMenuResponse(BaseModel):
    id: str
    hostel_id: str
    meal_date: str
    meals: List[DailyMealEntry]
    notes: Optional[str] = None
    created_by: Optional[str] = None
    updated_by: Optional[str] = None
    updated_at: Optional[datetime] = None


WEEK_DAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
WeekDayName = Literal["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


class WeeklyDaySchedule(BaseModel):
    day: WeekDayName
    meals: List[DailyMealEntry]
    special_note: Optional[str] = None


class MessWeeklyScheduleUpsert(BaseModel):
    hostel_id: str
    days: List[WeeklyDaySchedule] = Field(..., min_length=1, max_length=7)
    notes: Optional[str] = None


# 4. Student-wise Daily Mess Participation Records
class MessMealRecordUpsert(BaseModel):
    hostel_id: str
    student_id: str
    meal_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    breakfast_status: ParticipationStatus = "not_consumed"
    lunch_status: ParticipationStatus = "not_consumed"
    dinner_status: ParticipationStatus = "not_consumed"
    remarks: Optional[str] = None


class MessBulkParticipationItem(BaseModel):
    student_id: str
    breakfast_status: Optional[ParticipationStatus] = None
    lunch_status: Optional[ParticipationStatus] = None
    dinner_status: Optional[ParticipationStatus] = None


class MessBulkParticipationRequest(BaseModel):
    hostel_id: str
    meal_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    records: Optional[List[MessBulkParticipationItem]] = None
    student_ids: Optional[List[str]] = None
    breakfast_status: Optional[ParticipationStatus] = None
    lunch_status: Optional[ParticipationStatus] = None
    dinner_status: Optional[ParticipationStatus] = None
    remarks: Optional[str] = None


class MessMealRecordResponse(BaseModel):
    id: str
    hostel_id: str
    student_id: str
    student_name: Optional[str] = None
    registration_number: Optional[str] = None
    room_number: Optional[str] = None
    meal_date: str
    breakfast_status: ParticipationStatus
    lunch_status: ParticipationStatus
    dinner_status: ParticipationStatus
    breakfast_price: float
    lunch_price: float
    dinner_price: float
    remarks: Optional[str] = None
    updated_by: Optional[str] = None
    updated_at: Optional[datetime] = None


# 5. Student Leave and Mess Deduction
class MessLeaveCreateRequest(BaseModel):
    hostel_id: str
    student_id: str
    start_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    end_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    affected_meals: List[MealType] = Field(..., min_length=1)
    reason: str = Field(..., min_length=3)
    auto_approve: bool = True


class MessLeaveActionRequest(BaseModel):
    remarks: Optional[str] = None


class MessLeaveResponse(BaseModel):
    id: str
    hostel_id: str
    student_id: str
    student_name: Optional[str] = None
    registration_number: Optional[str] = None
    room_number: Optional[str] = None
    start_date: str
    end_date: str
    affected_meals: List[MealType]
    reason: str
    status: Literal["pending", "approved", "rejected"]
    deduction_amount: float = 0.0
    eligible_meals_count: int = 0
    post_approval_adjustment_id: Optional[str] = None
    created_by: Optional[str] = None
    approved_by: Optional[str] = None
    remarks: Optional[str] = None
    created_at: Optional[datetime] = None


# 6. Flexible Mess Billing Period
class MessBillingPeriodCreate(BaseModel):
    hostel_id: str
    name: str = Field(..., min_length=2)
    start_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    end_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    due_date: Optional[str] = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    default_participation_policy: Literal["opt_in", "auto_consume"] = "opt_in"
    partial_payments_enabled: bool = False


class MessBillingPeriodResponse(BaseModel):
    id: str
    hostel_id: str
    name: str
    start_date: str
    end_date: str
    due_date: Optional[str] = None
    default_participation_policy: str
    partial_payments_enabled: bool = False
    status: str
    created_by: Optional[str] = None
    created_at: Optional[datetime] = None


# 7. Mess Bill, Bill Item & Batch
class MessBillGenerateRequest(BaseModel):
    hostel_id: str
    period_id: str
    student_ids: Optional[List[str]] = None


class MessBillUpdateDraftRequest(BaseModel):
    other_adjustments: Optional[float] = None
    notes: Optional[str] = None


class MessBatchSubmitRequest(BaseModel):
    hostel_id: str
    period_id: str
    bill_ids: Optional[List[str]] = None
    remarks: Optional[str] = None


class MessApprovalActionRequest(BaseModel):
    remarks: Optional[str] = None


class MessBillItemResponse(BaseModel):
    id: str
    bill_id: str
    meal_date: str
    meal_type: MealType
    status: ParticipationStatus
    unit_price: float
    deduction_amount: float
    net_amount: float


class MessBillResponse(BaseModel):
    id: str
    hostel_id: str
    period_id: str
    period_name: str
    start_date: str
    end_date: str
    due_date: Optional[str] = None
    student_id: str
    student_name: str
    registration_number: Optional[str] = None
    room_number: Optional[str] = None
    breakfast_count: int = 0
    lunch_count: int = 0
    dinner_count: int = 0
    breakfast_unit_price: float = 20.0
    lunch_unit_price: float = 50.0
    dinner_unit_price: float = 55.0
    breakfast_total: float = 0.0
    lunch_total: float = 0.0
    dinner_total: float = 0.0
    gross_amount: float = 0.0
    leave_deductions: float = 0.0
    other_adjustments: float = 0.0
    final_amount: float = 0.0
    paid_amount: float = 0.0
    outstanding_amount: float = 0.0
    status: BillStatus
    batch_id: Optional[str] = None
    generated_by: Optional[str] = None
    generated_by_name: Optional[str] = None
    generated_at: Optional[datetime] = None
    submitted_by: Optional[str] = None
    submitted_at: Optional[datetime] = None
    approved_by: Optional[str] = None
    approved_at: Optional[datetime] = None
    rejected_by: Optional[str] = None
    rejected_at: Optional[datetime] = None
    rejection_reason: Optional[str] = None
    paid_at: Optional[datetime] = None
    receipt_number: Optional[str] = None
    notes: Optional[str] = None


class MessBillBatchResponse(BaseModel):
    id: str
    hostel_id: str
    period_id: str
    period_name: str
    total_bills: int
    total_amount: float
    status: str
    submitted_by: Optional[str] = None
    submitted_by_name: Optional[str] = None
    submitted_at: Optional[datetime] = None
    reviewed_by: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    remarks: Optional[str] = None


# 8. Mess Payment (Razorpay)
class MessPaymentCreateOrderRequest(BaseModel):
    bill_id: str
    amount: Optional[float] = Field(default=None, gt=0)


class MessPaymentVerifyRequest(BaseModel):
    bill_id: str
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str


# 9. Mess Adjustment
class MessAdjustmentCreateRequest(BaseModel):
    bill_id: str
    adjustment_type: Literal["credit", "debit"]
    amount: float = Field(..., gt=0)
    reason: str = Field(..., min_length=3)
    leave_id: Optional[str] = None


# 10. Mess Dispute
class MessDisputeCreateRequest(BaseModel):
    bill_id: str
    reason: str = Field(..., min_length=3)
    description: str = Field(..., min_length=5)
    disputed_amount: Optional[float] = Field(default=None, ge=0)


class MessDisputeResolveRequest(BaseModel):
    status: Literal["UNDER_REVIEW", "RESOLVED", "REJECTED"]
    resolution_notes: str = Field(..., min_length=2)
    adjustment_amount: Optional[float] = None
    adjustment_type: Optional[Literal["credit", "debit"]] = None
