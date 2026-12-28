-- MediSmart Reference Relational Schema (13 Tables)
-- Matches backend/models.py (SQLite / SQLAlchemy)

-- 1. Core users / accounts
CREATE TABLE IF NOT EXISTS users (
    user_id VARCHAR(36) PRIMARY KEY,
    role VARCHAR(50) NOT NULL, -- patient | doctor | admin
    name VARCHAR(255) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    phone VARCHAR(20),
    is_approved BOOLEAN DEFAULT 1,
    specialty VARCHAR(100),
    bio VARCHAR(500),
    experience_years INT,
    demographics JSON,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Doctor weekly availability rules
CREATE TABLE IF NOT EXISTS doctor_availability (
    id VARCHAR(36) PRIMARY KEY,
    doctor_id VARCHAR(36) NOT NULL REFERENCES users(user_id),
    day_of_week INT NOT NULL, -- 0=Monday .. 6=Sunday
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    slot_duration INT DEFAULT 30
);

-- 3. Core appointment bookings
CREATE TABLE IF NOT EXISTS appointments (
    appt_id VARCHAR(36) PRIMARY KEY,
    patient_id VARCHAR(36) NOT NULL REFERENCES users(user_id),
    doctor_id VARCHAR(36) NOT NULL REFERENCES users(user_id),
    status VARCHAR(50) DEFAULT 'Booked', -- Booked | Confirmed | Completed | Cancelled | No-Show
    consultation_notes VARCHAR(1000),
    start_time TIMESTAMP NOT NULL,
    end_time TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_appointments_time ON appointments(start_time, end_time);

-- 4. ML no-show prediction logs
CREATE TABLE IF NOT EXISTS prediction_log (
    prediction_id VARCHAR(36) PRIMARY KEY,
    appt_id VARCHAR(36) NOT NULL REFERENCES appointments(appt_id),
    risk_score FLOAT NOT NULL,
    risk_tier VARCHAR(20) NOT NULL, -- low | medium | high
    shap_values JSON,
    feature_snapshot JSON,
    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. In-app notifications & APScheduler reminders
CREATE TABLE IF NOT EXISTS notifications (
    id VARCHAR(36) PRIMARY KEY,
    appt_id VARCHAR(36) REFERENCES appointments(appt_id),
    user_id VARCHAR(36) NOT NULL REFERENCES users(user_id),
    type VARCHAR(50),
    message VARCHAR(500),
    status VARCHAR(50) DEFAULT 'Unread',
    sent_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 6. Consultation invoices (simulated demonstration billing)
CREATE TABLE IF NOT EXISTS invoices (
    id VARCHAR(36) PRIMARY KEY,
    invoice_number VARCHAR(50) UNIQUE,
    patient_id VARCHAR(36) NOT NULL REFERENCES users(user_id),
    appt_id VARCHAR(36) REFERENCES appointments(appt_id),
    doctor_name VARCHAR(255),
    description VARCHAR(500) DEFAULT 'Consultation Fee',
    amount FLOAT NOT NULL,
    status VARCHAR(50) DEFAULT 'Unpaid', -- Unpaid | Paid | Cancelled
    payment_method VARCHAR(30),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    paid_at TIMESTAMP
);

-- 7. Insurance claims (simulated demonstration claims)
CREATE TABLE IF NOT EXISTS insurance_claims (
    id VARCHAR(36) PRIMARY KEY,
    patient_id VARCHAR(36) NOT NULL REFERENCES users(user_id),
    invoice_id VARCHAR(36) REFERENCES invoices(id),
    provider_name VARCHAR(255) NOT NULL,
    policy_number VARCHAR(100) NOT NULL,
    claim_amount FLOAT NOT NULL,
    status VARCHAR(50) DEFAULT 'Submitted', -- Submitted | Approved | Rejected
    submitted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    notes VARCHAR(500)
);

-- 8. Patient lifestyle tracker & wellness journal
CREATE TABLE IF NOT EXISTS lifestyle_logs (
    id VARCHAR(36) PRIMARY KEY,
    patient_id VARCHAR(36) NOT NULL REFERENCES users(user_id),
    steps INT NOT NULL,
    sleep_hours FLOAT NOT NULL,
    heart_rate INT NOT NULL,
    journal_note VARCHAR(1000),
    health_score FLOAT NOT NULL,
    sub_scores JSON,
    flags JSON,
    recommendations JSON,
    logged_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 9. Doctor-issued prescriptions
CREATE TABLE IF NOT EXISTS prescriptions (
    id VARCHAR(36) PRIMARY KEY,
    appt_id VARCHAR(36) UNIQUE NOT NULL REFERENCES appointments(appt_id),
    doctor_id VARCHAR(36) NOT NULL REFERENCES users(user_id),
    patient_id VARCHAR(36) NOT NULL REFERENCES users(user_id),
    diagnosis VARCHAR(500) NOT NULL,
    medications VARCHAR(1000) NOT NULL,
    instructions VARCHAR(1000),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 10. System audit / activity log
CREATE TABLE IF NOT EXISTS activity_logs (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) REFERENCES users(user_id),
    actor_email VARCHAR(255),
    action VARCHAR(100) NOT NULL,
    details VARCHAR(500),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 11. Cancelled-slot waiting list
CREATE TABLE IF NOT EXISTS waitlist_entries (
    id VARCHAR(36) PRIMARY KEY,
    patient_id VARCHAR(36) NOT NULL REFERENCES users(user_id),
    doctor_id VARCHAR(36) NOT NULL REFERENCES users(user_id),
    preferred_date VARCHAR(20) NOT NULL, -- YYYY-MM-DD
    notes VARCHAR(500),
    status VARCHAR(50) DEFAULT 'Waiting', -- Waiting | Notified | Cancelled
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 12. Uploaded / pasted lab reports & doctor verification
CREATE TABLE IF NOT EXISTS lab_reports (
    id VARCHAR(36) PRIMARY KEY,
    patient_id VARCHAR(36) NOT NULL REFERENCES users(user_id),
    title VARCHAR(255) DEFAULT 'Lab Report',
    source_type VARCHAR(20) DEFAULT 'text', -- text | pdf
    raw_text VARCHAR(10000) NOT NULL,
    insights JSON NOT NULL,
    summary VARCHAR(1000) NOT NULL,
    review_status VARCHAR(30) DEFAULT 'Pending Review', -- Pending Review | Verified
    reviewed_by VARCHAR(255),
    doctor_notes VARCHAR(1000),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 13. Persisted healthcare chatbot conversation history
CREATE TABLE IF NOT EXISTS chat_message_logs (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NOT NULL REFERENCES users(user_id),
    role VARCHAR(20) NOT NULL, -- user | assistant
    content VARCHAR(2000) NOT NULL,
    category VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
