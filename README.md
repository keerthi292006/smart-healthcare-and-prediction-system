# MediSmart — Smart Healthcare Appointment & Prediction System

MediSmart is a full-stack healthcare platform featuring role-based dashboards for **Patients**, **Doctors**, and **Admins**, powered by a **FastAPI** backend, a **React + TypeScript + Vite** frontend, and a **scikit-learn** Random Forest model that predicts appointment no-show risk.

---

## Features

- **Role-Based Portals:** Separate workflows for Patients, Doctors (with profile completion & admin approval), and Admins.
- **AI No-Show Risk Prediction:** Evaluates appointment bookings in real time using `no_show_risk_model.pkl` and assigns `low`, `medium`, or `high` risk tiers.
- **Lifestyle Health Tracker:** Tracks daily steps, sleep hours, and resting heart rate with weighted scoring, clinical flags, and recommendations.
- **Billing & Insurance Claims:** View/generate consultation invoices, simulate payments (`card`, `upi`, `wallet`), and submit/track insurance claims.
- **Lab Report Analyzer:** Extracts test values and reference ranges from pasted clinical text and highlights `High` / `Low` results.
- **Medical Assistant & Emergency Panel:** Interactive symptom triage chatbot and a floating emergency quick-action panel.

---

## Project Structure

```text
healthcare/
├── backend/                  # FastAPI application
│   ├── core/security.py      # JWT auth & bcrypt password hashing
│   ├── routers/              # API route modules (auth, appointments, admin, billing, lifestyle, reports, chatbot, notifications)
│   ├── database.py           # SQLAlchemy engine & session setup (root medismart.db)
│   ├── main.py               # FastAPI app entrypoint & CORS config
│   ├── models.py             # SQLAlchemy ORM models
│   ├── seed.py               # Database seeder for demo accounts
│   └── requirements.txt      # Backend Python dependencies
├── frontend/                 # React + TypeScript + Vite application
│   └── src/
│       ├── components/       # EmergencyPanel, LabReportAnalyzer, LifestyleTracker, MedicalAssistant
│       ├── pages/            # AuthPage, BillingPage, DoctorDashboard, PatientPortal
│       └── App.tsx           # Main application shell & role routing
├── ml_pipeline/              # No-show prediction model training & inference scripts
│   ├── generate_mock_data.py # Synthetic 50k+ appointment dataset generator
│   ├── train_model.py        # RandomForest pipeline training & evaluation
│   └── predict.py            # Standalone inference helper
├── database/
│   └── schema.sql            # Reference SQL schema
├── medismart.db              # SQLite database
├── no_show_risk_model.pkl    # Pre-trained Random Forest model
├── historical_appointments.csv
├── package.json              # Root convenience scripts for frontend
├── PRD.md                    # Product Requirements Document
├── TRD.md                    # Technical Requirements Document
└── start_all.bat             # Windows script to launch both servers
```

---

## Getting Started

### Prerequisites
- **Python** 3.12+ (with `pip` / `venv`)
- **Node.js** 18+ and **npm**

### 1. Backend Setup

```powershell
# From the repository root
python -m venv .venv
.venv\Scripts\activate

pip install fastapi uvicorn sqlalchemy "python-jose[cryptography]" "passlib[bcrypt]" python-multipart email-validator joblib scikit-learn pandas

# (Optional) Seed demo users if starting from an empty database
cd backend
..\.venv\Scripts\python.exe seed.py

# Start the FastAPI server
..\.venv\Scripts\python.exe -m uvicorn main:app --reload --host 0.0.0.0
```

The backend API will be available at `http://localhost:8000` (interactive docs at `http://localhost:8000/docs`).

### 2. Frontend Setup

```powershell
cd frontend
npm install
npm run dev
```

The frontend will be available at `http://localhost:5173`.

---

## Demo Accounts

If seeded via `backend/seed.py`, the following demo accounts are available (password: `demo1234`):

| Role | Email | Password |
| :--- | :--- | :--- |
| **Patient** | `patient@medismart.com` | `demo1234` |
| **Doctor** | `doctor@medismart.com` | `demo1234` |
| **Doctor** | `sneha@medismart.com` | `demo1234` |
| **Admin** | `admin@medismart.com` | `demo1234` |

---

## Retraining the ML Model (Optional)

```powershell
# From the repository root
python ml_pipeline/train_model.py
```

This reads `historical_appointments.csv`, trains the `RandomForestClassifier` pipeline, prints the ROC-AUC score and classification report, and writes `no_show_risk_model.pkl`.

---

## Documentation

- [Product Requirements Document (PRD)](./PRD.md)
- [Technical Requirements Document (TRD)](./TRD.md)
