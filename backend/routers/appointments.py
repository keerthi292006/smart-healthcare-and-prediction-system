from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from datetime import datetime, time, timedelta
from database import get_db
from models import Appointment, DoctorAvailability, Prescription, PredictionLog, User, WaitlistEntry
from core.security import get_current_user_token
from core.audit import create_notification, log_activity
from core.scheduler import send_upcoming_appointment_reminders
from routers.billing import create_invoice_for_appointment
from pydantic import BaseModel
from typing import Optional
import json
import os
import joblib
import uuid

base_dir = os.path.dirname(os.path.dirname(os.path.dirname(__file__)))
model_path = os.path.join(base_dir, "no_show_risk_model.pkl")
model = None
try:
    model = joblib.load(model_path)
except Exception as e:
    print(f"Warning: Could not load ML model: {e}")

router = APIRouter(tags=["appointments"])


class AppointmentCreate(BaseModel):
    doctor_id: str
    start_time: datetime
    end_time: datetime
    type: str = "Consultation"
    notes: str = ""


class AppointmentReschedule(BaseModel):
    start_time: datetime
    end_time: datetime


class ConsultationNotesUpdate(BaseModel):
    notes: str


class PrescriptionCreate(BaseModel):
    diagnosis: str
    medications: str
    instructions: Optional[str] = ""


class AvailabilityCreate(BaseModel):
    day_of_week: int  # 0=Monday .. 6=Sunday
    start_time: str   # "09:00"
    end_time: str     # "17:00"
    slot_duration: int = 30


class WaitlistCreate(BaseModel):
    doctor_id: str
    preferred_date: str  # YYYY-MM-DD
    notes: Optional[str] = ""


def _check_slot_conflicts(
    db: Session,
    doctor_id,
    patient_id,
    start_time: datetime,
    end_time: datetime,
    exclude_appt_id=None,
):
    """Prevent overlapping or duplicate appointments for both doctor and patient."""
    if start_time >= end_time:
        raise HTTPException(status_code=400, detail="End time must be after start time")

    doc_query = db.query(Appointment).filter(
        Appointment.doctor_id == doctor_id,
        Appointment.status != "Cancelled",
        Appointment.start_time < end_time,
        Appointment.end_time > start_time,
    )
    if exclude_appt_id:
        doc_query = doc_query.filter(Appointment.appt_id != exclude_appt_id)
    if doc_query.first():
        raise HTTPException(
            status_code=409,
            detail="Doctor already has an overlapping appointment in this time slot",
        )

    pat_query = db.query(Appointment).filter(
        Appointment.patient_id == patient_id,
        Appointment.status != "Cancelled",
        Appointment.start_time < end_time,
        Appointment.end_time > start_time,
    )
    if exclude_appt_id:
        pat_query = pat_query.filter(Appointment.appt_id != exclude_appt_id)
    if pat_query.first():
        raise HTTPException(
            status_code=409,
            detail="You already have an overlapping or duplicate appointment at this time",
        )


def _strip_tz(dt: datetime) -> datetime:
    if dt is not None and getattr(dt, "tzinfo", None) is not None:
        return dt.replace(tzinfo=None)
    return dt


