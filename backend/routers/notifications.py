from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from database import get_db
from models import Notification, User
from core.security import get_current_user_token
from core.audit import create_notification
from pydantic import BaseModel, UUID4
import uuid

router = APIRouter(tags=["notifications"])


class NotificationRequest(BaseModel):
    user_id: UUID4
    type: str = "EMAIL"  # EMAIL | SMS | SYSTEM
    message: str


@router.get("/")
def list_my_notifications(
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.email == current_user["email"]).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    items = (
        db.query(Notification)
        .filter(Notification.user_id == user.user_id)
        .order_by(Notification.sent_at.desc())
        .limit(30)
        .all()
    )
    return {
        "notifications": [
            {
                "id": str(n.id),
                "appt_id": str(n.appt_id) if n.appt_id else None,
                "type": n.type or "SYSTEM",
                "message": n.message or "Appointment notification",
                "status": n.status or "Unread",
                "sent_at": n.sent_at.strftime("%Y-%m-%d %H:%M") if n.sent_at else "",
            }
            for n in items
        ]
    }


@router.patch("/{notif_id}/read")
def mark_notification_read(
    notif_id: str,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.email == current_user["email"]).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    notif = (
        db.query(Notification)
        .filter(Notification.id == uuid.UUID(notif_id), Notification.user_id == user.user_id)
        .first()
    )
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")

    notif.status = "Read"
    db.commit()
    return {"message": "Notification marked as read"}


@router.post("/send")
def trigger_notification(
    req: NotificationRequest,
    current_user: dict = Depends(get_current_user_token),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.email == current_user["email"]).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    target_id = req.user_id if current_user["role"] == "admin" else user.user_id
    create_notification(db, target_id, req.type, req.message)
    db.commit()
    return {"message": "Notification saved", "job_id": str(uuid.uuid4())}


@router.get("/{job_id}/status")
def get_status(job_id: str):
    return {"job_id": job_id, "status": "sent"}
