import json
import os
import uuid
from datetime import datetime
from io import StringIO
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
import pandas as pd
from pydantic import BaseModel
from sqlalchemy.orm import Session
from typing import Optional
from database import get_db
from models import ActivityLog, Appointment, InsuranceClaim, Invoice, PredictionLog, User
from core.security import get_current_user_token
from core.audit import create_notification, log_activity

router = APIRouter(tags=["admin"])


def require_admin(current_user: dict = Depends(get_current_user_token)):
    if current_user.get("role") != "admin":
        raise HTTPException(status_code=403, detail="Admin privileges required")
    return current_user


class ClaimReviewPayload(BaseModel):
    status: str  # Approved | Rejected
    notes: Optional[str] = None


@router.get("/pending_doctors")
def get_pending_doctors(
    db: Session = Depends(get_db),
    admin: dict = Depends(require_admin),
):
    doctors = db.query(User).filter(User.role == "doctor", User.is_approved == False).all()
    return {
        "pending": [
            {
                "user_id": str(d.user_id),
                "name": d.name,
                "email": d.email,
                "specialty": d.specialty,
                "bio": d.bio,
                "experience_years": d.experience_years,
                "phone": d.phone,
                "created_at": d.created_at.strftime("%Y-%m-%d %H:%M") if d.created_at else "",
            }
            for d in doctors
        ]
    }


