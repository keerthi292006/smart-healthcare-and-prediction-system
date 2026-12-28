import os
import sys
import tempfile
import fitz
import pytest

# Use an isolated temporary SQLite database for tests before importing backend modules
_TMP_DB = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_TMP_DB.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB.name}"
os.environ["SECRET_KEY"] = "pytest-secret-key"

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

from fastapi.testclient import TestClient  # noqa: E402
from database import SessionLocal  # noqa: E402
from models import User  # noqa: E402
from core.security import get_password_hash  # noqa: E402
from main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    db = SessionLocal()
    try:
        if not db.query(User).filter(User.email == "admin@test.com").first():
            db.add(
                User(
                    name="Test Admin",
                    email="admin@test.com",
                    role="admin",
                    password_hash=get_password_hash("pass1234"),
                    is_approved=True,
                )
            )
            db.commit()
    finally:
        db.close()

    with TestClient(app) as c:
        yield c


def _auth_header(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _register_and_login(client: TestClient, name: str, email: str, role: str = "patient") -> str:
    reg = client.post(
        "/api/v1/auth/register",
        json={"name": name, "email": email, "password": "password123", "role": role},
    )
    assert reg.status_code == 200, reg.text
    login = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "password123"},
    )
    assert login.status_code == 200, login.text
    return login.json()["access_token"]


def test_health_and_auth_rbac(client: TestClient):
    assert client.get("/").json()["status"] == "ok"

    # Admin self-registration must be blocked
    bad_reg = client.post(
        "/api/v1/auth/register",
        json={"name": "Rogue", "email": "rogue@test.com", "password": "password123", "role": "admin"},
    )
    assert bad_reg.status_code == 400

    # Patient registration + duplicate check + wrong password check
    pt_token = _register_and_login(client, "Alice Patient", "alice@test.com", "patient")
    dup = client.post(
        "/api/v1/auth/register",
        json={"name": "Alice", "email": "alice@test.com", "password": "password123", "role": "patient"},
    )
    assert dup.status_code == 400

    bad_login = client.post(
        "/api/v1/auth/login",
        json={"email": "alice@test.com", "password": "wrongpassword"},
    )
    assert bad_login.status_code == 401

    # Patient cannot access admin endpoints
    assert client.get("/api/v1/admin/stats", headers=_auth_header(pt_token)).status_code == 403


