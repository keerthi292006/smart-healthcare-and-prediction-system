import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Calendar,
  CalendarClock,
  CreditCard,
  FileText,
  Home,
  LogOut,
  Menu,
  Pill,
  Stethoscope,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import './index.css';
import { apiFetch, initials } from './lib/api';
import { ConfirmDialog, LoadingState, ToastProvider } from './components/ui';
import type { UserProfile } from './types';
import LandingPage from './pages/LandingPage';
import AuthPage from './pages/AuthPage';
import DashboardPage from './pages/DashboardPage';
import AppointmentsPage from './pages/AppointmentsPage';
import FindDoctorsPage from './pages/FindDoctorsPage';
import AdminDashboardPage from './pages/AdminDashboardPage';
import AdminAnalyticsPage from './pages/AdminAnalyticsPage';
import BillingPage from './pages/BillingPage';
import DoctorAvailabilityPage from './pages/DoctorAvailabilityPage';
import PrescriptionsPage from './pages/PrescriptionsPage';
import NotificationsPage from './pages/NotificationsPage';
import ProfilePage from './pages/ProfilePage';
import LifestyleTracker from './components/LifestyleTracker';
import LabReportAnalyzer from './components/LabReportAnalyzer';
import MedicalAssistant from './components/MedicalAssistant';
import EmergencyPanel from './components/EmergencyPanel';

