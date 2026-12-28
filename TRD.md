# MediSmart — Technical Requirements Document (TRD)

## 1. System Architecture

MediSmart follows a decoupled client-server architecture with an offline-trained scikit-learn ML pipeline:

```text
┌──────────────────────────┐        HTTP / JSON (REST)        ┌──────────────────────────┐
│   Frontend (React 19)    │ ◄──────────────────────────────► │   Backend (FastAPI)      │
│   Vite + TypeScript      │       Bearer JWT Auth            │   Uvicorn ASGI Server    │
│   http://localhost:5173  │                                  │   http://localhost:8000  │
└──────────────────────────┘                                  └────────────┬─────────────┘
                                                                           │
                                              ┌────────────────────────────┴────────────────────────────┐
                                              ▼                                                         ▼
                               ┌─────────────────────────────┐                           ┌─────────────────────────────┐
                               │   SQLite Database           │                           │   ML Inference              │
                               │   medismart.db (SQLAlchemy) │                           │   no_show_risk_model.pkl    │
                               └─────────────────────────────┘                           └─────────────────────────────┘
```

---

## 2. Technology Stack

### Frontend (`/frontend`)
- **Framework:** React `^19.2.4` with TypeScript `~5.9.3`
- **Build Tool:** Vite `^8.0.1`
- **Routing:** `react-router-dom` `^7.14.0`
- **Linting:** ESLint `^9.39.4` with `typescript-eslint`

### Backend (`/backend`)
- **Framework:** FastAPI (ASGI via Uvicorn with `--reload`)
- **ORM:** SQLAlchemy (configured for SQLite `medismart.db` at the repository root, overridable via `DATABASE_URL`)
- **Validation:** Pydantic v2 (`BaseModel`, `EmailStr`, `Field`)
- **Authentication & Security:**
  - JWT signing/verification via `python-jose` (`HS256`, `ACCESS_TOKEN_EXPIRE_MINUTES = 30`, `SECRET_KEY` env var with fallback)
  - Password hashing via `passlib` (`bcrypt`)
  - OAuth2 Bearer scheme (`tokenUrl="api/v1/auth/login"`)
- **CORS:** Permissive (`allow_origins=["*"]`) for local Vite development.

### Machine Learning Pipeline (`/ml_pipeline`)
- **Dataset:** `historical_appointments.csv` (50,000+ records)
- **Libraries:** `scikit-learn`, `pandas`, `joblib`
- **Model:** `RandomForestClassifier(n_estimators=100, random_state=42)` inside a `sklearn.pipeline.Pipeline` with `ColumnTransformer`:
  - **Numeric features (`StandardScaler`):** `age`, `past_no_shows`, `total_past_appointments`, `lead_time`, `distance_to_clinic`, `attendance_ratio`
  - **Categorical features (`OneHotEncoder(handle_unknown="ignore")`):** `gender`, `time_of_day`, `doctor_specialty`, `insurance_type`, `day_of_week`, `is_first_appointment`, `reminder_response`
- **Artifact:** `no_show_risk_model.pkl` (loaded at startup by `backend/routers/appointments.py`).

---

## 3. Database Schema (13 Tables)

Defined in `backend/models.py` and `database/schema.sql`:

```mermaid
erDiagram
    users ||--o{ doctor_availability : defines
    users ||--o{ appointments : books_or_attends
    users ||--o{ notifications : receives
    users ||--o{ invoices : billed
    users ||--o{ insurance_claims : submits
    users ||--o{ lifestyle_logs : records
    users ||--o{ lab_reports : uploads
    users ||--o{ chat_message_logs : chats
    users ||--o{ waitlist_entries : waits
    appointments ||--o{ prediction_log : scored_by
    appointments ||--o| prescriptions : generates
    appointments ||--o| invoices : creates
    invoices ||--o{ insurance_claims : linked_to
```

