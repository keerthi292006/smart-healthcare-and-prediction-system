import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  FileUp,
  GitCompare,
  HelpCircle,
  History,
  Info,
  Loader2,
  Save,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { API_BASE, apiFetch, getErrorMessage } from '../lib/api';
import { useToast } from '../lib/toast';
import { EmptyState, LoadingState } from './ui';
import type { UserProfile } from '../types';

interface TestResult {
  test_name: string;
  value: string;
  units: string;
  reference_range: string;
  status: string;
}

interface LabReportRecord {
  id: string;
  patient_name: string;
  title: string;
  source_type: string;
  insights: TestResult[];
  summary: string;
  review_status: string;
  reviewed_by: string;
  doctor_notes: string;
  created_at: string;
}

interface CompareItem {
  test_name: string;
  current_value: string;
  previous_value: string;
  units: string;
  delta: string;
  trend: string;
}

const SAMPLE_REPORT = `Hemoglobin: 13.5 g/dL (12.0 - 15.5)
Fasting Glucose: 114 mg/dL (70 - 99)
Total Cholesterol: 182 mg/dL (125 - 200)
Vitamin D: 22 ng/mL (30 - 100)
TSH: 2.4 mIU/L`;

interface ComparisonResponse {
  has_previous: boolean;
  previous_title?: string;
  previous_date?: string;
  comparisons: CompareItem[];
}

