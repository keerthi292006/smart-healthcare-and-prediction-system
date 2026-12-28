from datetime import datetime, time, timedelta
from database import engine, Base, SessionLocal
from core.audit import ensure_sqlite_columns
from core.security import get_password_hash
from models import (
    ActivityLog,
    Appointment,
    DoctorAvailability,
    InsuranceClaim,
    Invoice,
    Notification,
    PredictionLog,
    Prescription,
    User,
)


def seed_db():
    print("Creating tables...")
    Base.metadata.create_all(bind=engine)
    ensure_sqlite_columns(engine)

    db = SessionLocal()
    try:
        users_data = [
            {
                "name": "Priya Sharma",
                "email": "patient@medismart.com",
                "role": "patient",
                "pwd": "demo1234",
                "phone": "+91-9876543210",
                "is_approved": True,
                "demographics": {"age": 32, "gender": "Female", "insurance_type": "Private"},
            },
            {
                "name": "Admin User",
                "email": "admin@medismart.com",
                "role": "admin",
                "pwd": "demo1234",
                "phone": "+91-9000000001",
                "is_approved": True,
            },
            {
                "name": "Dr. Arjun Mehta",
                "email": "doctor@medismart.com",
                "role": "doctor",
                "pwd": "demo1234",
                "phone": "+91-9811112222",
                "is_approved": True,
                "specialty": "Cardiology",
                "bio": "Senior cardiologist specializing in preventive heart care and hypertension management.",
                "experience_years": 12,
            },
            {
                "name": "Dr. Sneha Patel",
                "email": "sneha@medismart.com",
                "role": "doctor",
                "pwd": "demo1234",
                "phone": "+91-9811113333",
                "is_approved": True,
                "specialty": "Dermatology",
                "bio": "Clinical dermatologist focused on skin health, allergy screening, and tele-consults.",
                "experience_years": 8,
            },
            {
                "name": "Dr. Kabir Rao",
                "email": "pending@medismart.com",
                "role": "doctor",
                "pwd": "demo1234",
                "phone": "+91-9811114444",
                "is_approved": False,
                "specialty": "Orthopedics",
                "bio": "Orthopedic surgeon awaiting administrator verification.",
                "experience_years": 6,
            },
        ]

        user_map = {}
        for u in users_data:
            existing = db.query(User).filter(User.email == u["email"]).first()
            if not existing:
                existing = User(
                    name=u["name"],
                    email=u["email"],
                    role=u["role"],
                    password_hash=get_password_hash(u["pwd"]),
                    phone=u.get("phone"),
                    is_approved=u.get("is_approved", True),
                    specialty=u.get("specialty"),
                    bio=u.get("bio"),
                    experience_years=u.get("experience_years"),
                    demographics=u.get("demographics"),
                )
                db.add(existing)
                db.flush()
            else:
                # Ensure demo doctors have specialty/bio populated
                if u.get("specialty") and not existing.specialty:
                    existing.specialty = u["specialty"]
                    existing.bio = u.get("bio")
                    existing.experience_years = u.get("experience_years")
            user_map[u["email"]] = existing

        patient = user_map["patient@medismart.com"]
        doc1 = user_map["doctor@medismart.com"]
        doc2 = user_map["sneha@medismart.com"]

        # Seed doctor availability if empty
        if db.query(DoctorAvailability).count() == 0:
            for dow in range(0, 5):  # Mon - Fri
                db.add(
                    DoctorAvailability(
                        doctor_id=doc1.user_id,
                        day_of_week=dow,
                        start_time=time(9, 0),
                        end_time=time(13, 0),
                        slot_duration=30,
                    )
                )
                db.add(
                    DoctorAvailability(
                        doctor_id=doc2.user_id,
                        day_of_week=dow,
                        start_time=time(14, 0),
                        end_time=time(17, 30),
                        slot_duration=30,
                    )
                )

        # Seed synthetic appointments, prescriptions, invoices, claims, notifications, activity if patient has none
        if db.query(Appointment).filter(Appointment.patient_id == patient.user_id).count() == 0:
            now = datetime.utcnow().replace(minute=0, second=0, microsecond=0)

            completed_start = now - timedelta(days=5)
            appt_done = Appointment(
                patient_id=patient.user_id,
                doctor_id=doc1.user_id,
                status="Completed",
                consultation_notes="Routine cardiac checkup. Blood pressure normal (118/78 mmHg).",
                start_time=completed_start,
                end_time=completed_start + timedelta(minutes=30),
            )
            db.add(appt_done)
            db.flush()

            db.add(
                PredictionLog(
                    appt_id=appt_done.appt_id,
                    risk_score=0.14,
                    risk_tier="low",
                    feature_snapshot={"doctor_specialty": doc1.specialty},
                )
            )
            db.add(
                Prescription(
                    appt_id=appt_done.appt_id,
                    doctor_id=doc1.user_id,
                    patient_id=patient.user_id,
                    diagnosis="Preventive Cardiac Wellness",
                    medications="Vitamin D3 1000 IU once daily\nOmega-3 Fish Oil 1000 mg with dinner",
                    instructions="Continue brisk walking 30 mins daily and follow up in 3 months.",
                )
            )

            upcoming_start = (now + timedelta(days=2)).replace(hour=10)
            appt_booked = Appointment(
                patient_id=patient.user_id,
                doctor_id=doc2.user_id,
                status="Confirmed",
                consultation_notes="Skin allergy follow-up.",
                start_time=upcoming_start,
                end_time=upcoming_start + timedelta(minutes=30),
            )
            db.add(appt_booked)
            db.flush()

            db.add(
                PredictionLog(
                    appt_id=appt_booked.appt_id,
                    risk_score=0.22,
                    risk_tier="low",
                    feature_snapshot={"doctor_specialty": doc2.specialty},
                )
            )

            if db.query(Invoice).filter(Invoice.patient_id == patient.user_id).count() == 0:
                inv = Invoice(
                    patient_id=patient.user_id,
                    appt_id=appt_done.appt_id,
                    doctor_name=doc1.name,
                    description="Cardiology Consultation Fee",
                    amount=1200.0,
                    status="Unpaid",
                )
                db.add(inv)
                db.flush()

                db.add(
                    InsuranceClaim(
                        patient_id=patient.user_id,
                        invoice_id=inv.id,
                        provider_name="Star Health Insurance",
                        policy_number="SH-2026-8841",
                        claim_amount=1200.0,
                        status="Submitted",
                        notes="Outpatient specialist consultation claim",
                    )
                )

            db.add(
                Notification(
                    appt_id=appt_booked.appt_id,
                    user_id=patient.user_id,
                    type="APPOINTMENT",
                    message=f"Your appointment with {doc2.name} on {upcoming_start.strftime('%Y-%m-%d at %I:%M %p')} is Confirmed.",
                    status="Unread",
                )
            )
            db.add(
                ActivityLog(
                    user_id=patient.user_id,
                    actor_email=patient.email,
                    action="DEMO_SEEDED",
                    details="Synthetic demonstration records initialized for MediSmart.",
                )
            )

        db.commit()
        print("Synthetic database seeding completed successfully.")
    finally:
        db.close()


if __name__ == "__main__":
    seed_db()
