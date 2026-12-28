import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  CreditCard,
  RefreshCw,
  Search,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { apiFetch, getErrorMessage } from '../lib/api';
import { useToast } from '../lib/toast';
import { ConfirmDialog, EmptyState, LoadingState } from '../components/ui';
import type {
  ActivityLogItem,
  AdminClaimItem,
  AdminInvoiceItem,
  AdminUserItem,
  PendingDoctor,
} from '../types';

type AdminTab = 'approvals' | 'users' | 'billing' | 'activity';

export default function AdminDashboardPage({ token }: { token: string }) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<AdminTab>('approvals');
  const [pendingDoctors, setPendingDoctors] = useState<PendingDoctor[]>([]);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [invoices, setInvoices] = useState<AdminInvoiceItem[]>([]);
  const [claims, setClaims] = useState<AdminClaimItem[]>([]);
  const [activity, setActivity] = useState<ActivityLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');

  const [docAction, setDocAction] = useState<{
    doc: PendingDoctor;
    action: 'approve' | 'reject';
  } | null>(null);
  const [acting, setActing] = useState(false);

  const loadData = useCallback(
    (notify = false) => {
      Promise.all([
        apiFetch<{ pending: PendingDoctor[] }>('/admin/pending_doctors', token),
        apiFetch<{ users: AdminUserItem[] }>('/admin/users', token),
        apiFetch<{ invoices: AdminInvoiceItem[]; claims: AdminClaimItem[] }>('/admin/billing', token),
        apiFetch<{ activity: ActivityLogItem[] }>('/admin/activity', token),
      ])
        .then(([pend, usr, bill, act]) => {
          setPendingDoctors(pend.pending || []);
          setUsers(usr.users || []);
          setInvoices(bill.invoices || []);
          setClaims(bill.claims || []);
          setActivity(act.activity || []);
          if (notify) showToast('Admin data refreshed', 'info');
        })
        .catch((err: unknown) =>
          showToast(getErrorMessage(err, 'Failed to load admin data'), 'error')
        )
        .finally(() => setLoading(false));
    },
    [token, showToast]
  );

  useEffect(() => {
    loadData(false);
  }, [loadData]);

  const handleDoctorDecision = async () => {
    if (!docAction) return;
    setActing(true);
    const { doc, action } = docAction;
    try {
      await apiFetch(
        `/admin/${action === 'approve' ? 'approve_doctor' : 'reject_doctor'}/${doc.user_id}`,
        token,
        { method: 'POST' }
      );
      showToast(
        `${doc.name} has been ${action === 'approve' ? 'approved' : 'rejected'}`,
        action === 'approve' ? 'success' : 'info'
      );
      setDocAction(null);
      setLoading(true);
      loadData(false);
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Action failed'), 'error');
    } finally {
      setActing(false);
    }
  };

  const handleClaimDecision = async (claimId: string, status: 'Approved' | 'Rejected') => {
    try {
      await apiFetch(`/admin/claims/${claimId}`, token, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast(`Insurance claim ${status.toLowerCase()}`, 'success');
      setLoading(true);
      loadData(false);
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to update claim'), 'error');
    }
  };

  const q = search.toLowerCase();

  const filteredPending = pendingDoctors.filter(
    (d) =>
      (d.name || '').toLowerCase().includes(q) ||
      (d.email || '').toLowerCase().includes(q) ||
      (d.specialty || '').toLowerCase().includes(q)
  );

  const filteredUsers = users.filter((u) => {
    const matchesQ =
      (u.name || '').toLowerCase().includes(q) ||
      (u.email || '').toLowerCase().includes(q) ||
      (u.specialty || '').toLowerCase().includes(q);
    const matchesRole = roleFilter === 'all' || u.role === roleFilter;
    return matchesQ && matchesRole;
  });

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Admin Management Console</h2>
          <p>Approve doctors, manage users, monitor billing & claims, and audit system activity.</p>
        </div>
        <button
          className="btn btn-outline btn-sm"
          onClick={() => {
            setLoading(true);
            loadData(true);
          }}
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {/* Tab Navigation */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
        {[
          { id: 'approvals', label: `Doctor Approvals (${pendingDoctors.length})`, icon: <UserCheck size={15} /> },
          { id: 'users', label: `Users (${users.length})`, icon: <Users size={15} /> },
          { id: 'billing', label: `Billing & Claims (${claims.length})`, icon: <CreditCard size={15} /> },
          { id: 'activity', label: `System Activity (${activity.length})`, icon: <Activity size={15} /> },
        ].map((t) => (
          <button
            key={t.id}
            className={`btn btn-sm ${tab === t.id ? 'btn-navy' : 'btn-outline'}`}
            onClick={() => setTab(t.id as AdminTab)}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* Search bar for approvals/users */}
      {(tab === 'approvals' || tab === 'users') && (
        <div className="card" style={{ marginBottom: 18, padding: 14 }}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <div className="search-wrap" style={{ flex: '1 1 240px' }}>
              <Search size={16} />
              <input
                className="form-input"
                placeholder="Search by name, email, or specialty..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            {tab === 'users' && (
              <select
                className="form-select"
                style={{ width: 'auto', minWidth: 150 }}
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
              >
                <option value="all">All Roles</option>
                <option value="patient">Patients</option>
                <option value="doctor">Doctors</option>
                <option value="admin">Admins</option>
              </select>
            )}
          </div>
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading admin console..." />
      ) : tab === 'approvals' ? (
        <div className="card">
          <div className="card-header">
            <div className="card-title">Pending Doctor Registrations ({filteredPending.length})</div>
          </div>
          <div className="card-body" style={{ padding: 0 }}>
            {filteredPending.length === 0 ? (
              <EmptyState
                icon={<CheckCircle2 size={22} />}
                title="All caught up"
                description="No doctor registrations are awaiting review."
              />
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Doctor Details</th>
                      <th>Specialty</th>
                      <th>Experience</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPending.map((d) => (
                      <tr key={d.user_id}>
                        <td>
                          <div style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{d.name}</div>
                          <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                            {d.email} {d.phone ? `· ${d.phone}` : ''}
                          </div>
                        </td>
                        <td>
                          <span className="badge badge-navy">{d.specialty || 'Not specified'}</span>
                        </td>
                        <td>{d.experience_years ? `${d.experience_years} years` : 'N/A'}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 8 }}>
                            <button
                              className="btn btn-teal btn-sm"
                              onClick={() => setDocAction({ doc: d, action: 'approve' })}
                            >
                              Approve
                            </button>
                            <button
                              className="btn btn-outline btn-sm"
                              style={{ color: 'var(--red)', borderColor: '#fecaca' }}
                              onClick={() => setDocAction({ doc: d, action: 'reject' })}
                            >
                              <XCircle size={13} /> Reject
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
      ) : tab === 'users' ? (
        <div className="card">
          <div className="card-header">
            <div className="card-title">Registered Users ({filteredUsers.length})</div>
          </div>
          <div className="card-body" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Specialty</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => (
                    <tr key={u.user_id}>
                      <td style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{u.name}</td>
                      <td>{u.email}</td>
                      <td>
                        <span className="badge badge-navy" style={{ textTransform: 'capitalize' }}>
                          {u.role}
                        </span>
                      </td>
                      <td>{u.specialty || '—'}</td>
                      <td>
                        <span className={`badge ${u.is_approved ? 'badge-green' : 'badge-amber'}`}>
                          {u.is_approved ? 'Active' : 'Pending'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : tab === 'billing' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card">
            <div className="card-header">
              <div className="card-title">Insurance Claims ({claims.length})</div>
            </div>
            <div className="card-body" style={{ padding: 0 }}>
              {claims.length === 0 ? (
                <EmptyState icon={<CreditCard size={22} />} title="No insurance claims submitted" />
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Patient</th>
                        <th>Provider & Policy</th>
                        <th>Amount</th>
                        <th>Status</th>
                        <th>Review</th>
                      </tr>
                    </thead>
                    <tbody>
                      {claims.map((c) => (
                        <tr key={c.id}>
                          <td style={{ fontWeight: 600 }}>{c.patient_name}</td>
                          <td>
                            <div>{c.provider_name}</div>
                            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{c.policy_number}</div>
                          </td>
                          <td style={{ fontWeight: 700 }}>₹{c.claim_amount.toFixed(2)}</td>
                          <td>
                            <span
                              className={`badge ${
                                c.status === 'Approved'
                                  ? 'badge-green'
                                  : c.status === 'Rejected'
                                    ? 'badge-red'
                                    : 'badge-amber'
                              }`}
                            >
                              {c.status}
                            </span>
                          </td>
                          <td>
                            {c.status === 'Submitted' ? (
                              <div style={{ display: 'flex', gap: 6 }}>
                                <button
                                  className="btn btn-teal btn-sm"
                                  onClick={() => handleClaimDecision(c.id, 'Approved')}
                                >
                                  Approve
                                </button>
                                <button
                                  className="btn btn-outline btn-sm"
                                  style={{ color: 'var(--red)' }}
                                  onClick={() => handleClaimDecision(c.id, 'Rejected')}
                                >
                                  Reject
                                </button>
                              </div>
                            ) : (
                              <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>Reviewed</span>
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

          <div className="card">
            <div className="card-header">
              <div className="card-title">Recent Invoices ({invoices.length})</div>
            </div>
            <div className="card-body" style={{ padding: 0 }}>
              {invoices.length === 0 ? (
                <EmptyState icon={<CreditCard size={22} />} title="No invoices found" />
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Patient</th>
                        <th>Description</th>
                        <th>Doctor</th>
                        <th>Amount</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoices.map((inv) => (
                        <tr key={inv.id}>
                          <td style={{ fontWeight: 600 }}>{inv.patient_name}</td>
                          <td>{inv.description}</td>
                          <td>{inv.doctor_name}</td>
                          <td style={{ fontWeight: 700 }}>₹{inv.amount.toFixed(2)}</td>
                          <td>
                            <span className={`badge ${inv.status === 'Paid' ? 'badge-green' : 'badge-amber'}`}>
                              {inv.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="card-header">
            <div className="card-title">System Activity Log ({activity.length})</div>
          </div>
          <div className="card-body" style={{ padding: 0 }}>
            {activity.length === 0 ? (
              <EmptyState icon={<Activity size={22} />} title="No system activity recorded yet" />
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Timestamp</th>
                      <th>Action</th>
                      <th>Actor</th>
                      <th>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activity.map((a) => (
                      <tr key={a.id}>
                        <td style={{ fontSize: 12.5, color: 'var(--muted)' }}>{a.created_at}</td>
                        <td>
                          <span className="badge badge-teal">{a.action}</span>
                        </td>
                        <td style={{ fontWeight: 600 }}>{a.actor_email}</td>
                        <td style={{ fontSize: 13 }}>{a.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!docAction}
        title={docAction?.action === 'approve' ? 'Approve Doctor' : 'Reject Doctor'}
        message={
          docAction?.action === 'approve'
            ? `Approve ${docAction?.doc?.name} (${docAction?.doc?.specialty || 'General'}) and enable clinical access?`
            : `Reject ${docAction?.doc?.name}'s doctor application?`
        }
        confirmLabel={docAction?.action === 'approve' ? 'Approve' : 'Reject'}
        danger={docAction?.action === 'reject'}
        loading={acting}
        onConfirm={handleDoctorDecision}
        onCancel={() => setDocAction(null)}
      />
    </div>
  );
}
