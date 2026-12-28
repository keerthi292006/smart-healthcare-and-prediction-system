from datetime import datetime
from io import BytesIO
from typing import Optional
import uuid
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from sqlalchemy.orm import Session
from core.audit import create_notification, log_activity
from core.security import get_current_user_token
from database import get_db
from models import Appointment, InsuranceClaim, Invoice, User

router = APIRouter(tags=["billing"])

SPECIALTY_FEES = {
    "Cardiology": 1500.0,
    "Neurology": 1600.0,
    "Orthopedics": 1400.0,
    "Dermatology": 1100.0,
    "Oncology": 1800.0,
    "Pediatrics": 900.0,
    "Gynecology": 1200.0,
    "Psychiatry": 1300.0,
    "Radiology": 1250.0,
    "General Practice": 800.0,
}


class PayRequest(BaseModel):
    payment_method: str  # "card", "upi", "wallet"
    card_last4: Optional[str] = None


class InsuranceSubmit(BaseModel):
    invoice_id: Optional[str] = None
    provider_name: str
    policy_number: str
    claim_amount: float = Field(..., gt=0)
    notes: Optional[str] = None


def _generate_invoice_number(db: Session) -> str:
    prefix = datetime.utcnow().strftime("INV-%Y%m%d")
    count = db.query(Invoice).count() + 1
    candidate = f"{prefix}-{count:04d}"
    while db.query(Invoice).filter(Invoice.invoice_number == candidate).first():
        count += 1
        candidate = f"{prefix}-{count:04d}"
    return candidate


def get_consultation_fee(specialty: Optional[str]) -> float:
    return SPECIALTY_FEES.get(specialty or "General Practice", 800.0)


def create_invoice_for_appointment(
    db: Session,
    patient_id,
    appt: Appointment,
    doctor: Optional[User],
) -> Invoice:
    """Automatically create a consultation invoice for a booked appointment if none exists."""
    existing = db.query(Invoice).filter(Invoice.appt_id == appt.appt_id).first()
    if existing:
        return existing

    spec = doctor.specialty if doctor else "General Practice"
    inv = Invoice(
        id=uuid.uuid4(),
        invoice_number=_generate_invoice_number(db),
        patient_id=patient_id,
        appt_id=appt.appt_id,
        doctor_name=doctor.name if doctor else "Doctor",
        description=f"{spec or 'General'} Consultation Fee",
        amount=get_consultation_fee(spec),
        status="Unpaid",
        created_at=datetime.utcnow(),
    )
    db.add(inv)
    return inv


def invoice_to_out(inv: Invoice) -> dict:
    return {
        "id": str(inv.id),
        "invoice_number": inv.invoice_number or f"INV-{str(inv.id)[:8].upper()}",
        "description": inv.description,
        "amount": inv.amount,
        "status": inv.status,
        "payment_method": inv.payment_method or "",
        "doctor_name": inv.doctor_name or "—",
        "created_at": inv.created_at.strftime("%Y-%m-%d %H:%M") if inv.created_at else "",
        "paid_at": inv.paid_at.strftime("%Y-%m-%d %H:%M") if inv.paid_at else None,
    }


def claim_to_out(c: InsuranceClaim) -> dict:
    return {
        "id": str(c.id),
        "invoice_id": str(c.invoice_id) if c.invoice_id else None,
        "provider_name": c.provider_name,
        "policy_number": c.policy_number,
        "claim_amount": c.claim_amount,
        "status": c.status,
        "submitted_at": c.submitted_at.strftime("%Y-%m-%d %H:%M") if c.submitted_at else "",
        "notes": c.notes,
    }


def _get_user(current_user: dict, db: Session) -> User:
    user = db.query(User).filter(User.email == current_user["email"]).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


@router.get("/fees")
def list_consultation_fees(current_user=Depends(get_current_user_token)):
    return {
        "fees": [{"specialty": k, "amount": v} for k, v in SPECIALTY_FEES.items()],
        "currency": "INR",
    }


@router.get("/stats")
def billing_stats(current_user=Depends(get_current_user_token), db: Session = Depends(get_db)):
    user = _get_user(current_user, db)
    inv_q = db.query(Invoice)
    claim_q = db.query(InsuranceClaim)
    if user.role == "patient":
        inv_q = inv_q.filter(Invoice.patient_id == user.user_id)
        claim_q = claim_q.filter(InsuranceClaim.patient_id == user.user_id)

    invs = inv_q.all()
    claims = claim_q.all()
    return {
        "total_invoices": len(invs),
        "paid_count": sum(1 for i in invs if i.status == "Paid"),
        "unpaid_count": sum(1 for i in invs if i.status == "Unpaid"),
        "paid_amount": round(sum(i.amount for i in invs if i.status == "Paid"), 2),
        "unpaid_amount": round(sum(i.amount for i in invs if i.status == "Unpaid"), 2),
        "total_claims": len(claims),
        "submitted_claims": sum(1 for c in claims if c.status == "Submitted"),
        "approved_claims": sum(1 for c in claims if c.status == "Approved"),
        "rejected_claims": sum(1 for c in claims if c.status == "Rejected"),
    }