| Table | Primary Key | Key Columns & Relationships |
| :--- | :--- | :--- |
| `users` | `user_id` (UUID) | `role`, `name`, `email` (unique), `password_hash`, `phone`, `is_approved`, `specialty`, `bio`, `experience_years`, `demographics` (JSON), `created_at` |
| `doctor_availability` | `id` (UUID) | `doctor_id` → `users.user_id`, `day_of_week`, `start_time`, `end_time`, `slot_duration` |
| `appointments` | `appt_id` (UUID) | `patient_id` → `users.user_id`, `doctor_id` → `users.user_id`, `status`, `consultation_notes`, `start_time`, `end_time`, `created_at` |
| `prediction_log` | `prediction_id` (UUID) | `appt_id` → `appointments.appt_id`, `risk_score`, `risk_tier`, `shap_values` (JSON), `feature_snapshot` (JSON), `timestamp` |
| `notifications` | `id` (UUID) | `appt_id` → `appointments.appt_id`, `user_id` → `users.user_id`, `type`, `message`, `status`, `sent_at` |
| `invoices` | `id` (UUID) | `invoice_number` (unique), `patient_id` → `users.user_id`, `appt_id` → `appointments.appt_id`, `doctor_name`, `description`, `amount`, `status`, `payment_method`, `created_at`, `paid_at` |
| `insurance_claims` | `id` (UUID) | `patient_id` → `users.user_id`, `invoice_id` → `invoices.id`, `provider_name`, `policy_number`, `claim_amount`, `status`, `submitted_at`, `notes` |
| `lifestyle_logs` | `id` (UUID) | `patient_id` → `users.user_id`, `steps`, `sleep_hours`, `heart_rate`, `journal_note`, `health_score`, `sub_scores` (JSON), `flags` (JSON), `recommendations` (JSON), `logged_at` |
| `prescriptions` | `id` (UUID) | `appt_id` → `appointments.appt_id` (unique), `doctor_id` → `users.user_id`, `patient_id` → `users.user_id`, `diagnosis`, `medications`, `instructions`, `created_at` |
| `activity_logs` | `id` (UUID) | `user_id` → `users.user_id`, `actor_email`, `action`, `details`, `created_at` |
| `waitlist_entries` | `id` (UUID) | `patient_id` → `users.user_id`, `doctor_id` → `users.user_id`, `preferred_date`, `notes`, `status`, `created_at` |
| `lab_reports` | `id` (UUID) | `patient_id` → `users.user_id`, `title`, `source_type`, `raw_text`, `insights` (JSON), `summary`, `review_status`, `reviewed_by`, `doctor_notes`, `created_at` |
| `chat_message_logs` | `id` (UUID) | `user_id` → `users.user_id`, `role`, `content`, `category`, `created_at` |

---

## 4. API Specification (`/api/v1`)

All protected endpoints require `Authorization: Bearer <token>`.

### Health Check
- `GET /` — Returns `{"status": "ok", "message": "Smart Healthcare System API is running."}`.

### Authentication (`/api/v1/auth`)
- `POST /register` — Register a new `patient`, `doctor`, or `admin`. Doctors default to `is_approved = False`.
- `POST /login` — Authenticate with `email` & `password`; returns `access_token` and `token_type`.
- `GET /me` — Returns current user profile, `profile_complete`, and `is_approved`.
- `PUT /profile` — Updates doctor `specialty`, `bio`, `experience_years`, and `phone`.

### Appointments (`/api/v1/appointments`)
- `GET /doctors` — Lists all doctors with specialty, bio, and experience.
- `GET /` — Lists appointments scoped by user role, enriched with live `riskScore` and `riskLevel`.
- `POST /book` — Creates a new appointment and returns `appt_id`, `risk_score`, and `risk_tier`.

### Admin (`/api/v1/admin`)
- `GET /pending_doctors` — Lists doctors with `is_approved == False` (requires `admin` role).
- `POST /approve_doctor/{user_id}` — Approves a doctor by UUID (requires `admin` role).

### Billing (`/api/v1/billing`)
- `GET /invoices` — Lists patient invoices (or latest 50 for doctors/admins).
- `POST /invoices/generate` — Generates a consultation invoice (₹500–₹3000) for the patient's latest appointment.
- `POST /pay/{invoice_id}` — Marks an unpaid invoice as `Paid` (`card`, `upi`, or `wallet`).
- `POST /insurance/submit` — Submits an insurance claim.
- `GET /insurance` — Lists submitted insurance claims for the current patient.

### Lifestyle (`/api/v1/lifestyle`)
- `POST /analyze` — Computes weighted `health_score`, `sub_scores`, `flags`, and `recommendations`, and persists a `LifestyleLog`.
- `GET /history` — Returns up to 30 most recent lifestyle logs for the current patient.

### Lab Reports (`/api/v1/reports`)
- `POST /analyze` — Parses `report_text` via regex extraction and returns structured `TestResult` items and a summary.

### Chatbot (`/api/v1/chatbot`)
- `POST /message` — Accepts `messages` history and returns a triage `reply`.

### Notifications (`/api/v1/notifications`)
- `POST /send` — Queues a notification (`EMAIL` or `SMS`) and returns a `job_id`.
- `GET /{job_id}/status` — Returns notification delivery status.

---

## 5. Non-Functional & Deployment Requirements

- **Environment Variables:**
  - `DATABASE_URL` (optional): Overrides default root SQLite database (`medismart.db`).
  - `SECRET_KEY` (optional): JWT signing secret (must be set to a strong secret in production).
- **Concurrency:** SQLite uses `check_same_thread=False` for FastAPI's async/threaded request handling; for multi-worker production deployments, migrate `DATABASE_URL` to PostgreSQL using `database/schema.sql`.
- **ML Model Loading:** `no_show_risk_model.pkl` is loaded from the repository root; if unavailable, `appointments.py` falls back to a default baseline risk score (`0.15`, `low`).
