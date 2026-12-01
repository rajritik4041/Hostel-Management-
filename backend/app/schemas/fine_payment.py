from typing import Optional, List
from datetime import datetime
from pydantic import BaseModel, Field

class FineCreate(BaseModel):
    student_id: str
    hostel_id: str
    room_number: Optional[str] = None
    category: str = Field(..., example="Furniture Damage")
    description: str = Field(..., example="Broken study chair leg in Room 101")
    amount: float = Field(..., gt=0, example=500.0)
    issue_date: Optional[datetime] = None
    due_date: datetime
    remarks: Optional[str] = None

class FineResponse(BaseModel):
    id: str
    student_id: str
    student_name: Optional[str] = None
    registration_number: Optional[str] = None
    hostel_id: Optional[str] = None
    room_number: Optional[str] = None
    category: str = "Other"
    description: str = ""
    remarks: Optional[str] = None
    amount: float
    paid_amount: float = 0.0
    outstanding_amount: float = 0.0
    issued_by: Optional[str] = "Hostel Warden"
    issue_date: Optional[datetime] = None
    due_date: Optional[datetime] = None
    status: str  # PENDING, PARTIALLY_PAID, PAID, OVERDUE, CANCELLED
    paid_at: Optional[datetime] = None
    payment_id: Optional[str] = None

class CreateOrderRequest(BaseModel):
    fine_id: str

class OrderResponse(BaseModel):
    order_id: str
    amount: int  # in paise
    currency: str
    fine_id: str
    key_id: str
    is_mock: bool = False

class VerifyPaymentRequest(BaseModel):
    fine_id: str
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str

class PaymentRecordResponse(BaseModel):
    id: str
    fine_id: str
    student_id: str
    amount: float
    currency: str
    razorpay_order_id: str
    razorpay_payment_id: str
    status: str
    receipt_number: str
    created_at: datetime
