from datetime import datetime, timedelta
from apscheduler.schedulers.background import BackgroundScheduler
from database import SessionLocal
from models import Appointment, Notification, PredictionLog, User
from core.audit import create_notification, log_activity

scheduler = BackgroundScheduler()


def send_upcoming_appointment_reminders():
    """Periodic job: send upcoming reminders and extra confirmation reminders for high-risk bookings."""
    db = SessionLocal()
    try:
        now = datetime.utcnow()
        window_end = now + timedelta(hours=24)

        upcoming = (
            db.query(Appointment)
            .filter(
                Appointment.start_time >= now,
                Appointment.start_time <= window_end,
                Appointment.status.in_(["Booked", "Confirmed"]),
            )
            .all()
        )

        sent_count = 0
        for appt in upcoming:
            doc = db.query(User).filter(User.user_id == appt.doctor_id).first()
            doc_name = doc.name if doc else "your doctor"
            when_str = appt.start_time.strftime("%Y-%m-%d at %I:%M %p")

            # 1. Standard upcoming reminder (once per appointment)
            existing_rem = (
                db.query(Notification)
                .filter(
                    Notification.appt_id == appt.appt_id,
                    Notification.user_id == appt.patient_id,
                    Notification.type == "AUTO_REMINDER",
                )
                .first()
            )
            if not existing_rem:
                create_notification(
                    db,
                    appt.patient_id,
                    "AUTO_REMINDER",
                    f"Upcoming appointment reminder: You are scheduled with {doc_name} on {when_str}.",
                    appt.appt_id,
                )
                sent_count += 1

            # 2. Additional supportive confirmation reminder for high predicted no-show risk
            pred = (
                db.query(PredictionLog)
                .filter(PredictionLog.appt_id == appt.appt_id)
                .order_by(PredictionLog.timestamp.desc())
                .first()
            )
            if pred and (pred.risk_tier or "").lower() == "high":
                existing_hi = (
                    db.query(Notification)
                    .filter(
                        Notification.appt_id == appt.appt_id,
                        Notification.user_id == appt.patient_id,
                        Notification.type == "HIGH_RISK_CONFIRMATION",
                    )
                    .first()
                )
                if not existing_hi:
                    create_notification(
                        db,
                        appt.patient_id,
                        "HIGH_RISK_CONFIRMATION",
                        f"Please confirm or reschedule: Your visit with {doc_name} on {when_str} is coming up. Rescheduling is always available if your plans changed.",
                        appt.appt_id,
                    )
                    sent_count += 1

        if sent_count > 0:
            log_activity(
                db,
                "APSCHEDULER_REMINDERS",
                f"Automated scheduler dispatched {sent_count} reminder notification(s).",
            )
            db.commit()
    except Exception as e:
        print(f"Scheduler job error: {e}")
    finally:
        db.close()


def start_scheduler():
    if not scheduler.running:
        scheduler.add_job(
            send_upcoming_appointment_reminders,
            trigger="interval",
            minutes=15,
            id="upcoming_reminders_job",
            replace_existing=True,
        )
        scheduler.start()


def stop_scheduler():
    if scheduler.running:
        scheduler.shutdown(wait=False)