def test_doctor_approval_and_scheduling_workflows(client: TestClient):
    admin_login = client.post(
        "/api/v1/auth/login",
        json={"email": "admin@test.com", "password": "pass1234"},
    )
    admin_token = admin_login.json()["access_token"]

    pt_token = _register_and_login(client, "Bob Patient", "bob@test.com", "patient")
    pt2_token = _register_and_login(client, "Carol Patient", "carol@test.com", "patient")
    doc_token = _register_and_login(client, "Dr. House", "house@test.com", "doctor")

    # Complete doctor profile
    prof = client.put(
        "/api/v1/auth/profile",
        headers=_auth_header(doc_token),
        json={"specialty": "Cardiology", "bio": "Heart specialist", "experience_years": 10},
    )
    assert prof.status_code == 200

    # Unapproved doctor should not appear in patient doctor search
    docs_before = client.get("/api/v1/appointments/doctors", headers=_auth_header(pt_token)).json()["doctors"]
    assert all(d["name"] != "Dr. House" for d in docs_before)

    # Admin approves doctor
    pending = client.get("/api/v1/admin/pending_doctors", headers=_auth_header(admin_token)).json()["pending"]
    doc_id = next(d["user_id"] for d in pending if d["email"] == "house@test.com")
    app_res = client.post(f"/api/v1/admin/approve_doctor/{doc_id}", headers=_auth_header(admin_token))
    assert app_res.status_code == 200

    # Doctor manages availability
    avail_res = client.post(
        "/api/v1/appointments/availability",
        headers=_auth_header(doc_token),
        json={"day_of_week": 0, "start_time": "09:00", "end_time": "12:00", "slot_duration": 30},
    )
    assert avail_res.status_code == 200

    # Patient books appointment -> ML prediction + auto-invoice created
    book = client.post(
        "/api/v1/appointments/book",
        headers=_auth_header(pt_token),
        json={
            "doctor_id": doc_id,
            "start_time": "2027-02-01T10:00:00",
            "end_time": "2027-02-01T10:30:00",
            "notes": "Annual checkup",
        },
    )
    assert book.status_code == 200
    book_data = book.json()
    assert 0.0 <= book_data["risk_score"] <= 1.0
    assert book_data["risk_tier"] in ("low", "medium", "high")
    appt_id = book_data["appt_id"]

    # Duplicate / overlapping booking prevention (409)
    overlap = client.post(
        "/api/v1/appointments/book",
        headers=_auth_header(pt2_token),
        json={
            "doctor_id": doc_id,
            "start_time": "2027-02-01T10:15:00",
            "end_time": "2027-02-01T10:45:00",
        },
    )
    assert overlap.status_code == 409

    # Carol joins waiting list for that date
    wl = client.post(
        "/api/v1/appointments/waitlist",
        headers=_auth_header(pt2_token),
        json={"doctor_id": doc_id, "preferred_date": "2027-02-01"},
    )
    assert wl.status_code == 200

    # Doctor confirms, adds notes, issues prescription
    assert client.patch(f"/api/v1/appointments/{appt_id}/confirm", headers=_auth_header(doc_token)).status_code == 200
    assert (
        client.patch(
            f"/api/v1/appointments/{appt_id}/notes",
            headers=_auth_header(doc_token),
            json={"notes": "Vitals normal."},
        ).status_code
        == 200
    )
    rx = client.post(
        f"/api/v1/appointments/{appt_id}/prescription",
        headers=_auth_header(doc_token),
        json={"diagnosis": "Healthy", "medications": "Vitamin D", "instructions": "Daily"},
    )
    assert rx.status_code == 200

    # Privacy check: Carol cannot read Bob's prescription
    assert (
        client.get(f"/api/v1/appointments/{appt_id}/prescription", headers=_auth_header(pt2_token)).status_code
        == 403
    )

    # Reschedule & Cancel (notifies Carol on waitlist)
    resch = client.patch(
        f"/api/v1/appointments/{appt_id}/reschedule",
        headers=_auth_header(pt_token),
        json={"start_time": "2027-02-02T11:00:00", "end_time": "2027-02-02T11:30:00"},
    )
    assert resch.status_code == 200
    canc = client.patch(f"/api/v1/appointments/{appt_id}/cancel", headers=_auth_header(pt_token))
    assert canc.status_code == 200

    # Reminders & ML insights
    assert client.post("/api/v1/appointments/reminders/run", headers=_auth_header(doc_token)).status_code == 200
    assert client.get("/api/v1/appointments/model-insights", headers=_auth_header(doc_token)).status_code == 200


def test_lab_reports_pdf_and_privacy(client: TestClient):
    pt_token = _register_and_login(client, "Lab Patient", "labpat@test.com", "patient")
    other_token = _register_and_login(client, "Other Patient", "otherpat@test.com", "patient")
    doc_login = client.post("/api/v1/auth/login", json={"email": "house@test.com", "password": "password123"})
    doc_token = doc_login.json()["access_token"]

    # Manual text with missing ref range -> Uncertain
    r1 = client.post(
        "/api/v1/reports/analyze",
        headers=_auth_header(pt_token),
        json={"title": "Panel 1", "report_text": "Hemoglobin: 13.5 g/dL (12.0 - 15.5)\nTSH: 2.4 mIU/L"},
    )
    assert r1.status_code == 200
    statuses = [i["status"] for i in r1.json()["insights"]]
    assert statuses == ["Normal", "Uncertain"]

    # Digital PDF upload
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Hemoglobin: 14.0 g/dL (12.0 - 15.5)\nGlucose: 112 mg/dL (70 - 99)")
    r2 = client.post(
        "/api/v1/reports/upload-pdf",
        headers=_auth_header(pt_token),
        files={"file": ("lab.pdf", doc.tobytes(), "application/pdf")},
        data={"title": "Panel 2 PDF"},
    )
    assert r2.status_code == 200
    rep_id = r2.json()["id"]

    # Blank/scanned PDF rejected with 422
    blank = fitz.open()
    blank.new_page()
    r_scan = client.post(
        "/api/v1/reports/upload-pdf",
        headers=_auth_header(pt_token),
        files={"file": ("scan.pdf", blank.tobytes(), "application/pdf")},
        data={"title": "Scan"},
    )
    assert r_scan.status_code == 422

    # Privacy: other patient cannot compare or edit
    assert client.get(f"/api/v1/reports/{rep_id}/compare", headers=_auth_header(other_token)).status_code == 403

    # Owner compare & doctor verify
    cmp = client.get(f"/api/v1/reports/{rep_id}/compare", headers=_auth_header(pt_token))
    assert cmp.status_code == 200 and cmp.json()["has_previous"] is True
    ver = client.patch(
        f"/api/v1/reports/{rep_id}/verify",
        headers=_auth_header(doc_token),
        json={"doctor_notes": "Reviewed"},
    )
    assert ver.status_code == 200 and ver.json()["review_status"] == "Verified"


