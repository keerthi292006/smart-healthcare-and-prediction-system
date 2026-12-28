from datetime import datetime
from sqlalchemy import text
from sqlalchemy.orm import Session
from models import ActivityLog, Notification


def ensure_sqlite_columns(engine):
    """Add any newly introduced columns to existing SQLite tables safely."""
    with engine.begin() as conn:
        appt_cols = {
            row[1] for row in conn.execute(text("PRAGMA table_info(appointments)")).fetchall()
        }
        if "consultation_notes" not in appt_cols:
            conn.execute(
                text("ALTER TABLE appointments ADD COLUMN consultation_notes VARCHAR(1000)")
            )

        notif_cols = {
            row[1] for row in conn.execute(text("PRAGMA table_info(notifications)")).fetchall()
        }
        if "message" not in notif_cols:
            conn.execute(
                text("ALTER TABLE notifications ADD COLUMN message VARCHAR(500)")
            )

        life_cols = {
            row[1] for row in conn.execute(text("PRAGMA table_info(lifestyle_logs)")).fetchall()
        }
        if "journal_note" not in life_cols:
            conn.execute(
                text("ALTER TABLE lifestyle_logs ADD COLUMN journal_note VARCHAR(1000)")
            )

        inv_cols = {
            row[1] for row in conn.execute(text("PRAGMA table_info(invoices)")).fetchall()
        }
        if "invoice_number" not in inv_cols:
            conn.execute(
                text("ALTER TABLE invoices ADD COLUMN invoice_number VARCHAR(50)")
            )
        if "payment_method" not in inv_cols:
            conn.execute(
                text("ALTER TABLE invoices ADD COLUMN payment_method VARCHAR(30)")
            )


def log_activity(
    db: Session,
    action: str,
    details: str,
    user_id=None,
    actor_email: str | None = None,
):
    entry = ActivityLog(
        user_id=user_id,
        actor_email=actor_email,
        action=action,
        details=details,
        created_at=datetime.utcnow(),
    )
    db.add(entry)


def create_notification(
    db: Session,
    user_id,
    n_type: str,
    message: str,
    appt_id=None,
):
    notif = Notification(
        user_id=user_id,
        appt_id=appt_id,
        type=n_type,
        message=message,
        status="Unread",
        sent_at=datetime.utcnow(),
    )
    db.add(notif)
