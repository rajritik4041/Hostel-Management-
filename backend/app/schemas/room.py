from typing import Optional, List
from datetime import datetime
from pydantic import BaseModel, Field

class InventoryItemBase(BaseModel):
    item_name: str = Field(..., example="Ceiling Fan")
    quantity: int = Field(default=2, ge=0)
    condition: str = Field(default="Good", example="Good")  # Good, Damaged, Missing, Under Maintenance
    remarks: Optional[str] = ""

class InventoryItemCreate(InventoryItemBase):
    pass

class InventoryItemUpdate(BaseModel):
    item_name: Optional[str] = None
    quantity: Optional[int] = None
    condition: Optional[str] = None
    remarks: Optional[str] = None

class InventoryItemResponse(InventoryItemBase):
    id: str
    room_id: str
    hostel_id: str
    date_added: datetime
    last_inspection_date: Optional[datetime] = None
    updated_by: Optional[str] = None

class RoomBase(BaseModel):
    room_number: str = Field(..., example="101")
    hostel_id: str = Field(..., example="hostel-bh1")
    floor: int = Field(default=1, ge=0)
    capacity: int = Field(default=2, ge=1)

class RoomCreate(RoomBase):
    custom_inventory: Optional[List[InventoryItemCreate]] = None

class RoomUpdate(BaseModel):
    room_number: Optional[str] = None
    floor: Optional[int] = Field(default=None, ge=0)
    capacity: Optional[int] = Field(default=None, ge=1)
    status: Optional[str] = None  # available, full, maintenance, inactive

class RoomResponse(RoomBase):
    id: str
    occupied_beds: int = 0
    available_beds: int = 2
    assigned_students: List[str] = []
    status: str = "available"
    inventory: List[InventoryItemResponse] = []
