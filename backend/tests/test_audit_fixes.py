import base64
import io
from datetime import datetime, timedelta
import pytest
from PIL import Image, ImageDraw
from httpx import AsyncClient, ASGITransport

from backend.main import app
from backend.app.core.security import create_access_token
from backend.app.core.database import db_instance
from backend.app.utils.face_verify import verify_live_selfie_against_references


class _FakeInsertResult:
    def __init__(self, inserted_id):
        self.inserted_id = inserted_id


class _FakeCursor:
    def __init__(self, docs):
        self._docs = list(docs)

    def sort(self, *args, **kwargs):
        return self

    def limit(self, n):
        self._docs = self._docs[:n]
        return self

    def __aiter__(self):
        self._iter = iter(self._docs)
        return self

    async def __anext__(self):
        try:
            return next(self._iter)
        except StopIteration:
            raise StopAsyncIteration


class _FakeCollection:
    def __init__(self, initial=None):
        self.docs = list(initial or [])
        self._seq = 1

    async def find_one(self, query):
        for d in self.docs:
            match = True
            for k, v in query.items():
                if isinstance(v, dict) and "$ne" in v:
                    if d.get(k) == v["$ne"]:
                        match = False
                        break
                elif d.get(k) != v:
                    match = False
                    break
            if match:
                return d
        return None

    def find(self, query=None):
        query = query or {}
        matched = []
        for d in self.docs:
            ok = True
            for k, v in query.items():
                if k == "$or":
                    if not any(d.get(sub_k) == sub_v for clause in v for sub_k, sub_v in clause.items()):
                        ok = False
                        break
                elif isinstance(v, dict) and "$in" in v:
                    if d.get(k) not in v["$in"]:
                        ok = False
                        break
                elif d.get(k) != v:
                    ok = False
                    break
            if ok:
                matched.append(d)
        return _FakeCursor(matched)

    async def count_documents(self, query=None):
        return len(self.find(query)._docs)

    async def insert_one(self, doc):
        from bson import ObjectId
        new_doc = dict(doc)
        if "_id" not in new_doc:
            new_doc["_id"] = ObjectId()
        self.docs.append(new_doc)
        return _FakeInsertResult(new_doc["_id"])

    async def update_one(self, query, update, upsert=False):
        doc = await self.find_one(query)
        if doc:
            if "$set" in update:
                doc.update(update["$set"])
        elif upsert:
            new_doc = dict(query)
            if "$set" in update:
                new_doc.update(update["$set"])
            await self.insert_one(new_doc)


class _FakeDB:
    def __init__(self):
        from bson import ObjectId
        self.student_oid = ObjectId()
        self.warden_oid = ObjectId()
        self.users = _FakeCollection([
            {
                "_id": self.student_oid,
                "email": "student@college.edu",
                "full_name": "Test Student",
                "role": "student",
                "hostel_id": "hostel-bh1",
                "room_number": "101",
                "registration_number": "2026CS01",
                "is_active": True,
                "is_deleted": False,
                "approval_status": "approved",
            },
            {
                "_id": self.warden_oid,
                "email": "warden@college.edu",
                "full_name": "Test Warden",
                "role": "warden",
                "hostel_id": "hostel-bh1",
                "is_active": True,
                "is_deleted": False,
                "approval_status": "approved",
            },
        ])
        self.fines = _FakeCollection()
        self.payments = _FakeCollection()
        self.payment_orders = _FakeCollection()
        self.mess_menus = _FakeCollection()
        self.notices = _FakeCollection()
        self.notifications = _FakeCollection()
        self.audit_logs = _FakeCollection()
        self.approved_users = _FakeCollection()
        self.student_face_enrollments = _FakeCollection()
        self.rooms = _FakeCollection()
        self.hostels = _FakeCollection()
        self.attendance_records = _FakeCollection()
        self.attendance_sessions = _FakeCollection()
        self.complaints = _FakeCollection()
        self.leave_requests = _FakeCollection()


