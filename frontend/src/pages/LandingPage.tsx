import {
  Activity,
  Brain,
  CalendarCheck,
  CreditCard,
  FileText,
  MessageSquareHeart,
  ShieldCheck,
  ArrowRight,
  Stethoscope,
} from 'lucide-react';

interface LandingPageProps {
  onGetStarted: (mode: 'login' | 'register') => void;
}

export default function LandingPage({ onGetStarted }: LandingPageProps) {
  const features = [
    {
      icon: <Brain size={22} />,
      title: 'ML No-Show Prediction',
      desc: 'Random Forest classifier trained on 50,000+ historical appointment records scores each booking into Low, Medium, or High risk tiers.',
    },
    {
      icon: <CalendarCheck size={22} />,
      title: 'Role-Based Scheduling',
      desc: 'Dedicated portals for Patients, Doctors (with admin verification), and Clinic Administrators in one unified system.',
    },
    {
      icon: <Activity size={22} />,
      title: 'Lifestyle Health Tracker',
      desc: 'Tracks daily steps, sleep duration, and resting heart rate with weighted scoring, clinical flags, and 30-day trend charts.',
    },
    {
      icon: <FileText size={22} />,
      title: 'Lab Report Analyzer',
      desc: 'Extracts test metrics and reference ranges from pasted clinical text and highlights Normal, High, or Low results.',
    },
    {
      icon: <CreditCard size={22} />,
      title: 'Billing & Insurance Claims',
      desc: 'Generate consultation invoices, process payments, and submit or track insurance claims with full status visibility.',
    },
    {
      icon: <MessageSquareHeart size={22} />,
      title: 'AI Medical Assistant',
      desc: 'Interactive symptom triage assistant that helps patients prepare for consultations and route to the right specialist.',
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: 'var(--white)', color: 'var(--ink)' }}>
      {/* Top Navbar */}
      <header
        style={{
          borderBottom: '1px solid var(--border)',
          background: 'rgba(255,255,255,0.95)',
          backdropFilter: 'blur(8px)',
          position: 'sticky',
          top: 0,
          zIndex: 30,
        }}
      >
        <div
          style={{
            maxWidth: 1200,
            margin: '0 auto',
            padding: '14px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: 'linear-gradient(135deg, var(--navy-900), var(--teal-600))',
                color: 'white',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Stethoscope size={20} />
            </div>
            <span
              style={{
                fontFamily: 'Plus Jakarta Sans, sans-serif',
                fontWeight: 800,
                fontSize: 20,
                color: 'var(--navy-900)',
              }}
            >
              Medi<span style={{ color: 'var(--teal-600)' }}>Smart</span>
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button className="btn btn-outline btn-sm" onClick={() => onGetStarted('login')}>
              Sign In
            </button>
            <button className="btn btn-teal btn-sm" onClick={() => onGetStarted('register')}>
              Get Started <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section
        style={{
          background: 'linear-gradient(160deg, var(--navy-950) 0%, var(--navy-900) 58%, var(--teal-700) 100%)',
          color: 'white',
          padding: '72px 24px',
        }}
      >
        <div
          style={{
            maxWidth: 1200,
            margin: '0 auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
            gap: 40,
            alignItems: 'center',
          }}
        >
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 12px',
                borderRadius: 999,
                background: 'rgba(20, 184, 166, 0.16)',
                border: '1px solid rgba(20, 184, 166, 0.35)',
                color: '#99f6e4',
                fontSize: 12.5,
                fontWeight: 600,
                marginBottom: 18,
              }}
            >
              <ShieldCheck size={15} /> Smart Healthcare Appointment & Prediction Platform
            </div>

            <h1
              style={{
                color: 'white',
                fontSize: 'clamp(32px, 4.5vw, 48px)',
                lineHeight: 1.15,
                marginBottom: 18,
              }}
            >
              Predict No-Shows Early. Keep Care Connected.
            </h1>

            <p style={{ color: '#cbd5e1', fontSize: 16, maxWidth: 540, marginBottom: 28 }}>
              MediSmart combines role-based appointment scheduling, scikit-learn no-show risk
              prediction, lifestyle analytics, lab report parsing, and billing into one clean
              clinical workspace.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <button className="btn btn-teal btn-lg" onClick={() => onGetStarted('register')}>
                Create Free Account <ArrowRight size={17} />
              </button>
              <button
                className="btn btn-outline btn-lg"
                style={{
                  background: 'rgba(255,255,255,0.08)',
                  color: 'white',
                  borderColor: 'rgba(255,255,255,0.28)',
                }}
                onClick={() => onGetStarted('login')}
              >
                Sign In to Portal
              </button>
            </div>
          </div>

          {/* Model Specification Card (strictly factual model metadata) */}
          <div
            style={{
              background: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              borderRadius: 16,
              padding: 26,
            }}
          >
            <div style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '0.08em', color: '#99f6e4', fontWeight: 700, marginBottom: 14 }}>
              ML Pipeline Architecture
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              {[
                { label: 'Training Dataset', value: '50,000+ rows', sub: 'historical_appointments.csv' },
                { label: 'Algorithm', value: 'Random Forest', sub: '100 estimators (scikit-learn)' },
                { label: 'Risk Tiers', value: 'Low / Med / High', sub: '0.30 & 0.60 thresholds' },
                { label: 'Stack', value: 'FastAPI + React', sub: 'SQLite + JWT Auth' },
              ].map((item) => (
                <div
                  key={item.label}
                  style={{
                    background: 'rgba(9, 19, 36, 0.45)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: 12,
                    padding: 14,
                  }}
                >
                  <div style={{ fontSize: 11.5, color: '#94a3b8' }}>{item.label}</div>
                  <div style={{ fontSize: 17, fontWeight: 700, color: 'white', marginTop: 4 }}>
                    {item.value}
                  </div>
                  <div style={{ fontSize: 11.5, color: '#5eead4', marginTop: 2 }}>{item.sub}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities Grid */}
      <section style={{ maxWidth: 1200, margin: '0 auto', padding: '64px 24px' }}>
        <div style={{ textAlign: 'center', maxWidth: 620, margin: '0 auto 44px' }}>
          <h2 style={{ fontSize: 28, marginBottom: 10 }}>Built for Patients, Doctors & Admins</h2>
          <p style={{ color: 'var(--muted)', fontSize: 15 }}>
            Every module connects directly to the FastAPI backend and SQLite database.
          </p>
        </div>

        <div className="grid-3">
          {features.map((f) => (
            <div key={f.title} className="card" style={{ padding: 24 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 11,
                  background: 'var(--teal-50)',
                  color: 'var(--teal-700)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: 14,
                }}
              >
                {f.icon}
              </div>
              <h3 style={{ fontSize: 16.5, marginBottom: 8 }}>{f.title}</h3>
              <p style={{ fontSize: 13.5, color: 'var(--muted)', lineHeight: 1.6 }}>{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer
        style={{
          borderTop: '1px solid var(--border)',
          padding: '22px 24px',
          textAlign: 'center',
          fontSize: 13,
          color: 'var(--muted)',
          background: 'var(--surface)',
        }}
      >
        MediSmart — Smart Healthcare Appointment & Prediction System · Final-Year Engineering Project
      </footer>
    </div>
  );
}