@router.post("/approve_doctor/{user_id}")
def approve_doctor(
    user_id: str,
    db: Session = Depends(get_db),
    admin: dict = Depends(require_admin),
):
    try:
        doctor_uuid = uuid.UUID(user_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid doctor ID format")

    doctor = db.query(User).filter(User.user_id == doctor_uuid, User.role == "doctor").first()
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor not found")

    doctor.is_approved = True
    create_notification(
        db,
        doctor.user_id,
        "SYSTEM",
        "Your doctor account has been approved by an administrator.",
    )
    log_activity(
        db,
        "DOCTOR_APPROVED",
        f"Admin {admin['email']} approved doctor {doctor.email}",
        actor_email=admin["email"],
    )
    db.commit()
    return {"message": "Doctor approved successfully", "doctor_id": str(doctor.user_id)}


@router.post("/reject_doctor/{user_id}")
def reject_doctor(
    user_id: str,
    db: Session = Depends(get_db),
    admin: dict = Depends(require_admin),
):
    try:
        doctor_uuid = uuid.UUID(user_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid doctor ID format")

    doctor = db.query(User).filter(User.user_id == doctor_uuid, User.role == "doctor").first()
    if not doctor:
        raise HTTPException(status_code=404, detail="Doctor not found")

    doctor.is_approved = False
    create_notification(
        db,
        doctor.user_id,
        "SYSTEM",
        "Your doctor approval status was set to pending/rejected by an administrator.",
    )
    log_activity(
        db,
        "DOCTOR_REJECTED",
        f"Admin {admin['email']} rejected/revoked doctor {doctor.email}",
        actor_email=admin["email"],
    )
    db.commit()
    return {"message": "Doctor status updated", "doctor_id": str(doctor.user_id)}


@router.get("/users")
def list_users(
    role: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    admin: dict = Depends(require_admin),
):
    query = db.query(User)
    if role and role in ("patient", "doctor", "admin"):
        query = query.filter(User.role == role)
    users = query.order_by(User.created_at.desc()).all()
    return {
        "users": [
            {
                "user_id": str(u.user_id),
                "name": u.name,
                "email": u.email,
                "role": u.role,
                "phone": u.phone or "",
                "specialty": u.specialty or "",
                "is_approved": bool(u.is_approved),
                "created_at": u.created_at.strftime("%Y-%m-%d") if u.created_at else "",
            }
            for u in users
        ]
    }


@router.get("/stats")
def get_system_stats(
    db: Session = Depends(get_db),
    admin: dict = Depends(require_admin),
):
    users = db.query(User).all()
    appts = db.query(Appointment).all()
    preds = db.query(PredictionLog).all()
    invs = db.query(Invoice).all()
    claims = db.query(InsuranceClaim).all()

    status_counts = {}
    for a in appts:
        s = a.status or "Booked"
        status_counts[s] = status_counts.get(s, 0) + 1

    risk_counts = {"low": 0, "medium": 0, "high": 0}
    for p in preds:
        t = (p.risk_tier or "low").lower()
        risk_counts[t] = risk_counts.get(t, 0) + 1

    return {
        "users": {
            "total": len(users),
            "patients": sum(1 for u in users if u.role == "patient"),
            "doctors": sum(1 for u in users if u.role == "doctor"),
            "pending_doctors": sum(1 for u in users if u.role == "doctor" and not u.is_approved),
        },
        "appointments": {
            "total": len(appts),
            "by_status": status_counts,
            "by_risk": risk_counts,
        },
        "billing": {
            "total_invoices": len(invs),
            "paid_amount": round(sum(i.amount for i in invs if i.status == "Paid"), 2),
            "unpaid_amount": round(sum(i.amount for i in invs if i.status == "Unpaid"), 2),
            "total_claims": len(claims),
            "pending_claims": sum(1 for c in claims if c.status == "Submitted"),
        },
    }


@router.get("/billing")
def monitor_billing(
    db: Session = Depends(get_db),
    admin: dict = Depends(require_admin),
):
    invs = db.query(Invoice).order_by(Invoice.created_at.desc()).limit(50).all()
    claims = db.query(InsuranceClaim).order_by(InsuranceClaim.submitted_at.desc()).limit(50).all()
    user_map = {u.user_id: u.name for u in db.query(User).all()}

    return {
        "invoices": [
            {
                "id": str(i.id),
                "patient_name": user_map.get(i.patient_id, "Patient"),
                "doctor_name": i.doctor_name or "—",
                "description": i.description,
                "amount": i.amount,
                "status": i.status,
                "created_at": i.created_at.strftime("%Y-%m-%d %H:%M") if i.created_at else "",
            }
            for i in invs
        ],
        "claims": [
            {
                "id": str(c.id),
                "patient_name": user_map.get(c.patient_id, "Patient"),
                "provider_name": c.provider_name,
                "policy_number": c.policy_number,
                "claim_amount": c.claim_amount,
                "status": c.status,
                "notes": c.notes or "",
                "submitted_at": c.submitted_at.strftime("%Y-%m-%d %H:%M") if c.submitted_at else "",
            }
            for c in claims
        ],
    }


@router.patch("/claims/{claim_id}")
def review_insurance_claim(
    claim_id: str,
    payload: ClaimReviewPayload,
    db: Session = Depends(get_db),
    admin: dict = Depends(require_admin),
):
    if payload.status not in ("Approved", "Rejected"):
        raise HTTPException(status_code=400, detail="Status must be Approved or Rejected")

    claim = db.query(InsuranceClaim).filter(InsuranceClaim.id == uuid.UUID(claim_id)).first()
    if not claim:
        raise HTTPException(status_code=404, detail="Insurance claim not found")

    claim.status = payload.status
    if payload.notes is not None:
        claim.notes = payload.notes

    create_notification(
        db,
        claim.patient_id,
        "BILLING",
        f"Your insurance claim ({claim.provider_name} · ₹{claim.claim_amount:.2f}) was {payload.status}.",
    )
    log_activity(
        db,
        "CLAIM_REVIEWED",
        f"Admin {admin['email']} marked claim {claim_id} as {payload.status}",
        actor_email=admin["email"],
    )
    db.commit()
    return {"message": f"Claim {payload.status.lower()}"}


@router.get("/activity")
def get_system_activity(
    db: Session = Depends(get_db),
    admin: dict = Depends(require_admin),
):
    logs = db.query(ActivityLog).order_by(ActivityLog.created_at.desc()).limit(50).all()
    return {
        "activity": [
            {
                "id": str(a.id),
                "actor_email": a.actor_email or "system",
                "action": a.action,
                "details": a.details or "",
                "created_at": a.created_at.strftime("%Y-%m-%d %H:%M:%S") if a.created_at else "",
            }
            for a in logs
        ]
    }


def _compute_admin_analytics(
    db: Session,
    start_date: Optional[str] = None,
    end_date: Optional[str] = None,
) -> dict:
    """Compute all admin analytics from actual SQLite records using Pandas."""
    users = db.query(User).all()
    appts = db.query(Appointment).all()
    preds = db.query(PredictionLog).all()
    invs = db.query(Invoice).all()
    claims = db.query(InsuranceClaim).all()

    start_dt = datetime.strptime(start_date, "%Y-%m-%d") if start_date else None
    end_dt = (
        datetime.strptime(end_date, "%Y-%m-%d").replace(hour=23, minute=59, second=59)
        if end_date
        else None
    )

    # Filter appointments by date range if provided
    if start_dt or end_dt:
        appts = [
            a
            for a in appts
            if a.start_time
            and (not start_dt or a.start_time >= start_dt)
            and (not end_dt or a.start_time <= end_dt)
        ]
        invs = [
            i
            for i in invs
            if i.created_at
            and (not start_dt or i.created_at >= start_dt)
            and (not end_dt or i.created_at <= end_dt)
        ]
        claims = [
            c
            for c in claims
            if c.submitted_at
            and (not start_dt or c.submitted_at >= start_dt)
            and (not end_dt or c.submitted_at <= end_dt)
        ]

    doc_spec_map = {u.user_id: (u.specialty or "General Practice") for u in users if u.role == "doctor"}

    # User metrics
    patients_count = sum(1 for u in users if u.role == "patient")
    doctors = [u for u in users if u.role == "doctor"]
    approved_doctors = sum(1 for d in doctors if d.is_approved)
    pending_doctors = sum(1 for d in doctors if not d.is_approved)

    # Appointment metrics via Pandas
    appt_rows = [
        {
            "appt_id": str(a.appt_id),
            "status": a.status or "Booked",
            "department": doc_spec_map.get(a.doctor_id, "General Practice"),
            "month": a.start_time.strftime("%Y-%m") if a.start_time else "Unknown",
        }
        for a in appts
    ]
    appt_df = pd.DataFrame(appt_rows) if appt_rows else pd.DataFrame(
        columns=["appt_id", "status", "department", "month"]
    )

    total_appts = int(len(appt_df))
    completed_appts = int((appt_df["status"] == "Completed").sum())
    cancelled_appts = int((appt_df["status"] == "Cancelled").sum())
    missed_appts = int(appt_df["status"].isin(["No-Show", "Missed"]).sum())
    no_show_rate = round((missed_appts / total_appts) * 100, 2) if total_appts > 0 else 0.0

    # Department-wise statistics
    if total_appts > 0:
        dept_counts = (
            appt_df.groupby("department")
            .size()
            .reset_index(name="appointments")
            .sort_values("appointments", ascending=False)
        )
        department_stats = dept_counts.to_dict(orient="records")

        month_counts = (
            appt_df.groupby("month")
            .size()
            .reset_index(name="appointments")
            .sort_values("month")
        )
        monthly_trends = month_counts.to_dict(orient="records")
    else:
        department_stats = []
        monthly_trends = []

    # Risk distribution from PredictionLog (filtered to matching appointments)
    appt_id_set = {str(a.appt_id) for a in appts}
    risk_counts = {"low": 0, "medium": 0, "high": 0}
    for p in preds:
        if str(p.appt_id) in appt_id_set:
            t = (p.risk_tier or "low").lower()
            risk_counts[t] = risk_counts.get(t, 0) + 1

    risk_distribution = [
        {"tier": "Low Risk", "count": risk_counts["low"]},
        {"tier": "Medium Risk", "count": risk_counts["medium"]},
        {"tier": "High Risk", "count": risk_counts["high"]},
    ]

    # Simulated revenue & insurance claim statistics
    paid_rev = round(sum(i.amount for i in invs if i.status == "Paid"), 2)
    unpaid_rev = round(sum(i.amount for i in invs if i.status == "Unpaid"), 2)
    claim_stats = {
        "total": len(claims),
        "submitted": sum(1 for c in claims if c.status == "Submitted"),
        "approved": sum(1 for c in claims if c.status == "Approved"),
        "rejected": sum(1 for c in claims if c.status == "Rejected"),
        "total_amount": round(sum(c.claim_amount for c in claims), 2),
    }

    # ML model comparison results from ml_pipeline/model_metrics.json
    base_dir = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    metrics_path = os.path.join(base_dir, "ml_pipeline", "model_metrics.json")
    ml_comparison = {"selected_model": None, "models": []}
    if os.path.exists(metrics_path):
        with open(metrics_path, "r", encoding="utf-8") as f:
            mdata = json.load(f)
            ml_comparison = {
                "selected_model": mdata.get("selected_model"),
                "models": mdata.get("models", []),
            }

    return {
        "filters": {"start_date": start_date, "end_date": end_date},
        "users": {
            "total_patients": patients_count,
            "total_doctors": len(doctors),
            "approved_doctors": approved_doctors,
            "pending_doctors": pending_doctors,
        },
        "appointments": {
            "total": total_appts,
            "completed": completed_appts,
            "cancelled": cancelled_appts,
            "missed": missed_appts,
            "no_show_rate": no_show_rate,
        },
        "risk_distribution": risk_distribution,
        "department_stats": department_stats,
        "monthly_trends": monthly_trends,
        "simulated_revenue": {
            "paid_amount": paid_rev,
            "unpaid_amount": unpaid_rev,
            "total_invoices": len(invs),
        },
        "insurance_claims": claim_stats,
        "ml_comparison": ml_comparison,
    }


@router.get("/analytics")
def get_admin_analytics(
    start_date: Optional[str] = Query(None, description="YYYY-MM-DD"),
    end_date: Optional[str] = Query(None, description="YYYY-MM-DD"),
    db: Session = Depends(get_db),
    admin: dict = Depends(require_admin),
):
    return _compute_admin_analytics(db, start_date, end_date)


@router.get("/analytics/export")
def export_admin_analytics_csv(
    start_date: Optional[str] = Query(None, description="YYYY-MM-DD"),
    end_date: Optional[str] = Query(None, description="YYYY-MM-DD"),
    db: Session = Depends(get_db),
    admin: dict = Depends(require_admin),
):
    data = _compute_admin_analytics(db, start_date, end_date)
    rows = [
        {"Category": "Users", "Metric": "Total Patients", "Value": data["users"]["total_patients"]},
        {"Category": "Users", "Metric": "Total Doctors", "Value": data["users"]["total_doctors"]},
        {"Category": "Users", "Metric": "Approved Doctors", "Value": data["users"]["approved_doctors"]},
        {"Category": "Users", "Metric": "Pending Doctors", "Value": data["users"]["pending_doctors"]},
        {"Category": "Appointments", "Metric": "Total Appointments", "Value": data["appointments"]["total"]},
        {"Category": "Appointments", "Metric": "Completed Appointments", "Value": data["appointments"]["completed"]},
        {"Category": "Appointments", "Metric": "Cancelled Appointments", "Value": data["appointments"]["cancelled"]},
        {"Category": "Appointments", "Metric": "Missed Appointments", "Value": data["appointments"]["missed"]},
        {"Category": "Appointments", "Metric": "No-Show Rate (%)", "Value": data["appointments"]["no_show_rate"]},
        {"Category": "Simulated Billing", "Metric": "Paid Revenue (INR)", "Value": data["simulated_revenue"]["paid_amount"]},
        {"Category": "Simulated Billing", "Metric": "Unpaid Revenue (INR)", "Value": data["simulated_revenue"]["unpaid_amount"]},
        {"Category": "Simulated Claims", "Metric": "Total Claims", "Value": data["insurance_claims"]["total"]},
        {"Category": "Simulated Claims", "Metric": "Approved Claims", "Value": data["insurance_claims"]["approved"]},
        {"Category": "Simulated Claims", "Metric": "Rejected Claims", "Value": data["insurance_claims"]["rejected"]},
    ]
    for dept in data["department_stats"]:
        rows.append({"Category": "Department", "Metric": dept["department"], "Value": dept["appointments"]})

    df = pd.DataFrame(rows)
    buf = StringIO()
    df.to_csv(buf, index=False)
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="medismart_admin_analytics.csv"'},
    )
