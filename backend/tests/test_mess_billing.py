import pytest
from bson import ObjectId
from httpx import AsyncClient, ASGITransport

from backend.main import app
from backend.app.core.database import db_instance
from backend.app.core.security import create_access_token


class _FakeInsertResult:
    def __init__(self, inserted_id):
        self.inserted_id = inserted_id


class _FakeUpdateResult:
    def __init__(self, modified_count=1):
        self.modified_count = modified_count


class _FakeCursor:
    def __init__(self, docs):
        self._docs = list(docs)

    def sort(self, key, direction=1):
        reverse = direction == -1
        self._docs.sort(key=lambda d: str(d.get(key, "")), reverse=reverse)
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


def _match_query(doc: dict, query: dict) -> bool:
    for k, v in query.items():
        if k == "$or":
            if not any(_match_query(doc, sub) for sub in v):
                return False
        elif isinstance(v, dict):
            val = doc.get(k)
            if "$ne" in v and val == v["$ne"]:
                return False
            if "$in" in v and val not in v["$in"]:
                return False
            if "$gte" in v and (val is None or val < v["$gte"]):
                return False
            if "$lte" in v and (val is None or val > v["$lte"]):
                return False
            if "$regex" in v:
                import re
                flags = re.IGNORECASE if "i" in v.get("$options", "") else 0
                if not val or not re.search(v["$regex"], str(val), flags):
                    return False
        else:
            if doc.get(k) != v:
                return False
    return True


class _FakeCollection:
    def __init__(self, initial=None):
        self.docs = list(initial or [])

    async def find_one(self, query):
        for d in self.docs:
            if _match_query(d, query):
                return d
        return None

    def find(self, query=None):
        query = query or {}
        return _FakeCursor([d for d in self.docs if _match_query(d, query)])

    async def count_documents(self, query=None):
        return len(self.find(query)._docs)

    async def insert_one(self, doc):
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
            return _FakeUpdateResult(1)
        elif upsert:
            new_doc = dict(query)
            if "$set" in update:
                new_doc.update(update["$set"])
            await self.insert_one(new_doc)
            return _FakeUpdateResult(1)
        return _FakeUpdateResult(0)

    async def delete_many(self, query):
        self.docs = [d for d in self.docs if not _match_query(d, query)]


class _FakeMessDB:
    def __init__(self):
        self.warden_oid = ObjectId()
        self.student1_oid = ObjectId()
        self.student2_oid = ObjectId()
        self.users = _FakeCollection([
            {
                "_id": self.warden_oid,
                "email": "warden.kaveri@college.edu",
                "full_name": "Warden Kaveri",
                "role": "warden",
                "hostel_id": "hostel-bh1",
                "assigned_hostels": ["hostel-bh1"],
                "is_active": True,
                "is_deleted": False,
                "approval_status": "approved",
            },
            {
                "_id": self.student1_oid,
                "email": "rahul@college.edu",
                "full_name": "Rahul Sharma",
                "role": "student",
                "hostel_id": "hostel-bh1",
                "room_number": "101",
                "registration_number": "REG2026001",
                "course": "B.Tech",
                "department": "Agricultural Engineering",
                "academic_year": "1st Year",
                "is_active": True,
                "is_deleted": False,
                "approval_status": "approved",
            },
            {
                "_id": self.student2_oid,
                "email": "amit@college.edu",
                "full_name": "Amit Verma",
                "role": "student",
                "hostel_id": "hostel-bh1",
                "room_number": "102",
                "registration_number": "REG2026002",
                "course": "M.Tech",
                "department": "Farm Machinery & Power Engineering (FMPE)",
                "academic_year": "2nd Year",
                "is_active": True,
                "is_deleted": False,
                "approval_status": "approved",
            },
        ])
        self.mess_inspector_assignments = _FakeCollection()
        self.mess_meals = _FakeCollection()
        self.mess_weekly_schedules = _FakeCollection()
        self.mess_daily_menus = _FakeCollection()
        self.mess_meal_records = _FakeCollection()
        self.mess_leaves = _FakeCollection()
        self.mess_billing_periods = _FakeCollection()
        self.mess_bills = _FakeCollection()
        self.mess_bill_items = _FakeCollection()
        self.mess_bill_batches = _FakeCollection()
        self.mess_payments = _FakeCollection()
        self.mess_payment_orders = _FakeCollection()
        self.mess_adjustments = _FakeCollection()
        self.mess_disputes = _FakeCollection()
        self.mess_audit_logs = _FakeCollection()
        self.notifications = _FakeCollection()
        self.fines = _FakeCollection()
        self.payments = _FakeCollection()
        self.attendance_records = _FakeCollection()


