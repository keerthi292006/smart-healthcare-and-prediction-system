import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  Edit3,
  Footprints,
  HeartPulse,
  Info,
  Loader2,
  Moon,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { apiFetch, getErrorMessage } from '../lib/api';
import { useToast } from '../lib/toast';
import { ConfirmDialog, EmptyState, LoadingState } from './ui';

interface LifestyleEntry {
  id: string;
  logged_at: string;
  date: string;
  steps: number;
  sleep_hours: number;
  heart_rate: number;
  journal_note: string;
  recommendations: string[];
}

interface LifestyleSummary {
  days: number;
  entry_count: number;
  total_steps: number;
  avg_steps: number;
  avg_sleep_hours: number;
  avg_heart_rate: number;
}

export default function LifestyleTracker({ token }: { token: string }) {
  const { showToast } = useToast();

  // Form state
  const [steps, setSteps] = useState('7500');
  const [sleepHours, setSleepHours] = useState('7.5');
  const [heartRate, setHeartRate] = useState('72');
  const [journalNote, setJournalNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // History & period state
  const [days, setDays] = useState<7 | 30>(7);
  const [entries, setEntries] = useState<LifestyleEntry[]>([]);
  const [summary, setSummary] = useState<LifestyleSummary | null>(null);
  const [wellnessInfo, setWellnessInfo] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  // Edit & Delete state
  const [editTarget, setEditTarget] = useState<LifestyleEntry | null>(null);
  const [editSteps, setEditSteps] = useState('');
  const [editSleep, setEditSleep] = useState('');
  const [editHr, setEditHr] = useState('');
  const [editNote, setEditNote] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<LifestyleEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadHistory = useCallback(
    (periodDays: 7 | 30) => {
      apiFetch<{
        summary: LifestyleSummary;
        wellness_info: string[];
        entries: LifestyleEntry[];
      }>(`/lifestyle/history?days=${periodDays}`, token)
        .then((d) => {
          setSummary(d.summary);
          setWellnessInfo(d.wellness_info || []);
          setEntries(d.entries || []);
        })
        .catch((err: unknown) =>
          showToast(getErrorMessage(err, 'Failed to load lifestyle history'), 'error')
        )
        .finally(() => setLoading(false));
    },
    [token, showToast]
  );

  useEffect(() => {
    loadHistory(days);
  }, [days, loadHistory]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiFetch<LifestyleEntry>('/lifestyle/analyze', token, {
        method: 'POST',
        body: JSON.stringify({
          steps: Number(steps),
          sleep_hours: Number(sleepHours),
          heart_rate: Number(heartRate),
          journal_note: journalNote,
        }),
      });
      showToast('Wellness entry recorded', 'success');
      setJournalNote('');
      setLoading(true);
      loadHistory(days);
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to save entry'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const openEdit = (entry: LifestyleEntry) => {
    setEditTarget(entry);
    setEditSteps(String(entry.steps));
    setEditSleep(String(entry.sleep_hours));
    setEditHr(String(entry.heart_rate));
    setEditNote(entry.journal_note || '');
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget) return;
    setSavingEdit(true);
    try {
      await apiFetch(`/lifestyle/${editTarget.id}`, token, {
        method: 'PUT',
        body: JSON.stringify({
          steps: Number(editSteps),
          sleep_hours: Number(editSleep),
          heart_rate: Number(editHr),
          journal_note: editNote,
        }),
      });
      showToast('Entry updated', 'success');
      setEditTarget(null);
      setLoading(true);
      loadHistory(days);
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to update entry'), 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/lifestyle/${deleteTarget.id}`, token, { method: 'DELETE' });
      showToast('Entry deleted', 'info');
      setDeleteTarget(null);
      setLoading(true);
      loadHistory(days);
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to delete entry'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const chartData = [...entries].reverse().map((e) => ({
    date: e.logged_at.slice(5, 16),
    steps: e.steps,
    sleep: e.sleep_hours,
    hr: e.heart_rate,
  }));

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Lifestyle Health Tracker</h2>
          <p>Record daily steps, sleep duration, resting heart rate, and wellness journal notes.</p>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            className={`btn btn-sm ${days === 7 ? 'btn-navy' : 'btn-outline'}`}
            onClick={() => {
              setLoading(true);
              setDays(7);
            }}
          >
            Weekly (7 Days)
          </button>
          <button
            className={`btn btn-sm ${days === 30 ? 'btn-navy' : 'btn-outline'}`}
            onClick={() => {
              setLoading(true);
              setDays(30);
            }}
          >
            Monthly (30 Days)
          </button>
        </div>
      </div>

      {/* Period Summary KPIs */}
      <div className="stats-grid">
        <div className="stat-card">
          <div>
            <div className="stat-label">Logged Entries</div>
            <div className="stat-value">{summary?.entry_count ?? 0}</div>
            <div className="stat-sub">Last {days} days</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--teal-50)', color: 'var(--teal-700)' }}>
            <Activity size={20} />
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">Avg. Daily Steps</div>
            <div className="stat-value">{summary ? summary.avg_steps.toLocaleString() : '0'}</div>
            <div className="stat-sub">Total: {summary?.total_steps.toLocaleString() ?? 0}</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--green-pale)', color: 'var(--green)' }}>
            <Footprints size={20} />
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">Avg. Sleep</div>
            <div className="stat-value">{summary?.avg_sleep_hours ?? 0} hrs</div>
            <div className="stat-sub">Last {days} days</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--blue-pale)', color: 'var(--blue)' }}>
            <Moon size={20} />
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">Avg. Resting HR</div>
            <div className="stat-value">{summary?.avg_heart_rate ?? 0} bpm</div>
            <div className="stat-sub">Last {days} days</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--amber-pale)', color: 'var(--amber)' }}>
            <HeartPulse size={20} />
          </div>
        </div>
      </div>

      {/* Form + General Wellness Info */}
      <div className="grid-2" style={{ marginBottom: 20 }}>
        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <Plus size={17} /> Record Daily Metrics & Journal
            </div>
          </div>
          <form className="card-body" onSubmit={handleCreate}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
              <div className="form-group">
                <label className="form-label">Steps</label>
                <input
                  className="form-input"
                  type="number"
                  min={0}
                  max={100000}
                  required
                  value={steps}
                  onChange={(e) => setSteps(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Sleep (hrs)</label>
                <input
                  className="form-input"
                  type="number"
                  step="0.5"
                  min={0}
                  max={24}
                  required
                  value={sleepHours}
                  onChange={(e) => setSleepHours(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Resting HR</label>
                <input
                  className="form-input"
                  type="number"
                  min={30}
                  max={220}
                  required
                  value={heartRate}
                  onChange={(e) => setHeartRate(e.target.value)}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">
                <BookOpen size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                Daily Wellness Journal (Optional)
              </label>
              <textarea
                className="form-textarea"
                rows={2}
                placeholder="How did you feel today? Energy, hydration, mood, or walk notes..."
                value={journalNote}
                onChange={(e) => setJournalNote(e.target.value)}
              />
            </div>

            <button className="btn btn-teal" style={{ width: '100%' }} disabled={submitting}>
              {submitting ? <Loader2 size={15} className="spin" /> : <Plus size={15} />}
              {submitting ? 'Saving...' : 'Save Daily Entry'}
            </button>
          </form>
        </div>

        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <Info size={17} color="var(--teal-600)" /> General Wellness Information
            </div>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {wellnessInfo.map((item, idx) => (
              <div
                key={idx}
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: idx === wellnessInfo.length - 1 ? 'var(--teal-50)' : 'var(--surface)',
                  border: '1px solid var(--border)',
                  fontSize: 13.5,
                  color: 'var(--ink-2)',
                }}
              >
                {item}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive Bar & Line Charts */}
      <div className="grid-2" style={{ marginBottom: 20 }}>
        <div className="card">
          <div className="card-header">
            <div className="card-title">Daily Steps (Bar Chart)</div>
            <span className="badge badge-teal">Last {days} days</span>
          </div>
          <div className="card-body" style={{ height: 270 }}>
            {loading ? (
              <LoadingState label="Loading steps chart..." />
            ) : chartData.length === 0 ? (
              <EmptyState icon={<Footprints size={22} />} title="No step entries in this period" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="steps" name="Steps" fill="#0d9488" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div className="card-title">Sleep & Resting Heart Rate (Line Chart)</div>
            <span className="badge badge-navy">Last {days} days</span>
          </div>
          <div className="card-body" style={{ height: 270 }}>
            {loading ? (
              <LoadingState label="Loading trend chart..." />
            ) : chartData.length === 0 ? (
              <EmptyState icon={<HeartPulse size={22} />} title="No sleep/HR entries in this period" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11, fill: '#2563eb' }} />
                  <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 11, fill: '#d97706' }} />
                  <Tooltip />
                  <Legend />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="sleep"
                    name="Sleep (hrs)"
                    stroke="#2563eb"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="hr"
                    name="Resting HR (bpm)"
                    stroke="#d97706"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* History Table with Edit & Delete */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">Activity & Journal History ({entries.length})</div>
        </div>
        <div className="card-body" style={{ padding: 0 }}>
          {loading ? (
            <LoadingState label="Loading entries..." />
          ) : entries.length === 0 ? (
            <EmptyState
              icon={<Activity size={22} />}
              title="No entries recorded"
              description="Use the form above to record your daily steps, sleep, resting heart rate, and journal notes."
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Date & Time</th>
                    <th>Steps</th>
                    <th>Sleep</th>
                    <th>Resting HR</th>
                    <th>Journal Note</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr key={entry.id}>
                      <td style={{ fontSize: 13, color: 'var(--muted)' }}>{entry.logged_at}</td>
                      <td style={{ fontWeight: 700 }}>{entry.steps.toLocaleString()}</td>
                      <td>{entry.sleep_hours} hrs</td>
                      <td>{entry.heart_rate} bpm</td>
                      <td style={{ maxWidth: 280, fontSize: 13, color: 'var(--ink-2)' }}>
                        {entry.journal_note || '—'}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            className="btn btn-outline btn-sm"
                            onClick={() => openEdit(entry)}
                          >
                            <Edit3 size={13} /> Edit
                          </button>
                          <button
                            className="btn btn-outline btn-sm"
                            style={{ color: 'var(--red)', borderColor: '#fecaca' }}
                            onClick={() => setDeleteTarget(entry)}
                          >
                            <Trash2 size={13} /> Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Edit Entry Modal */}
      {editTarget && (
        <div className="modal-backdrop" onClick={() => setEditTarget(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ fontSize: 17 }}>Edit Tracker Entry</h3>
              <button
                onClick={() => setEditTarget(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)' }}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleUpdate}>
              <div className="modal-body">
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
                  <div className="form-group">
                    <label className="form-label">Steps</label>
                    <input
                      className="form-input"
                      type="number"
                      min={0}
                      max={100000}
                      required
                      value={editSteps}
                      onChange={(e) => setEditSteps(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Sleep (hrs)</label>
                    <input
                      className="form-input"
                      type="number"
                      step="0.5"
                      min={0}
                      max={24}
                      required
                      value={editSleep}
                      onChange={(e) => setEditSleep(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Resting HR</label>
                    <input
                      className="form-input"
                      type="number"
                      min={30}
                      max={220}
                      required
                      value={editHr}
                      onChange={(e) => setEditHr(e.target.value)}
                    />
                  </div>
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Journal Note</label>
                  <textarea
                    className="form-textarea"
                    rows={3}
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setEditTarget(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-teal btn-sm" disabled={savingEdit}>
                  {savingEdit ? <Loader2 size={14} className="spin" /> : null}
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Lifestyle Entry"
        message={`Delete the lifestyle entry logged on ${deleteTarget?.logged_at}?`}
        confirmLabel="Delete"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
