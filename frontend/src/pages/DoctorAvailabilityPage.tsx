import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, Loader2, Plus, Trash2 } from 'lucide-react';
import { apiFetch, getErrorMessage } from '../lib/api';
import { useToast } from '../lib/toast';
import { EmptyState, LoadingState } from '../components/ui';
import type { AvailabilityRule } from '../types';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default function DoctorAvailabilityPage({ token }: { token: string }) {
  const { showToast } = useToast();
  const [rules, setRules] = useState<AvailabilityRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [day, setDay] = useState(0);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('13:00');
  const [slotDuration, setSlotDuration] = useState(30);
  const [saving, setSaving] = useState(false);

  const loadRules = useCallback(() => {
    apiFetch<{ availability: AvailabilityRule[] }>('/appointments/availability/my', token)
      .then((d) => setRules(d.availability || []))
      .catch((err: unknown) =>
        showToast(getErrorMessage(err, 'Failed to load availability'), 'error')
      )
      .finally(() => setLoading(false));
  }, [token, showToast]);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/appointments/availability', token, {
        method: 'POST',
        body: JSON.stringify({
          day_of_week: Number(day),
          start_time: startTime,
          end_time: endTime,
          slot_duration: Number(slotDuration),
        }),
      });
      showToast('Availability slot rule added', 'success');
      setLoading(true);
      loadRules();
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to add availability'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/appointments/availability/${id}`, token, { method: 'DELETE' });
      showToast('Availability removed', 'info');
      setLoading(true);
      loadRules();
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to remove rule'), 'error');
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Manage Availability</h2>
          <p>Set your recurring weekly consultation hours for patient booking.</p>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <Plus size={17} /> Add Weekly Shift
            </div>
          </div>
          <form className="card-body" onSubmit={handleAdd}>
            <div className="form-group">
              <label className="form-label">Day of Week</label>
              <select
                className="form-select"
                value={day}
                onChange={(e) => setDay(Number(e.target.value))}
              >
                {DAYS.map((name, idx) => (
                  <option key={name} value={idx}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="form-group">
                <label className="form-label">Start Time</label>
                <input
                  className="form-input"
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">End Time</label>
                <input
                  className="form-input"
                  type="time"
                  required
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Slot Duration (Minutes)</label>
              <select
                className="form-select"
                value={slotDuration}
                onChange={(e) => setSlotDuration(Number(e.target.value))}
              >
                <option value={15}>15 minutes</option>
                <option value={30}>30 minutes</option>
                <option value={45}>45 minutes</option>
                <option value={60}>60 minutes</option>
              </select>
            </div>

            <button className="btn btn-teal" style={{ width: '100%' }} disabled={saving}>
              {saving ? <Loader2 size={15} className="spin" /> : <Plus size={15} />}
              Add Shift
            </button>
          </form>
        </div>

        <div className="card">
          <div className="card-header">
            <div className="card-title">
              <CalendarClock size={17} /> Configured Shifts ({rules.length})
            </div>
          </div>
          <div className="card-body" style={{ padding: 0 }}>
            {loading ? (
              <LoadingState label="Loading availability..." />
            ) : rules.length === 0 ? (
              <EmptyState
                icon={<CalendarClock size={22} />}
                title="No custom shifts configured"
                description="Default clinic hours (09:00–12:00 & 14:00–17:00) are used until you add shifts."
              />
            ) : (
              rules.map((r) => (
                <div
                  key={r.id}
                  style={{
                    padding: '14px 20px',
                    borderBottom: '1px solid var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, color: 'var(--navy-900)' }}>
                      {DAYS[r.day_of_week] ?? `Day ${r.day_of_week}`}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                      {r.start_time} – {r.end_time} · {r.slot_duration} min slots
                    </div>
                  </div>
                  <button
                    className="btn btn-outline btn-sm"
                    style={{ color: 'var(--red)' }}
                    onClick={() => handleDelete(r.id)}
                  >
                    <Trash2 size={14} /> Remove
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