@pytest.mark.asyncio
async def test_complete_mess_management_and_billing_e2e():
    fake_db = _FakeMessDB()
    prev_db = db_instance.db
    db_instance.db = fake_db

    try:
        warden_token = create_access_token({
            "userId": str(fake_db.warden_oid),
            "role": "warden",
            "hostelId": "hostel-bh1",
            "fullName": "Warden Kaveri",
        })
        student1_token = create_access_token({
            "userId": str(fake_db.student1_oid),
            "role": "student",
            "hostelId": "hostel-bh1",
            "fullName": "Rahul Sharma",
        })
        student2_token = create_access_token({
            "userId": str(fake_db.student2_oid),
            "role": "student",
            "hostelId": "hostel-bh1",
            "fullName": "Amit Verma",
        })

        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # 1. Warden assigns/creates a Mess Inspector
            res = await client.post(
                "/api/v1/mess-billing/inspectors",
                headers={"Authorization": f"Bearer {warden_token}"},
                json={
                    "full_name": "Inspector Manoj",
                    "email": "inspector.kaveri@college.edu",
                    "password": "Password@123",
                    "hostel_id": "hostel-bh1",
                },
            )
            assert res.status_code == 201, res.text
            inspector_user_id = res.json()["user_id"]

            # 2. Authenticate as Mess Inspector
            inspector_token = create_access_token({
                "userId": inspector_user_id,
                "role": "mess_inspector",
                "hostelId": "hostel-bh1",
                "fullName": "Inspector Manoj",
            })

            # 3. Create daily menu with default prices (20, 50, 55) on 2026-11-01
            res = await client.put(
                "/api/v1/mess-billing/menus",
                headers={"Authorization": f"Bearer {inspector_token}"},
                json={
                    "hostel_id": "hostel-bh1",
                    "meal_date": "2026-11-01",
                    "meals": [
                        {"meal_type": "breakfast", "meal_name": "Breakfast", "items": ["Poha", "Tea"], "price": 20},
                        {"meal_type": "lunch", "meal_name": "Lunch", "items": ["Rice", "Dal", "Roti"], "price": 50},
                        {"meal_type": "dinner", "meal_name": "Dinner", "items": ["Paneer", "Roti"], "price": 55},
                    ],
                },
            )
            assert res.status_code == 200

            # 4. Change meal prices on 2026-11-02 (historical snapshot check)
            res = await client.put(
                "/api/v1/mess-billing/menus",
                headers={"Authorization": f"Bearer {inspector_token}"},
                json={
                    "hostel_id": "hostel-bh1",
                    "meal_date": "2026-11-02",
                    "meals": [
                        {"meal_type": "breakfast", "meal_name": "Breakfast", "items": ["Idli"], "price": 25},
                        {"meal_type": "lunch", "meal_name": "Lunch", "items": ["Biryani"], "price": 60},
                        {"meal_type": "dinner", "meal_name": "Dinner", "items": ["Thali"], "price": 65},
                    ],
                },
            )
            assert res.status_code == 200

            # Verify 2026-11-01 prices remained 20/50/55
            menu_day1 = await client.get(
                "/api/v1/mess-billing/menus",
                headers={"Authorization": f"Bearer {inspector_token}"},
                params={"hostel_id": "hostel-bh1", "meal_date": "2026-11-01"},
            )
            assert menu_day1.json()[0]["meals"][0]["price"] == 20

            # 5. Record daily participation for Rahul on 2026-11-01 and 2026-11-02
            for dt in ("2026-11-01", "2026-11-02"):
                res = await client.put(
                    "/api/v1/mess-billing/participation",
                    headers={"Authorization": f"Bearer {inspector_token}"},
                    json={
                        "hostel_id": "hostel-bh1",
                        "student_id": str(fake_db.student1_oid),
                        "meal_date": dt,
                        "breakfast_status": "consumed",
                        "lunch_status": "consumed",
                        "dinner_status": "consumed",
                    },
                )
                assert res.status_code == 200

            # 6. Full-day leave on 2026-11-03 (deduction: 20+50+55 = 125)
            res = await client.post(
                "/api/v1/mess-billing/leaves",
                headers={"Authorization": f"Bearer {inspector_token}"},
                json={
                    "hostel_id": "hostel-bh1",
                    "student_id": str(fake_db.student1_oid),
                    "start_date": "2026-11-03",
                    "end_date": "2026-11-03",
                    "affected_meals": ["breakfast", "lunch", "dinner"],
                    "reason": "Home visit",
                },
            )
            assert res.status_code == 201
            assert res.json()["deduction_amount"] == 125.0

            # 7. Partial-day leave on 2026-11-04 (lunch + dinner = 105)
            res = await client.post(
                "/api/v1/mess-billing/leaves",
                headers={"Authorization": f"Bearer {inspector_token}"},
                json={
                    "hostel_id": "hostel-bh1",
                    "student_id": str(fake_db.student1_oid),
                    "start_date": "2026-11-04",
                    "end_date": "2026-11-04",
                    "affected_meals": ["lunch", "dinner"],
                    "reason": "Medical appointment",
                },
            )
            assert res.status_code == 201
            assert res.json()["deduction_amount"] == 105.0

            # Duplicate leave prevention
            dup_leave = await client.post(
                "/api/v1/mess-billing/leaves",
                headers={"Authorization": f"Bearer {inspector_token}"},
                json={
                    "hostel_id": "hostel-bh1",
                    "student_id": str(fake_db.student1_oid),
                    "start_date": "2026-11-04",
                    "end_date": "2026-11-04",
                    "affected_meals": ["lunch"],
                    "reason": "Duplicate test",
                },
            )
            assert dup_leave.status_code == 409

            # 8. Create flexible 1st-to-25th billing period (opt_in for clean exact math on recorded days)
            res = await client.post(
                "/api/v1/mess-billing/periods",
                headers={"Authorization": f"Bearer {inspector_token}"},
                json={
                    "hostel_id": "hostel-bh1",
                    "name": "Nov 1 - Nov 25",
                    "start_date": "2026-11-01",
                    "end_date": "2026-11-25",
                    "default_participation_policy": "opt_in",
                },
            )
            assert res.status_code == 201
            period_id = res.json()["id"]

            # 9. Generate bills and verify Rahul's calculation:
            # Day 1 (20+50+55=125) + Day 2 (25+60+65=150) = 275.0
            res = await client.post(
                "/api/v1/mess-billing/bills/generate",
                headers={"Authorization": f"Bearer {inspector_token}"},
                json={"hostel_id": "hostel-bh1", "period_id": period_id},
            )
            assert res.status_code == 200
            bills = res.json()["bills"]
            rahul_bill = next(b for b in bills if b["student_id"] == str(fake_db.student1_oid))
            assert rahul_bill["gross_amount"] == 275.0
            assert rahul_bill["final_amount"] == 275.0
            assert rahul_bill["status"] == "DRAFT"

            # Verify student CANNOT see DRAFT bill
            stu_bills = await client.get("/api/v1/mess-billing/bills", headers={"Authorization": f"Bearer {student1_token}"})
            assert stu_bills.status_code == 200
            assert len(stu_bills.json()) == 0

            # 10. Submit billing batch to Warden
            sub_res = await client.post(
                "/api/v1/mess-billing/batches/submit",
                headers={"Authorization": f"Bearer {inspector_token}"},
                json={"hostel_id": "hostel-bh1", "period_id": period_id},
            )
            assert sub_res.status_code == 201
            batch_id = sub_res.json()["id"]

            # 18. Role restriction: Mess Inspector CANNOT approve their own batch
            forbidden_approve = await client.post(
                f"/api/v1/mess-billing/batches/{batch_id}/approve",
                headers={"Authorization": f"Bearer {inspector_token}"},
            )
            assert forbidden_approve.status_code == 403

            # 11. Warden rejects batch, then Inspector resubmits
            rej_res = await client.post(
                f"/api/v1/mess-billing/batches/{batch_id}/reject",
                headers={"Authorization": f"Bearer {warden_token}"},
                json={"remarks": "Recheck"},
            )
            assert rej_res.status_code == 200
            assert rej_res.json()["status"] == "REJECTED"

            resub_res = await client.post(
                "/api/v1/mess-billing/batches/submit",
                headers={"Authorization": f"Bearer {inspector_token}"},
                json={"hostel_id": "hostel-bh1", "period_id": period_id},
            )
            assert resub_res.status_code == 201
            batch_id2 = resub_res.json()["id"]

            # 12. Warden approves batch
            app_res = await client.post(
                f"/api/v1/mess-billing/batches/{batch_id2}/approve",
                headers={"Authorization": f"Bearer {warden_token}"},
            )
            assert app_res.status_code == 200
            assert app_res.json()["status"] == "APPROVED"

            # 17. Duplicate bills / regenerating finalized period prevented after approval
            regen_res = await client.post(
                "/api/v1/mess-billing/bills/generate",
                headers={"Authorization": f"Bearer {inspector_token}"},
                json={"hostel_id": "hostel-bh1", "period_id": period_id},
            )
            assert regen_res.status_code == 400

            # 13. Student now sees approved bill; student2 cannot access Rahul's bill
            stu_bills = await client.get("/api/v1/mess-billing/bills", headers={"Authorization": f"Bearer {student1_token}"})
            assert len(stu_bills.json()) == 1
            bill_id = stu_bills.json()[0]["id"]

            other_stu_res = await client.get(
                f"/api/v1/mess-billing/bills/{bill_id}",
                headers={"Authorization": f"Bearer {student2_token}"},
            )
            assert other_stu_res.status_code == 403

            # 14 & 15. Razorpay order creation + signature verification + idempotency
            ord_res = await client.post(
                "/api/v1/mess-billing/payments/create-order",
                headers={"Authorization": f"Bearer {student1_token}"},
                json={"bill_id": bill_id},
            )
            assert ord_res.status_code == 200
            order_id = ord_res.json()["order_id"]

            ver_res = await client.post(
                "/api/v1/mess-billing/payments/verify",
                headers={"Authorization": f"Bearer {student1_token}"},
                json={
                    "bill_id": bill_id,
                    "razorpay_order_id": order_id,
                    "razorpay_payment_id": "pay_mock_test_12345",
                    "razorpay_signature": "mock_valid_signature",
                },
            )
            assert ver_res.status_code == 200
            assert ver_res.json()["status"] == "PAID"
            assert ver_res.json()["receipt_number"].startswith("MESS-RCPT-")

            # Duplicate payment idempotency
            dup_pay = await client.post(
                "/api/v1/mess-billing/payments/verify",
                headers={"Authorization": f"Bearer {student1_token}"},
                json={
                    "bill_id": bill_id,
                    "razorpay_order_id": order_id,
                    "razorpay_payment_id": "pay_mock_test_12345",
                    "razorpay_signature": "mock_valid_signature",
                },
            )
            assert dup_pay.status_code == 200
            assert dup_pay.json()["message"] == "Payment already verified"

            # 16. Verify CSV and PDF report exports
            csv_res = await client.get(
                "/api/v1/mess-billing/reports/export",
                headers={"Authorization": f"Bearer {warden_token}"},
                params={"report_type": "bills", "format": "csv", "hostel_id": "hostel-bh1"},
            )
            assert csv_res.status_code == 200
            assert "Rahul Sharma" in csv_res.text

            pdf_res = await client.get(
                "/api/v1/mess-billing/reports/export",
                headers={"Authorization": f"Bearer {warden_token}"},
                params={"report_type": "bills", "format": "pdf", "hostel_id": "hostel-bh1"},
            )
            assert pdf_res.status_code == 200
            assert pdf_res.content.startswith(b"%PDF")
    finally:
        db_instance.db = prev_db