def get_prediction(
    db: Session,
    patient_id,
    start_time: datetime,
    created_at: datetime = None,
    specialty: str = "General",
    demographics: dict = None,
):
    start_time = _strip_tz(start_time)
    created_at = _strip_tz(created_at) if created_at else datetime.utcnow()

    past_appts = (
        db.query(Appointment)
        .filter(Appointment.patient_id == patient_id, Appointment.start_time < start_time)
        .all()
    )
    total_past = len(past_appts)
    past_no_shows = sum(
        1
        for pa in past_appts
        if pa.status and pa.status.lower() in ["missed", "no-show", "cancelled"]
    )
    attendance_ratio = (total_past - past_no_shows) / total_past if total_past > 0 else 1.0
    lead_time = max(0, (start_time - created_at).days)

    demo = demographics or {}
    age_raw = demo.get("age")
    age = int(age_raw) if age_raw is not None and str(age_raw).isdigit() else float("nan")
    gender = demo.get("gender") or None
    insurance_type = demo.get("insurance_type") or None
    dist_raw = demo.get("distance_to_clinic")
    try:
        distance = float(dist_raw) if dist_raw is not None and str(dist_raw) != "" else float("nan")
    except ValueError:
        distance = float("nan")
    reminder_resp = float("nan")

    if model is None:
        return None, "unavailable"

    import pandas as pd

    tp = {
        "age": age,
        "gender": gender,
        "past_no_shows": past_no_shows,
        "total_past_appointments": total_past,
        "lead_time": lead_time,
        "day_of_week": start_time.weekday(),
        "time_of_day": "Morning" if start_time.hour < 12 else "Afternoon",
        "doctor_specialty": specialty or "General",
        "is_first_appointment": 1 if total_past == 0 else 0,
        "reminder_response": reminder_resp,
        "insurance_type": insurance_type,
        "distance_to_clinic": distance,
        "attendance_ratio": attendance_ratio,
    }
    try:
        risk_score = float(model.predict_proba(pd.DataFrame([tp]))[0][1])
    except Exception:
        return None, "unavailable"

    if risk_score > 0.6:
        risk_tier = "high"
    elif risk_score > 0.3:
        risk_tier = "medium"
    else:
        risk_tier = "low"

    return risk_score, risk_tier


def _get_current_db_user(current_user: dict, db: Session) -> User:
    user = db.query(User).filter(User.email == current_user["email"]).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


# ── Doctor Search & Availability ─────────────────────────────────────────────

