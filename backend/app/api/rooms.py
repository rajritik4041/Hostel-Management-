from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status, Query
from bson import ObjectId
from backend.app.core.database import get_database
from backend.app.core.security import get_current_user, require_roles
from backend.app.schemas.room import (
    RoomCreate, RoomUpdate, RoomResponse, 
    InventoryItemCreate, InventoryItemUpdate, InventoryItemResponse
)

router = APIRouter(prefix="/rooms", tags=["Rooms & Inventory"])

DEFAULT_INVENTORY_ITEMS = [
    {"item_name": "Ceiling Fan", "quantity": 2, "condition": "Good", "remarks": "Standard room fan"},
    {"item_name": "Study Table", "quantity": 2, "condition": "Good", "remarks": "Wooden study table"},
    {"item_name": "Study Chair", "quantity": 2, "condition": "Good", "remarks": "Ergonomic chair"},
    {"item_name": "Bed Frame", "quantity": 2, "condition": "Good", "remarks": "Single steel bed frame"},
    {"item_name": "Mattress", "quantity": 2, "condition": "Good", "remarks": "Cotton foam mattress"},
    {"item_name": "Cupboard", "quantity": 2, "condition": "Good", "remarks": "Steel wardrobe locker"}
]

@router.get("", response_model=List[RoomResponse])
async def list_rooms(
    hostel_id: Optional[str] = Query(None),
    floor: Optional[int] = Query(None),
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    query = {}
    
    # Restrict warden to assigned hostel
    if current_user.get("role") == "warden" and current_user.get("hostel_id"):
        query["hostel_id"] = current_user.get("hostel_id")
    elif hostel_id:
        query["hostel_id"] = hostel_id
        
    if floor is not None:
        query["floor"] = floor

    cursor = db.rooms.find(query).sort("room_number", 1)
    results = []
    async for r in cursor:
        r["id"] = str(r["_id"])
        
        # Fetch inventory items specifically for this room
        inv_cursor = db.room_inventory.find({"room_id": r["id"]})
        items = []
        async for item in inv_cursor:
            item["id"] = str(item["_id"])
            items.append(InventoryItemResponse(**item))
        r["inventory"] = items
        results.append(RoomResponse(**r))
        
    return results

@router.post("", response_model=RoomResponse, status_code=status.HTTP_201_CREATED)
async def create_room(payload: RoomCreate, current_user: dict = Depends(require_roles(["super_admin", "warden"]))):
    db = get_database()
    
    # Check duplicate
    existing = await db.rooms.find_one({"hostel_id": payload.hostel_id, "room_number": payload.room_number})
    if existing:
        raise HTTPException(status_code=400, detail=f"Room {payload.room_number} already exists in {payload.hostel_id}")
        
    room_doc = {
        "room_number": payload.room_number,
        "hostel_id": payload.hostel_id,
        "floor": payload.floor,
        "capacity": payload.capacity,
        "occupied_beds": 0,
        "available_beds": payload.capacity,
        "assigned_students": [],
        "status": "available",
        "created_at": datetime.utcnow(),
        "updated_at": datetime.utcnow()
    }
    
    res = await db.rooms.insert_one(room_doc)
    room_id = str(res.inserted_id)
    room_doc["id"] = room_id
    
    # Initialize default room inventory
    inv_items = payload.custom_inventory or [InventoryItemCreate(**item) for item in DEFAULT_INVENTORY_ITEMS]
    saved_items = []
    for item in inv_items:
        inv_doc = item.model_dump()
        inv_doc["room_id"] = room_id
        inv_doc["hostel_id"] = payload.hostel_id
        inv_doc["date_added"] = datetime.utcnow()
        inv_doc["last_inspection_date"] = datetime.utcnow()
        inv_doc["updated_by"] = current_user.get("full_name") or "Administrator"
        
        item_res = await db.room_inventory.insert_one(inv_doc)
        inv_doc["id"] = str(item_res.inserted_id)
        saved_items.append(InventoryItemResponse(**inv_doc))
        
    room_doc["inventory"] = saved_items
    return RoomResponse(**room_doc)

@router.get("/{room_id}", response_model=RoomResponse)
async def get_room(room_id: str, current_user: dict = Depends(get_current_user)):
    db = get_database()
    doc = await db.rooms.find_one({"_id": ObjectId(room_id)})
    if not doc:
        raise HTTPException(status_code=404, detail="Room not found")
        
    doc["id"] = str(doc["_id"])
    inv_cursor = db.room_inventory.find({"room_id": room_id})
    items = []
    async for item in inv_cursor:
        item["id"] = str(item["_id"])
        items.append(InventoryItemResponse(**item))
    doc["inventory"] = items
    return RoomResponse(**doc)

@router.post("/{room_id}/allocate-student")
async def allocate_student(
    room_id: str, 
    student_id: str, 
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    room = await db.rooms.find_one({"_id": ObjectId(room_id)})
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
        
    if room["occupied_beds"] >= room["capacity"]:
        raise HTTPException(status_code=400, detail="Room is already at full capacity")
        
    if student_id in room.get("assigned_students", []):
        raise HTTPException(status_code=400, detail="Student is already assigned to this room")
        
    # Update student record
    await db.users.update_one(
        {"_id": ObjectId(student_id)},
        {"$set": {"hostel_id": room["hostel_id"], "room_number": room["room_number"]}}
    )
    
    # Update room occupancy
    new_occupied = room["occupied_beds"] + 1
    new_available = room["capacity"] - new_occupied
    status_str = "full" if new_available == 0 else "available"
    
    await db.rooms.update_one(
        {"_id": ObjectId(room_id)},
        {
            "$push": {"assigned_students": student_id},
            "$set": {
                "occupied_beds": new_occupied,
                "available_beds": new_available,
                "status": status_str,
                "updated_at": datetime.utcnow()
            }
        }
    )
    
    return {"success": True, "message": f"Student assigned to Room {room['room_number']}"}

# Room Inventory Endpoints
@router.post("/{room_id}/inventory", response_model=InventoryItemResponse)
async def add_inventory_item(
    room_id: str,
    payload: InventoryItemCreate,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    room = await db.rooms.find_one({"_id": ObjectId(room_id)})
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
        
    inv_doc = payload.model_dump()
    inv_doc["room_id"] = room_id
    inv_doc["hostel_id"] = room["hostel_id"]
    inv_doc["date_added"] = datetime.utcnow()
    inv_doc["last_inspection_date"] = datetime.utcnow()
    inv_doc["updated_by"] = current_user.get("full_name") or "Administrator"
    
    res = await db.room_inventory.insert_one(inv_doc)
    inv_doc["id"] = str(res.inserted_id)
    
    # Record history
    await db.inventory_history.insert_one({
        "item_id": inv_doc["id"],
        "room_id": room_id,
        "action": "added",
        "details": payload.model_dump(),
        "changed_by": current_user.get("full_name"),
        "timestamp": datetime.utcnow()
    })
    
    return InventoryItemResponse(**inv_doc)

@router.put("/{room_id}/inventory/{item_id}", response_model=InventoryItemResponse)
async def update_inventory_item(
    room_id: str,
    item_id: str,
    payload: InventoryItemUpdate,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    item = await db.room_inventory.find_one({"_id": ObjectId(item_id), "room_id": room_id})
    if not item:
        raise HTTPException(status_code=404, detail="Inventory item not found in this room")
        
    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    updates["last_inspection_date"] = datetime.utcnow()
    updates["updated_by"] = current_user.get("full_name") or "Administrator"
    
    await db.room_inventory.update_one({"_id": ObjectId(item_id)}, {"$set": updates})
    
    # Record history
    await db.inventory_history.insert_one({
        "item_id": item_id,
        "room_id": room_id,
        "action": "updated",
        "previous_state": {"condition": item.get("condition"), "quantity": item.get("quantity")},
        "new_state": updates,
        "changed_by": current_user.get("full_name"),
        "timestamp": datetime.utcnow()
    })
    
    updated = await db.room_inventory.find_one({"_id": ObjectId(item_id)})
    updated["id"] = str(updated["_id"])
    return InventoryItemResponse(**updated)

@router.get("/reports/damaged-items")
async def get_damaged_inventory_report(
    hostel_id: Optional[str] = None,
    current_user: dict = Depends(get_current_user)
):
    db = get_database()
    query = {"condition": {"$in": ["Damaged", "Missing", "Under Maintenance"]}}
    if hostel_id:
        query["hostel_id"] = hostel_id
        
    cursor = db.room_inventory.find(query)
    results = []
    async for item in cursor:
        item["id"] = str(item["_id"])
        # Fetch room number
        room = await db.rooms.find_one({"_id": ObjectId(item["room_id"])})
        item["room_number"] = room["room_number"] if room else "Unknown"
        results.append(item)
    return results
