import React, { useCallback, useEffect, useState } from 'react';
import {
  BellRing,
  Calendar,
  CalendarDays,
  Check,
  Clock,
  FileText,
  List,
  Loader2,
  Pill,
  RefreshCw,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, getErrorMessage, initials } from '../lib/api';
import { useToast } from '../lib/toast';
import { ConfirmDialog, EmptyState, LoadingState, RiskBadge } from '../components/ui';
import type { AppointmentItem, PrescriptionItem, UserProfile, WaitlistItem } from '../types';

export default function AppointmentsPage({
  user,
  token,
}: {
  user: UserProfile;
  token: string;
}) {
  const { showToast } = useToast();
  const [viewMode, setViewMode] = useState<'table' | 'calendar' | 'waitlist'>('table');
  const [appts, setAppts] = useState<AppointmentItem[]>([]);
  const [waitlist, setWaitlist] = useState<WaitlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [riskFilter, setRiskFilter] = useState<'all' | 'low' | 'medium' | 'high'>('all');

  // Cancel confirmation
  const [cancelTarget, setCancelTarget] = useState<AppointmentItem | null>(null);
  const [acting, setActing] = useState(false);

  // Reschedule modal
  const [reschedTarget, setReschedTarget] = useState<AppointmentItem | null>(null);
  const [reschedDate, setReschedDate] = useState(
    new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10)
  );
  const [reschedSlots, setReschedSlots] = useState<{ time: string; available: boolean }[]>([]);
  const [reschedSlot, setReschedSlot] = useState('');

  // Doctor Notes & Prescription modal
  const [clinicalTarget, setClinicalTarget] = useState<AppointmentItem | null>(null);
  const [notesText, setNotesText] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [medications, setMedications] = useState('');
  const [instructions, setInstructions] = useState('');
  const [savingClinical, setSavingClinical] = useState(false);

  // Patient Prescription Viewer modal
  const [viewRx, setViewRx] = useState<PrescriptionItem | null>(null);

  const fetchAppts = useCallback(
    (notify = false) => {
      Promise.all([
        apiFetch<{ appointments: AppointmentItem[] }>('/appointments/', token),
        apiFetch<{ waitlist: WaitlistItem[] }>('/appointments/waitlist/my', token).catch(() => ({
          waitlist: [] as WaitlistItem[],
        })),
      ])
        .then(([d, w]) => {
          setAppts(d.appointments || []);
          setWaitlist(w.waitlist || []);
          if (notify) showToast('Schedule refreshed', 'info');
        })
        .catch((err: unknown) =>
          showToast(getErrorMessage(err, 'Failed to load appointments'), 'error')
        )
        .finally(() => setLoading(false));
    },
    [token, showToast]
  );

  const handleLeaveWaitlist = async (id: string) => {
    try {
      await apiFetch(`/appointments/waitlist/${id}`, token, { method: 'DELETE' });
      showToast('Removed from waiting list', 'info');
      setLoading(true);
      fetchAppts(false);
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to remove waitlist entry'), 'error');
    }
  };

  useEffect(() => {
    fetchAppts(false);
  }, [fetchAppts]);

  useEffect(() => {
    if (!reschedTarget || !reschedDate) return;
    let active = true;
    apiFetch<{ slots: { time: string; available: boolean }[] }>(
      `/appointments/doctors/${reschedTarget.doctorId}/availability?date=${reschedDate}`,
      token
    )
      .then((d) => {
        if (active) setReschedSlots(d.slots || []);
      })
      .catch(() => {
        if (active) setReschedSlots([]);
      });
    return () => {
      active = false;
    };
  }, [reschedTarget, reschedDate, token]);

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setActing(true);
    try {
      await apiFetch(`/appointments/${cancelTarget.id}/cancel`, token, { method: 'PATCH' });
      showToast('Appointment cancelled', 'success');
      setCancelTarget(null);
      setLoading(true);
      fetchAppts(false);
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Cancel failed'), 'error');
    } finally {
      setActing(false);
    }
  };

  const handleReschedule = async () => {
    if (!reschedTarget || !reschedSlot) return;
    setActing(true);
    const [time, period] = reschedSlot.split(' ');
    const [hh, mm] = time.split(':').map(Number);
    const hour =
      period === 'PM' && hh !== 12 ? hh + 12 : period === 'AM' && hh === 12 ? 0 : hh;
    const start = new Date(
      `${reschedDate}T${String(hour).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`
    );
    const end = new Date(start.getTime() + 30 * 60000);
    try {
      await apiFetch(`/appointments/${reschedTarget.id}/reschedule`, token, {
        method: 'PATCH',
        body: JSON.stringify({ start_time: start.toISOString(), end_time: end.toISOString() }),
      });
      showToast(`Rescheduled to ${reschedDate} at ${reschedSlot}`, 'success');
      setReschedTarget(null);
      setLoading(true);
      fetchAppts(false);
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Reschedule failed'), 'error');
    } finally {
      setActing(false);
    }
  };

  const handleStatusChange = async (id: string, action: 'confirm' | 'complete') => {
    try {
      await apiFetch(`/appointments/${id}/${action}`, token, { method: 'PATCH' });
      showToast(
        action === 'confirm' ? 'Appointment confirmed' : 'Appointment marked completed',
        'success'
      );
      setLoading(true);
      fetchAppts(false);
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Update failed'), 'error');
    }
  };

  const handleSendReminder = async (id: string) => {
    try {
      await apiFetch(`/appointments/${id}/remind`, token, { method: 'POST' });
      showToast('Supportive reminder & reschedule option sent to patient', 'success');
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to send reminder'), 'error');
    }
  };

  const openClinicalModal = async (appt: AppointmentItem) => {
    setClinicalTarget(appt);
    setNotesText(appt.consultationNotes || '');
    setDiagnosis('');
    setMedications('');
    setInstructions('');
    if (appt.hasPrescription) {
      try {
        const rx = await apiFetch<PrescriptionItem>(`/appointments/${appt.id}/prescription`, token);
        setDiagnosis(rx.diagnosis || '');
        setMedications(rx.medications || '');
        setInstructions(rx.instructions || '');
      } catch {
        // ignore if none
      }
    }
  };

  const saveClinical = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clinicalTarget) return;
    setSavingClinical(true);
    try {
      await apiFetch(`/appointments/${clinicalTarget.id}/notes`, token, {
        method: 'PATCH',
        body: JSON.stringify({ notes: notesText }),
      });
      if (diagnosis.trim() && medications.trim()) {
        await apiFetch(`/appointments/${clinicalTarget.id}/prescription`, token, {
          method: 'POST',
          body: JSON.stringify({ diagnosis, medications, instructions }),
        });
      }
      showToast('Consultation notes & prescription saved', 'success');
      setClinicalTarget(null);
      setLoading(true);
      fetchAppts(false);
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to save clinical details'), 'error');
    } finally {
      setSavingClinical(false);
    }
  };

  const openRxViewer = async (appt: AppointmentItem) => {
    try {
      const rx = await apiFetch<PrescriptionItem>(`/appointments/${appt.id}/prescription`, token);
      setViewRx(rx);
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'No prescription available yet'), 'info');
    }
  };

  const filtered = appts.filter((a) => {
    const q = search.toLowerCase();
    const matchesQuery =
      (a.doctorName || '').toLowerCase().includes(q) ||
      (a.patientName || '').toLowerCase().includes(q) ||
      (a.date || '').includes(q);
    const matchesRisk = riskFilter === 'all' || a.riskLevel === riskFilter;
    return matchesQuery && matchesRisk;
  });

  const statusBadge = (s: string) => {
    if (s === 'Confirmed') return 'badge-teal';
    if (s === 'Completed') return 'badge-green';
    if (s === 'Cancelled') return 'badge-red';
    return 'badge-navy';
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>
            {user.role === 'doctor'
              ? 'Patient Schedule'
              : user.role === 'admin'
                ? 'All Clinic Appointments'
                : 'My Appointments'}
          </h2>
          <p>Calendar & appointment history with overlap protection, waitlist, and ML risk tiers.</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            className={`btn btn-sm ${viewMode === 'table' ? 'btn-navy' : 'btn-outline'}`}
            onClick={() => setViewMode('table')}
          >
            <List size={14} /> History
          </button>
          <button
            className={`btn btn-sm ${viewMode === 'calendar' ? 'btn-navy' : 'btn-outline'}`}
            onClick={() => setViewMode('calendar')}
          >
            <CalendarDays size={14} /> Calendar
          </button>
          <button
            className={`btn btn-sm ${viewMode === 'waitlist' ? 'btn-navy' : 'btn-outline'}`}
            onClick={() => setViewMode('waitlist')}
          >
            <Clock size={14} /> Waitlist ({waitlist.length})
          </button>
          <button
            className="btn btn-outline btn-sm"
            onClick={() => {
              setLoading(true);
              fetchAppts(true);
            }}
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 18, padding: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
          <div className="search-wrap" style={{ flex: '1 1 260px' }}>
            <Search size={16} />
            <input
              className="form-input"
              placeholder="Search by doctor, patient, or date..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="form-select"
            style={{ width: 'auto', minWidth: 160 }}
            value={riskFilter}
            onChange={(e) =>
              setRiskFilter(e.target.value as 'all' | 'low' | 'medium' | 'high')
            }
          >
            <option value="all">All Risk Tiers</option>
            <option value="low">Low Risk</option>
            <option value="medium">Medium Risk</option>
            <option value="high">High Risk</option>
          </select>
        </div>
      </div>

      {viewMode === 'waitlist' ? (
        <div className="card">
          <div className="card-header">
            <div className="card-title">Waiting List ({waitlist.length})</div>
          </div>
          <div className="card-body" style={{ padding: 0 }}>
            {loading ? (
              <LoadingState label="Loading waiting list..." />
            ) : waitlist.length === 0 ? (
              <EmptyState
                icon={<Clock size={22} />}
                title="No waiting list entries"
                description="Join a doctor's waiting list from Book Appointment to get notified when a slot is cancelled."
              />
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{user.role === 'doctor' ? 'Patient' : 'Doctor'}</th>
                      <th>Preferred Date</th>
                      <th>Status</th>
                      <th>Notes</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {waitlist.map((w) => (
                      <tr key={w.id}>
                        <td style={{ fontWeight: 600 }}>
                          {user.role === 'doctor' ? w.patient_name : w.doctor_name}
                        </td>
                        <td>{w.preferred_date}</td>
                        <td>
                          <span className={`badge ${w.status === 'Notified' ? 'badge-green' : 'badge-amber'}`}>
                            {w.status}
                          </span>
                        </td>
                        <td style={{ color: 'var(--muted)', fontSize: 13 }}>{w.notes || '—'}</td>
                        <td>
                          {user.role === 'patient' && (
                            <button
                              className="btn btn-outline btn-sm"
                              style={{ color: 'var(--red)' }}
                              onClick={() => handleLeaveWaitlist(w.id)}
                            >
                              <Trash2 size={13} /> Leave
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : viewMode === 'calendar' ? (
        loading ? (
          <LoadingState label="Loading calendar..." />
        ) : filtered.length === 0 ? (
          <div className="card">
            <EmptyState
              icon={<CalendarDays size={22} />}
              title="No appointments on calendar"
              description="Try clearing your search filter or book a new appointment."
            />
          </div>
        ) : (
          <div className="grid-2">
            {Object.entries(
              filtered.reduce((acc: Record<string, AppointmentItem[]>, a) => {
                (acc[a.date] = acc[a.date] || []).push(a);
                return acc;
              }, {})
            ).map(([dateKey, dayAppts]) => (
              <div key={dateKey} className="card">
                <div className="card-header">
                  <div className="card-title">
                    <CalendarDays size={16} color="var(--teal-600)" /> {dateKey}
                  </div>
                  <span className="badge badge-navy">{dayAppts.length} slot(s)</span>
                </div>
                <div className="card-body" style={{ padding: 0 }}>
                  {dayAppts.map((a) => (
                    <div
                      key={a.id}
                      style={{
                        padding: '14px 18px',
                        borderBottom: '1px solid var(--border)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, color: 'var(--navy-900)', fontSize: 14 }}>
                          {a.time} · {user.role === 'patient' ? a.doctorName : a.patientName}
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--muted)', marginTop: 2 }}>
                          <span className={`badge ${statusBadge(a.status)}`}>{a.status}</span>
                        </div>
                      </div>
                      <RiskBadge score={a.riskScore} level={a.riskLevel} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
      <div className="card">
        <div className="card-header">
          <div className="card-title">Appointments ({filtered.length})</div>
        </div>
        <div className="card-body" style={{ padding: 0 }}>
          {loading ? (
            <LoadingState label="Loading appointments..." />
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={<Calendar size={22} />}
              title="No matching appointments"
              description="Try clearing your search filter or book a new appointment."
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{user.role === 'patient' ? 'Doctor' : 'Patient'}</th>
                    {user.role === 'admin' && <th>Doctor</th>}
                    <th>Date & Time</th>
                    <th>Status</th>
                    <th>No-Show Risk</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((a) => {
                    const primaryName = user.role === 'patient' ? a.doctorName : a.patientName;
                    const isCancelled = a.status === 'Cancelled';
                    const isCompleted = a.status === 'Completed';
                    return (
                      <tr key={a.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <div
                              className="user-avatar"
                              style={{ background: 'var(--navy-800)', width: 34, height: 34, fontSize: 12 }}
                            >
                              {initials(primaryName)}
                            </div>
                            <div>
                              <div style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{primaryName}</div>
                              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                                {a.doctorSpecialty || a.type}
                              </div>
                            </div>
                          </div>
                        </td>
                        {user.role === 'admin' && <td>{a.doctorName}</td>}
                        <td>
                          <div style={{ fontWeight: 500 }}>{a.date}</div>
                          <div style={{ fontSize: 12, color: 'var(--muted)' }}>{a.time}</div>
                        </td>
                        <td>
                          <span className={`badge ${statusBadge(a.status)}`}>{a.status}</span>
                        </td>
                        <td>
                          <RiskBadge score={a.riskScore} level={a.riskLevel} />
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {user.role === 'patient' && !isCancelled && !isCompleted && (
                              <>
                                <button
                                  className="btn btn-outline btn-sm"
                                  onClick={() => {
                                    setReschedSlot('');
                                    setReschedTarget(a);
                                  }}
                                >
                                  Reschedule
                                </button>
                                <button
                                  className="btn btn-outline btn-sm"
                                  style={{ color: 'var(--red)', borderColor: '#fecaca' }}
                                  onClick={() => setCancelTarget(a)}
                                >
                                  <XCircle size={13} /> Cancel
                                </button>
                              </>
                            )}
                            {user.role === 'patient' && a.hasPrescription && (
                              <button
                                className="btn btn-teal btn-sm"
                                onClick={() => openRxViewer(a)}
                              >
                                <Pill size={13} /> Prescription
                              </button>
                            )}

                            {user.role === 'doctor' && !isCancelled && (
                              <>
                                {a.status === 'Booked' && (
                                  <button
                                    className="btn btn-teal btn-sm"
                                    onClick={() => handleStatusChange(a.id, 'confirm')}
                                  >
                                    <Check size={13} /> Confirm
                                  </button>
                                )}
                                {!isCompleted && (
                                  <button
                                    className="btn btn-outline btn-sm"
                                    onClick={() => handleStatusChange(a.id, 'complete')}
                                  >
                                    Complete
                                  </button>
                                )}
                                <button
                                  className="btn btn-navy btn-sm"
                                  onClick={() => openClinicalModal(a)}
                                >
                                  <FileText size={13} /> Notes / Rx
                                </button>
                                {!isCompleted && (
                                  <button
                                    className="btn btn-outline btn-sm"
                                    onClick={() => handleSendReminder(a.id)}
                                    title="Send supportive reminder and rescheduling option"
                                  >
                                    <BellRing size={13} /> Remind
                                  </button>
                                )}
                                {!isCompleted && (
                                  <button
                                    className="btn btn-outline btn-sm"
                                    style={{ color: 'var(--red)', borderColor: '#fecaca' }}
                                    onClick={() => setCancelTarget(a)}
                                  >
                                    Cancel
                                  </button>
                                )}
                              </>
                            )}

                            {user.role === 'admin' && !isCancelled && !isCompleted && (
                              <button
                                className="btn btn-outline btn-sm"
                                style={{ color: 'var(--red)', borderColor: '#fecaca' }}
                                onClick={() => setCancelTarget(a)}
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      )}

      {/* Cancel Confirmation */}
      <ConfirmDialog
        open={!!cancelTarget}
        title="Cancel Appointment"
        message={`Are you sure you want to cancel the appointment on ${cancelTarget?.date} at ${cancelTarget?.time}?`}
        confirmLabel="Cancel Appointment"
        danger
        loading={acting}
        onConfirm={handleCancel}
        onCancel={() => setCancelTarget(null)}
      />

      {/* Reschedule Modal */}
      {reschedTarget && (
        <div className="modal-backdrop" onClick={() => setReschedTarget(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ fontSize: 17 }}>Reschedule with {reschedTarget.doctorName}</h3>
              <button
                onClick={() => setReschedTarget(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)' }}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label className="form-label">New Date</label>
                <input
                  className="form-input"
                  type="date"
                  min={new Date().toISOString().slice(0, 10)}
                  value={reschedDate}
                  onChange={(e) => {
                    setReschedSlot('');
                    setReschedDate(e.target.value);
                  }}
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Available Time Slots</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  {reschedSlots.map((s) => (
                    <button
                      key={s.time}
                      type="button"
                      disabled={!s.available}
                      onClick={() => setReschedSlot(s.time)}
                      style={{
                        padding: '8px 6px',
                        borderRadius: 8,
                        border: `1.5px solid ${reschedSlot === s.time ? 'var(--teal-600)' : 'var(--border)'}`,
                        background: !s.available
                          ? 'var(--surface-2)'
                          : reschedSlot === s.time
                            ? 'var(--teal-50)'
                            : 'white',
                        color: !s.available
                          ? 'var(--subtle)'
                          : reschedSlot === s.time
                            ? 'var(--teal-700)'
                            : 'var(--ink-2)',
                        fontSize: 12.5,
                        fontWeight: 600,
                        cursor: s.available ? 'pointer' : 'not-allowed',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 4,
                      }}
                    >
                      <Clock size={12} /> {s.time}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-outline btn-sm" onClick={() => setReschedTarget(null)}>
                Close
              </button>
              <button
                className="btn btn-teal btn-sm"
                disabled={!reschedSlot || acting}
                onClick={handleReschedule}
              >
                {acting ? <Loader2 size={14} className="spin" /> : null}
                Confirm Reschedule
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Doctor Clinical Notes & Prescription Modal */}
      {clinicalTarget && (
        <div className="modal-backdrop" onClick={() => setClinicalTarget(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ fontSize: 17 }}>Consultation Notes & Prescription</h3>
                <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                  Patient: {clinicalTarget.patientName} · {clinicalTarget.date}
                </div>
              </div>
              <button
                onClick={() => setClinicalTarget(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)' }}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={saveClinical}>
              <div className="modal-body">
                <div className="form-group">
                  <label className="form-label">Consultation Notes</label>
                  <textarea
                    className="form-textarea"
                    rows={3}
                    placeholder="Clinical observations, vitals, follow-up notes..."
                    value={notesText}
                    onChange={(e) => setNotesText(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Diagnosis (Required to issue prescription)</label>
                  <input
                    className="form-input"
                    placeholder="e.g. Seasonal Allergic Rhinitis"
                    value={diagnosis}
                    onChange={(e) => setDiagnosis(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Medications & Dosage</label>
                  <textarea
                    className="form-textarea"
                    rows={3}
                    placeholder="e.g. Cetirizine 10mg once daily at bedtime for 5 days"
                    value={medications}
                    onChange={(e) => setMedications(e.target.value)}
                  />
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Patient Instructions</label>
                  <textarea
                    className="form-textarea"
                    rows={2}
                    placeholder="Rest, hydration, follow-up guidance..."
                    value={instructions}
                    onChange={(e) => setInstructions(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setClinicalTarget(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-teal btn-sm" disabled={savingClinical}>
                  {savingClinical ? <Loader2 size={14} className="spin" /> : null}
                  Save Notes & Prescription
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Patient Prescription Viewer */}
      {viewRx && (
        <div className="modal-backdrop" onClick={() => setViewRx(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ fontSize: 17 }}>Doctor Prescription</h3>
                <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                  {viewRx.doctor_name} ({viewRx.doctor_specialty})
                </div>
              </div>
              <button
                onClick={() => setViewRx(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)' }}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>Diagnosis</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--navy-900)' }}>
                  {viewRx.diagnosis}
                </div>
              </div>
              <div style={{ marginBottom: 12 }}>
                <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>Medications</div>
                <pre
                  style={{
                    whiteSpace: 'pre-wrap',
                    fontFamily: 'inherit',
                    background: 'var(--surface)',
                    padding: 12,
                    borderRadius: 8,
                    marginTop: 4,
                    fontSize: 13.5,
                  }}
                >
                  {viewRx.medications}
                </pre>
              </div>
              {viewRx.instructions && (
                <div style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>
                    Instructions
                  </div>
                  <div style={{ fontSize: 13.5, marginTop: 4 }}>{viewRx.instructions}</div>
                </div>
              )}
              {viewRx.consultation_notes && (
                <div>
                  <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>
                    Consultation Notes
                  </div>
                  <div style={{ fontSize: 13.5, color: 'var(--ink-2)', marginTop: 4 }}>
                    {viewRx.consultation_notes}
                  </div>
                </div>
              )}
            </div>
            <div className="modal-footer">
              <button className="btn btn-teal btn-sm" onClick={() => setViewRx(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
