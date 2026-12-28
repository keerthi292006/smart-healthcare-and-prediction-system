import { useState } from 'react';
import { AlertTriangle, Phone, ShieldAlert, User, X } from 'lucide-react';
import type { UserProfile } from '../types';

export default function EmergencyPanel({ user }: { user?: UserProfile | null }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Emergency information"
        title="Emergency Services & Contacts"
        style={{
          position: 'fixed',
          bottom: 24,
          right: 24,
          width: 54,
          height: 54,
          borderRadius: '50%',
          backgroundColor: 'var(--red)',
          color: '#fff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 6px 18px rgba(220, 38, 38, 0.38)',
          cursor: 'pointer',
          border: 'none',
          zIndex: 90,
        }}
      >
        <ShieldAlert size={24} />
      </button>

      {open && (
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <div className="modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    background: 'var(--red-pale)',
                    color: 'var(--red)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <AlertTriangle size={18} />
                </div>
                <h3 style={{ fontSize: 17 }}>Emergency Assistance</h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)' }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 8,
                  background: 'var(--red-pale)',
                  color: '#991b1b',
                  fontSize: 13,
                }}
              >
                If this is a medical emergency, contact emergency services directly using the
                numbers below or go to the nearest hospital emergency department. MediSmart does not
                dispatch ambulances automatically.
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {[
                  { label: 'National Emergency Helpline (India)', number: '112' },
                  { label: 'Ambulance Services (India)', number: '108' },
                  { label: 'International Emergency (US / Canada)', number: '911' },
                ].map((svc) => (
                  <a
                    key={svc.number}
                    href={`tel:${svc.number}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 14px',
                      borderRadius: 8,
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                      color: 'var(--navy-900)',
                      textDecoration: 'none',
                      fontWeight: 600,
                      fontSize: 13.5,
                    }}
                  >
                    <span>{svc.label}</span>
                    <span className="badge badge-red">
                      <Phone size={12} /> Call {svc.number}
                    </span>
                  </a>
                ))}
              </div>

              {user && (
                <div
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    border: '1px solid var(--border)',
                    background: 'var(--white)',
                    fontSize: 13,
                  }}
                >
                  <div
                    style={{
                      fontWeight: 700,
                      color: 'var(--navy-900)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      marginBottom: 4,
                    }}
                  >
                    <User size={14} /> Registered Patient Reference
                  </div>
                  <div>Name: {user.name}</div>
                  <div>Phone: {user.phone || 'Not provided in profile'}</div>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button type="button" className="btn btn-navy btn-sm" onClick={() => setOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