@router.get("/doctors")
def get_doctors(
    specialty: Optional[str] = Query(None),
    q: Optional[str] = Query(None),
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    query = db.query(User).filter(User.role == "doctor", User.is_approved == True)
    doctors = query.all()
    results = []
    for d in doctors:
        spec = d.specialty or "General Practice"
        if specialty and specialty != "All Specialties" and spec.lower() != specialty.lower():
            continue
        if q and q.lower() not in d.name.lower() and q.lower() not in spec.lower():
            continue
        results.append(
            {
                "id": str(d.user_id),
                "name": d.name,
                "specialty": spec,
                "bio": d.bio or "",
                "experience_years": d.experience_years or 0,
            }
        )
    return {"doctors": results}


@router.get("/doctors/{doctor_id}/availability")
def get_doctor_slots_for_date(
    doctor_id: str,
    date: str = Query(..., description="YYYY-MM-DD"),
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    try:
        doc_uuid = uuid.UUID(doctor_id)
        target_date = datetime.strptime(date, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid doctor ID or date format (YYYY-MM-DD)")

    doctor = db.query(User).filter(User.user_id == doc_uuid, User.role == "doctor", User.is_approved == True).first()
    if not doctor:
        raise HTTPException(status_code=404, detail="Approved doctor not found")

    dow = target_date.weekday()
    rules = (
        db.query(DoctorAvailability)
        .filter(DoctorAvailability.doctor_id == doc_uuid, DoctorAvailability.day_of_week == dow)
        .all()
    )

    # Default clinic hours if doctor has not customized that weekday
    if not rules:
        windows = [(time(9, 0), time(12, 0), 30), (time(14, 0), time(17, 0), 30)]
    else:
        windows = [(r.start_time, r.end_time, r.slot_duration or 30) for r in rules]

    day_start = datetime.combine(target_date, time.min)
    day_end = datetime.combine(target_date, time.max)
    booked_appts = (
        db.query(Appointment)
        .filter(
            Appointment.doctor_id == doc_uuid,
            Appointment.start_time >= day_start,
            Appointment.start_time <= day_end,
            Appointment.status != "Cancelled",
        )
        .all()
    )
    booked_times = {a.start_time.strftime("%I:%M %p") for a in booked_appts if a.start_time}

    slots = []
    for w_start, w_end, step_min in windows:
        cur = datetime.combine(target_date, w_start)
        end_dt = datetime.combine(target_date, w_end)
        while cur < end_dt:
            label = cur.strftime("%I:%M %p")
            slots.append({"time": label, "available": label not in booked_times})
            cur += timedelta(minutes=step_min)

    return {"doctor_id": doctor_id, "date": date, "slots": slots}


@router.get("/availability/my")
def get_my_availability(
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    if current_user.get("role") != "doctor":
        raise HTTPException(status_code=403, detail="Doctor privileges required")
    doc = _get_current_db_user(current_user, db)
    rules = (
        db.query(DoctorAvailability)
        .filter(DoctorAvailability.doctor_id == doc.user_id)
        .order_by(DoctorAvailability.day_of_week, DoctorAvailability.start_time)
        .all()
    )
    return {
        "availability": [
            {
                "id": str(r.id),
                "day_of_week": r.day_of_week,
                "start_time": r.start_time.strftime("%H:%M") if r.start_time else "09:00",
                "end_time": r.end_time.strftime("%H:%M") if r.end_time else "17:00",
                "slot_duration": r.slot_duration or 30,
            }
            for r in rules
        ]
    }


@router.post("/availability")
def add_my_availability(
    payload: AvailabilityCreate,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    if current_user.get("role") != "doctor":
        raise HTTPException(status_code=403, detail="Doctor privileges required")
    if payload.day_of_week < 0 or payload.day_of_week > 6:
        raise HTTPException(status_code=400, detail="day_of_week must be 0 (Mon) to 6 (Sun)")

    doc = _get_current_db_user(current_user, db)
    try:
        st = datetime.strptime(payload.start_time, "%H:%M").time()
        et = datetime.strptime(payload.end_time, "%H:%M").time()
    except ValueError:
        raise HTTPException(status_code=400, detail="Time format must be HH:MM")

    if st >= et:
        raise HTTPException(status_code=400, detail="End time must be after start time")

    rule = DoctorAvailability(
        doctor_id=doc.user_id,
        day_of_week=payload.day_of_week,
        start_time=st,
        end_time=et,
        slot_duration=max(15, min(120, payload.slot_duration)),
    )
    db.add(rule)
    log_activity(db, "AVAILABILITY_ADDED", f"Doctor {doc.email} added shift on day {payload.day_of_week}", doc.user_id, doc.email)
    db.commit()
    db.refresh(rule)
    return {"message": "Availability added", "id": str(rule.id)}


@router.delete("/availability/{avail_id}")
def delete_my_availability(
    avail_id: str,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    if current_user.get("role") != "doctor":
        raise HTTPException(status_code=403, detail="Doctor privileges required")
    doc = _get_current_db_user(current_user, db)
    rule = (
        db.query(DoctorAvailability)
        .filter(DoctorAvailability.id == uuid.UUID(avail_id), DoctorAvailability.doctor_id == doc.user_id)
        .first()
    )
    if not rule:
        raise HTTPException(status_code=404, detail="Availability rule not found")
    db.delete(rule)
    db.commit()
    return {"message": "Availability removed"}


# ── Appointments CRUD & Lifecycle ────────────────────────────────────────────

@router.get("/")
def get_my_appointments(
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_current_db_user(current_user, db)
    query = db.query(Appointment)
    if user.role == "patient":
        query = query.filter(Appointment.patient_id == user.user_id)
    elif user.role == "doctor":
        query = query.filter(Appointment.doctor_id == user.user_id)

    appts = query.order_by(Appointment.start_time.desc()).all()
    results = []
    for a in appts:
        doc = db.query(User).filter(User.user_id == a.doctor_id).first()
        pat = db.query(User).filter(User.user_id == a.patient_id).first()
        rx = db.query(Prescription).filter(Prescription.appt_id == a.appt_id).first()

        r_score, r_level = get_prediction(
            db,
            a.patient_id,
            a.start_time,
            a.created_at,
            doc.specialty if doc else "General",
            pat.demographics if pat else None,
        )

        results.append(
            {
                "id": str(a.appt_id),
                "doctorId": str(a.doctor_id),
                "doctorName": doc.name if doc else "Unknown",
                "doctorSpecialty": doc.specialty if doc else "General Practice",
                "patientId": str(a.patient_id),
                "patientName": pat.name if pat else "Unknown",
                "date": a.start_time.strftime("%Y-%m-%d"),
                "time": a.start_time.strftime("%I:%M %p"),
                "type": "Consultation",
                "status": a.status or "Booked",
                "consultationNotes": a.consultation_notes or "",
                "hasPrescription": bool(rx),
                "riskScore": round(r_score, 2) if r_score is not None else None,
                "riskLevel": r_level,
            }
        )
    return {"appointments": results}


@router.post("/book")
def book_appointment(
    appt: AppointmentCreate,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_current_db_user(current_user, db)
    if user.role not in ("patient", "admin"):
        raise HTTPException(status_code=403, detail="Only patients can book appointments")

    start_time = _strip_tz(appt.start_time)
    end_time = _strip_tz(appt.end_time)
    doctor_uuid = uuid.UUID(appt.doctor_id)
    doc = db.query(User).filter(User.user_id == doctor_uuid, User.role == "doctor", User.is_approved == True).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Approved doctor not found")

    _check_slot_conflicts(db, doctor_uuid, user.user_id, start_time, end_time)

    risk_score, risk_tier = get_prediction(
        db,
        user.user_id,
        start_time,
        specialty=doc.specialty or "General",
        demographics=user.demographics,
    )

    new_appt = Appointment(
        patient_id=user.user_id,
        doctor_id=doctor_uuid,
        start_time=start_time,
        end_time=end_time,
        status="Booked",
        consultation_notes=appt.notes or None,
    )
    db.add(new_appt)
    db.flush()

    inv = create_invoice_for_appointment(db, user.user_id, new_appt, doc)

    if risk_score is not None:
        db.add(
            PredictionLog(
                appt_id=new_appt.appt_id,
                risk_score=round(risk_score, 4),
                risk_tier=risk_tier,
                feature_snapshot={"doctor_specialty": doc.specialty or "General"},
            )
        )
    create_notification(
        db,
        user.user_id,
        "APPOINTMENT",
        f"Appointment booked with {doc.name} on {start_time.strftime('%Y-%m-%d at %I:%M %p')}.",
        new_appt.appt_id,
    )
    create_notification(
        db,
        doc.user_id,
        "APPOINTMENT",
        f"New appointment booked by {user.name} on {start_time.strftime('%Y-%m-%d at %I:%M %p')}.",
        new_appt.appt_id,
    )
    if risk_tier == "high":
        create_notification(
            db,
            user.user_id,
            "HIGH_RISK_CONFIRMATION",
            f"Confirmation reminder: Your appointment with {doc.name} on {start_time.strftime('%Y-%m-%d at %I:%M %p')} is scheduled. If your plans change, you can easily reschedule anytime.",
            new_appt.appt_id,
        )
    log_activity(
        db,
        "APPOINTMENT_BOOKED",
        f"{user.email} booked with {doc.name} ({start_time.strftime('%Y-%m-%d %H:%M')})",
        user.user_id,
        user.email,
    )
    db.commit()
    db.refresh(new_appt)
    return {
        "message": "Appointment booked successfully",
        "appt_id": str(new_appt.appt_id),
        "risk_score": risk_score,
        "risk_tier": risk_tier,
    }


def _authorize_appt_access(appt: Appointment, user: User):
    if user.role == "admin":
        return
    if user.role == "patient" and appt.patient_id == user.user_id:
        return
    if user.role == "doctor" and appt.doctor_id == user.user_id:
        return
    raise HTTPException(status_code=403, detail="Not authorized to access this appointment")


@router.patch("/{appt_id}/cancel")
def cancel_appointment(
    appt_id: str,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_current_db_user(current_user, db)
    appt = db.query(Appointment).filter(Appointment.appt_id == uuid.UUID(appt_id)).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    _authorize_appt_access(appt, user)

    if appt.status == "Cancelled":
        raise HTTPException(status_code=400, detail="Appointment is already cancelled")

    appt.status = "Cancelled"
    doc = db.query(User).filter(User.user_id == appt.doctor_id).first()
    doc_name = doc.name if doc else "your doctor"
    slot_date = appt.start_time.strftime("%Y-%m-%d")
    slot_time = appt.start_time.strftime("%I:%M %p")

    create_notification(
        db,
        appt.patient_id,
        "APPOINTMENT",
        f"Appointment with {doc_name} on {slot_date} at {slot_time} was cancelled.",
        appt.appt_id,
    )
    create_notification(
        db,
        appt.doctor_id,
        "APPOINTMENT",
        f"Appointment on {slot_date} at {slot_time} was cancelled.",
        appt.appt_id,
    )

    # Notify waiting-list patients for this doctor and date
    waiting = (
        db.query(WaitlistEntry)
        .filter(
            WaitlistEntry.doctor_id == appt.doctor_id,
            WaitlistEntry.preferred_date == slot_date,
            WaitlistEntry.status == "Waiting",
        )
        .all()
    )
    for w in waiting:
        create_notification(
            db,
            w.patient_id,
            "WAITLIST_SLOT_OPEN",
            f"A slot with {doc_name} on {slot_date} at {slot_time} just opened up! Book now in Book Appointment.",
        )
        w.status = "Notified"

    log_activity(db, "APPOINTMENT_CANCELLED", f"Appointment {appt_id} cancelled by {user.email}", user.user_id, user.email)
    db.commit()
    return {"message": "Appointment cancelled", "waitlist_notified": len(waiting)}


@router.patch("/{appt_id}/reschedule")
def reschedule_appointment(
    appt_id: str,
    payload: AppointmentReschedule,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_current_db_user(current_user, db)
    appt = db.query(Appointment).filter(Appointment.appt_id == uuid.UUID(appt_id)).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    if user.role == "patient" and appt.patient_id != user.user_id:
        raise HTTPException(status_code=403, detail="Not authorized")
    if user.role == "doctor":
        raise HTTPException(status_code=403, detail="Patients or admins reschedule appointments")

    new_start = _strip_tz(payload.start_time)
    new_end = _strip_tz(payload.end_time)
    _check_slot_conflicts(
        db,
        appt.doctor_id,
        appt.patient_id,
        new_start,
        new_end,
        exclude_appt_id=appt.appt_id,
    )

    appt.start_time = new_start
    appt.end_time = new_end
    appt.status = "Booked"

    doc = db.query(User).filter(User.user_id == appt.doctor_id).first()
    pat = db.query(User).filter(User.user_id == appt.patient_id).first()
    risk_score, risk_tier = get_prediction(
        db,
        appt.patient_id,
        new_start,
        specialty=doc.specialty if doc else "General",
        demographics=pat.demographics if pat else None,
    )
    create_notification(
        db,
        appt.patient_id,
        "APPOINTMENT",
        f"Appointment rescheduled to {new_start.strftime('%Y-%m-%d at %I:%M %p')}.",
        appt.appt_id,
    )
    log_activity(db, "APPOINTMENT_RESCHEDULED", f"Appointment {appt_id} rescheduled by {user.email}", user.user_id, user.email)
    db.commit()
    return {"message": "Appointment rescheduled", "risk_score": risk_score, "risk_tier": risk_tier}


@router.patch("/{appt_id}/confirm")
def confirm_appointment(
    appt_id: str,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_current_db_user(current_user, db)
    if user.role not in ("doctor", "admin"):
        raise HTTPException(status_code=403, detail="Doctor or admin privileges required")
    appt = db.query(Appointment).filter(Appointment.appt_id == uuid.UUID(appt_id)).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    _authorize_appt_access(appt, user)

    appt.status = "Confirmed"
    create_notification(
        db,
        appt.patient_id,
        "APPOINTMENT",
        f"Your appointment on {appt.start_time.strftime('%Y-%m-%d at %I:%M %p')} was confirmed by the doctor.",
        appt.appt_id,
    )
    log_activity(db, "APPOINTMENT_CONFIRMED", f"Appointment {appt_id} confirmed by {user.email}", user.user_id, user.email)
    db.commit()
    return {"message": "Appointment confirmed"}


@router.patch("/{appt_id}/complete")
def complete_appointment(
    appt_id: str,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_current_db_user(current_user, db)
    if user.role not in ("doctor", "admin"):
        raise HTTPException(status_code=403, detail="Doctor or admin privileges required")
    appt = db.query(Appointment).filter(Appointment.appt_id == uuid.UUID(appt_id)).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    _authorize_appt_access(appt, user)

    appt.status = "Completed"
    log_activity(db, "APPOINTMENT_COMPLETED", f"Appointment {appt_id} marked Completed by {user.email}", user.user_id, user.email)
    db.commit()
    return {"message": "Appointment marked as completed"}


@router.patch("/{appt_id}/notes")
def update_consultation_notes(
    appt_id: str,
    payload: ConsultationNotesUpdate,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_current_db_user(current_user, db)
    if user.role != "doctor":
        raise HTTPException(status_code=403, detail="Only doctors can add consultation notes")
    appt = db.query(Appointment).filter(Appointment.appt_id == uuid.UUID(appt_id)).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    if appt.doctor_id != user.user_id:
        raise HTTPException(status_code=403, detail="Not authorized for this patient's appointment")

    appt.consultation_notes = payload.notes.strip()
    log_activity(db, "CONSULTATION_NOTES_SAVED", f"Notes saved for appointment {appt_id}", user.user_id, user.email)
    db.commit()
    return {"message": "Consultation notes saved"}


@router.get("/model-insights")
def get_model_insights(
    current_user: dict = Depends(get_current_user_token),
):
    """Return offline validation metrics and Random Forest global feature importance."""
    metrics_path = os.path.join(base_dir, "ml_pipeline", "model_metrics.json")
    if not os.path.exists(metrics_path):
        raise HTTPException(status_code=404, detail="Model metrics not generated yet")
    with open(metrics_path, "r", encoding="utf-8") as f:
        return json.load(f)


@router.post("/{appt_id}/remind")
def send_supportive_reminder(
    appt_id: str,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    """Send a supportive reminder and rescheduling option to the patient (never restricts care)."""
    user = _get_current_db_user(current_user, db)
    if user.role not in ("doctor", "admin"):
        raise HTTPException(status_code=403, detail="Doctor or admin privileges required")

    appt = db.query(Appointment).filter(Appointment.appt_id == uuid.UUID(appt_id)).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    _authorize_appt_access(appt, user)

    doc = db.query(User).filter(User.user_id == appt.doctor_id).first()
    create_notification(
        db,
        appt.patient_id,
        "REMINDER",
        f"Friendly reminder: Your appointment with {doc.name if doc else 'your doctor'} is on {appt.start_time.strftime('%Y-%m-%d at %I:%M %p')}. Need a different time? You can reschedule anytime from My Appointments.",
        appt.appt_id,
    )
    log_activity(
        db,
        "SUPPORTIVE_REMINDER_SENT",
        f"Supportive reminder & reschedule option sent for appointment {appt_id}",
        user.user_id,
        user.email,
    )
    db.commit()
    return {"message": "Supportive reminder sent to patient"}


# ── Waiting List & Automated Reminders ───────────────────────────────────────

@router.post("/waitlist")
def join_waitlist(
    payload: WaitlistCreate,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_current_db_user(current_user, db)
    if user.role != "patient":
        raise HTTPException(status_code=403, detail="Only patients can join the waiting list")

    try:
        doc_uuid = uuid.UUID(payload.doctor_id)
        datetime.strptime(payload.preferred_date, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid doctor ID or date (YYYY-MM-DD)")

    doc = db.query(User).filter(User.user_id == doc_uuid, User.role == "doctor", User.is_approved == True).first()
    if not doc:
        raise HTTPException(status_code=404, detail="Approved doctor not found")

    existing = (
        db.query(WaitlistEntry)
        .filter(
            WaitlistEntry.patient_id == user.user_id,
            WaitlistEntry.doctor_id == doc_uuid,
            WaitlistEntry.preferred_date == payload.preferred_date,
            WaitlistEntry.status == "Waiting",
        )
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="You are already on the waiting list for this date")

    entry = WaitlistEntry(
        patient_id=user.user_id,
        doctor_id=doc_uuid,
        preferred_date=payload.preferred_date,
        notes=(payload.notes or "").strip(),
        status="Waiting",
    )
    db.add(entry)
    log_activity(db, "WAITLIST_JOINED", f"{user.email} joined waitlist for {doc.name} on {payload.preferred_date}", user.user_id, user.email)
    db.commit()
    db.refresh(entry)
    return {"message": f"Added to waiting list for {doc.name} on {payload.preferred_date}", "id": str(entry.id)}


@router.get("/waitlist/my")
def get_my_waitlist(
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_current_db_user(current_user, db)
    query = db.query(WaitlistEntry)
    if user.role == "patient":
        query = query.filter(WaitlistEntry.patient_id == user.user_id)
    elif user.role == "doctor":
        query = query.filter(WaitlistEntry.doctor_id == user.user_id)

    entries = query.order_by(WaitlistEntry.created_at.desc()).all()
    out = []
    for e in entries:
        doc = db.query(User).filter(User.user_id == e.doctor_id).first()
        pat = db.query(User).filter(User.user_id == e.patient_id).first()
        out.append(
            {
                "id": str(e.id),
                "doctor_id": str(e.doctor_id),
                "doctor_name": doc.name if doc else "Doctor",
                "patient_name": pat.name if pat else "Patient",
                "preferred_date": e.preferred_date,
                "notes": e.notes or "",
                "status": e.status,
                "created_at": e.created_at.strftime("%Y-%m-%d %H:%M") if e.created_at else "",
            }
        )
    return {"waitlist": out}


@router.delete("/waitlist/{entry_id}")
def leave_waitlist(
    entry_id: str,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_current_db_user(current_user, db)
    entry = db.query(WaitlistEntry).filter(WaitlistEntry.id == uuid.UUID(entry_id)).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Waitlist entry not found")
    if user.role == "patient" and entry.patient_id != user.user_id:
        raise HTTPException(status_code=403, detail="Not authorized")
    db.delete(entry)
    db.commit()
    return {"message": "Removed from waiting list"}


@router.post("/reminders/run")
def trigger_automated_reminders(
    current_user: dict = Depends(get_current_user_token),
):
    """Trigger the APScheduler reminder check on demand for verification/demo."""
    if current_user.get("role") not in ("admin", "doctor"):
        raise HTTPException(status_code=403, detail="Admin or doctor privileges required")
    send_upcoming_appointment_reminders()
    return {"message": "Automated reminder check executed"}


# ── Prescriptions ────────────────────────────────────────────────────────────

@router.post("/{appt_id}/prescription")
def issue_prescription(
    appt_id: str,
    payload: PrescriptionCreate,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_current_db_user(current_user, db)
    if user.role != "doctor":
        raise HTTPException(status_code=403, detail="Only doctors can issue prescriptions")
    appt = db.query(Appointment).filter(Appointment.appt_id == uuid.UUID(appt_id)).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    if appt.doctor_id != user.user_id:
        raise HTTPException(status_code=403, detail="Not authorized for this patient's appointment")

    rx = db.query(Prescription).filter(Prescription.appt_id == appt.appt_id).first()
    if rx:
        rx.diagnosis = payload.diagnosis.strip()
        rx.medications = payload.medications.strip()
        rx.instructions = (payload.instructions or "").strip()
    else:
        rx = Prescription(
            appt_id=appt.appt_id,
            doctor_id=user.user_id,
            patient_id=appt.patient_id,
            diagnosis=payload.diagnosis.strip(),
            medications=payload.medications.strip(),
            instructions=(payload.instructions or "").strip(),
        )
        db.add(rx)

    create_notification(
        db,
        appt.patient_id,
        "PRESCRIPTION",
        f"Dr. {user.name} issued a prescription for your visit on {appt.start_time.strftime('%Y-%m-%d')}.",
        appt.appt_id,
    )
    log_activity(db, "PRESCRIPTION_ISSUED", f"Prescription issued by {user.email} for appt {appt_id}", user.user_id, user.email)
    db.commit()
    db.refresh(rx)
    return {"message": "Prescription issued successfully", "prescription_id": str(rx.id)}


@router.get("/{appt_id}/prescription")
def get_appointment_prescription(
    appt_id: str,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_current_db_user(current_user, db)
    appt = db.query(Appointment).filter(Appointment.appt_id == uuid.UUID(appt_id)).first()
    if not appt:
        raise HTTPException(status_code=404, detail="Appointment not found")
    _authorize_appt_access(appt, user)

    rx = db.query(Prescription).filter(Prescription.appt_id == appt.appt_id).first()
    if not rx:
        raise HTTPException(status_code=404, detail="No prescription issued for this appointment")

    doc = db.query(User).filter(User.user_id == rx.doctor_id).first()
    pat = db.query(User).filter(User.user_id == rx.patient_id).first()
    return {
        "id": str(rx.id),
        "appt_id": str(rx.appt_id),
        "doctor_name": doc.name if doc else "Doctor",
        "doctor_specialty": doc.specialty if doc else "",
        "patient_name": pat.name if pat else "Patient",
        "diagnosis": rx.diagnosis,
        "medications": rx.medications,
        "instructions": rx.instructions or "",
        "consultation_notes": appt.consultation_notes or "",
        "created_at": rx.created_at.strftime("%Y-%m-%d %H:%M") if rx.created_at else "",
    }


@router.get("/prescriptions/my")
def list_my_prescriptions(
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = _get_current_db_user(current_user, db)
    query = db.query(Prescription)
    if user.role == "patient":
        query = query.filter(Prescription.patient_id == user.user_id)
    elif user.role == "doctor":
        query = query.filter(Prescription.doctor_id == user.user_id)

    items = query.order_by(Prescription.created_at.desc()).all()
    out = []
    for rx in items:
        doc = db.query(User).filter(User.user_id == rx.doctor_id).first()
        pat = db.query(User).filter(User.user_id == rx.patient_id).first()
        out.append(
            {
                "id": str(rx.id),
                "appt_id": str(rx.appt_id),
                "doctor_name": doc.name if doc else "Doctor",
                "doctor_specialty": doc.specialty if doc else "",
                "patient_name": pat.name if pat else "Patient",
                "diagnosis": rx.diagnosis,
                "medications": rx.medications,
                "instructions": rx.instructions or "",
                "created_at": rx.created_at.strftime("%Y-%m-%d %H:%M") if rx.created_at else "",
            }
        )
    return {"prescriptions": out}
