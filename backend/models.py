import uuid
from datetime import datetime
from sqlalchemy import Column, String, Float, ForeignKey, DateTime, Integer, JSON, Time, Uuid, Boolean
from sqlalchemy.orm import relationship
from database import Base

class User(Base):
    __tablename__ = "users"
    user_id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    role = Column(String(50), nullable=False)
    name = Column(String(255), nullable=False)
    email = Column(String(255), unique=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    phone = Column(String(20))
    is_approved = Column(Boolean, default=True)
    specialty = Column(String(100), nullable=True)
    bio = Column(String(500), nullable=True)
    experience_years = Column(Integer, nullable=True)
    demographics = Column(JSON)
    created_at = Column(DateTime, default=datetime.utcnow)

class DoctorAvailability(Base):
    __tablename__ = "doctor_availability"
    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    doctor_id = Column(Uuid(as_uuid=True), ForeignKey("users.user_id"))
    day_of_week = Column(Integer)
    start_time = Column(Time)
    end_time = Column(Time)
    slot_duration = Column(Integer)

class Appointment(Base):
    __tablename__ = "appointments"
    appt_id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    patient_id = Column(Uuid(as_uuid=True), ForeignKey("users.user_id"))
    doctor_id = Column(Uuid(as_uuid=True), ForeignKey("users.user_id"))
    status = Column(String(50), default="Booked")
    consultation_notes = Column(String(1000), nullable=True)
    start_time = Column(DateTime, index=True)
    end_time = Column(DateTime, index=True)
    created_at = Column(DateTime, default=datetime.utcnow)

class PredictionLog(Base):
    __tablename__ = "prediction_log"
    prediction_id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    appt_id = Column(Uuid(as_uuid=True), ForeignKey("appointments.appt_id"))
    risk_score = Column(Float, nullable=False)
    risk_tier = Column(String(20), nullable=False)
    shap_values = Column(JSON)
    feature_snapshot = Column(JSON)
    timestamp = Column(DateTime, default=datetime.utcnow)

class Notification(Base):
    __tablename__ = "notifications"
    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    appt_id = Column(Uuid(as_uuid=True), ForeignKey("appointments.appt_id"), nullable=True)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.user_id"))
    type = Column(String(50))
    message = Column(String(500), nullable=True)
    status = Column(String(50), default="Unread")
    sent_at = Column(DateTime, default=datetime.utcnow)

class Invoice(Base):
    __tablename__ = "invoices"
    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    invoice_number = Column(String(50), unique=True, nullable=True)
    patient_id = Column(Uuid(as_uuid=True), ForeignKey("users.user_id"))
    appt_id = Column(Uuid(as_uuid=True), ForeignKey("appointments.appt_id"), nullable=True)
    doctor_name = Column(String(255), nullable=True)
    description = Column(String(500), default="Consultation Fee")
    amount = Column(Float, nullable=False)
    status = Column(String(50), default="Unpaid")  # Unpaid, Paid, Cancelled
    payment_method = Column(String(30), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    paid_at = Column(DateTime, nullable=True)

class InsuranceClaim(Base):
    __tablename__ = "insurance_claims"
    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    patient_id = Column(Uuid(as_uuid=True), ForeignKey("users.user_id"))
    invoice_id = Column(Uuid(as_uuid=True), ForeignKey("invoices.id"), nullable=True)
    provider_name = Column(String(255), nullable=False)
    policy_number = Column(String(100), nullable=False)
    claim_amount = Column(Float, nullable=False)
    status = Column(String(50), default="Submitted")  # Submitted, Approved, Rejected
    submitted_at = Column(DateTime, default=datetime.utcnow)
    notes = Column(String(500), nullable=True)


class LifestyleLog(Base):
    __tablename__ = "lifestyle_logs"
    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    patient_id = Column(Uuid(as_uuid=True), ForeignKey("users.user_id"))
    steps = Column(Integer, nullable=False)
    sleep_hours = Column(Float, nullable=False)
    heart_rate = Column(Integer, nullable=False)
    journal_note = Column(String(1000), nullable=True)
    health_score = Column(Float, nullable=False)
    sub_scores = Column(JSON)        # {steps_score, sleep_score, hr_score}
    flags = Column(JSON)             # general wellness observations
    recommendations = Column(JSON)  # general wellness tips
    logged_at = Column(DateTime, default=datetime.utcnow)


class Prescription(Base):
    __tablename__ = "prescriptions"
    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    appt_id = Column(Uuid(as_uuid=True), ForeignKey("appointments.appt_id"), unique=True)
    doctor_id = Column(Uuid(as_uuid=True), ForeignKey("users.user_id"))
    patient_id = Column(Uuid(as_uuid=True), ForeignKey("users.user_id"))
    diagnosis = Column(String(500), nullable=False)
    medications = Column(String(1000), nullable=False)
    instructions = Column(String(1000), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class ActivityLog(Base):
    __tablename__ = "activity_logs"
    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.user_id"), nullable=True)
    actor_email = Column(String(255), nullable=True)
    action = Column(String(100), nullable=False)
    details = Column(String(500), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class WaitlistEntry(Base):
    __tablename__ = "waitlist_entries"
    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    patient_id = Column(Uuid(as_uuid=True), ForeignKey("users.user_id"))
    doctor_id = Column(Uuid(as_uuid=True), ForeignKey("users.user_id"))
    preferred_date = Column(String(20), nullable=False)  # YYYY-MM-DD
    notes = Column(String(500), nullable=True)
    status = Column(String(50), default="Waiting")       # Waiting | Notified | Cancelled
    created_at = Column(DateTime, default=datetime.utcnow)


class LabReport(Base):
    __tablename__ = "lab_reports"
    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    patient_id = Column(Uuid(as_uuid=True), ForeignKey("users.user_id"))
    title = Column(String(255), default="Lab Report")
    source_type = Column(String(20), default="text")     # text | pdf
    raw_text = Column(String(10000), nullable=False)
    insights = Column(JSON, nullable=False)              # list of {test_name, value, units, reference_range, status}
    summary = Column(String(1000), nullable=False)
    review_status = Column(String(30), default="Pending Review")  # Pending Review | Verified
    reviewed_by = Column(String(255), nullable=True)
    doctor_notes = Column(String(1000), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class ChatMessageLog(Base):
    __tablename__ = "chat_message_logs"
    id = Column(Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4)
    user_id = Column(Uuid(as_uuid=True), ForeignKey("users.user_id"))
    role = Column(String(20), nullable=False)            # user | assistant
    content = Column(String(2000), nullable=False)
    category = Column(String(50), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
