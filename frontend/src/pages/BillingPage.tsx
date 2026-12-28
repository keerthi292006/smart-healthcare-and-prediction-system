import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  Download,
  FilePlus2,
  Info,
  Loader2,
  Receipt,
  Search,
  Shield,
  X,
} from 'lucide-react';
import { API_BASE, apiFetch, getErrorMessage } from '../lib/api';
import { useToast } from '../lib/toast';
import { ConfirmDialog, EmptyState, LoadingState } from '../components/ui';

interface Invoice {
  id: string;
  invoice_number: string;
  description: string;
  amount: number;
  status: string;
  payment_method: string;
  doctor_name: string;
  created_at: string;
  paid_at: string | null;
}

interface Claim {
  id: string;
  invoice_id: string | null;
  provider_name: string;
  policy_number: string;
  claim_amount: number;
  status: string;
  submitted_at: string;
  notes: string | null;
}

interface BillingStats {
  total_invoices: number;
  paid_count: number;
  unpaid_count: number;
  paid_amount: number;
  unpaid_amount: number;
  total_claims: number;
  submitted_claims: number;
  approved_claims: number;
  rejected_claims: number;
}

export default function BillingPage({ token }: { token: string }) {
  const { showToast } = useToast();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [stats, setStats] = useState<BillingStats | null>(null);
  const [fees, setFees] = useState<{ specialty: string; amount: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Payment modal & confirmation
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [payMethod, setPayMethod] = useState<'card' | 'upi' | 'wallet'>('card');
  const [confirmPayOpen, setConfirmPayOpen] = useState(false);
  const [paying, setPaying] = useState(false);

  // Insurance modal
  const [claimOpen, setClaimOpen] = useState(false);
  const [claimInvoiceId, setClaimInvoiceId] = useState('');
  const [providerName, setProviderName] = useState('');
  const [policyNumber, setPolicyNumber] = useState('');
  const [claimAmount, setClaimAmount] = useState('');
  const [claimNotes, setClaimNotes] = useState('');
  const [submittingClaim, setSubmittingClaim] = useState(false);

  // Fee schedule modal
  const [feesOpen, setFeesOpen] = useState(false);

  const loadAll = useCallback(() => {
    Promise.all([
      apiFetch<{ invoices: Invoice[] }>('/billing/invoices', token),
      apiFetch<{ claims: Claim[] }>('/billing/insurance', token),
      apiFetch<BillingStats>('/billing/stats', token),
      apiFetch<{ fees: { specialty: string; amount: number }[] }>('/billing/fees', token),
    ])
      .then(([invRes, claimRes, statRes, feeRes]) => {
        setInvoices(invRes.invoices || []);
        setClaims(claimRes.claims || []);
        setStats(statRes);
        setFees(feeRes.fees || []);
      })
      .catch((err: unknown) => showToast(getErrorMessage(err, 'Failed to load billing data'), 'error'))
      .finally(() => setLoading(false));
  }, [token, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const generateInvoice = async () => {
    try {
      const inv = await apiFetch<Invoice>('/billing/invoices/generate', token, { method: 'POST' });
      showToast(`Invoice ${inv.invoice_number} generated`, 'success');
      setLoading(true);
      loadAll();
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to generate invoice'), 'error');
    }
  };

  const downloadPdf = async (inv: Invoice) => {
    try {
      const res = await fetch(`${API_BASE}/billing/invoices/${inv.id}/pdf`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to download PDF');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${inv.invoice_number || 'invoice'}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Downloaded ${inv.invoice_number}.pdf`, 'success');
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'PDF download failed'), 'error');
    }
  };

  const handlePay = async () => {
    if (!payTarget) return;
    setPaying(true);
    try {
      const res = await apiFetch<{ message: string }>(`/billing/pay/${payTarget.id}`, token, {
        method: 'POST',
        body: JSON.stringify({ payment_method: payMethod }),
      });
      showToast(res.message || 'Simulated payment completed', 'success');
      setConfirmPayOpen(false);
      setPayTarget(null);
      setLoading(true);
      loadAll();
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Payment failed'), 'error');
    } finally {
      setPaying(false);
    }
  };

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingClaim(true);
    try {
      await apiFetch('/billing/insurance/submit', token, {
        method: 'POST',
        body: JSON.stringify({
          invoice_id: claimInvoiceId || null,
          provider_name: providerName,
          policy_number: policyNumber,
          claim_amount: Number(claimAmount),
          notes: claimNotes || null,
        }),
      });
      showToast('Simulated insurance claim submitted', 'success');
      setClaimOpen(false);
      setClaimInvoiceId('');
      setProviderName('');
      setPolicyNumber('');
      setClaimAmount('');
      setClaimNotes('');
      setLoading(true);
      loadAll();
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to submit claim'), 'error');
    } finally {
      setSubmittingClaim(false);
    }
  };

  const filteredInvoices = invoices.filter((i) => {
    const q = search.toLowerCase();
    const matchesQ =
      (i.invoice_number || '').toLowerCase().includes(q) ||
      (i.description || '').toLowerCase().includes(q) ||
      (i.doctor_name || '').toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'all' || i.status.toLowerCase() === statusFilter;
    return matchesQ && matchesStatus;
  });

  if (loading) return <LoadingState label="Loading invoices & insurance claims..." />;

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Billing & Insurance</h2>
          <p>View consultation invoices, download PDF receipts, simulate payments, and track claims.</p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-outline btn-sm" onClick={() => setFeesOpen(true)}>
            <Receipt size={15} /> Consultation Fees
          </button>
          <button className="btn btn-outline btn-sm" onClick={generateInvoice}>
            <FilePlus2 size={15} /> Generate Invoice
          </button>
          <button className="btn btn-teal btn-sm" onClick={() => setClaimOpen(true)}>
            <Shield size={15} /> Submit Claim
          </button>
        </div>
      </div>

      {/* Simulated Demo Disclaimer */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 14px',
          borderRadius: 8,
          background: 'var(--teal-50)',
          border: '1px solid var(--teal-100)',
          color: 'var(--navy-900)',
          fontSize: 13,
          marginBottom: 18,
        }}
      >
        <Info size={16} color="var(--teal-700)" style={{ flexShrink: 0 }} />
        <span>
          <strong>Simulated Demonstration Mode:</strong> Card, UPI, and Wallet payments and
          insurance claims are simulated for project demonstration. No real payment gateways or
          banking credentials are used.
        </span>
      </div>

      {/* Real KPI Summary */}
      <div className="stats-grid">
        <div className="stat-card">
          <div>
            <div className="stat-label">Outstanding</div>
            <div className="stat-value">₹{(stats?.unpaid_amount ?? 0).toFixed(0)}</div>
            <div className="stat-sub">{stats?.unpaid_count ?? 0} unpaid invoices</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--amber-pale)', color: 'var(--amber)' }}>
            <Receipt size={20} />
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">Total Paid</div>
            <div className="stat-value">₹{(stats?.paid_amount ?? 0).toFixed(0)}</div>
            <div className="stat-sub">{stats?.paid_count ?? 0} paid invoices</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--green-pale)', color: 'var(--green)' }}>
            <CheckCircle2 size={20} />
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">Total Invoices</div>
            <div className="stat-value">{stats?.total_invoices ?? invoices.length}</div>
            <div className="stat-sub">Billing history</div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--teal-50)', color: 'var(--teal-700)' }}>
            <CreditCard size={20} />
          </div>
        </div>
        <div className="stat-card">
          <div>
            <div className="stat-label">Insurance Claims</div>
            <div className="stat-value">{stats?.total_claims ?? claims.length}</div>
            <div className="stat-sub">
              {stats?.approved_claims ?? 0} approved · {stats?.submitted_claims ?? 0} pending
            </div>
          </div>
          <div className="stat-icon" style={{ background: 'var(--blue-pale)', color: 'var(--blue)' }}>
            <Shield size={20} />
          </div>
        </div>
      </div>

      {/* Invoices Table */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header">
          <div className="card-title">Billing History ({filteredInvoices.length})</div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div className="search-wrap">
              <Search size={15} />
              <input
                className="form-input"
                style={{ width: 220 }}
                placeholder="Search invoice # or doctor..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className="form-select"
              style={{ width: 'auto' }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All Statuses</option>
              <option value="unpaid">Unpaid</option>
              <option value="paid">Paid</option>
            </select>
          </div>
        </div>
        <div className="card-body" style={{ padding: 0 }}>
          {filteredInvoices.length === 0 ? (
            <EmptyState
              icon={<Receipt size={22} />}
              title="No invoices found"
              description="Booking an appointment automatically creates an invoice, or generate one above."
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Invoice #</th>
                    <th>Description</th>
                    <th>Doctor</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id}>
                      <td style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 13 }}>
                        {inv.invoice_number}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{inv.description}</div>
                        <div style={{ fontSize: 12, color: 'var(--muted)' }}>{inv.created_at}</div>
                      </td>
                      <td>{inv.doctor_name}</td>
                      <td style={{ fontWeight: 700 }}>₹{inv.amount.toFixed(2)}</td>
                      <td>
                        <span className={`badge ${inv.status === 'Paid' ? 'badge-green' : 'badge-amber'}`}>
                          {inv.status}
                          {inv.payment_method ? ` · ${inv.payment_method}` : ''}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {inv.status === 'Unpaid' && (
                            <button
                              className="btn btn-teal btn-sm"
                              onClick={() => setPayTarget(inv)}
                            >
                              Simulate Pay
                            </button>
                          )}
                          <button
                            className="btn btn-outline btn-sm"
                            onClick={() => downloadPdf(inv)}
                          >
                            <Download size={13} /> PDF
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

      {/* Insurance Claims */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">Insurance Claims ({claims.length})</div>
        </div>
        <div className="card-body" style={{ padding: 0 }}>
          {claims.length === 0 ? (
            <EmptyState
              icon={<Shield size={22} />}
              title="No insurance claims"
              description="Submit a simulated insurance claim using the button above."
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Provider</th>
                    <th>Policy Number</th>
                    <th>Amount</th>
                    <th>Submitted</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {claims.map((c) => (
                    <tr key={c.id}>
                      <td style={{ fontWeight: 600, color: 'var(--navy-900)' }}>{c.provider_name}</td>
                      <td>{c.policy_number}</td>
                      <td style={{ fontWeight: 700 }}>₹{c.claim_amount.toFixed(2)}</td>
                      <td style={{ color: 'var(--muted)', fontSize: 13 }}>{c.submitted_at}</td>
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
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Simulated Payment Modal */}
      {payTarget && (
        <div className="modal-backdrop" onClick={() => setPayTarget(null)}>
          <div className="modal-card" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ fontSize: 17 }}>Simulated Payment ({payTarget.invoice_number})</h3>
              <button
                onClick={() => setPayTarget(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)' }}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div style={{ marginBottom: 14, padding: 14, borderRadius: 10, background: 'var(--surface)' }}>
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>{payTarget.description}</div>
                <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--navy-900)', marginTop: 4 }}>
                  ₹{payTarget.amount.toFixed(2)}
                </div>
              </div>
              <div className="form-group" style={{ marginBottom: 10 }}>
                <label className="form-label">Select Simulated Payment Method</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  {(['card', 'upi', 'wallet'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPayMethod(m)}
                      style={{
                        padding: '10px 8px',
                        borderRadius: 8,
                        border: `1.5px solid ${payMethod === m ? 'var(--teal-600)' : 'var(--border)'}`,
                        background: payMethod === m ? 'var(--teal-50)' : 'white',
                        color: payMethod === m ? 'var(--teal-700)' : 'var(--ink-2)',
                        fontWeight: 600,
                        textTransform: 'uppercase',
                        fontSize: 12.5,
                        cursor: 'pointer',
                      }}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                Demo mode: no real card/UPI credentials are collected or charged.
              </div>
            </div>
            <div className="modal-footer">
              <button className="btn btn-outline btn-sm" onClick={() => setPayTarget(null)}>
                Cancel
              </button>
              <button className="btn btn-teal btn-sm" onClick={() => setConfirmPayOpen(true)}>
                Proceed (Simulated)
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmPayOpen}
        title="Confirm Simulated Payment"
        message={`Record a simulated ${payMethod.toUpperCase()} payment of ₹${payTarget?.amount.toFixed(2)} for ${payTarget?.invoice_number}?`}
        confirmLabel="Confirm Simulated Payment"
        loading={paying}
        onConfirm={handlePay}
        onCancel={() => setConfirmPayOpen(false)}
      />

      {/* Insurance Claim Modal */}
      {claimOpen && (
        <div className="modal-backdrop" onClick={() => setClaimOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ fontSize: 17 }}>Submit Simulated Insurance Claim</h3>
              <button
                onClick={() => setClaimOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)' }}
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleClaimSubmit}>
              <div className="modal-body">
                {invoices.length > 0 && (
                  <div className="form-group">
                    <label className="form-label">Link to Invoice (Optional)</label>
                    <select
                      className="form-select"
                      value={claimInvoiceId}
                      onChange={(e) => {
                        setClaimInvoiceId(e.target.value);
                        const match = invoices.find((i) => i.id === e.target.value);
                        if (match) setClaimAmount(String(match.amount));
                      }}
                    >
                      <option value="">— Select an invoice —</option>
                      {invoices.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.invoice_number} · {i.description} (₹{i.amount})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="form-group">
                  <label className="form-label">Insurance Provider</label>
                  <input
                    className="form-input"
                    required
                    placeholder="e.g. Star Health, HDFC Ergo"
                    value={providerName}
                    onChange={(e) => setProviderName(e.target.value)}
                  />
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div className="form-group">
                    <label className="form-label">Policy Number</label>
                    <input
                      className="form-input"
                      required
                      placeholder="POL-12345"
                      value={policyNumber}
                      onChange={(e) => setPolicyNumber(e.target.value)}
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Claim Amount (₹)</label>
                    <input
                      className="form-input"
                      type="number"
                      min={1}
                      step="0.01"
                      required
                      placeholder="1500"
                      value={claimAmount}
                      onChange={(e) => setClaimAmount(e.target.value)}
                    />
                  </div>
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Notes (Optional)</label>
                  <textarea
                    className="form-textarea"
                    rows={2}
                    value={claimNotes}
                    onChange={(e) => setClaimNotes(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setClaimOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-teal btn-sm" disabled={submittingClaim}>
                  {submittingClaim ? <Loader2 size={14} className="spin" /> : null}
                  Submit Claim
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Consultation Fee Schedule Modal */}
      {feesOpen && (
        <div className="modal-backdrop" onClick={() => setFeesOpen(false)}>
          <div className="modal-card" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 style={{ fontSize: 17 }}>Consultation Fee Schedule</h3>
              <button
                onClick={() => setFeesOpen(false)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--muted)' }}
              >
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ padding: 0 }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Specialty</th>
                    <th>Fee (INR)</th>
                  </tr>
                </thead>
                <tbody>
                  {fees.map((f) => (
                    <tr key={f.specialty}>
                      <td style={{ fontWeight: 600 }}>{f.specialty}</td>
                      <td style={{ fontWeight: 700 }}>₹{f.amount.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="modal-footer">
              <button className="btn btn-navy btn-sm" onClick={() => setFeesOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
