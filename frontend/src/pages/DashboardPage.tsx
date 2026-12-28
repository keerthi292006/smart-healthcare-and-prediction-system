import { useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Activity,
  ArrowRight,
  Stethoscope,
  CreditCard,
  FileText,
  UserCheck,
  BellRing,
  Info,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import { apiFetch, getErrorMessage, initials } from '../lib/api';
import { useToast } from '../lib/toast';
import { LoadingState, EmptyState, RiskBadge } from '../components/ui';
import type { AppointmentItem, ModelInsightsData, UserProfile } from '../types';

export default function DashboardPage({
  user,
  token,
  setPage,
}: {
  user: UserProfile;
  token: string;
  setPage: (p: string) => void;
}) {
  const { showToast } = useToast();
  const [appts, setAppts] = useState<AppointmentItem[]>([]);
  const [pendingDoctorsCount, setPendingDoctorsCount] = useState<number | null>(null);
  const [modelInsights, setModelInsights] = useState<ModelInsightsData | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const apptReq = apiFetch<{ appointments: AppointmentItem[] }>('/appointments/', token);

    if (user.role === 'admin') {
      Promise.all([apptReq, apiFetch<{ pending: unknown[] }>('/admin/pending_doctors', token)])
        .then(([apptRes, adminRes]) => {
          if (!active) return;
          setAppts(apptRes.appointments || []);
          setPendingDoctorsCount((adminRes.pending || []).length);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoading(false);
        });
    } else if (user.role === 'doctor') {
      Promise.all([
        apptReq,
        apiFetch<ModelInsightsData>('/appointments/model-insights', token).catch(() => null),
      ])
        .then(([apptRes, insightsRes]) => {
          if (!active) return;
          setAppts(apptRes.appointments || []);
          setModelInsights(insightsRes);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      apptReq
        .then((apptRes) => {
          if (!active) return;
          setAppts(apptRes.appointments || []);
        })
        .catch(() => {})
        .finally(() => {
          if (active) setLoading(false);
        });
    }

    return () => {
      active = false;
    };
  }, [token, user.role]);

  const sendSupportiveReminder = async (apptId: string) => {
    setSendingId(apptId);
    try {
      await apiFetch(`/appointments/${apptId}/remind`, token, { method: 'POST' });
      showToast('Supportive reminder & reschedule option sent to patient', 'success');
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to send reminder'), 'error');
    } finally {
      setSendingId(null);
    }
  };

  const total = appts.length;
  const scoredAppts = appts.filter((a) => a.riskScore !== null && a.riskScore !== undefined);
  const lowRiskCount = scoredAppts.filter((a) => (a.riskScore ?? 0) <= 0.3).length;
  const medRiskCount = scoredAppts.filter(
    (a) => (a.riskScore ?? 0) > 0.3 && (a.riskScore ?? 0) <= 0.6
  ).length;
  const highRiskCount = scoredAppts.filter((a) => (a.riskScore ?? 0) > 0.6).length;
  const avgRiskPct =
    scoredAppts.length > 0
      ? Math.round(
          (scoredAppts.reduce((sum, a) => sum + (a.riskScore ?? 0), 0) / scoredAppts.length) * 100
        )
      : 0;

  const riskChartData = [
    { tier: 'Low Risk', count: lowRiskCount, color: '#16a34a' },
    { tier: 'Medium Risk', count: medRiskCount, color: '#d97706' },
    { tier: 'High Risk', count: highRiskCount, color: '#dc2626' },
  ];

  const greetHour = new Date().getHours();
  const greet = greetHour < 12 ? 'morning' : greetHour < 17 ? 'afternoon' : 'evening';

  if (loading) return <LoadingState label="Loading dashboard..." />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>
            Good {greet}, {user.name.split(' ')[0]}
          </h2>
          <p>
            {user.role === 'admin'
              ? 'Clinic-wide appointment overview and doctor verification queue.'
              : user.role === 'doctor'
                ? 'Your scheduled consultations and AI-predicted no-show risk overview.'
                : 'Your appointments, no-show risk summary, and health tools.'}
          </p>
        </div>
        {user.role === 'patient' && (
          <button className="btn btn-teal" onClick={() => setPage('find-doctors')}>
            Book Appointment <ArrowRight size={16} />
          </button>
        )}
        {user.role === 'admin' && (
          <button className="btn btn-navy" onClick={() => setPage('admin-doctors')}>
            Review Pending Doctors <ArrowRight size={16} />
          </button>
        )}
      </div>

      {/* Real KPI Cards */}
      <div className="stats-grid">
        <div className="stat-card">
          <div>
            <div className="stat-label">
              {user.role === 'admin' ? 'Total Appointments' : 'My Appointments'}
            </div>
            <div className="stat-value">{total}</div>
            <div className="stat-sub">Synced from database</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--teal-50)', color: 'var(--teal-700)' }}>
            <Calendar size={20} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-label">Low Risk</div>
            <div className="stat-value">{lowRiskCount}</div>
            <div className="stat-sub">Score ≤ 30%</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--green-pale)', color: 'var(--green)' }}>
            <CheckCircle2 size={20} />
          </div>
        </div>

        <div className="stat-card">
          <div>
            <div className="stat-label">Med / High Risk</div>
            <div className="stat-value">{medRiskCount + highRiskCount}</div>
            <div className="stat-sub">{highRiskCount} high-risk flagged</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--amber-pale)', color: 'var(--amber)' }}>
            <AlertTriangle size={20} />
          </div>
        </div>

        {user.role === 'admin' ? (
          <div className="stat-card">
            <div>
              <div className="stat-label">Pending Doctors</div>
              <div className="stat-value">{pendingDoctorsCount ?? 0}</div>
              <div className="stat-sub">Awaiting approval</div>
            </div>
            <div className="stat-icon" style={{ background: 'var(--blue-pale)', color: 'var(--blue)' }}>
              <UserCheck size={20} />
            </div>
          </div>
        ) : (
          <div className="stat-card">
            <div>
              <div className="stat-label">Avg. No-Show Risk</div>
              <div className="stat-value">{total > 0 ? `${avgRiskPct}%` : '—'}</div>
              <div className="stat-sub">ML model average</div>
            </div>
            <div className="stat-icon" style={{ background: 'var(--surface-2)', color: 'var(--navy-900)' }}>
              <Activity size={20} />
            </div>
          </div>
        )}
      </div>

      <div className="grid-2">
        {/* Risk Distribution Chart */}
        <div className="card">
          <div className="card-header">
            <div className="card-title">Appointment Risk Distribution</div>
            <span className="badge badge-navy">ML Model</span>
          </div>
          <div className="card-body" style={{ height: 270 }}>
            {total === 0 ? (
              <EmptyState
                icon={<Activity size={22} />}
                title="No appointment data to chart"
                description="Risk distribution appears automatically once appointments are booked."
              />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={riskChartData} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="tier" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="count" radius={[6, 6, 0, 0]} name="Appointments">
                    {riskChartData.map((entry) => (
                      <Cell key={entry.tier} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Upcoming Appointments */}
        <div className="card">
          <div className="card-header">
            <div className="card-title">
              {user.role === 'doctor' ? 'Upcoming Patients' : 'Recent Appointments'}
            </div>
            <button className="btn btn-outline btn-sm" onClick={() => setPage('appointments')}>
              View All
            </button>
          </div>
          <div className="card-body" style={{ padding: 0 }}>
            {appts.length === 0 ? (
              <EmptyState
                icon={<Calendar size={22} />}
                title="No appointments scheduled"
                description={
                  user.role === 'patient'
                    ? 'Browse verified doctors and book your first appointment.'
                    : 'No appointments are currently recorded.'
                }
                action={
                  user.role === 'patient' ? (
                    <button className="btn btn-teal btn-sm" onClick={() => setPage('find-doctors')}>
                      Find Doctors
                    </button>
                  ) : undefined
                }
              />
            ) : (
              appts.slice(0, 5).map((a) => {
                const displayName = user.role === 'patient' ? a.doctorName : a.patientName;
                return (
                  <div
                    key={a.id}
                    style={{
                      padding: '14px 20px',
                      borderBottom: '1px solid var(--border)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <div
                        className="user-avatar"
                        style={{ background: 'var(--navy-800)', width: 36, height: 36 }}
                      >
                        {initials(displayName)}
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--navy-900)' }}>
                          {displayName}
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                          {a.date} · {a.time} · <span className="badge badge-teal">{a.status}</span>
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <RiskBadge score={a.riskScore} level={a.riskLevel} />
                      {user.role === 'doctor' && a.status !== 'Cancelled' && a.status !== 'Completed' && (
                        <button
                          className="btn btn-outline btn-sm"
                          disabled={sendingId === a.id}
                          onClick={() => sendSupportiveReminder(a.id)}
                          title="Send friendly reminder and rescheduling option"
                        >
                          <BellRing size={13} /> {sendingId === a.id ? 'Sending...' : 'Remind'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Quick Actions for Patients */}
      {user.role === 'patient' && (
        <div className="grid-3" style={{ marginTop: 20 }}>
          {[
            {
              title: 'Lifestyle Tracker',
              desc: 'Log steps, sleep & heart rate to compute your health score.',
              icon: <Activity size={20} />,
              page: 'lifestyle',
            },
            {
              title: 'Lab Report Analyzer',
              desc: 'Paste lab text to flag abnormal values automatically.',
              icon: <FileText size={20} />,
              page: 'lab-reports',
            },
            {
              title: 'Billing & Insurance',
              desc: 'View invoices, pay balances, and submit insurance claims.',
              icon: <CreditCard size={20} />,
              page: 'billing',
            },
          ].map((item) => (
            <button
              key={item.page}
              onClick={() => setPage(item.page)}
              className="card"
              style={{
                padding: 18,
                textAlign: 'left',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'flex-start',
                gap: 14,
              }}
            >
              <div
                className="stat-icon"
                style={{ background: 'var(--teal-50)', color: 'var(--teal-700)' }}
              >
                {item.icon}
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14.5, color: 'var(--navy-900)' }}>
                  {item.title}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 4 }}>
                  {item.desc}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}

      {user.role === 'doctor' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20, marginTop: 20 }}>
          {modelInsights?.global_feature_importance && (
            <div className="card">
              <div className="card-header">
                <div className="card-title">
                  Random Forest Global Feature Importance
                </div>
                <span className="badge badge-teal">
                  Active Model: {modelInsights.selected_model}
                </span>
              </div>
              <div className="card-body">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 10,
                    padding: '10px 14px',
                    borderRadius: 8,
                    background: 'var(--teal-50)',
                    color: 'var(--navy-900)',
                    fontSize: 13,
                    marginBottom: 16,
                  }}
                >
                  <Info size={16} color="var(--teal-700)" style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>
                    <strong>Global vs. Individual Explanations:</strong> This chart shows{' '}
                    <em>global feature importance</em> from the Random Forest model trained on
                    50,000 synthetic records (which features matter most overall). It does{' '}
                    <em>not</em> explain why a single specific patient received their individual
                    prediction score. Predictions are used solely to send supportive reminders and
                    rescheduling options—never to restrict care.
                  </span>
                </div>
                <div style={{ height: 290 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={modelInsights.global_feature_importance.slice(0, 8)}
                      layout="vertical"
                      margin={{ top: 5, right: 24, left: 40, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis type="number" tick={{ fontSize: 12, fill: '#475569' }} />
                      <YAxis
                        dataKey="feature"
                        type="category"
                        width={150}
                        tick={{ fontSize: 12, fill: '#0f172a' }}
                      />
                      <Tooltip />
                      <Bar dataKey="importance" name="Importance" fill="#0d9488" radius={[0, 6, 6, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          <div className="card" style={{ padding: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div className="stat-icon" style={{ background: 'var(--teal-50)', color: 'var(--teal-700)' }}>
                <Stethoscope size={20} />
              </div>
              <div>
                <div style={{ fontWeight: 700, color: 'var(--navy-900)' }}>
                  Specialty: {user.specialty || 'Not set'}
                </div>
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                  Keep your clinical profile up to date for patient discovery.
                </div>
              </div>
            </div>
            <button className="btn btn-outline btn-sm" onClick={() => setPage('profile')}>
              Manage Profile
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
