from datetime import datetime, timedelta
from typing import List, Optional
import uuid
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from core.security import get_current_user_token
from database import get_db
from models import LifestyleLog, User

router = APIRouter(tags=["lifestyle"])


class LifestyleInput(BaseModel):
    steps: int = Field(..., ge=0, le=100000, description="Daily step count")
    sleep_hours: float = Field(..., ge=0, le=24, description="Hours of sleep")
    heart_rate: int = Field(..., ge=30, le=220, description="Resting heart rate (bpm)")
    journal_note: Optional[str] = Field("", max_length=1000)


GENERAL_WELLNESS_INFO = [
    "Movement: Many general wellness guides suggest aiming for regular daily movement such as walking.",
    "Sleep: Typical adult sleep guidelines recommend around 7 to 9 hours of rest per night.",
    "Hydration & Routine: Consistent sleep times, balanced meals, and regular hydration support daily energy.",
    "Note: This tracker is for personal wellness journaling only and does not provide medical diagnoses or clinical risk scores.",
]


def _build_wellness_notes(steps: int, sleep_hours: float, heart_rate: int) -> tuple[float, dict, List[str]]:
    """Simple, non-diagnostic Python summary ratios for personal tracking."""
    steps_pct = round(min(100.0, (steps / 10000) * 100), 1)
    sleep_pct = round(min(100.0, (sleep_hours / 8.0) * 100), 1)
    hr_pct = 100.0 if 60 <= heart_rate <= 90 else 80.0
    wellness_index = round(steps_pct * 0.4 + sleep_pct * 0.4 + hr_pct * 0.2, 1)

    notes: List[str] = []
    if steps < 5000:
        notes.append("Recorded fewer than 5,000 steps today — a short casual walk can add gentle movement.")
    elif steps >= 8000:
        notes.append("Consistent daily movement logged.")

    if sleep_hours < 7:
        notes.append("Logged under 7 hours of sleep — keeping a steady bedtime may help.")
    elif sleep_hours > 9:
        notes.append("Logged more than 9 hours of sleep.")
    else:
        notes.append("Sleep duration is within typical 7–9 hour adult wellness guidelines.")

    return wellness_index, {"steps_score": steps_pct, "sleep_score": sleep_pct, "hr_score": hr_pct}, notes


def _get_patient(current_user: dict, db: Session) -> User:
    user = db.query(User).filter(User.email == current_user["email"]).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


def _entry_to_dict(log: LifestyleLog) -> dict:
    return {
        "id": str(log.id),
        "logged_at": log.logged_at.strftime("%Y-%m-%d %H:%M") if log.logged_at else "",
        "date": log.logged_at.strftime("%Y-%m-%d") if log.logged_at else "",
        "steps": log.steps,
        "sleep_hours": log.sleep_hours,
        "heart_rate": log.heart_rate,
        "journal_note": log.journal_note or "",
        "health_score": log.health_score,
        "recommendations": log.recommendations or [],
    }


@router.post("/analyze")
def create_lifestyle_entry(
    payload: LifestyleInput,
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user_token),
):
    patient = _get_patient(current_user, db)
    wellness_idx, sub_scores, notes = _build_wellness_notes(
        payload.steps, payload.sleep_hours, payload.heart_rate
    )
    now = datetime.utcnow()

    log = LifestyleLog(
        id=uuid.uuid4(),
        patient_id=patient.user_id,
        steps=payload.steps,
        sleep_hours=payload.sleep_hours,
        heart_rate=payload.heart_rate,
        journal_note=(payload.journal_note or "").strip(),
        health_score=wellness_idx,
        sub_scores=sub_scores,
        flags=[],
        recommendations=notes,
        logged_at=now,
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return _entry_to_dict(log)


@router.get("/history")
def get_lifestyle_history(
    days: int = Query(30, ge=1, le=365),
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user_token),
):
    patient = _get_patient(current_user, db)
    cutoff = datetime.utcnow() - timedelta(days=days)

    logs = (
        db.query(LifestyleLog)
        .filter(
            LifestyleLog.patient_id == patient.user_id,
            LifestyleLog.logged_at >= cutoff,
        )
        .order_by(LifestyleLog.logged_at.desc())
        .all()
    )

    count = len(logs)
    summary = {
        "days": days,
        "entry_count": count,
        "total_steps": sum(l.steps for l in logs),
        "avg_steps": round(sum(l.steps for l in logs) / count, 1) if count else 0,
        "avg_sleep_hours": round(sum(l.sleep_hours for l in logs) / count, 1) if count else 0,
        "avg_heart_rate": round(sum(l.heart_rate for l in logs) / count, 1) if count else 0,
    }

    return {
        "summary": summary,
        "wellness_info": GENERAL_WELLNESS_INFO,
        "entries": [_entry_to_dict(l) for l in logs],
    }


@router.put("/{log_id}")
def update_lifestyle_entry(
    log_id: str,
    payload: LifestyleInput,
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user_token),
):
    patient = _get_patient(current_user, db)
    log = db.query(LifestyleLog).filter(LifestyleLog.id == uuid.UUID(log_id)).first()
    if not log:
        raise HTTPException(status_code=404, detail="Lifestyle entry not found")
    if log.patient_id != patient.user_id:
        raise HTTPException(status_code=403, detail="Not authorized to edit this entry")

    wellness_idx, sub_scores, notes = _build_wellness_notes(
        payload.steps, payload.sleep_hours, payload.heart_rate
    )
    log.steps = payload.steps
    log.sleep_hours = payload.sleep_hours
    log.heart_rate = payload.heart_rate
    log.journal_note = (payload.journal_note or "").strip()
    log.health_score = wellness_idx
    log.sub_scores = sub_scores
    log.recommendations = notes

    db.commit()
    db.refresh(log)
    return _entry_to_dict(log)


@router.delete("/{log_id}")
def delete_lifestyle_entry(
    log_id: str,
    db: Session = Depends(get_db),
    current_user: dict = Depends(get_current_user_token),
):
    patient = _get_patient(current_user, db)
    log = db.query(LifestyleLog).filter(LifestyleLog.id == uuid.UUID(log_id)).first()
    if not log:
        raise HTTPException(status_code=404, detail="Lifestyle entry not found")
    if log.patient_id != patient.user_id:
        raise HTTPException(status_code=403, detail="Not authorized to delete this entry")

    db.delete(log)
    db.commit()
    return {"message": "Lifestyle entry deleted"}