def test_chatbot_lifestyle_billing_and_admin_analytics(client: TestClient):
    pt_token = _register_and_login(client, "Bill Patient", "billpat@test.com", "patient")
    other_token = _register_and_login(client, "Snooper", "snooper@test.com", "patient")
    admin_token = client.post(
        "/api/v1/auth/login", json={"email": "admin@test.com", "password": "pass1234"}
    ).json()["access_token"]

    # Chatbot
    c_em = client.post(
        "/api/v1/chatbot/message",
        headers=_auth_header(pt_token),
        json={"messages": [{"role": "user", "content": "I have chest pain"}]},
    )
    assert c_em.status_code == 200 and c_em.json()["category"] == "Emergency Guidance"
    assert len(client.get("/api/v1/chatbot/history", headers=_auth_header(pt_token)).json()["messages"]) == 2

    # Lifestyle tracker CRUD + privacy
    life = client.post(
        "/api/v1/lifestyle/analyze",
        headers=_auth_header(pt_token),
        json={"steps": 8000, "sleep_hours": 7.5, "heart_rate": 70, "journal_note": "Good day"},
    )
    assert life.status_code == 200
    life_id = life.json()["id"]
    assert client.delete(f"/api/v1/lifestyle/{life_id}", headers=_auth_header(other_token)).status_code == 403
    assert client.delete(f"/api/v1/lifestyle/{life_id}", headers=_auth_header(pt_token)).status_code == 200

    # Billing, ReportLab PDF, Insurance Claim, Admin Approval
    inv = client.post("/api/v1/billing/invoices/generate", headers=_auth_header(pt_token)).json()
    assert inv["invoice_number"].startswith("INV-")
    assert client.post(
        f"/api/v1/billing/pay/{inv['id']}",
        headers=_auth_header(other_token),
        json={"payment_method": "upi"},
    ).status_code == 403
    pay = client.post(
        f"/api/v1/billing/pay/{inv['id']}",
        headers=_auth_header(pt_token),
        json={"payment_method": "upi"},
    )
    assert pay.status_code == 200 and pay.json()["invoice"]["status"] == "Paid"
    pdf = client.get(f"/api/v1/billing/invoices/{inv['id']}/pdf", headers=_auth_header(pt_token))
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")

    claim = client.post(
        "/api/v1/billing/insurance/submit",
        headers=_auth_header(pt_token),
        json={
            "invoice_id": inv["id"],
            "provider_name": "Star Health",
            "policy_number": "SH-101",
            "claim_amount": inv["amount"],
        },
    ).json()["claim"]
    assert (
        client.patch(
            f"/api/v1/admin/claims/{claim['id']}",
            headers=_auth_header(admin_token),
            json={"status": "Approved"},
        ).status_code
        == 200
    )

    # Admin Analytics & CSV Export
    an = client.get("/api/v1/admin/analytics", headers=_auth_header(admin_token))
    assert an.status_code == 200 and an.json()["users"]["total_patients"] >= 1
    csv_res = client.get("/api/v1/admin/analytics/export", headers=_auth_header(admin_token))
    assert csv_res.status_code == 200 and "Category,Metric,Value" in csv_res.text


def test_ml_unavailable_fallback_and_edge_cases(client: TestClient):
    import uuid
    import routers.appointments as appts_router
    from datetime import datetime

    # 1. Model unavailable fallback
    orig_model = appts_router.model
    appts_router.model = None
    db = SessionLocal()
    try:
        score, tier = appts_router.get_prediction(
            db,
            uuid.UUID("00000000-0000-0000-0000-000000000000"),
            datetime(2027, 3, 1, 10, 0),
        )
        assert score is None and tier == "unavailable"
    finally:
        appts_router.model = orig_model
        db.close()

    # 2. Invalid/short lab report text returns 400
    pt_token = _register_and_login(client, "Edge Patient", "edgepat@test.com", "patient")
    bad_rep = client.post(
        "/api/v1/reports/analyze",
        headers=_auth_header(pt_token),
        json={"title": "Empty", "report_text": "abc"},
    )
    assert bad_rep.status_code == 400

    # 3. Invalid PDF header rejected with 400
    bad_pdf = client.post(
        "/api/v1/reports/upload-pdf",
        headers=_auth_header(pt_token),
        files={"file": ("fake.pdf", b"not-a-pdf", "application/pdf")},
        data={"title": "Fake"},
    )
    assert bad_pdf.status_code == 400