def _make_face_b64(seed_offset: int = 0, blank: bool = False) -> str:
    img = Image.new("RGB", (200, 200), (20, 20, 20) if blank else (210, 180, 160))
    if not blank:
        draw = ImageDraw.Draw(img)
        draw.ellipse((45, 35, 155, 165), fill=(235 - seed_offset, 195, 170))
        draw.ellipse((70, 75, 88, 92), fill=(30, 30, 30))
        draw.ellipse((112, 75, 130, 92), fill=(30, 30, 30))
        draw.arc((75, 110, 125, 140), 0, 180, fill=(150, 60, 60), width=3)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85)
    return base64.b64encode(buf.getvalue()).decode("ascii")


@pytest.mark.asyncio
async def test_face_verification_quality_replay_and_match():
    ref_b64 = _make_face_b64(seed_offset=0)
    ref_uri = f"data:image/jpeg;base64,{ref_b64}"

    # 1. Missing selfie rejected
    ok, _, msg = await verify_live_selfie_against_references(None, [ref_uri])
    assert not ok

    # 2. Blank/dark frame rejected
    blank_uri = f"data:image/jpeg;base64,{_make_face_b64(blank=True)}"
    ok, _, msg = await verify_live_selfie_against_references(blank_uri, [ref_uri], capture_source="live_camera")
    assert not ok

    # 3. Non-human / wall image rejected by OpenCV face detector (when CascadeClassifier is available)
    live_uri = f"data:image/jpeg;base64,{_make_face_b64(seed_offset=8)}"
    from backend.app.utils.face_verify import _FACE_CASCADE
    if _FACE_CASCADE is not None:
        ok, _, msg = await verify_live_selfie_against_references(
            live_uri,
            [ref_uri],
            capture_source="live_camera",
            require_face_detection=True,
        )
        assert not ok
        assert "face detected" in msg.lower()

    # 4. Exact replay rejected
    ok, _, msg = await verify_live_selfie_against_references(
        ref_uri,
        [ref_uri],
        capture_source="live_camera",
        require_face_detection=False,
    )
    assert not ok
    assert "Replay" in msg

    # 5. Genuine slightly different lighting/angle live selfie accepted
    ok, score, msg = await verify_live_selfie_against_references(
        live_uri,
        [ref_uri],
        captured_at=datetime.utcnow(),
        capture_source="live_camera",
        require_face_detection=False,
    )
    assert ok, msg
    assert score >= 0.58