function AppContent() {
  const [token, setToken] = useState<string | null>(localStorage.getItem('token'));
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authView, setAuthView] = useState<'landing' | 'login' | 'register'>('landing');
  const [page, setPage] = useState('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutConfirm, setLogoutConfirm] = useState(false);

  useEffect(() => {
    if (!token) return;
    let active = true;
    apiFetch<UserProfile>('/auth/me', token)
      .then((u) => {
        if (active) setUser(u);
      })
      .catch(() => {
        if (!active) return;
        localStorage.removeItem('token');
        setToken(null);
        setUser(null);
      });
    return () => {
      active = false;
    };
  }, [token]);

  const loadingUser = Boolean(token) && !user;

  const handleLogin = (newToken: string) => {
    localStorage.setItem('token', newToken);
    setToken(newToken);
    setPage('dashboard');
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
    setLogoutConfirm(false);
    setAuthView('landing');
  };

  if (loadingUser) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <LoadingState label="Restoring your MediSmart session..." />
      </div>
    );
  }

  if (!token || !user) {
    if (authView === 'landing') {
      return <LandingPage onGetStarted={(mode) => setAuthView(mode)} />;
    }
    return (
      <AuthPage
        initialMode={authView === 'register' ? 'register' : 'login'}
        onLogin={handleLogin}
        onBack={() => setAuthView('landing')}
      />
    );
  }

  // Doctor onboarding: incomplete clinical profile
  if (user.role === 'doctor' && !user.profile_complete) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--surface)' }}>
        <div className="topbar">
          <div className="topbar-title">Complete Your Doctor Profile</div>
          <button className="btn btn-outline btn-sm" onClick={handleLogout}>
            Sign Out
          </button>
        </div>
        <div className="page-content" style={{ maxWidth: 820 }}>
          <ProfilePage user={user} token={token} onUserUpdate={setUser} />
        </div>
      </div>
    );
  }

  // Doctor pending admin approval
  if (user.role === 'doctor' && user.profile_complete && !user.is_approved) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 20,
          background: 'var(--surface)',
        }}
      >
        <div className="card" style={{ maxWidth: 460, padding: 36, textAlign: 'center' }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 14,
              background: 'var(--amber-pale)',
              color: 'var(--amber)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 16px',
            }}
          >
            <UserCheck size={26} />
          </div>
          <h2 style={{ marginBottom: 8 }}>Pending Admin Approval</h2>
          <p style={{ color: 'var(--muted)', fontSize: 14, marginBottom: 22 }}>
            Your doctor profile is complete and awaiting administrator verification before you can
            access the clinical dashboard.
          </p>
          <button className="btn btn-outline" onClick={handleLogout}>
            <LogOut size={15} /> Sign Out
          </button>
        </div>
      </div>
    );
  }

  const patientNav = [
    { id: 'dashboard', label: 'Dashboard', icon: <Home size={18} /> },
    { id: 'appointments', label: 'My Appointments', icon: <Calendar size={18} /> },
    { id: 'find-doctors', label: 'Book Appointment', icon: <Stethoscope size={18} /> },
    { id: 'prescriptions', label: 'Prescriptions', icon: <Pill size={18} /> },
    { id: 'lifestyle', label: 'Lifestyle Tracker', icon: <Activity size={18} /> },
    { id: 'lab-reports', label: 'Report Analyzer', icon: <FileText size={18} /> },
    { id: 'assistant', label: 'Health Assistant', icon: <Bot size={18} /> },
    { id: 'billing', label: 'Billing & Insurance', icon: <CreditCard size={18} /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell size={18} /> },
    { id: 'profile', label: 'My Profile', icon: <User size={18} /> },
  ];

  const doctorNav = [
    { id: 'dashboard', label: 'Dashboard', icon: <Home size={18} /> },
    { id: 'appointments', label: 'Patient Schedule', icon: <Calendar size={18} /> },
    { id: 'availability', label: 'My Availability', icon: <CalendarClock size={18} /> },
    { id: 'prescriptions', label: 'Issued Prescriptions', icon: <Pill size={18} /> },
    { id: 'lab-reports', label: 'Report Analyzer', icon: <FileText size={18} /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell size={18} /> },
    { id: 'profile', label: 'My Profile', icon: <User size={18} /> },
  ];

  const adminNav = [
    { id: 'dashboard', label: 'Dashboard', icon: <Home size={18} /> },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 size={18} /> },
    { id: 'appointments', label: 'All Appointments', icon: <Calendar size={18} /> },
    { id: 'admin-doctors', label: 'Doctor Approvals', icon: <UserCheck size={18} /> },
    { id: 'notifications', label: 'Notifications', icon: <Bell size={18} /> },
    { id: 'profile', label: 'My Profile', icon: <User size={18} /> },
  ];

  const navItems =
    user.role === 'doctor' ? doctorNav : user.role === 'admin' ? adminNav : patientNav;

  const currentNav = navItems.find((n) => n.id === page) || navItems[0];

  const navigate = (id: string) => {
    setPage(id);
    setMobileOpen(false);
  };

  return (
    <div className="app-shell">
      {mobileOpen && (
        <div className="sidebar-overlay" onClick={() => setMobileOpen(false)} />
      )}

      {/* Sidebar */}
      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="sidebar-brand-icon">
            <Stethoscope size={20} />
          </div>
          <div className="sidebar-brand-name">
            Medi<span>Smart</span>
          </div>
          <button
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation"
            style={{
              marginLeft: 'auto',
              background: 'none',
              border: 'none',
              color: '#94a3b8',
              cursor: 'pointer',
              display: mobileOpen ? 'inline-flex' : 'none',
            }}
          >
            <X size={18} />
          </button>
        </div>

        <div className="sidebar-user">
          <div className="user-avatar">{initials(user.name)}</div>
          <div style={{ minWidth: 0 }}>
            <div className="user-info-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {user.name}
            </div>
            <div className="user-info-role">{user.role}</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section-label">Navigation</div>
          {navItems.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${page === item.id ? 'active' : ''}`}
              onClick={() => navigate(item.id)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <button className="nav-item" onClick={() => setLogoutConfirm(true)}>
            <LogOut size={18} />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="main-content">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="mobile-menu-btn"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={20} />
            </button>
            <div className="topbar-title">{currentNav.label}</div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="badge badge-navy" style={{ textTransform: 'capitalize' }}>
              {user.role} Portal
            </span>
          </div>
        </header>

        <main className="page-content">
          {page === 'dashboard' && <DashboardPage user={user} token={token} setPage={navigate} />}
          {page === 'appointments' && <AppointmentsPage user={user} token={token} />}
          {page === 'find-doctors' && <FindDoctorsPage token={token} />}
          {page === 'availability' && <DoctorAvailabilityPage token={token} />}
          {page === 'prescriptions' && <PrescriptionsPage user={user} token={token} />}
          {page === 'lifestyle' && <LifestyleTracker token={token} />}
          {page === 'lab-reports' && <LabReportAnalyzer user={user} />}
          {page === 'assistant' && <MedicalAssistant />}
          {page === 'billing' && <BillingPage token={token} />}
          {page === 'admin-doctors' && <AdminDashboardPage token={token} />}
          {page === 'analytics' && <AdminAnalyticsPage token={token} />}
          {page === 'notifications' && <NotificationsPage user={user} token={token} />}
          {page === 'profile' && (
            <ProfilePage user={user} token={token} onUserUpdate={setUser} />
          )}
        </main>
      </div>

      <EmergencyPanel user={user} />

      <ConfirmDialog
        open={logoutConfirm}
        title="Sign Out"
        message="Are you sure you want to sign out of your MediSmart session?"
        confirmLabel="Sign Out"
        danger
        onConfirm={handleLogout}
        onCancel={() => setLogoutConfirm(false)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppContent />
    </ToastProvider>
  );
}
