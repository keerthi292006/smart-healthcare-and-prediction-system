# MediSmart — Product Requirements Document (PRD)

## 1. Product Overview

**Product Name:** MediSmart (Smart Healthcare Appointment & Prediction System)  
**Version:** 1.0.0  
**Purpose:** MediSmart is a full-stack healthcare platform that streamlines appointment scheduling, predicts patient appointment no-shows using machine learning, and provides patients with integrated self-service tools for billing, lifestyle tracking, lab report analysis, and symptom triage.

### Problem Statement
Outpatient clinics and hospitals lose significant clinical capacity and revenue to missed appointments (no-shows), while patients face fragmented experiences across booking, billing, health tracking, and lab result interpretation.

### Solution
MediSmart unifies patient, doctor, and administrator workflows into a single web application powered by a Random Forest no-show risk prediction model trained on 50,000+ appointment records.

---

## 2. Target Users & Roles

| Role | Primary Responsibilities & Goals |
| :--- | :--- |
| **Patient** | Register/sign in, browse doctors, book appointments, view no-show risk indicators, track daily lifestyle metrics, analyze lab reports, interact with the medical assistant, and manage invoices & insurance claims. |
| **Doctor** | Register (subject to profile completion and admin approval), view scheduled appointments with patient no-show risk tiers, and manage profile details (specialty, bio, experience, phone). |
| **Admin** | Oversee all platform appointments, review pending doctor registrations, and approve doctors before they can access their clinical dashboard. |

---

## 3. Core Features & Functional Requirements

### 3.1 Authentication & Role-Based Access Control
- **Sign Up & Sign In:** Email/password registration and JWT-authenticated login (`/api/v1/auth/register`, `/api/v1/auth/login`).
- **Role Onboarding:**
  - Patients are approved immediately upon registration.
  - Doctors must complete their profile (`specialty`, `bio`, `experience_years`, `phone`) and wait for administrator approval (`is_approved = true`) before accessing the Doctor Dashboard.
- **Session Persistence:** JWT bearer tokens stored in `localStorage` and validated via `/api/v1/auth/me`.

### 3.2 Appointment Management & ML No-Show Risk Prediction
- **Doctor Directory:** Patients can browse available doctors with their specialty, bio, and years of experience.
- **Booking:** Patients select a doctor and time slot (`start_time`, `end_time`) to book an appointment.
- **Real-Time Risk Scoring:** On booking and listing, the backend evaluates the patient's appointment history and booking context using `no_show_risk_model.pkl` to compute:
  - `risk_score` (0.0 – 1.0 probability)
  - `risk_tier` (`low` ≤ 0.30, `medium` 0.31 – 0.60, `high` > 0.60)
- **Role-Scoped Views:**
  - Patients see their own appointments.
  - Doctors see their assigned schedule.
  - Admins see all appointments across the clinic.

### 3.3 Admin Doctor Approval Workflow
- Admins view a queue of unapproved doctors (`is_approved == false`).
- Admins can approve pending doctors with one click, unlocking their dashboard access.

### 3.4 Lifestyle Health Tracker
- Patients log daily **steps** (0–100,000), **sleep hours** (0–24), and **resting heart rate** (30–220 bpm).
- **Composite Health Score (0–100):** Weighted calculation (35% steps, 35% sleep, 30% heart rate).
- **Automated Clinical Flags & Recommendations:** Highlights deficits or risks (e.g., < 5,000 steps, < 6 hrs sleep, bradycardia < 50 bpm, tachycardia > 100 bpm) with actionable guidance.
- **History:** Displays up to 30 most recent logged entries per patient.

### 3.5 Billing & Insurance Claims
- **Invoices:** Patients can view their consultation invoices (`Unpaid`, `Paid`, `Cancelled`) and generate mock consultation invoices for their latest appointment.
- **Payments:** Supports simulated payment methods (`card`, `upi`, `wallet`) with `paid_at` timestamp tracking.
- **Insurance Claims:** Patients can submit insurance claims (`provider_name`, `policy_number`, `claim_amount`, `notes`) linked to an invoice and track claim status (`Submitted`, `Approved`, `Rejected`).

### 3.6 Lab Report Analyzer
- Patients paste unstructured clinical lab report text.
- The backend parses test names, numeric values, units, and reference ranges, classifying each test as `Normal`, `High`, or `Low` and generating a plain-language summary.

### 3.7 Medical Assistant Chatbot
- Conversational triage assistant for patients that responds to common symptoms (e.g., headache, fever, cough, pain) and appointment inquiries, guiding patients toward booking a consultation when appropriate.

### 3.8 Notifications & Emergency Quick-Access
- **Notifications API:** Endpoints for queuing email/SMS notifications and checking delivery status.
- **Emergency Panel:** Floating quick-action UI panel for emergency contact, nearest hospital lookup, live location sharing, and critical medical info access.

---

## 4. Success Metrics
- **ML Model Performance:** ~86% accuracy, 0.75 ROC-AUC score across 3 risk tiers (`Low`, `Medium`, `High`).
- **Operational Goal:** Surface high-risk appointments early so clinics can send targeted reminders or adjust scheduling.
- **User Experience:** Single-page role-adapted dashboard with sub-second local API responses.

---

## 5. Known MVP Scope & Future Enhancements
- Lab report parsing (`dummy_llm_parse`) and the medical chatbot (`generate_medical_response`) currently use rule-based/regex logic and can be upgraded to LLM-backed inference.
- Notifications (`/api/v1/notifications/send`) currently return mock job IDs; production integration with Celery, Redis, Twilio, and SendGrid is planned.
- Emergency Panel actions currently trigger client-side alerts and can be wired to live geolocation and hospital directory APIs.
