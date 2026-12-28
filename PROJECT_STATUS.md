# MediSmart — Project Status & Implementation Plan

## 1. Completed Features

### Authentication & Role-Based Access
- **JWT Login & Registration:** `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me` with `bcrypt` password hashing and `HS256` JWT tokens.
- **Role Flows:** Patient, Doctor (with profile completion via `PUT /api/v1/auth/profile` and pending admin approval gate), and Admin.
- **Security Fix Applied:** Restricted self-registration to `patient` and `doctor` roles (preventing arbitrary `admin` self-registration).

### Appointment Booking & ML No-Show Risk Prediction
- **ML Pipeline:** `ml_pipeline/train_model.py` trains a `RandomForestClassifier` (`no_show_risk_model.pkl`) on `historical_appointments.csv` (50,000+ records).
- **Live Inference:** `POST /api/v1/appointments/book` and `GET /api/v1/appointments/` compute `risk_score` and `risk_tier` (`low`, `medium`, `high`).
- **Fixes Applied:**
  - `GET /api/v1/appointments/doctors` now filters by `is_approved == True` so unapproved doctors do not appear in patient search.
  - `GET /api/v1/appointments/` now returns the actual `status` from the database and passes the doctor's `specialty` to the ML model.
  - `POST /api/v1/appointments/book` now writes a `PredictionLog` entry to SQLite.

### Admin Doctor Approval
- **Queue & Approval:** `GET /api/v1/admin/pending_doctors` and `POST /api/v1/admin/approve_doctor/{user_id}` restricted to `admin` role.

### Lifestyle Health Tracker
- **Scoring & Persistence:** `POST /api/v1/lifestyle/analyze` computes weighted `health_score` (35% steps, 35% sleep, 30% resting HR), clinical `flags`, and `recommendations`, persisted in `lifestyle_logs`.
- **History:** `GET /api/v1/lifestyle/history` returns the last 30 entries with an interactive SVG gauge and trend chart in `LifestyleTracker.tsx`.

### Billing & Insurance Claims
- **Invoices & Payments:** `GET /api/v1/billing/invoices`, `POST /api/v1/billing/invoices/generate`, `POST /api/v1/billing/pay/{invoice_id}`.
- **Insurance Claims:** `POST /api/v1/billing/insurance/submit` and `GET /api/v1/billing/insurance`.
- **Security Fix Applied:** `pay_invoice` now verifies invoice ownership (`inv.patient_id == patient.user_id`) for patient requests.

### Lab Report Analyzer & Medical Assistant
- **Lab Report Analyzer:** `POST /api/v1/reports/analyze` extracts structured test results and flags `High`/`Low`/`Normal` values.
- **Medical Assistant:** `POST /api/v1/chatbot/message` provides symptom-based triage responses.

### Build, Environment & Startup Fixes Applied
- Fixed `backend/database.py` to always resolve to the root `medismart.db` instead of creating an empty `backend/medismart.db`.
- Fixed 5 TypeScript (`tsc -b`) errors in `EmergencyPanel.tsx` and `LifestyleTracker.tsx` so `npm run build` passes cleanly.
- Updated `backend/requirements.txt`, `backend/start_backend.bat`, and `start_all.bat` for portable Windows startup.

---

## 2. Pending / Incomplete Features

| Area | Current State | What Is Missing |
| :--- | :--- | :--- |
| **Appointment Status Actions** | Appointments are created as `Booked`. | Endpoints & UI buttons for cancelling, rescheduling, or marking an appointment `Completed` / `No-Show`. |
| **Real Doctor Availability** | `FindDoctorsPage` uses hardcoded `TIME_SLOTS` and `TAKEN_SLOTS`. | CRUD endpoints for the `doctor_availability` table and checking existing `appointments` to compute real free slots. |
| **Notifications** | `NotificationsPage.tsx` in `App.tsx` displays 3 hardcoded items; `/api/v1/notifications/send` returns a mock `job_id`. | Persisting real notifications in the `notifications` table on booking/reminders and fetching them in the UI. |
| **Doctor Ratings & Reviews** | `FindDoctorsPage` uses a static `RATINGS_LIST` array. | Real ratings or removing/replacing mock ratings with verified doctor metadata. |
| **ML Feature Completeness** | `get_prediction` uses default values for `age`, `gender`, `distance_to_clinic`, and `insurance_type`. | Reading patient `demographics` JSON from `users` table when available. |
| **Lab Report & Chatbot AI** | Regex parser (`dummy_llm_parse`) and keyword `if/elif` chatbot (`generate_medical_response`). | Optional upgrade to an LLM API or expanded rule-set + PDF/file upload support. |
| **Emergency Panel** | Buttons trigger browser `alert()` dialogs. | Wire to real emergency contact info from user profile or clinic hotline details. |
| **Legacy Stub Files** | `frontend/src/pages/AuthPage.tsx`, `DoctorDashboard.tsx`, `PatientPortal.tsx` are unused. | Clean up unused stub pages or document them as deprecated. |

---

## 3. Recommended Implementation Plan (For Final-Year Viva Completion)

### Phase 1 — Core Functional Polish (High Impact, Low Complexity)
1. **Appointment Lifecycle (`PUT /api/v1/appointments/{appt_id}/status`):** Allow patients to cancel and doctors to mark appointments as `Completed` or `No-Show` (which also improves future ML predictions via `past_no_shows`!).
2. **Real Slot Checking:** Query existing `appointments` for a selected doctor and date in `GET /api/v1/appointments/slots` instead of using hardcoded `TAKEN_SLOTS`.
3. **Database-Backed Notifications:** Create a `Notification` row when an appointment is booked or flagged high-risk, and expose `GET /api/v1/notifications/` for `NotificationsPage`.

### Phase 2 — Data & ML Enhancements
4. **Patient Demographics in ML:** Store `age`, `gender`, and `insurance_type` in `users.demographics` during onboarding/profile update and pass them into `get_prediction()`.
5. **Admin Insurance Claim Review:** Add an admin endpoint/tab to approve or reject submitted `InsuranceClaim` records.

### Phase 3 — Code Cleanup & Viva Preparation
6. **Centralize `API_BASE`:** Move `http://localhost:8000/api/v1` into a single `frontend/src/config.ts` using `import.meta.env.VITE_API_URL`.
7. **Remove Unused Stubs:** Delete or archive unused `AuthPage.tsx`, `DoctorDashboard.tsx`, and `PatientPortal.tsx`.
8. **Environment Security:** Move `SECRET_KEY` to `.env` for production readiness.
