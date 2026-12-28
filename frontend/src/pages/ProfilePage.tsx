import React, { useState } from 'react';
import { Loader2, Save, UserCheck } from 'lucide-react';
import { apiFetch, getErrorMessage, initials } from '../lib/api';
import { useToast } from '../lib/toast';
import type { UserProfile } from '../types';

const SPECIALTIES = [
  'Cardiology',
  'Neurology',
  'Orthopedics',
  'Dermatology',
  'General Practice',
  'Psychiatry',
  'Pediatrics',
  'Gynecology',
  'Oncology',
  'Radiology',
];

export default function ProfilePage({
  user,
  token,
  onUserUpdate,
}: {
  user: UserProfile;
  token: string;
  onUserUpdate: (u: UserProfile) => void;
}) {
  const { showToast } = useToast();
  const [editing, setEditing] = useState(!user.profile_complete && user.role === 'doctor');
  const [name, setName] = useState(user.name || '');
  const [phone, setPhone] = useState(user.phone || '');

  // Doctor fields
  const [specialty, setSpecialty] = useState(user.specialty || 'General Practice');
  const [bio, setBio] = useState(user.bio || '');
  const [expYears, setExpYears] = useState(user.experience_years || '');

  // Patient demographic fields
  const demo = user.demographics || {};
  const [age, setAge] = useState(demo.age ? String(demo.age) : '');
  const [gender, setGender] = useState(demo.gender || 'Female');
  const [insuranceType, setInsuranceType] = useState(demo.insurance_type || 'Private');
  const [distanceKm, setDistanceKm] = useState(
    demo.distance_to_clinic !== undefined ? String(demo.distance_to_clinic) : ''
  );

  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Record<string, unknown> = { name, phone };
      if (user.role === 'doctor') {
        payload.specialty = specialty;
        payload.bio = bio;
        payload.experience_years = expYears ? Number(expYears) : null;
      } else {
        payload.demographics = {
          age: age ? Number(age) : undefined,
          gender,
          insurance_type: insuranceType,
          distance_to_clinic: distanceKm ? Number(distanceKm) : undefined,
        };
      }

      await apiFetch('/auth/profile', token, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      const updated = await apiFetch<UserProfile>('/auth/me', token);
      onUserUpdate(updated);
      setEditing(false);
      showToast('Profile updated successfully', 'success');
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to update profile'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>My Profile</h2>
          <p>Manage your personal, contact, and clinical profile details.</p>
        </div>
        {!editing && (
          <button className="btn btn-outline btn-sm" onClick={() => setEditing(true)}>
            Edit Profile
          </button>
        )}
      </div>

      <div className="card">
        <div className="card-body">
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 24 }}>
            <div
              className="user-avatar"
              style={{
                width: 60,
                height: 60,
                fontSize: 20,
                background: 'linear-gradient(135deg, var(--navy-900), var(--teal-600))',
              }}
            >
              {initials(user.name)}
            </div>
            <div>
              <h3 style={{ fontSize: 19 }}>{user.name}</h3>
              <div style={{ fontSize: 13.5, color: 'var(--muted)' }}>{user.email}</div>
              <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                <span className="badge badge-navy" style={{ textTransform: 'capitalize' }}>
                  {user.role}
                </span>
                {user.role === 'doctor' && (
                  <span className={`badge ${user.is_approved ? 'badge-green' : 'badge-amber'}`}>
                    <UserCheck size={12} /> {user.is_approved ? 'Approved' : 'Pending Approval'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {editing ? (
            <form onSubmit={handleSave}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
                <div className="form-group">
                  <label className="form-label">Full Name</label>
                  <input
                    className="form-input"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Phone</label>
                  <input
                    className="form-input"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91-..."
                  />
                </div>

                {user.role === 'doctor' ? (
                  <>
                    <div className="form-group">
                      <label className="form-label">Specialty</label>
                      <select
                        className="form-select"
                        value={specialty}
                        onChange={(e) => setSpecialty(e.target.value)}
                      >
                        {SPECIALTIES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Experience (Years)</label>
                      <input
                        className="form-input"
                        type="number"
                        min={0}
                        max={70}
                        value={expYears}
                        onChange={(e) => setExpYears(e.target.value)}
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <div className="form-group">
                      <label className="form-label">Age</label>
                      <input
                        className="form-input"
                        type="number"
                        min={1}
                        max={120}
                        value={age}
                        onChange={(e) => setAge(e.target.value)}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Gender</label>
                      <select
                        className="form-select"
                        value={gender}
                        onChange={(e) => setGender(e.target.value)}
                      >
                        <option value="Female">Female</option>
                        <option value="Male">Male</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Insurance Type</label>
                      <select
                        className="form-select"
                        value={insuranceType}
                        onChange={(e) => setInsuranceType(e.target.value)}
                      >
                        <option value="Private">Private</option>
                        <option value="Public">Public</option>
                        <option value="Self-Pay">Self-Pay</option>
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Distance to Clinic (km, optional)</label>
                      <input
                        className="form-input"
                        type="number"
                        min={0}
                        max={500}
                        step="0.5"
                        placeholder="e.g. 5.5"
                        value={distanceKm}
                        onChange={(e) => setDistanceKm(e.target.value)}
                      />
                    </div>
                  </>
                )}
              </div>

              {user.role === 'doctor' && (
                <div className="form-group">
                  <label className="form-label">Clinical Bio</label>
                  <textarea
                    className="form-textarea"
                    rows={3}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Describe your background and areas of focus..."
                  />
                </div>
              )}

              <div style={{ display: 'flex', gap: 10 }}>
                <button type="submit" className="btn btn-teal" disabled={saving}>
                  {saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
                  {saving ? 'Saving...' : 'Save Profile'}
                </button>
                {(user.role !== 'doctor' || user.profile_complete) && (
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setEditing(false)}
                  >
                    Cancel
                  </button>
                )}
              </div>
            </form>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
              <div style={{ padding: 14, borderRadius: 10, background: 'var(--surface)' }}>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Phone</div>
                <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>
                  {user.phone || 'Not specified'}
                </div>
              </div>
              {user.role === 'doctor' ? (
                <>
                  <div style={{ padding: 14, borderRadius: 10, background: 'var(--surface)' }}>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>Specialty</div>
                    <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>
                      {user.specialty || 'Not specified'}
                    </div>
                  </div>
                  <div style={{ padding: 14, borderRadius: 10, background: 'var(--surface)' }}>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>Experience</div>
                    <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>
                      {user.experience_years ? `${user.experience_years} years` : 'Not specified'}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div style={{ padding: 14, borderRadius: 10, background: 'var(--surface)' }}>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>Age & Gender</div>
                    <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>
                      {demo.age ? `${demo.age} yrs` : '—'} · {demo.gender || '—'}
                    </div>
                  </div>
                  <div style={{ padding: 14, borderRadius: 10, background: 'var(--surface)' }}>
                    <div style={{ fontSize: 12, color: 'var(--muted)' }}>Insurance Type</div>
                    <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>
                      {demo.insurance_type || 'Not specified'}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
