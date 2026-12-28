import React, { useState } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Stethoscope,
  User,
  UserCheck,
} from 'lucide-react';
import { apiFetch, getErrorMessage } from '../lib/api';
import { useToast } from '../lib/toast';

interface AuthPageProps {
  initialMode?: 'login' | 'register';
  onLogin: (token: string) => void;
  onBack: () => void;
}

export default function AuthPage({ initialMode = 'login', onLogin, onBack }: AuthPageProps) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'login' | 'register'>(initialMode);
  const [role, setRole] = useState<'patient' | 'doctor'>('patient');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiFetch<{ access_token: string }>('/auth/login', null, {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      showToast('Signed in successfully', 'success');
      onLogin(data.access_token);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Invalid credentials'));
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) {
      setError('Full name is required');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);
    try {
      await apiFetch('/auth/register', null, {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          password,
          role,
        }),
      });
      const loginData = await apiFetch<{ access_token: string }>('/auth/login', null, {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      showToast('Account created! Welcome to MediSmart.', 'success');
      onLogin(loginData.access_token);
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Registration failed'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-screen">
      {/* Left Brand Panel */}
      <div className="auth-left">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 11,
                background: 'rgba(255,255,255,0.14)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Stethoscope size={22} />
            </div>
            <span style={{ fontFamily: 'Plus Jakarta Sans, sans-serif', fontWeight: 800, fontSize: 22 }}>
              Medi<span style={{ color: '#5eead4' }}>Smart</span>
            </span>
          </div>
          <button
            onClick={onBack}
            className="btn btn-sm"
            style={{
              background: 'rgba(255,255,255,0.12)',
              color: 'white',
              borderColor: 'rgba(255,255,255,0.2)',
            }}
          >
            <ArrowLeft size={15} /> Home
          </button>
        </div>

        <div style={{ maxWidth: 460 }}>
          <h1 style={{ color: 'white', fontSize: 38, lineHeight: 1.18, marginBottom: 16 }}>
            Intelligent Healthcare, Connected.
          </h1>
          <p style={{ color: '#cbd5e1', fontSize: 15.5, lineHeight: 1.65 }}>
            Schedule appointments with verified specialists, monitor no-show risk predictions in
            real time, track lifestyle metrics, and manage billing seamlessly.
          </p>
        </div>

        <div
          style={{
            padding: 16,
            borderRadius: 12,
            background: 'rgba(255,255,255,0.08)',
            border: '1px solid rgba(255,255,255,0.12)',
            fontSize: 13,
            color: '#e2e8f0',
          }}
        >
          <strong>Role-Based Access:</strong> Patients get instant portal access. Doctors complete
          their clinical profile and await administrator approval.
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="auth-right">
        <div className="auth-form-container">
          <div style={{ marginBottom: 16 }}>
            <button
              type="button"
              onClick={onBack}
              className="btn btn-outline btn-sm"
              style={{ marginBottom: 14 }}
            >
              <ArrowLeft size={14} /> Back to Landing Page
            </button>
          </div>

          {/* Tab Switch */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              padding: 4,
              background: 'var(--surface-2)',
              borderRadius: 10,
              marginBottom: 24,
            }}
          >
            {(['login', 'register'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTab(t);
                  setError('');
                }}
                style={{
                  padding: '10px 12px',
                  border: 'none',
                  borderRadius: 8,
                  cursor: 'pointer',
                  fontSize: 14,
                  fontWeight: 600,
                  background: tab === t ? 'var(--navy-900)' : 'transparent',
                  color: tab === t ? 'white' : 'var(--muted)',
                  transition: 'all 0.18s',
                }}
              >
                {t === 'login' ? 'Sign In' : 'Create Account'}
              </button>
            ))}
          </div>

          {tab === 'login' ? (
            <>
              <h2 style={{ fontSize: 24, marginBottom: 6 }}>Welcome back</h2>
              <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 24 }}>
                Sign in to access your MediSmart dashboard.
              </p>

              <form onSubmit={handleLogin}>
                <div className="form-group">
                  <label className="form-label">Email Address</label>
                  <div className="search-wrap">
                    <Mail size={16} />
                    <input
                      className="form-input"
                      type="email"
                      required
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Password</label>
                  <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                    <Lock
                      size={16}
                      style={{ position: 'absolute', left: 12, color: 'var(--subtle)' }}
                    />
                    <input
                      className="form-input"
                      type={showPwd ? 'text' : 'password'}
                      required
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      style={{ paddingLeft: 38, paddingRight: 40 }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd(!showPwd)}
                      aria-label="Toggle password visibility"
                      style={{
                        position: 'absolute',
                        right: 10,
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        color: 'var(--muted)',
                      }}
                    >
                      {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>

                {error && (
                  <div
                    style={{
                      background: 'var(--red-pale)',
                      color: 'var(--red)',
                      padding: '10px 12px',
                      borderRadius: 8,
                      fontSize: 13.5,
                      marginBottom: 16,
                    }}
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  className="btn btn-teal btn-lg"
                  style={{ width: '100%' }}
                  disabled={loading}
                >
                  {loading ? <Loader2 size={17} className="spin" /> : null}
                  {loading ? 'Signing In...' : 'Sign In to Dashboard'}
                </button>
              </form>
            </>
          ) : (
            <>
              <h2 style={{ fontSize: 24, marginBottom: 6 }}>Create an account</h2>
              <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 20 }}>
                Register as a patient or doctor to get started.
              </p>

              <form onSubmit={handleRegister}>
                <div className="form-group">
                  <label className="form-label">Account Role</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    {(
                      [
                        { id: 'patient', label: 'Patient', icon: <User size={16} /> },
                        { id: 'doctor', label: 'Doctor', icon: <UserCheck size={16} /> },
                      ] as const
                    ).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setRole(r.id)}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 8,
                          border: `1.5px solid ${role === r.id ? 'var(--teal-600)' : 'var(--border)'}`,
                          background: role === r.id ? 'var(--teal-50)' : 'white',
                          color: role === r.id ? 'var(--teal-700)' : 'var(--ink-2)',
                          fontWeight: 600,
                          fontSize: 13.5,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                          cursor: 'pointer',
                        }}
                      >
                        {r.icon} {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Full Name</label>
                  <input
                    className="form-input"
                    type="text"
                    required
                    placeholder="e.g. Priya Sharma"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Email Address</label>
                  <input
                    className="form-input"
                    type="email"
                    required
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div className="form-group">
                    <label className="form-label">Password</label>
                    <input
                      className="form-input"
                      type="password"
                      required
                      placeholder="Min 6 chars"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Confirm</label>
                    <input
                      className="form-input"
                      type="password"
                      required
                      placeholder="Repeat password"
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                    />
                  </div>
                </div>

                {error && (
                  <div
                    style={{
                      background: 'var(--red-pale)',
                      color: 'var(--red)',
                      padding: '10px 12px',
                      borderRadius: 8,
                      fontSize: 13.5,
                      marginBottom: 16,
                    }}
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  className="btn btn-teal btn-lg"
                  style={{ width: '100%' }}
                  disabled={loading}
                >
                  {loading ? <Loader2 size={17} className="spin" /> : null}
                  {loading ? 'Creating Account...' : 'Create Account'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
