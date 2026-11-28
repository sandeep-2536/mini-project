import { useEffect, useState } from 'react';
import { api } from '../lib/api';

export default function SupervisorTriageSection({ onUpdateSummary }) {
  const [complaints, setComplaints] = useState([]);
  const [verifications, setVerifications] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('triage'); // 'triage' | 'verifications'
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [assignModalComplaint, setAssignModalComplaint] = useState(null);
  const [verifyModalTarget, setVerifyModalTarget] = useState(null);
  const [supervisorRemarks, setSupervisorRemarks] = useState('');
  const [verifyDecision, setVerifyDecision] = useState('APPROVE'); // 'APPROVE' | 'REJECT'
  const [selectedOfficerId, setSelectedOfficerId] = useState('');
  const [assignmentRemarks, setAssignmentRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState(null);

  // Triage state
  const [severity, setSeverity] = useState(3);
  const [impact, setImpact] = useState(3);
  const [urgency, setUrgency] = useState(3);

  const loadAllData = async () => {
    try {
      setLoading(true);
      const [compRes, verRes, offRes] = await Promise.all([
        api.get('/complaints'),
        api.get('/complaints/verifications/pending'),
        api.get('/complaints/officers/available')
      ]);

      setComplaints(compRes.data.complaints || []);
      setVerifications(verRes.data.verifications || []);
      setOfficers(offRes.data.officers || []);
    } catch (err) {
      console.error('Failed to load supervisor data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
  }, []);

  const openTriageModal = (item) => {
    setSelectedComplaint(item);
    setSeverity(item.severity_score || 3);
    setImpact(item.impact_score || 3);
    setUrgency(item.urgency_score || 3);
    setMessage(null);
  };

  const handleTriageSubmit = async (e) => {
    e.preventDefault();
    if (!selectedComplaint) return;
    setSubmitting(true);
    setMessage(null);

    try {
      const res = await api.patch(`/complaints/${selectedComplaint.id}/priority`, {
        severity: Number(severity),
        impact: Number(impact),
        urgency: Number(urgency)
      });
      setMessage({ type: 'success', text: `Prioritized: Base Score ${res.data.baseScore}, Dynamic Priority ${res.data.dynamicPriority}` });
      setSelectedComplaint(null);
      await loadAllData();
      if (onUpdateSummary) onUpdateSummary();
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Failed to update priority' });
    } finally {
      setSubmitting(false);
    }
  };

  const openAssignModal = (item) => {
    setAssignModalComplaint(item);
    setSelectedOfficerId(item.assigned_to ? String(item.assigned_to) : (officers[0]?.id ? String(officers[0].id) : ''));
    setAssignmentRemarks('');
    setMessage(null);
  };

  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    if (!assignModalComplaint || !selectedOfficerId) return;
    setSubmitting(true);
    setMessage(null);

    try {
      const res = await api.post(`/complaints/${assignModalComplaint.id}/assign`, {
        officerId: Number(selectedOfficerId),
        remarks: assignmentRemarks
      });
      setMessage({ type: 'success', text: res.data.message || 'Assigned successfully!' });
      setAssignModalComplaint(null);
      await loadAllData();
      if (onUpdateSummary) onUpdateSummary();
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Assignment failed' });
    } finally {
      setSubmitting(false);
    }
  };

  const openVerifyModal = (item, defaultDecision = 'APPROVE') => {
    setVerifyModalTarget(item);
    setVerifyDecision(defaultDecision);
    setSupervisorRemarks(defaultDecision === 'REJECT' ? 'Photographic proof does not show complete repair. Please re-inspect and fix completely.' : 'Field verification approved. Quality standard met.');
    setMessage(null);
  };

  const handleVerifySubmit = async (e) => {
    e.preventDefault();
    if (!verifyModalTarget) return;
    setSubmitting(true);
    setMessage(null);

    try {
      const res = await api.patch(`/complaints/${verifyModalTarget.id}/verify`, {
        decision: verifyDecision,
        remarks: supervisorRemarks
      });
      setMessage({ type: 'success', text: res.data.message });
      setVerifyModalTarget(null);
      await loadAllData();
      if (onUpdateSummary) onUpdateSummary();
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Verification audit failed' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="supervisor-triage-panel card">
      <div className="supervisor-header-row">
        <div>
          <h2>Supervisor Control Station</h2>
          <p className="subtitle">Audit grievances, assign field officers, and inspect resolution proofs</p>
        </div>
        <div className="supervisor-tabs">
          <button
            className={`tab-btn ${activeTab === 'triage' ? 'active' : ''}`}
            onClick={() => setActiveTab('triage')}
          >
            📋 Grievances & Assignment ({complaints.length})
          </button>
          <button
            className={`tab-btn ${activeTab === 'verifications' ? 'active' : ''}`}
            onClick={() => setActiveTab('verifications')}
          >
            🔍 Resolution Audits {verifications.length > 0 && <span className="tab-badge">{verifications.length}</span>}
          </button>
        </div>
      </div>

      {message && (
        <div className={`alert-banner ${message.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {message.text}
        </div>
      )}

      {loading ? (
        <p className="loading-text">Loading supervisor records...</p>
      ) : activeTab === 'triage' ? (
        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Title / Department</th>
                <th>Status</th>
                <th>Prio (S/I/U)</th>
                <th>Score</th>
                <th>Assigned Officer</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {complaints.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '2rem' }}>
                    No complaints assigned to your department yet.
                  </td>
                </tr>
              ) : (
                complaints.map((item) => (
                  <tr key={item.id}>
                    <td><strong>#{item.id}</strong></td>
                    <td>
                      <div className="complaint-title-cell">{item.title}</div>
                      <small className="dept-badge">{item.department_name}</small>
                      {item.rework_remarks && (
                        <div className="rework-hint">⚠️ Rework Remarks: {item.rework_remarks}</div>
                      )}
                    </td>
                    <td>
                      <span className={`status-badge status-${item.status.toLowerCase()}`}>
                        {item.status}
                      </span>
                    </td>
                    <td>
                      {item.severity_score ? (
                        <span>{item.severity_score} / {item.impact_score} / {item.urgency_score}</span>
                      ) : (
                        <span className="text-muted">Unscored</span>
                      )}
                    </td>
                    <td>
                      <span className="prio-score-badge">
                        {item.calculated_priority != null ? Math.round(item.calculated_priority) : 'Pending'}
                      </span>
                    </td>
                    <td>
                      {item.assigned_officer_name ? (
                        <span className="officer-assigned-pill">
                          👤 {item.assigned_officer_name}
                        </span>
                      ) : (
                        <span className="text-muted">Unassigned</span>
                      )}
                    </td>
                    <td>
                      <div className="action-btn-group">
                        <button
                          className="btn-secondary btn-sm"
                          onClick={() => openTriageModal(item)}
                        >
                          Prioritize
                        </button>
                        <button
                          className="btn-primary btn-sm assign-officer-btn"
                          onClick={() => openAssignModal(item)}
                          disabled={item.status === 'CLOSED'}
                        >
                          {item.assigned_to ? 'Reassign' : 'Assign'}
                        </button>
                        {item.status === 'RESOLVED' && (
                          <button
                            className="btn-accent btn-sm"
                            onClick={() => {
                              setActiveTab('verifications');
                              openVerifyModal(item, 'APPROVE');
                            }}
                          >
                            Audit Proof
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        /* Verifications Tab */
        <div className="verifications-panel">
          {verifications.length === 0 ? (
            <div className="empty-verifications card">
              <p>🎉 All resolved complaints in your department have been verified and closed.</p>
            </div>
          ) : (
            <div className="verification-cards-grid">
              {verifications.map((item) => (
                <div key={item.id} className="verification-card card">
                  <div className="verification-card-header">
                    <div>
                      <span className="ticket-id">Complaint #{item.id}</span>
                      <h3>{item.title}</h3>
                    </div>
                    <span className="status-badge status-resolved">RESOLVED (AWAITING AUDIT)</span>
                  </div>

                  <div className="resolution-audit-box">
                    <h4>Field Officer Resolution Report</h4>
                    <p className="res-details-text">{item.resolution_details || 'No notes provided by field officer.'}</p>
                    
                    {item.resolution_evidence && (
                      <div className="evidence-preview-box">
                        <strong>Work Done Photographic Proof:</strong>
                        <div className="evidence-img-container">
                          <img
                            src={item.resolution_evidence.startsWith('http') ? item.resolution_evidence : `/${item.resolution_evidence}`}
                            alt="Resolution evidence"
                            onError={(e) => {
                              e.target.onerror = null;
                              e.target.src = 'https://placehold.co/400x200?text=Proof+Photo+Uploaded';
                            }}
                          />
                        </div>
                      </div>
                    )}

                    <div className="audit-officer-row">
                      <span>Officer: <strong>{item.assigned_officer_name || item.assigned_officer_email || 'Field Staff'}</strong></span>
                      <span>Resolved At: {new Date(item.resolved_at || item.created_at).toLocaleString()}</span>
                    </div>
                  </div>

                  <div className="verification-actions">
                    <button
                      className="btn-success approve-btn"
                      onClick={() => openVerifyModal(item, 'APPROVE')}
                    >
                      ✅ Approve & Close Grievance
                    </button>
                    <button
                      className="btn-danger reject-btn"
                      onClick={() => openVerifyModal(item, 'REJECT')}
                    >
                      ❌ Reject (Require Rework)
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Prioritization Modal */}
      {selectedComplaint && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <h3>Triage & Priority: #{selectedComplaint.id}</h3>
            <p className="modal-desc">{selectedComplaint.title}</p>
            <p><small>{selectedComplaint.description}</small></p>

            <form onSubmit={handleTriageSubmit}>
              <div className="form-group">
                <label>Severity (1 = Minor inconvenience, 5 = Critical / Hazard): {severity}</label>
                <input
                  type="range"
                  min="1"
                  max="5"
                  value={severity}
                  onChange={(e) => setSeverity(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Impact (1 = Individual / Isolated, 5 = High Traffic / Entire Locality): {impact}</label>
                <input
                  type="range"
                  min="1"
                  max="5"
                  value={impact}
                  onChange={(e) => setImpact(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Urgency (1 = Routine backlog, 5 = Immediate danger): {urgency}</label>
                <input
                  type="range"
                  min="1"
                  max="5"
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value)}
                />
              </div>

              <div className="formula-preview">
                <strong>Formula:</strong> 20 × (0.40×S + 0.30×I + 0.30×U)
                <div className="calculated-val">
                  Preview Base Score: {Math.round(20 * (0.40 * severity + 0.30 * impact + 0.30 * urgency))}
                </div>
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setSelectedComplaint(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={submitting}>
                  {submitting ? 'Saving...' : 'Apply Scoring'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assignment Modal */}
      {assignModalComplaint && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <h3>Assign Grievance #{assignModalComplaint.id} to Field Officer</h3>
            <p className="modal-desc"><strong>Title:</strong> {assignModalComplaint.title}</p>
            <p><small>Department: {assignModalComplaint.department_name}</small></p>

            <form onSubmit={handleAssignSubmit}>
              <div className="form-group">
                <label>Select Field Officer (with active workload)</label>
                <select
                  value={selectedOfficerId}
                  onChange={(e) => setSelectedOfficerId(e.target.value)}
                  required
                >
                  <option value="">-- Select Field Officer --</option>
                  {officers.map((off) => (
                    <option key={off.id} value={off.id}>
                      {off.name} ({off.role_name}) — Active Tasks: {off.active_tasks}
                    </option>
                  ))}
                </select>
                <small className="helper-text">
                  💡 Workload balancing algorithm recommends assigning to the officer with the least active tasks.
                </small>
              </div>

              <div className="form-group">
                <label>Assignment Instructions / Remarks for Officer</label>
                <textarea
                  rows="3"
                  placeholder="E.g., Please inspect the site before 4 PM, fill the pothole with rapid-curing asphalt, and submit photo proof."
                  value={assignmentRemarks}
                  onChange={(e) => setAssignmentRemarks(e.target.value)}
                />
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setAssignModalComplaint(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn-primary" disabled={submitting || !selectedOfficerId}>
                  {submitting ? 'Assigning...' : 'Confirm Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Verification Audit Modal */}
      {verifyModalTarget && (
        <div className="modal-backdrop">
          <div className="modal-card">
            <div className={`decision-banner ${verifyDecision === 'APPROVE' ? 'banner-approve' : 'banner-reject'}`}>
              <h3>{verifyDecision === 'APPROVE' ? '✅ Approve Resolution & Close' : '❌ Reject Resolution & Request Rework'}</h3>
              <p>Complaint #{verifyModalTarget.id}: {verifyModalTarget.title}</p>
            </div>

            <form onSubmit={handleVerifySubmit}>
              <div className="form-group">
                <label>Audit Decision</label>
                <select
                  value={verifyDecision}
                  onChange={(e) => {
                    const dec = e.target.value;
                    setVerifyDecision(dec);
                    setSupervisorRemarks(dec === 'REJECT' ? 'Photographic proof does not show complete repair. Please re-inspect and fix completely.' : 'Field verification approved. Quality standard met.');
                  }}
                >
                  <option value="APPROVE">Approve Resolution (Close Grievance)</option>
                  <option value="REJECT">Reject Resolution (Rollback to In-Progress for Rework)</option>
                </select>
              </div>

              <div className="form-group">
                <label>Supervisor Remarks & Audit Comments</label>
                <textarea
                  rows="4"
                  value={supervisorRemarks}
                  onChange={(e) => setSupervisorRemarks(e.target.value)}
                  placeholder="Enter remarks explaining why the repair was approved or what needs rework..."
                  required
                />
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setVerifyModalTarget(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={verifyDecision === 'APPROVE' ? 'btn-success approve-confirm-btn' : 'btn-danger reject-confirm-btn'}
                  disabled={submitting}
                >
                  {submitting ? 'Processing...' : (verifyDecision === 'APPROVE' ? 'Confirm Approval & Close' : 'Confirm Rejection & Send Rework')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