@router.get("/invoices")
def list_invoices(current_user=Depends(get_current_user_token), db: Session = Depends(get_db)):
    user = _get_user(current_user, db)
    if user.role == "patient":
        invoices = (
            db.query(Invoice)
            .filter(Invoice.patient_id == user.user_id)
            .order_by(Invoice.created_at.desc())
            .all()
        )
    else:
        invoices = db.query(Invoice).order_by(Invoice.created_at.desc()).limit(50).all()

    return {"invoices": [invoice_to_out(i) for i in invoices]}


@router.post("/invoices/generate")
def generate_invoice(current_user=Depends(get_current_user_token), db: Session = Depends(get_db)):
    """Generate a consultation invoice for the patient's most recent appointment (or general consult)."""
    patient = _get_user(current_user, db)
    appt = (
        db.query(Appointment)
        .filter(Appointment.patient_id == patient.user_id)
        .order_by(Appointment.created_at.desc())
        .first()
    )

    doc = None
    if appt:
        doc = db.query(User).filter(User.user_id == appt.doctor_id).first()

    spec = doc.specialty if doc else "General Practice"
    inv = Invoice(
        id=uuid.uuid4(),
        invoice_number=_generate_invoice_number(db),
        patient_id=patient.user_id,
        appt_id=appt.appt_id if appt else None,
        doctor_name=doc.name if doc else "MediSmart Clinic",
        description=f"{spec} Consultation Fee",
        amount=get_consultation_fee(spec),
        status="Unpaid",
        created_at=datetime.utcnow(),
    )
    db.add(inv)
    log_activity(db, "INVOICE_GENERATED", f"Invoice {inv.invoice_number} created for {patient.email}", patient.user_id, patient.email)
    db.commit()
    db.refresh(inv)
    return invoice_to_out(inv)