export default function LabReportAnalyzer({ user }: { user?: UserProfile }) {
  const { showToast } = useToast();
  const token = localStorage.getItem('token');

  const [mode, setMode] = useState<'text' | 'pdf'>('text');
  const [title, setTitle] = useState('Lab Report');
  const [reportText, setReportText] = useState('');
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);

  const [activeReport, setActiveReport] = useState<LabReportRecord | null>(null);
  const [history, setHistory] = useState<LabReportRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  // Manual correction state
  const [editing, setEditing] = useState(false);
  const [draftInsights, setDraftInsights] = useState<TestResult[]>([]);
  const [savingEdits, setSavingEdits] = useState(false);

  // Comparison state
  const [comparison, setComparison] = useState<ComparisonResponse | null>(null);

  // Doctor verification state
  const [doctorNotes, setDoctorNotes] = useState('');
  const [verifying, setVerifying] = useState(false);

  const loadHistory = useCallback(() => {
    apiFetch<{ reports: LabReportRecord[] }>('/reports/history', token)
      .then((d) => setHistory(d.reports || []))
      .catch(() => {})
      .finally(() => setLoadingHistory(false));
  }, [token]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const selectReport = (r: LabReportRecord) => {
    setActiveReport(r);
    setDraftInsights(r.insights || []);
    setDoctorNotes(r.doctor_notes || '');
    setEditing(false);
    setComparison(null);
  };

  const handleAnalyzeText = async () => {
    if (reportText.trim().length < 5) {
      showToast('Please paste lab report text (at least 5 characters).', 'error');
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<LabReportRecord>('/reports/analyze', token, {
        method: 'POST',
        body: JSON.stringify({ report_text: reportText, title }),
      });
      selectReport(data);
      showToast('Lab report parsed & saved', 'success');
      setLoadingHistory(true);
      loadHistory();
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Analysis failed'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleUploadPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfFile) {
      showToast('Please select a digital PDF file first.', 'error');
      return;
    }
    setLoading(true);
    try {
      const form = new FormData();
      form.append('file', pdfFile);
      form.append('title', title || pdfFile.name);

      const res = await fetch(`${API_BASE}/reports/upload-pdf`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || 'PDF upload failed');
      }
      selectReport(data);
      showToast('PDF extracted & analyzed successfully', 'success');
      setLoadingHistory(true);
      loadHistory();
    } catch (err: unknown) {
      const msg = getErrorMessage(err, 'PDF extraction failed');
      showToast(msg, 'error');
      if (msg.toLowerCase().includes('scanned')) {
        setMode('text');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSaveCorrections = async () => {
    if (!activeReport) return;
    setSavingEdits(true);
    try {
      const updated = await apiFetch<LabReportRecord>(`/reports/${activeReport.id}`, token, {
        method: 'PUT',
        body: JSON.stringify({ title: activeReport.title, insights: draftInsights }),
      });
      selectReport(updated);
      showToast('Extracted values updated', 'success');
      setLoadingHistory(true);
      loadHistory();
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Failed to save corrections'), 'error');
    } finally {
      setSavingEdits(false);
    }
  };

  const handleCompare = async () => {
    if (!activeReport) return;
    try {
      const comp = await apiFetch<ComparisonResponse>(`/reports/${activeReport.id}/compare`, token);
      setComparison(comp);
      if (!comp.has_previous) {
        showToast('No earlier report found to compare against.', 'info');
      }
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Comparison failed'), 'error');
    }
  };

  const handleVerify = async () => {
    if (!activeReport) return;
    setVerifying(true);
    try {
      const updated = await apiFetch<LabReportRecord>(
        `/reports/${activeReport.id}/verify`,
        token,
        {
          method: 'PATCH',
          body: JSON.stringify({ doctor_notes: doctorNotes }),
        }
      );
      selectReport(updated);
      showToast('Lab report verified by doctor', 'success');
      setLoadingHistory(true);
      loadHistory();
    } catch (err: unknown) {
      showToast(getErrorMessage(err, 'Verification failed'), 'error');
    } finally {
      setVerifying(false);
    }
  };

  const downloadSummary = () => {
    if (!activeReport) return;
    const lines = [
      `MediSmart Lab Report Summary`,
      `Title: ${activeReport.title}`,
      `Date: ${activeReport.created_at}`,
      `Review Status: ${activeReport.review_status}${activeReport.reviewed_by ? ` (${activeReport.reviewed_by})` : ''}`,
      ``,
      `Summary: ${activeReport.summary}`,
      ``,
      `Extracted Results:`,
      ...activeReport.insights.map(
        (i) =>
          `- ${i.test_name}: ${i.value} ${i.units} | Ref: ${i.reference_range || 'N/A'} | Status: ${i.status}`
      ),
      activeReport.doctor_notes ? `\nDoctor Notes: ${activeReport.doctor_notes}` : '',
      `\nDisclaimer: Informational extraction only. Not a medical diagnosis or prescription.`,
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeReport.title.replace(/\s+/g, '_')}_summary.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const statusBadge = (s: string) => {
    if (s === 'Normal') return { cls: 'badge-green', icon: <CheckCircle2 size={12} /> };
    if (s === 'High') return { cls: 'badge-red', icon: <AlertCircle size={12} /> };
    if (s === 'Low') return { cls: 'badge-amber', icon: <AlertCircle size={12} /> };
    return { cls: 'badge-navy', icon: <HelpCircle size={12} /> };
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h2>Medical Report Analyzer</h2>
          <p>Upload digital PDF lab reports or paste text to extract, correct, compare, and review results.</p>
        </div>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => {
            setMode('text');
            setReportText(SAMPLE_REPORT);
          }}
        >
          <Sparkles size={14} /> Load Sample Report
        </button>
      </div>

      {/* Informational Disclaimer */}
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
          <strong>Informational Tool Only:</strong> Values without a report reference range are
          marked <em>Uncertain</em> (never invented). This tool does not provide medical diagnoses
          or prescriptions.
        </span>
      </div>

      {/* Input Card */}
      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header">
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'text' ? 'btn-navy' : 'btn-outline'}`}
              onClick={() => setMode('text')}
            >
              <FileText size={14} /> Manual Text
            </button>
            <button
              type="button"
              className={`btn btn-sm ${mode === 'pdf' ? 'btn-navy' : 'btn-outline'}`}
              onClick={() => setMode('pdf')}
            >
              <FileUp size={14} /> Upload Digital PDF
            </button>
          </div>
        </div>

        <div className="card-body">
          <div className="form-group">
            <label className="form-label">Report Title</label>
            <input
              className="form-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Annual Blood Panel"
            />
          </div>

          {mode === 'text' ? (
            <>
              <textarea
                className="form-textarea"
                rows={5}
                value={reportText}
                onChange={(e) => setReportText(e.target.value)}
                placeholder="Paste lab report lines, e.g.:&#10;Hemoglobin: 13.5 g/dL (12.0 - 15.5)&#10;Glucose: 114 mg/dL (70 - 99)"
                style={{ fontFamily: 'monospace', fontSize: 13.5 }}
              />
              <div style={{ marginTop: 12 }}>
                <button className="btn btn-teal" onClick={handleAnalyzeText} disabled={loading}>
                  {loading ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
                  {loading ? 'Analyzing...' : 'Analyze Text'}
                </button>
              </div>
            </>
          ) : (
            <form onSubmit={handleUploadPdf}>
              <div className="form-group">
                <label className="form-label">Select PDF Report (Max 5 MB, Digital Text PDF)</label>
                <input
                  className="form-input"
                  type="file"
                  accept=".pdf,application/pdf"
                  onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                />
              </div>
              <button type="submit" className="btn btn-teal" disabled={loading || !pdfFile}>
                {loading ? <Loader2 size={15} className="spin" /> : <FileUp size={15} />}
                {loading ? 'Extracting PDF...' : 'Upload & Extract PDF'}
              </button>
            </form>
          )}
        </div>
      </div>

      {/* Active Report Details */}
      {activeReport && (
        <div className="card" style={{ marginBottom: 20 }}>
          <div className="card-header">
            <div>
              <div className="card-title">{activeReport.title}</div>
              <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
                {activeReport.created_at} · Source: {activeReport.source_type.toUpperCase()} ·{' '}
                <span
                  className={`badge ${
                    activeReport.review_status === 'Verified' ? 'badge-green' : 'badge-amber'
                  }`}
                >
                  {activeReport.review_status}
                </span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-outline btn-sm" onClick={() => setEditing(!editing)}>
                <Edit3 size={14} /> {editing ? 'Cancel Edit' : 'Correct Values'}
              </button>
              <button className="btn btn-outline btn-sm" onClick={handleCompare}>
                <GitCompare size={14} /> Compare Previous
              </button>
              <button className="btn btn-navy btn-sm" onClick={downloadSummary}>
                <Download size={14} /> Download Summary
              </button>
            </div>
          </div>

          <div className="card-body">
            <div
              style={{
                padding: '12px 14px',
                borderRadius: 8,
                background: 'var(--surface)',
                borderLeft: '4px solid var(--teal-600)',
                fontSize: 13.5,
                marginBottom: 16,
              }}
            >
              {activeReport.summary}
            </div>

            {editing ? (
              <div>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Test Name</th>
                        <th>Value</th>
                        <th>Units</th>
                        <th>Reference Range (min-max)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {draftInsights.map((row, idx) => (
                        <tr key={idx}>
                          <td>
                            <input
                              className="form-input"
                              value={row.test_name}
                              onChange={(e) => {
                                const next = [...draftInsights];
                                next[idx] = { ...row, test_name: e.target.value };
                                setDraftInsights(next);
                              }}
                            />
                          </td>
                          <td>
                            <input
                              className="form-input"
                              value={row.value}
                              onChange={(e) => {
                                const next = [...draftInsights];
                                next[idx] = { ...row, value: e.target.value };
                                setDraftInsights(next);
                              }}
                            />
                          </td>
                          <td>
                            <input
                              className="form-input"
                              value={row.units}
                              onChange={(e) => {
                                const next = [...draftInsights];
                                next[idx] = { ...row, units: e.target.value };
                                setDraftInsights(next);
                              }}
                            />
                          </td>
                          <td>
                            <input
                              className="form-input"
                              placeholder="e.g. 70-99"
                              value={row.reference_range}
                              onChange={(e) => {
                                const next = [...draftInsights];
                                next[idx] = { ...row, reference_range: e.target.value };
                                setDraftInsights(next);
                              }}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div style={{ marginTop: 12 }}>
                  <button
                    className="btn btn-teal btn-sm"
                    onClick={handleSaveCorrections}
                    disabled={savingEdits}
                  >
                    {savingEdits ? <Loader2 size={14} className="spin" /> : <Save size={14} />}
                    Save Corrections
                  </button>
                </div>
              </div>
            ) : activeReport.insights.length === 0 ? (
              <EmptyState
                icon={<FileText size={22} />}
                title="No structured test values extracted"
                description="Try formatting lines as 'Test Name: Value Unit (Min - Max)'."
              />
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Test Name</th>
                      <th>Measured Value</th>
                      <th>Reference Range</th>
                      <th>Classification</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeReport.insights.map((item, idx) => {
                      const b = statusBadge(item.status);
                      return (
                        <tr key={idx}>
                          <td style={{ fontWeight: 600 }}>{item.test_name}</td>
                          <td style={{ fontWeight: 700 }}>
                            {item.value} {item.units}
                          </td>
                          <td style={{ color: 'var(--muted)' }}>
                            {item.reference_range || 'Not specified'}
                          </td>
                          <td>
                            <span className={`badge ${b.cls}`}>
                              {b.icon} {item.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Comparison Section */}
            {comparison?.has_previous && (
              <div style={{ marginTop: 20 }}>
                <h4 style={{ marginBottom: 10 }}>
                  Comparison vs. Previous Report ({comparison.previous_title} ·{' '}
                  {comparison.previous_date})
                </h4>
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Test</th>
                        <th>Previous</th>
                        <th>Current</th>
                        <th>Change</th>
                        <th>Trend</th>
                      </tr>
                    </thead>
                    <tbody>
                      {comparison.comparisons.map((c, i) => (
                        <tr key={i}>
                          <td style={{ fontWeight: 600 }}>{c.test_name}</td>
                          <td>
                            {c.previous_value} {c.units}
                          </td>
                          <td style={{ fontWeight: 700 }}>
                            {c.current_value} {c.units}
                          </td>
                          <td>{c.delta}</td>
                          <td>
                            <span className="badge badge-navy">{c.trend}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Doctor Verification Section */}
            {(user?.role === 'doctor' || user?.role === 'admin') && (
              <div
                style={{
                  marginTop: 20,
                  padding: 16,
                  borderRadius: 10,
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ShieldCheck size={16} color="var(--teal-700)" /> Doctor Review & Verification
                </div>
                <textarea
                  className="form-textarea"
                  rows={2}
                  placeholder="Add clinical review notes for the patient..."
                  value={doctorNotes}
                  onChange={(e) => setDoctorNotes(e.target.value)}
                />
                <button
                  className="btn btn-teal btn-sm"
                  style={{ marginTop: 10 }}
                  onClick={handleVerify}
                  disabled={verifying}
                >
                  {verifying ? <Loader2 size={14} className="spin" /> : <ShieldCheck size={14} />}
                  Mark as Verified
                </button>
              </div>
            )}

            {activeReport.doctor_notes && user?.role === 'patient' && (
              <div
                style={{
                  marginTop: 16,
                  padding: 12,
                  borderRadius: 8,
                  background: 'var(--green-pale)',
                  fontSize: 13.5,
                }}
              >
                <strong>Doctor Review ({activeReport.reviewed_by}):</strong>{' '}
                {activeReport.doctor_notes}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Report History */}
      <div className="card">
        <div className="card-header">
          <div className="card-title">
            <History size={17} /> Previous Report History ({history.length})
          </div>
        </div>
        <div className="card-body" style={{ padding: 0 }}>
          {loadingHistory ? (
            <LoadingState label="Loading report history..." />
          ) : history.length === 0 ? (
            <EmptyState
              icon={<History size={22} />}
              title="No saved lab reports yet"
              description="Analyze text or upload a digital PDF above to build your report history."
            />
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Title</th>
                    {user?.role !== 'patient' && <th>Patient</th>}
                    <th>Source</th>
                    <th>Tests</th>
                    <th>Review Status</th>
                    <th>Date</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((r) => (
                    <tr key={r.id}>
                      <td style={{ fontWeight: 600 }}>{r.title}</td>
                      {user?.role !== 'patient' && <td>{r.patient_name}</td>}
                      <td>
                        <span className="badge badge-navy">{r.source_type.toUpperCase()}</span>
                      </td>
                      <td>{r.insights?.length || 0}</td>
                      <td>
                        <span
                          className={`badge ${
                            r.review_status === 'Verified' ? 'badge-green' : 'badge-amber'
                          }`}
                        >
                          {r.review_status}
                        </span>
                      </td>
                      <td style={{ fontSize: 12.5, color: 'var(--muted)' }}>{r.created_at}</td>
                      <td>
                        <button className="btn btn-outline btn-sm" onClick={() => selectReport(r)}>
                          Open
                        </button>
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
  );
}
