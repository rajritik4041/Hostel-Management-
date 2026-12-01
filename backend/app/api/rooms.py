from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, status, Query
from bson import ObjectId
from backend.app.core.database import get_database
from backend.app.core.security import get_current_user, require_roles, verify_hostel_access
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

    # Update hostel totals
    await db.hostels.update_one(
        {"hostel_id": payload.hostel_id},
        {"$inc": {"total_rooms": 1, "total_capacity": payload.capacity, "available_beds": payload.capacity}}
    )
    return RoomResponse(**room_doc)

@router.put("/{room_id}", response_model=RoomResponse)
async def update_room(
    room_id: str,
    payload: RoomUpdate,
    current_user: dict = Depends(require_roles(["super_admin", "warden"]))
):
    db = get_database()
    room = await db.rooms.find_one({"_id": ObjectId(room_id)})
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    verify_hostel_access(current_user, room["hostel_id"])

    updates = {k: v for k, v in payload.model_dump().items() if v is not None}
    if "room_number" in updates and updates["room_number"] != room["room_number"]:
        dup = await db.rooms.find_one({"hostel_id": room["hostel_id"], "room_number": updates["room_number"]})
        if dup:
            raise HTTPException(status_code=400, detail=f"Room {updates['room_number']} already exists in {room['hostel_id']}")

    if "capacity" in updates:
        if updates["capacity"] < room.get("occupied_beds", 0):
            raise HTTPException(status_code=400, detail="New capacity cannot be less than currently occupied beds")
        cap_diff = updates["capacity"] - room.get("capacity", 0)
        new_avail = updates["capacity"] - room.get("occupied_beds", 0)
        updates["available_beds"] = new_avail
        if new_avail == 0:
            updates["status"] = "full"
        elif room.get("status") == "full" and new_avail > 0:
            updates["status"] = "available"
        await db.hostels.update_one({"hostel_id": room["hostel_id"]}, {"$inc": {"total_capacity": cap_diff, "available_beds": cap_diff}})

    updates["updated_at"] = datetime.utcnow()
    await db.rooms.update_one({"_id": ObjectId(room_id)}, {"$set": updates})
    return await get_room(room_id, current_user)

@router.delete("/{room_id}")
async def delete_room(
    room_id: str,
    current_user: dict = Depends(require_roles(["super_admin", "warden"]))
):
    db = get_database()
    room = await db.rooms.find_one({"_id": ObjectId(room_id)})
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    verify_hostel_access(current_user, room["hostel_id"])

    if room.get("occupied_beds", 0) > 0 or len(room.get("assigned_students", [])) > 0:
        raise HTTPException(
            status_code=400,
            detail="Cannot delete an occupied room. Please transfer or remove all assigned students first."
        )

    await db.room_inventory.delete_many({"room_id": room_id})
    await db.rooms.delete_one({"_id": ObjectId(room_id)})
    await db.hostels.update_one(
        {"hostel_id": room["hostel_id"]},
        {"$inc": {"total_rooms": -1, "total_capacity": -room.get("capacity", 0), "available_beds": -room.get("available_beds", 0)}}
    )
    await db.audit_logs.insert_one({
        "action": "room_deleted",
        "target_type": "room",
        "target_id": room_id,
        "actor_id": str(current_user.get("id")),
        "actor_name": current_user.get("full_name"),
        "details": {"hostel_id": room["hostel_id"], "room_number": room["room_number"]},
        "timestamp": datetime.utcnow()
    })
    return {"success": True, "message": f"Room {room['room_number']} deleted successfully."}

@router.get("/{room_id}/occupants")
async def get_room_occupants(room_id: str, current_user: dict = Depends(get_current_user)):
    db = get_database()
    room = await db.rooms.find_one({"_id": ObjectId(room_id)})
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")

    hostel = await db.hostels.find_one({"hostel_id": room["hostel_id"]})
    is_authorized_staff = current_user.get("role") in ("super_admin", "warden", "assistant_warden")

    student_ids = room.get("assigned_students", [])
    occupants = []
    for idx, sid in enumerate(student_ids):
        try:
            u = await db.users.find_one({"_id": ObjectId(sid)})
        except Exception:
            u = None
        if u:
            occupants.append({
                "id": str(u["_id"]),
                "student_id": u.get("student_id"),
                "full_name": u.get("full_name"),
                "registration_number": u.get("registration_number"),
                "bed_number": u.get("bed_number") or f"B{idx + 1}",
                "phone_number": u.get("phone_number") if is_authorized_staff else None,
                "email": u.get("email") if is_authorized_staff else None,
                "profile_photo_url": u.get("profile_photo_url")
            })

    return {
        "room_id": room_id,
        "room_number": room["room_number"],
        "hostel_id": room["hostel_id"],
        "hostel_name": hostel.get("name") if hostel else room["hostel_id"],
        "floor": room.get("floor", 0),
        "capacity": room.get("capacity", 0),
        "occupied_beds": room.get("occupied_beds", 0),
        "available_beds": room.get("available_beds", 0),
        "occupants": occupants
    }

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

@router.post("/{room_id}/remove-student")
async def remove_student_from_room(
    room_id: str,
    student_id: str,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    room = await db.rooms.find_one({"_id": ObjectId(room_id)})
    if not room:
        raise HTTPException(status_code=404, detail="Room not found")
    verify_hostel_access(current_user, room["hostel_id"])

    if student_id not in room.get("assigned_students", []):
        raise HTTPException(status_code=400, detail="Student is not assigned to this room")

    new_occupied = max(0, room.get("occupied_beds", 1) - 1)
    new_available = room["capacity"] - new_occupied

    await db.rooms.update_one(
        {"_id": ObjectId(room_id)},
        {
            "$pull": {"assigned_students": student_id},
            "$set": {
                "occupied_beds": new_occupied,
                "available_beds": new_available,
                "status": "available",
                "updated_at": datetime.utcnow()
            }
        }
    )
    await db.users.update_one(
        {"_id": ObjectId(student_id)},
        {"$set": {"room_number": None, "bed_number": None, "updated_at": datetime.utcnow()}}
    )
    await db.room_allocations.update_many(
        {"student_id": student_id, "room_id": room_id, "is_active": True},
        {"$set": {"is_active": False, "ended_at": datetime.utcnow()}}
    )
    await db.hostels.update_one({"hostel_id": room["hostel_id"]}, {"$inc": {"occupied_beds": -1, "available_beds": 1}})
    return {"success": True, "message": f"Student removed from Room {room['room_number']}"}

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

@router.delete("/{room_id}/inventory/{item_id}")
async def delete_inventory_item(
    room_id: str,
    item_id: str,
    current_user: dict = Depends(require_roles(["super_admin", "warden", "assistant_warden"]))
):
    db = get_database()
    item = await db.room_inventory.find_one({"_id": ObjectId(item_id), "room_id": room_id})
    if not item:
        raise HTTPException(status_code=404, detail="Inventory item not found in this room")

    await db.room_inventory.delete_one({"_id": ObjectId(item_id)})
    await db.inventory_history.insert_one({
        "item_id": item_id,
        "room_id": room_id,
        "action": "deleted",
        "previous_state": {"item_name": item.get("item_name"), "quantity": item.get("quantity"), "condition": item.get("condition")},
        "changed_by": current_user.get("full_name"),
        "timestamp": datetime.utcnow()
    })
    return {"success": True, "message": f"Inventory item '{item.get('item_name')}' deleted."}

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
