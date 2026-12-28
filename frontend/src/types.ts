export interface UserDemographics {
  age?: number;
  gender?: string;
  insurance_type?: string;
  distance_to_clinic?: number;
}

export interface UserProfile {
  user_id: string;
  name: string;
  email: string;
  role: 'patient' | 'doctor' | 'admin';
  specialty?: string | null;
  bio?: string | null;
  experience_years?: number | null;
  phone?: string | null;
  demographics?: UserDemographics;
  profile_complete: boolean;
  is_approved: boolean;
}

export interface AppointmentItem {
  id: string;
  doctorId: string;
  doctorName: string;
  doctorSpecialty?: string;
  patientId: string;
  patientName: string;
  date: string;
  time: string;
  type: string;
  status: string;
  consultationNotes?: string;
  hasPrescription?: boolean;
  riskScore: number | null;
  riskLevel: string;
}

export interface DoctorSummary {
  id: string;
  name: string;
  specialty: string;
  bio: string;
  experience_years: number;
}

export interface WaitlistItem {
  id: string;
  doctor_id: string;
  doctor_name: string;
  patient_name: string;
  preferred_date: string;
  notes: string;
  status: string;
  created_at: string;
}

export interface PrescriptionItem {
  id: string;
  appt_id: string;
  doctor_name: string;
  doctor_specialty: string;
  patient_name: string;
  diagnosis: string;
  medications: string;
  instructions: string;
  consultation_notes?: string;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  appt_id: string | null;
  type: string;
  message: string;
  status: string;
  sent_at: string;
}

export interface AvailabilityRule {
  id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  slot_duration: number;
}

export interface PendingDoctor {
  user_id: string;
  name: string;
  email: string;
  specialty: string | null;
  bio: string | null;
  experience_years: number | null;
  phone: string | null;
  created_at: string;
}

export interface AdminUserItem {
  user_id: string;
  name: string;
  email: string;
  role: string;
  phone: string;
  specialty: string;
  is_approved: boolean;
  created_at: string;
}

export interface AdminInvoiceItem {
  id: string;
  patient_name: string;
  doctor_name: string;
  description: string;
  amount: number;
  status: string;
  created_at: string;
}

export interface AdminClaimItem {
  id: string;
  patient_name: string;
  provider_name: string;
  policy_number: string;
  claim_amount: number;
  status: string;
  notes: string;
  submitted_at: string;
}

export interface ActivityLogItem {
  id: string;
  actor_email: string;
  action: string;
  details: string;
  created_at: string;
}

export interface ModelMetric {
  model: string;
  accuracy: number;
  precision: number;
  recall: number;
  f1_score: number;
  roc_auc: number;
}

export interface FeatureImportanceItem {
  feature: string;
  importance: number;
}

export interface ModelInsightsData {
  selected_model: string | null;
  models: ModelMetric[];
  global_feature_importance: FeatureImportanceItem[];
}

export interface AdminAnalyticsData {
  users: {
    total_patients: number;
    total_doctors: number;
    approved_doctors: number;
    pending_doctors: number;
  };
  appointments: {
    total: number;
    completed: number;
    cancelled: number;
    missed: number;
    no_show_rate: number;
  };
  risk_distribution: { tier: string; count: number }[];
  department_stats: { department: string; appointments: number }[];
  monthly_trends: { month: string; appointments: number }[];
  simulated_revenue: {
    paid_amount: number;
    unpaid_amount: number;
    total_invoices: number;
  };
  insurance_claims: {
    total: number;
    submitted: number;
    approved: number;
    rejected: number;
    total_amount: number;
  };
  ml_comparison: {
    selected_model: string | null;
    models: ModelMetric[];
  };
}
