from typing import Optional, List
from pydantic import BaseModel, Field

class HostelBase(BaseModel):
    name: str = Field(..., example="Kaveri Boys Hostel")
    code: str = Field(..., example="BH-1")
    type: str = Field(..., example="Boys")  # Boys, Girls, Co-Ed
    address: str = Field(..., example="North Campus, Engineering Block")
    location: dict = Field(default_factory=lambda: {"latitude": 26.459162, "longitude": 82.4931548})
    total_floors: int = Field(default=3, ge=1)
    total_rooms: int = Field(default=60, ge=1)
    total_capacity: int = Field(default=120, ge=1)

class HostelCreate(HostelBase):
    hostel_id: str = Field(..., example="hostel-bh1")
    warden_id: Optional[str] = None
    assistant_warden_ids: List[str] = []

class HostelUpdate(BaseModel):
    name: Optional[str] = None
    code: Optional[str] = None
    type: Optional[str] = None
    address: Optional[str] = None
    location: Optional[dict] = None
    warden_id: Optional[str] = None
    assistant_warden_ids: Optional[List[str]] = None
    total_floors: Optional[int] = None
    total_rooms: Optional[int] = None
    total_capacity: Optional[int] = None
    status: Optional[str] = None  # active, inactive

class HostelResponse(HostelBase):
    id: str
    hostel_id: str
    warden_id: Optional[str] = None
    assistant_warden_ids: List[str] = []
    occupied_beds: int = 0
    available_beds: int = 0
    status: str = "active"
    has_geofence: bool = False
