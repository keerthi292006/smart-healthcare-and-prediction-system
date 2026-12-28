import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Calendar,
  CreditCard,
  Download,
  Filter,
  Info,
  Shield,
  Stethoscope,
  Users,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { API_BASE, apiFetch, getErrorMessage } from '../lib/api';
import { useToast } from '../lib/toast';
import { EmptyState, LoadingState } from '../components/ui';
import type { AdminAnalyticsData, ModelMetric } from '../types';

const RISK_COLORS = ['#16a34a', '#d97706', '#dc2626'];

export default function AdminAnalyticsPage({ token }: { token: string }) {
  const { showToast } = useToast();
  const [data, setData] = useState<AdminAnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const loadAnalytics = useCallback(
    (sd: string, ed: string) => {
      const params = new URLSearchParams();
      if (sd) params.set('start_date', sd);
      if (ed) params.set('end_date', ed);
      const qs = params.toString() ? `?${params.toString()}` : '';

      apiFetch<AdminAnalyticsData>(`/admin/analytics${qs}`, token)
        .then((res) => setData(res))
        .catch((err: unknown) => showToast(getErrorMessage(err, 'Failed to load analytics'), 'error'))
        .finally(() => setLoading(false));
    },
    [token, showToast]
  );

  useEffect(() => {
    loadAnalytics('', '');
  }, [loadAnalytics]);

  const downloadCsv = async () => {
    const params = new URLSearchParams();
    if (startDate) params.set('start_date', startDate);
    if (endDate) params.set('end_date', endDate);
    const qs = params.toString() ? `?${params.toString()}` : '';

    try {
      const res = await fetch(`${API_BASE}/admin/analytics/export${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('CSV export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'medismart_admin_analytics.csv';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Downloaded medismart_admin_analytics.csv', 'success');
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Export failed'), 'error');
    }
  };

  if (loading && !data) return <LoadingState label="Computing analytics from database..." />;

  const users = data?.users;
  const appts = data?.appointments;
  const rev = data?.simulated_revenue;
  const claims = data?.insurance_claims;
  const ml = data?.ml_comparison || { selected_model: null, models: [] as ModelMetric[] };

  const mlChartData = (ml.models || []).map((m: ModelMetric) => ({
    model: m.model,
    Accuracy: Math.round(m.accuracy * 100),
    Recall: Math.round(m.recall * 100),
    'ROC-AUC': Math.round(m.roc_auc * 100),
  }));

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Admin Analytics Dashboard</h2>
          <p>Real-time clinic metrics computed from SQLite records using Pandas and Recharts.</p>
        </div>
        <button className="btn btn-teal btn-sm" onClick={downloadCsv}>
          <Download size={15} /> Download CSV Report
        </button>
      </div>

      {/* Demonstration & Simulated Data Notice */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 14px',
          borderRadius: 8,
          background: 'var(--teal-50)',
          border: '1px solid var(--teal-100)',
          color: 'var(--navy-900)',
          fontSize: 13,
          marginBottom: 18,
        }}
      >
        <Info size={16} color="var(--teal-700)" style={{ flexShrink: 0 }} />
        <span>
          <strong>Demonstration Data Notice:</strong> All counts and trends are calculated directly
          from the SQLite database. Financial revenue and insurance claim figures represent{' '}
          <strong>simulated demonstration transactions</strong>, and ML model metrics come from the
          synthetic dataset validation.
        </span>
      </div>

      {/* Date Filter Bar */}
      <div className="card" style={{ marginBottom: 20, padding: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
          <div>
            <label className="form-label">Start Date</label>
            <input
              className="form-input"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div>
            <label className="form-label">End Date</label>
            <input
              className="form-input"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>
          <button
            className="btn btn-navy btn-sm"
            onClick={() => {
              setLoading(true);
              loadAnalytics(startDate, endDate);
            }}
          >
            <Filter size={14} /> Apply Filter
          </button>
          {(startDate || endDate) && (
            <button
              className="btn btn-outline btn-sm"
              onClick={() => {
                setStartDate('');
                setEndDate('');
                setLoading(true);
                loadAnalytics('', '');
              }}
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Summary Cards Row 1: Users & Appointments */}
      <div className="stats-grid">
        <div className="stat-card">
          <div>
            <div className="stat-label">Registered Patients</div>
            <div className="stat-value">{users?.total_patients ?? 0}</div>
            <div className="stat-sub">Active patient accounts</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--teal-50)', color: 'var(--teal-700)' }}>
            <Users size={20} />
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">Registered Doctors</div>
            <div className="stat-value">{users?.total_doctors ?? 0}</div>
            <div className="stat-sub">
              {users?.approved_doctors ?? 0} approved · {users?.pending_doctors ?? 0} pending
            </div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--blue-pale)', color: 'var(--blue)' }}>
            <Stethoscope size={20} />
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">Total Appointments</div>
            <div className="stat-value">{appts?.total ?? 0}</div>
            <div className="stat-sub">
              {appts?.completed ?? 0} completed · {appts?.cancelled ?? 0} cancelled
            </div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--surface-2)', color: 'var(--navy-900)' }}>
            <Calendar size={20} />
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">Missed / No-Show Rate</div>
            <div className="stat-value">{appts?.no_show_rate ?? 0}%</div>
            <div className="stat-sub">{appts?.missed ?? 0} missed appointments</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--amber-pale)', color: 'var(--amber)' }}>
            <Activity size={20} />
          </div>
        </div>
      </div>

      {/* Summary Cards Row 2: Simulated Revenue & Insurance */}
      <div className="grid-2" style={{ marginBottom: 20 }}>
        <div className="stat-card">
          <div>
            <div className="stat-label">Simulated Revenue (Demo)</div>
            <div className="stat-value">₹{(rev?.paid_amount ?? 0).toFixed(2)}</div>
            <div className="stat-sub">
              Unpaid: ₹{(rev?.unpaid_amount ?? 0).toFixed(2)} · {rev?.total_invoices ?? 0} invoices
            </div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--green-pale)', color: 'var(--green)' }}>
            <CreditCard size={20} />
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">Simulated Insurance Claims</div>
            <div className="stat-value">{claims?.total ?? 0}</div>
            <div className="stat-sub">
              {claims?.approved ?? 0} approved · {claims?.submitted ?? 0} pending ·{' '}
              {claims?.rejected ?? 0} rejected (₹{(claims?.total_amount ?? 0).toFixed(0)})
            </div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--blue-pale)', color: 'var(--blue)' }}>
            <Shield size={20} />
          </div>
        </div>
      </div>

      {/* Charts Row 1: Department Bar + Risk Pie */}
      <div className="grid-2" style={{ marginBottom: 20 }}>
        <div className="card">
          <div className="card-header">
            <div className="card-title">Department-Wise Appointments</div>
          </div>
          <div className="card-body" style={{ height: 280 }}>
            {(data?.department_stats || []).length === 0 ? (
              <EmptyState icon={<BarChart3 size={22} />} title="No appointments in selected range" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data?.department_stats || []} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="department" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="appointments" name="Appointments" fill="#0d9488" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div className="card-title">Predicted No-Show Risk Distribution</div>
          </div>
          <div className="card-body" style={{ height: 280 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data?.risk_distribution || []}
                  dataKey="count"
                  nameKey="tier"
                  cx="50%"
                  cy="50%"
                  outerRadius={90}
                  label
                >
                  {(data?.risk_distribution || []).map((entry, idx: number) => (
                    <Cell key={entry.tier} fill={RISK_COLORS[idx % RISK_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2: Monthly Trends Line + ML Model Comparison Bar */}
      <div className="grid-2" style={{ marginBottom: 20 }}>
        <div className="card">
          <div className="card-header">
            <div className="card-title">Monthly Appointment Trends</div>
          </div>
          <div className="card-body" style={{ height: 280 }}>
            {(data?.monthly_trends || []).length === 0 ? (
              <EmptyState icon={<Calendar size={22} />} title="No monthly data in selected range" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data?.monthly_trends || []} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="appointments"
                    name="Appointments"
                    stroke="#0f1e36"
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div className="card-title">ML Model Comparison (Synthetic Test Set)</div>
            {ml.selected_model && (
              <span className="badge badge-teal">Selected: {ml.selected_model}</span>
            )}
          </div>
          <div className="card-body" style={{ height: 280 }}>
            {mlChartData.length === 0 ? (
              <EmptyState icon={<Activity size={22} />} title="No ML metrics available" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={mlChartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="model" tick={{ fontSize: 11.5, fill: '#475569' }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#475569' }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="Accuracy" fill="#0f1e36" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Recall" fill="#0d9488" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="ROC-AUC" fill="#2563eb" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
