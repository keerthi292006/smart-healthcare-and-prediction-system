import { useCallback, useEffect, useState } from 'react';
import { Pill, RefreshCw } from 'lucide-react';
import { apiFetch, getErrorMessage } from '../lib/api';
import { useToast } from '../lib/toast';
import { EmptyState, LoadingState } from '../components/ui';
import type { PrescriptionItem, UserProfile } from '../types';

export default function PrescriptionsPage({
  user,
  token,
}: {
  user: UserProfile;
  token: string;
}) {
  const { showToast } = useToast();
  const [items, setItems] = useState<PrescriptionItem[]>([]);
  const [loading, setLoading] = useState(true);

  const loadPrescriptions = useCallback(() => {
    apiFetch<{ prescriptions: PrescriptionItem[] }>('/appointments/prescriptions/my', token)
      .then((d) => setItems(d.prescriptions || []))
      .catch((err: unknown) =>
        showToast(getErrorMessage(err, 'Failed to load prescriptions'), 'error')
      )
      .finally(() => setLoading(false));
  }, [token, showToast]);

  useEffect(() => {
    loadPrescriptions();
  }, [loadPrescriptions]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>{user.role === 'doctor' ? 'Issued Prescriptions' : 'My Prescriptions'}</h2>
          <p>
            {user.role === 'doctor'
              ? 'Prescriptions you have issued to patients.'
              : 'Doctor-issued prescriptions and care instructions.'}
          </p>
        </div>
        <button
          className="btn btn-outline btn-sm"
          onClick={() => {
            setLoading(true);
            loadPrescriptions();
          }}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {loading ? (
        <LoadingState label="Loading prescriptions..." />
      ) : items.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<Pill size={22} />}
            title="No prescriptions found"
            description="Doctor-issued prescriptions will appear here after a consultation."
          />
        </div>
      ) : (
        <div className="grid-2">
          {items.map((rx) => (
            <div key={rx.id} className="card">
              <div className="card-header">
                <div className="card-title">
                  <Pill size={17} color="var(--teal-600)" /> {rx.diagnosis}
                </div>
                <span className="badge badge-navy">{rx.created_at}</span>
              </div>
              <div className="card-body">
                <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 10 }}>
                  {user.role === 'patient'
                    ? `Prescribed by ${rx.doctor_name} (${rx.doctor_specialty || 'Specialist'})`
                    : `Patient: ${rx.patient_name}`}
                </div>
                <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--ink-2)', marginBottom: 4 }}>
                  Medications
                </div>
                <pre
                  style={{
                    whiteSpace: 'pre-wrap',
                    fontFamily: 'inherit',
                    background: 'var(--surface)',
                    padding: 12,
                    borderRadius: 8,
                    fontSize: 13.5,
                    marginBottom: 10,
                  }}
                >
                  {rx.medications}
                </pre>
                {rx.instructions && (
                  <div style={{ fontSize: 13.5, color: 'var(--ink-2)' }}>
                    <strong>Instructions:</strong> {rx.instructions}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
