import { useEffect, useState } from 'react';
import { CalendarPlus, Clock, Loader2, Search, Stethoscope, X } from 'lucide-react';
import { apiFetch, getErrorMessage, initials } from '../lib/api';
import { useToast } from '../lib/toast';
import { ConfirmDialog, EmptyState, LoadingState } from '../components/ui';
import type { DoctorSummary } from '../types';

interface SlotItem {
  time: string;
  available: boolean;
}

export default function FindDoctorsPage({ token }: { token: string }) {
  const { showToast } = useToast();
  const [doctors, setDoctors] = useState<DoctorSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [specFilter, setSpecFilter] = useState('All Specialties');

  // Booking modal state
  const [selDoctor, setSelDoctor] = useState<DoctorSummary | null>(null);
  const [selDate, setSelDate] = useState(
    new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)
  );
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selSlot, setSelSlot] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [booking, setBooking] = useState(false);
  const [joiningWaitlist, setJoiningWaitlist] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<{ doctors: DoctorSummary[] }>('/appointments/doctors', token)
      .then((d) => {
        if (active) setDoctors(d.doctors || []);
      })
      .catch((err: unknown) => showToast(getErrorMessage(err, 'Failed to load doctors'), 'error'))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token, showToast]);

  useEffect(() => {
    if (!selDoctor || !selDate) return;
    let active = true;
    apiFetch<{ slots: SlotItem[] }>(
      `/appointments/doctors/${selDoctor.id}/availability?date=${selDate}`,
      token
    )
      .then((d) => {
        if (active) setSlots(d.slots || []);
      })
      .catch(() => {
        if (active) setSlots([]);
      })
      .finally(() => {
        if (active) setLoadingSlots(false);
      });
    return () => {
      active = false;
    };
  }, [selDoctor, selDate, token]);

  const specialties = [
    'All Specialties',
    ...Array.from(new Set(doctors.map((d) => d.specialty || 'General Practice'))),
  ];

  const filtered = doctors.filter((d) => {
    const q = search.toLowerCase();
    const spec = d.specialty || 'General Practice';
    return (
      (d.name.toLowerCase().includes(q) || spec.toLowerCase().includes(q)) &&
      (specFilter === 'All Specialties' || spec === specFilter)
    );
  });

  const openModal = (doc: DoctorSummary) => {
    setLoadingSlots(true);
    setSelDoctor(doc);
    setSelSlot('');
    setNotes('');
  };

  const confirmBooking = async () => {
    if (!selDoctor || !selSlot) return;
    setBooking(true);
    const [time, period] = selSlot.split(' ');
    const [hh, mm] = time.split(':').map(Number);
    const hour =
      period === 'PM' && hh !== 12 ? hh + 12 : period === 'AM' && hh === 12 ? 0 : hh;
    const start = new Date(
      `${selDate}T${String(hour).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`
    );
    const end = new Date(start.getTime() + 30 * 60000);

    try {
      const data = await apiFetch<{ risk_score: number | null; risk_tier: string }>(
        '/appointments/book',
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            doctor_id: selDoctor.id,
            start_time: start.toISOString(),
            end_time: end.toISOString(),
            notes,
          }),
        }
      );
      const riskMsg =
        data.risk_score !== null && data.risk_score !== undefined
          ? `No-show risk: ${Math.round(data.risk_score * 100)}%`
          : 'Prediction unavailable';
      showToast(
        `Booked with ${selDoctor.name} on ${selDate} at ${selSlot} (${riskMsg})`,
        'success'
      );
      setConfirmOpen(false);
      setSelDoctor(null);
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Booking failed'), 'error');
    } finally {
      setBooking(false);
    }
  };

  const joinWaitlist = async () => {
    if (!selDoctor || !selDate) return;
    setJoiningWaitlist(true);
    try {
      const res = await apiFetch<{ message: string }>('/appointments/waitlist', token, {
        method: 'POST',
        body: JSON.stringify({
          doctor_id: selDoctor.id,
          preferred_date: selDate,
          notes,
        }),
      });
      showToast(res.message || 'Added to waiting list', 'success');
      setSelDoctor(null);
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Could not join waiting list'), 'error');
    } finally {
      setJoiningWaitlist(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Book an Appointment</h2>
          <p>Search approved doctors by specialization, view real-time availability, and book.</p>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 20, padding: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <div className="search-wrap" style={{ flex: '1 1 260px' }}>
            <Search size={16} />
            <input
              className="form-input"
              placeholder="Search doctors by name or specialty..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="form-select"
            style={{ width: 'auto', minWidth: 180 }}
            value={specFilter}
            onChange={(e) => setSpecFilter(e.target.value)}
          >
            {specialties.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading approved doctors..." />
      ) : filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Stethoscope size={22} />}
            title="No doctors found"
            description="Try adjusting your search query or specialty filter."
          />
        </div>
      ) : (
        <div className="grid-3">
          {filtered.map((doc) => (
            <div key={doc.id} className="card" style={{ display: 'flex', flexDirection: 'column' }}>
              <div className="card-body" style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                  <div
                    className="user-avatar"
                    style={{
                      width: 46,
                      height: 46,
                      fontSize: 15,
                      background: 'linear-gradient(135deg, var(--navy-800), var(--teal-600))',
                    }}
                  >
                    {initials(doc.name)}
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15.5, color: 'var(--navy-900)' }}>
                      {doc.name}
                    </div>
                    <span className="badge badge-teal" style={{ marginTop: 4 }}>
                      {doc.specialty || 'General Practice'}
                    </span>
                  </div>
                </div>

                <p style={{ fontSize: 13.5, color: 'var(--muted)', minHeight: 40 }}>
                  {doc.bio || 'Verified specialist available for consultations.'}
                </p>

                <div style={{ fontSize: 12.5, color: 'var(--ink-2)', marginTop: 12, fontWeight: 600 }}>
                  Experience: {doc.experience_years ? `${doc.experience_years} years` : 'Verified'}
                </div>
              </div>

              <div
                style={{
                  padding: '12px 20px',
                  borderTop: '1px solid var(--border)',
                  background: 'var(--surface)',
                }}
              >
                <button
                  className="btn btn-teal"
                  style={{ width: '100%' }}
                  onClick={() => openModal(doc)}
                >
                  <CalendarPlus size={16} /> View Availability & Book
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Booking Modal */}
      {selDoctor && (
        <div className="modal-backdrop" onClick={() => setSelDoctor(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ fontSize: 17 }}>Book with {selDoctor.name}</h3>
                <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                  {selDoctor.specialty || 'General Practice'}
                </div>
              </div>
              <button
                onClick={() => setSelDoctor(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)' }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body">
              <div className="form-group">
                <label className="form-label">Appointment Date</label>
                <input
                  className="form-input"
                  type="date"
                  min={new Date().toISOString().slice(0, 10)}
                  value={selDate}
                  onChange={(e) => {
                    setLoadingSlots(true);
                    setSelSlot('');
                    setSelDate(e.target.value);
                  }}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Available Time Slots</label>
                {loadingSlots ? (
                  <LoadingState label="Checking doctor availability..." />
                ) : slots.length === 0 ? (
                  <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                    No slots configured for this day.
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                    {slots.map((s) => (
                      <button
                        key={s.time}
                        type="button"
                        disabled={!s.available}
                        onClick={() => setSelSlot(s.time)}
                        style={{
                          padding: '8px 6px',
                          borderRadius: 8,
                          border: `1.5px solid ${selSlot === s.time ? 'var(--teal-600)' : 'var(--border)'}`,
                          background: !s.available
                            ? 'var(--surface-2)'
                            : selSlot === s.time
                              ? 'var(--teal-50)'
                              : 'white',
                          color: !s.available
                            ? 'var(--subtle)'
                            : selSlot === s.time
                              ? 'var(--teal-700)'
                              : 'var(--ink-2)',
                          fontSize: 12.5,
                          fontWeight: 600,
                          cursor: s.available ? 'pointer' : 'not-allowed',
                          textDecoration: s.available ? 'none' : 'line-through',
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
                )}
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Notes (Optional)</label>
                <textarea
                  className="form-textarea"
                  rows={2}
                  placeholder="Reason for visit or symptoms..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>

            <div className="modal-footer" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={joiningWaitlist}
                onClick={joinWaitlist}
              >
                {joiningWaitlist ? <Loader2 size={14} className="spin" /> : null}
                Join Waitlist ({selDate})
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-outline btn-sm" onClick={() => setSelDoctor(null)}>
                  Cancel
                </button>
                <button
                  className="btn btn-teal btn-sm"
                  disabled={!selSlot || booking}
                  onClick={() => setConfirmOpen(true)}
                >
                  {booking ? <Loader2 size={14} className="spin" /> : null}
                  Continue
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm Appointment Booking"
        message={`Book an appointment with ${selDoctor?.name} on ${selDate} at ${selSlot}? Our ML model will calculate your no-show risk score upon confirmation.`}
        confirmLabel="Confirm Booking"
        loading={booking}
        onConfirm={confirmBooking}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