@pytest.mark.asyncio
async def test_7day_different_diets_prices_and_first_year_filters():
    fake_db = _FakeMessDB()
    # Seed fines and attendance for both students
    await fake_db.fines.insert_one({
        "student_id": str(fake_db.student1_oid),
        "student_name": "Rahul Sharma",
        "hostel_id": "hostel-bh1",
        "category": "Late Night",
        "description": "Late entry",
        "amount": 200.0,
        "issued_by": "Warden Kaveri",
        "due_date": "2026-12-10",
        "status": "PENDING",
    })
    await fake_db.fines.insert_one({
        "student_id": str(fake_db.student2_oid),
        "student_name": "Amit Verma",
        "hostel_id": "hostel-bh1",
        "category": "Property Damage",
        "description": "Chair",
        "amount": 500.0,
        "issued_by": "Warden Kaveri",
        "due_date": "2026-12-10",
        "status": "PENDING",
    })
    await fake_db.attendance_records.insert_one({
        "student_id": str(fake_db.student1_oid),
        "student_name": "Rahul Sharma",
        "hostel_id": "hostel-bh1",
        "attendance_date": "2026-11-02",
        "status": "present",
    })
    await fake_db.attendance_records.insert_one({
        "student_id": str(fake_db.student2_oid),
        "student_name": "Amit Verma",
        "hostel_id": "hostel-bh1",
        "attendance_date": "2026-11-02",
        "status": "late",
    })

    prev_db = db_instance.db
    db_instance.db = fake_db
    try:
        warden_token = create_access_token({
            "userId": str(fake_db.warden_oid),
            "role": "warden",
            "hostelId": "hostel-bh1",
            "fullName": "Warden Kaveri",
        })
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # 1. Configure 7-day weekly schedule with different diets AND different prices per day
            days_payload = [
                {
                    "day": "Monday",
                    "meals": [
                        {"meal_type": "breakfast", "meal_name": "Breakfast", "items": ["Poha", "Tea"], "price": 20},
                        {"meal_type": "lunch", "meal_name": "Lunch", "items": ["Dal", "Rice"], "price": 50},
                        {"meal_type": "dinner", "meal_name": "Dinner", "items": ["Roti", "Sabzi"], "price": 55},
                    ],
                },
                {
                    "day": "Tuesday",
                    "meals": [
                        {"meal_type": "breakfast", "meal_name": "Breakfast", "items": ["Aloo Paratha"], "price": 30},
                        {"meal_type": "lunch", "meal_name": "Lunch", "items": ["Rajma Chawal"], "price": 60},
                        {"meal_type": "dinner", "meal_name": "Dinner", "items": ["Paneer Tikka", "Naan"], "price": 75},
                    ],
                },
                {
                    "day": "Sunday",
                    "meals": [
                        {"meal_type": "breakfast", "meal_name": "Breakfast", "items": ["Chole Bhature"], "price": 35},
                        {"meal_type": "lunch", "meal_name": "Lunch", "items": ["Special Biryani"], "price": 80},
                        {"meal_type": "dinner", "meal_name": "Dinner", "items": ["Gulab Jamun Thali"], "price": 85},
                    ],
                },
            ]
            w_res = await client.put(
                "/api/v1/mess-billing/weekly-schedule",
                headers={"Authorization": f"Bearer {warden_token}"},
                json={"hostel_id": "hostel-bh1", "days": days_payload},
            )
            assert w_res.status_code == 200

            # 2026-11-02 is Monday (20+50+55=125), 2026-11-03 is Tuesday (30+60+75=165)
            p_mon = await client.get(
                "/api/v1/mess-billing/participation",
                headers={"Authorization": f"Bearer {warden_token}"},
                params={"hostel_id": "hostel-bh1", "meal_date": "2026-11-02", "academic_year": "1st Year"},
            )
            assert p_mon.status_code == 200
            assert len(p_mon.json()) == 1
            assert p_mon.json()[0]["student_name"] == "Rahul Sharma"
            assert p_mon.json()[0]["breakfast_price"] == 20.0

            p_tue = await client.get(
                "/api/v1/mess-billing/participation",
                headers={"Authorization": f"Bearer {warden_token}"},
                params={"hostel_id": "hostel-bh1", "meal_date": "2026-11-03", "academic_year": "first year"},
            )
            assert p_tue.status_code == 200
            assert len(p_tue.json()) == 1
            assert p_tue.json()[0]["breakfast_price"] == 30.0
            assert p_tue.json()[0]["lunch_price"] == 60.0
            assert p_tue.json()[0]["dinner_price"] == 75.0

            # 2. MCAET Academic Catalog & 1st Year filtering across Students, Fines, Attendance
            cat_res = await client.get("/api/v1/students/academic-catalog")
            assert cat_res.status_code == 200
            assert any(c["code"] == "B.Tech" for c in cat_res.json()["courses"])
            assert "Agricultural Engineering" in cat_res.json()["departments"]

            stu_res = await client.get(
                "/api/v1/students",
                headers={"Authorization": f"Bearer {warden_token}"},
                params={"academic_year": "1st Year"},
            )
            assert stu_res.status_code == 200
            assert len(stu_res.json()) == 1
            assert stu_res.json()[0]["full_name"] == "Rahul Sharma"

            fine_res = await client.get(
                "/api/v1/fines",
                headers={"Authorization": f"Bearer {warden_token}"},
                params={"academic_year": "1st Year"},
            )
            assert fine_res.status_code == 200
            assert len(fine_res.json()) == 1
            assert fine_res.json()[0]["student_name"] == "Rahul Sharma"

            att_res = await client.get(
                "/api/v1/attendance/reports/date-wise",
                headers={"Authorization": f"Bearer {warden_token}"},
                params={"date": "2026-11-02", "academic_year": "1st Year"},
            )
            assert att_res.status_code == 200
            assert att_res.json()["total_students"] == 1
            assert att_res.json()["rows"][0]["student_name"] == "Rahul Sharma"
    finally:
        db_instance.db = prev_db