@pytest.mark.asyncio
async def test_fines_mess_notices_and_rbac():
    fake_db = _FakeDB()
    db_instance.db = fake_db

    warden_token = create_access_token({
        "userId": str(fake_db.warden_oid),
        "email": "warden@college.edu",
        "role": "warden",
        "hostelId": "hostel-bh1",
        "fullName": "Test Warden",
    })
    student_token = create_access_token({
        "userId": str(fake_db.student_oid),
        "email": "student@college.edu",
        "role": "student",
        "hostelId": "hostel-bh1",
        "fullName": "Test Student",
    })

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Student cannot impose fine
        r_forbid = await client.post(
            "/api/v1/fines",
            headers={"Authorization": f"Bearer {student_token}"},
            json={
                "student_id": str(fake_db.student_oid),
                "hostel_id": "hostel-bh1",
                "category": "Late Entry",
                "description": "Test",
                "amount": 100,
                "due_date": (datetime.utcnow() + timedelta(days=5)).isoformat(),
            },
        )
        assert r_forbid.status_code == 403

        # Warden imposes fine
        r_fine = await client.post(
            "/api/v1/fines",
            headers={"Authorization": f"Bearer {warden_token}"},
            json={
                "student_id": str(fake_db.student_oid),
                "hostel_id": "hostel-bh1",
                "category": "Late Entry",
                "description": "Returned after 11 PM",
                "amount": 250,
                "due_date": (datetime.utcnow() + timedelta(days=5)).isoformat(),
                "remarks": "First warning",
            },
        )
        assert r_fine.status_code == 201
        assert r_fine.json()["amount"] == 250

        # Student sees fine and summary and dashboard in sync
        r_list = await client.get("/api/v1/fines", headers={"Authorization": f"Bearer {student_token}"})
        assert r_list.status_code == 200
        assert len(r_list.json()) == 1
        fine_id = r_list.json()[0]["id"]
        assert r_list.json()[0]["outstanding_amount"] == 250

        r_sum = await client.get("/api/v1/fines/summary", headers={"Authorization": f"Bearer {student_token}"})
        assert r_sum.status_code == 200
        assert r_sum.json()["pending_amount"] == 250

        r_dash = await client.get("/api/v1/dashboard/student", headers={"Authorization": f"Bearer {student_token}"})
        assert r_dash.status_code == 200
        assert r_dash.json()["pending_fine_amount_inr"] == 250

        # Student creates Razorpay order & verifies payment -> fine becomes PAID & dashboard becomes 0
        r_ord = await client.post(
            "/api/v1/payments/create-order",
            headers={"Authorization": f"Bearer {student_token}"},
            json={"fine_id": fine_id},
        )
        assert r_ord.status_code == 200
        order_id = r_ord.json()["order_id"]

        r_ver = await client.post(
            "/api/v1/payments/verify",
            headers={"Authorization": f"Bearer {student_token}"},
            json={
                "fine_id": fine_id,
                "razorpay_order_id": order_id,
                "razorpay_payment_id": "pay_test_12345",
                "razorpay_signature": "mock_valid_signature",
            },
        )
        assert r_ver.status_code == 200

        r_list_after = await client.get("/api/v1/fines", headers={"Authorization": f"Bearer {student_token}"})
        assert r_list_after.json()[0]["status"] == "PAID"
        assert r_list_after.json()[0]["outstanding_amount"] == 0

        r_dash_after = await client.get("/api/v1/dashboard/student", headers={"Authorization": f"Bearer {student_token}"})
        assert r_dash_after.json()["pending_fine_amount_inr"] == 0

        # Warden updates mess menu with evening_snacks; student blocked
        r_mess_forbid = await client.post(
            "/api/v1/mess",
            headers={"Authorization": f"Bearer {student_token}"},
            json={"hostel_id": "hostel-bh1", "week_start_date": "2026-12-01", "menu": []},
        )
        assert r_mess_forbid.status_code == 403

        r_mess = await client.post(
            "/api/v1/mess",
            headers={"Authorization": f"Bearer {warden_token}"},
            json={
                "hostel_id": "hostel-bh1",
                "week_start_date": "2026-12-01",
                "menu": [
                    {
                        "day": "Monday",
                        "breakfast": {"items": ["Poha", "Tea"], "timings": "07:30 - 09:30"},
                        "lunch": {"items": ["Dal", "Rice", "Roti"], "timings": "12:30 - 14:30"},
                        "evening_snacks": {"items": ["Samosa", "Tea"], "timings": "16:30 - 17:30"},
                        "dinner": {"items": ["Paneer", "Roti"], "timings": "19:30 - 21:30"},
                    }
                ],
            },
        )
        assert r_mess.status_code == 200
        assert r_mess.json()["menu"][0]["evening_snacks"]["items"] == ["Samosa", "Tea"]

        # Warden creates notice; student blocked
        r_not_forbid = await client.post(
            "/api/v1/notices",
            headers={"Authorization": f"Bearer {student_token}"},
            json={"title": "Test", "content": "Test"},
        )
        assert r_not_forbid.status_code == 403

        r_notice = await client.post(
            "/api/v1/notices",
            headers={"Authorization": f"Bearer {warden_token}"},
            json={"title": "Room Inspection", "content": "Friday at 5 PM", "category": "Urgent", "is_pinned": True},
        )
        assert r_notice.status_code == 201
        assert r_notice.json()["hostel_id"] == "hostel-bh1"