@router.post("/pay/{invoice_id}")
def pay_invoice(
    invoice_id: str,
    payload: PayRequest,
    current_user=Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    patient = _get_user(current_user, db)
    method = payload.payment_method.lower().strip()
    if method not in ("card", "upi", "wallet"):
        raise HTTPException(status_code=400, detail="Payment method must be card, upi, or wallet")

    inv = db.query(Invoice).filter(Invoice.id == uuid.UUID(invoice_id)).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    if current_user["role"] == "patient" and inv.patient_id != patient.user_id:
        raise HTTPException(status_code=403, detail="Not authorized to pay this invoice")
    if inv.status == "Paid":
        raise HTTPException(status_code=400, detail="Invoice already paid")

    inv.status = "Paid"
    inv.payment_method = method.upper()
    inv.paid_at = datetime.utcnow()
    create_notification(
        db,
        inv.patient_id,
        "BILLING",
        f"Simulated {method.upper()} payment of Rs. {inv.amount:.2f} recorded for {inv.invoice_number or 'invoice'}.",
    )
    log_activity(
        db,
        "SIMULATED_PAYMENT",
        f"Simulated {method.upper()} payment for {inv.invoice_number or invoice_id} (Rs. {inv.amount:.2f})",
        patient.user_id,
        patient.email,
    )
    db.commit()
    db.refresh(inv)
    return {
        "message": f"Simulated {method.upper()} payment of Rs. {inv.amount:.2f} completed!",
        "simulated": True,
        "invoice": invoice_to_out(inv),
    }


@router.get("/invoices/{invoice_id}/pdf")
def download_invoice_pdf(
    invoice_id: str,
    current_user=Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_user(current_user, db)
    inv = db.query(Invoice).filter(Invoice.id == uuid.UUID(invoice_id)).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    if user.role == "patient" and inv.patient_id != user.user_id:
        raise HTTPException(status_code=403, detail="Not authorized to download this invoice")

    patient = db.query(User).filter(User.user_id == inv.patient_id).first()
    inv_num = inv.invoice_number or f"INV-{str(inv.id)[:8].upper()}"

    buf = BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    width, height = A4

    # Header bar (Navy + Teal)
    c.setFillColor(colors.HexColor("#0f1e36"))
    c.rect(0, height - 95, width, 95, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 20)
    c.drawString(48, height - 50, "MediSmart Healthcare")
    c.setFont("Helvetica", 10)
    c.drawString(48, height - 68, "Smart Healthcare Appointment & Prediction System")

    # Simulated Demo Banner
    c.setFillColor(colors.HexColor("#0d9488"))
    c.rect(48, height - 130, width - 96, 24, fill=1, stroke=0)
    c.setFillColor(colors.white)
    c.setFont("Helvetica-Bold", 10)
    c.drawString(58, height - 122, "SIMULATED DEMONSTRATION INVOICE — NO REAL PAYMENT GATEWAY USED")

    # Invoice Metadata
    y = height - 170
    c.setFillColor(colors.HexColor("#0f172a"))
    c.setFont("Helvetica-Bold", 13)
    c.drawString(48, y, f"Invoice Number: {inv_num}")
    c.setFont("Helvetica", 11)
    y -= 22
    c.drawString(48, y, f"Issued Date: {inv.created_at.strftime('%Y-%m-%d %H:%M UTC') if inv.created_at else 'N/A'}")
    y -= 18
    c.drawString(48, y, f"Payment Status: {inv.status}" + (f" ({inv.payment_method})" if inv.payment_method else ""))
    if inv.paid_at:
        y -= 18
        c.drawString(48, y, f"Paid At: {inv.paid_at.strftime('%Y-%m-%d %H:%M UTC')}")

    # Patient & Doctor Details
    y -= 34
    c.setFont("Helvetica-Bold", 12)
    c.drawString(48, y, "Patient Details")
    c.drawString(310, y, "Consultation Details")
    c.line(48, y - 5, width - 48, y - 5)

    y -= 22
    c.setFont("Helvetica", 11)
    c.drawString(48, y, f"Name: {patient.name if patient else 'Patient'}")
    c.drawString(310, y, f"Doctor: {inv.doctor_name or 'MediSmart Clinic'}")
    y -= 18
    c.drawString(48, y, f"Email: {patient.email if patient else 'N/A'}")
    c.drawString(310, y, f"Service: {inv.description}")

    # Line Item Box
    y -= 45
    c.setFillColor(colors.HexColor("#f1f5f9"))
    c.rect(48, y - 34, width - 96, 34, fill=1, stroke=0)
    c.setFillColor(colors.HexColor("#0f172a"))
    c.setFont("Helvetica-Bold", 11)
    c.drawString(58, y - 21, "Description")
    c.drawRightString(width - 58, y - 21, "Amount (INR)")

    y -= 60
    c.setFont("Helvetica", 11)
    c.drawString(58, y, inv.description)
    c.drawRightString(width - 58, y, f"Rs. {inv.amount:.2f}")
    c.line(48, y - 14, width - 48, y - 14)

    y -= 36
    c.setFont("Helvetica-Bold", 13)
    c.drawString(58, y, "Total Amount")
    c.drawRightString(width - 58, y, f"Rs. {inv.amount:.2f}")

    # Footer
    c.setFont("Helvetica-Oblique", 9)
    c.setFillColor(colors.HexColor("#64748b"))
    c.drawString(
        48,
        55,
        "Generated by MediSmart Billing Module (ReportLab). Simulated academic demonstration only — no real banking credentials collected.",
    )

    c.showPage()
    c.save()
    buf.seek(0)

    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{inv_num}.pdf"'},
    )


@router.post("/insurance/submit")
def submit_claim(
    payload: InsuranceSubmit,
    current_user=Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    patient = _get_user(current_user, db)
    inv_uuid = None
    if payload.invoice_id:
        inv_uuid = uuid.UUID(payload.invoice_id)
        inv = db.query(Invoice).filter(Invoice.id == inv_uuid).first()
        if not inv:
            raise HTTPException(status_code=404, detail="Referenced invoice not found")
        if inv.patient_id != patient.user_id:
            raise HTTPException(status_code=403, detail="Not authorized for this invoice")
        dup = (
            db.query(InsuranceClaim)
            .filter(
                InsuranceClaim.invoice_id == inv_uuid,
                InsuranceClaim.status.in_(["Submitted", "Approved"]),
            )
            .first()
        )
        if dup:
            raise HTTPException(status_code=409, detail="An active or approved claim already exists for this invoice")

    claim = InsuranceClaim(
        id=uuid.uuid4(),
        patient_id=patient.user_id,
        invoice_id=inv_uuid,
        provider_name=payload.provider_name.strip(),
        policy_number=payload.policy_number.strip(),
        claim_amount=payload.claim_amount,
        notes=(payload.notes or "").strip(),
        status="Submitted",
        submitted_at=datetime.utcnow(),
    )
    db.add(claim)
    create_notification(
        db,
        patient.user_id,
        "BILLING",
        f"Simulated insurance claim ({claim.provider_name} · Rs. {claim.claim_amount:.2f}) submitted for review.",
    )
    log_activity(
        db,
        "CLAIM_SUBMITTED",
        f"Insurance claim submitted by {patient.email} ({claim.provider_name})",
        patient.user_id,
        patient.email,
    )
    db.commit()
    db.refresh(claim)
    return {
        "message": "Simulated insurance claim submitted successfully!",
        "simulated": True,
        "claim": claim_to_out(claim),
    }


@router.get("/insurance")
def list_claims(current_user=Depends(get_current_user_token), db: Session = Depends(get_db)):
    patient = _get_user(current_user, db)
    claims = (
        db.query(InsuranceClaim)
        .filter(InsuranceClaim.patient_id == patient.user_id)
        .order_by(InsuranceClaim.submitted_at.desc())
        .all()
    )
    return {"claims": [claim_to_out(c) for c in claims]}
