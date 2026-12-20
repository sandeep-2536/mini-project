import { useEffect, useState } from "react";
import { Eye, FileText, Image as ImageIcon, Search, X } from "lucide-react";
import { api, getMediaUrl, isPdfPath } from "../lib/api";

const CATEGORIES = [
  "Road Damage",
  "Water Supply",
  "Sanitation",
  "Street Lighting",
  "Public Health",
  "Other Civic Issue"
];

function EvidenceViewer({ items, title, onPreviewImage }) {
  if (!items || items.length === 0) return null;
  return (
    <div className="evidence-preview-box">
      <strong>{title}</strong>
      <div className="evidence-thumbnails" style={{ marginTop: 6 }}>
        {items.map((filePath, idx) => {
          const url = getMediaUrl(filePath);
          if (isPdfPath(filePath)) {
            return (
              <a
                key={idx}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="pdf-link-btn"
              >
                <FileText size={14} /> Open PDF #{idx + 1}
              </a>
            );
          }
          return (
            <button
              key={idx}
              type="button"
              className="evidence-thumb-btn"
              onClick={() => onPreviewImage(url)}
            >
              <ImageIcon size={14} /> Preview Photo #{idx + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default function SupervisorTriageSection({ user, dashboard, onUpdateSummary }) {
  const [complaints, setComplaints] = useState([]);
  const [verifications, setVerifications] = useState([]);
  const [officers, setOfficers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("triage"); // 'triage' | 'verifications'
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [detailComplaint, setDetailComplaint] = useState(null);
  const [assignModalComplaint, setAssignModalComplaint] = useState(null);
  const [verifyModalTarget, setVerifyModalTarget] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);

  // Filters & sorting
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [priorityTierFilter, setPriorityTierFilter] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [sortBy, setSortBy] = useState("aged");

  // Modal form states
  const [severity, setSeverity] = useState(3);
  const [impact, setImpact] = useState(3);
  const [urgency, setUrgency] = useState(3);
  const [triageNotes, setTriageNotes] = useState("");
  const [triageDecision, setTriageDecision] = useState("UNDER_REVIEW");

  const [selectedOfficerId, setSelectedOfficerId] = useState("");
  const [assignmentRemarks, setAssignmentRemarks] = useState("");

  const [verifyDecision, setVerifyDecision] = useState("APPROVE");
  const [supervisorRemarks, setSupervisorRemarks] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState(null);

  const loadAllData = async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      if (categoryFilter) params.set("category", categoryFilter);
      if (priorityTierFilter) params.set("priority_tier", priorityTierFilter);
      if (overdueOnly) params.set("overdue", "true");
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      if (sortBy) params.set("sort", sortBy);

      const officerUrl = user?.department_id
        ? `/complaints/officers/available?department_id=${user.department_id}`
        : "/complaints/officers/available";

      const [compRes, verRes, offRes] = await Promise.all([
        api.get(`/complaints?${params.toString()}`),
        api.get("/complaints/verifications/pending"),
        api.get(officerUrl)
      ]);

      setComplaints(compRes.data.complaints || []);
      setVerifications(verRes.data.verifications || []);
      setOfficers(offRes.data.officers || []);
    } catch (err) {
      setMessage({
        type: "error",
        text: err.response?.data?.message || "Failed to load supervisor workspace."
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllData();
  }, [statusFilter, categoryFilter, priorityTierFilter, overdueOnly, sortBy]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadAllData();
  };

  const openTriageModal = (item) => {
    setSelectedComplaint(item);
    setSeverity(item.severity || 3);
    setImpact(item.impact || 3);
    setUrgency(item.urgency || 3);
    setTriageNotes(item.supervisor_notes || "");
    setTriageDecision("UNDER_REVIEW");
    setMessage(null);
  };

  const handleTriageSubmit = async (e) => {
    e.preventDefault();
    if (!selectedComplaint) return;
    if (triageDecision === "REJECTED" && triageNotes.trim().length < 5) {
      setMessage({ type: "error", text: "Please provide a rejection reason (at least 5 characters)." });
      return;
    }

    setSubmitting(true);
    setMessage(null);

    try {
      const payload = {
        severity: Number(severity),
        impact: Number(impact),
        urgency: Number(urgency),
        notes: triageNotes.trim()
      };
      if (triageDecision === "REJECTED") {
        payload.status = "REJECTED";
      } else if (selectedComplaint.status === "SUBMITTED") {
        payload.status = "UNDER_REVIEW";
      }

      const res = await api.patch(`/complaints/${selectedComplaint.complaint_id}/priority`, payload);
      setMessage({
        type: "success",
        text: `${res.data.message} Base Score: ${res.data.priorityScore} (${res.data.priorityTier}), Status: ${res.data.status}`
      });
      setSelectedComplaint(null);
      await loadAllData();
      if (onUpdateSummary) onUpdateSummary();
    } catch (err) {
      setMessage({ type: "error", text: err.response?.data?.message || "Failed to update priority assessment." });
    } finally {
      setSubmitting(false);
    }
  };

  const openAssignModal = async (item) => {
    setAssignModalComplaint(item);
    setAssignmentRemarks(item.assigned_officer_id ? "" : (item.assignment_notes || ""));
    setMessage(null);
    try {
      const deptParam = item.department_id ? `?department_id=${item.department_id}` : "";
      const { data } = await api.get(`/complaints/officers/available${deptParam}`);
      const deptOfficers = data.officers || [];
      setOfficers(deptOfficers);
      setSelectedOfficerId(
        item.assigned_officer_id
          ? String(item.assigned_officer_id)
          : (deptOfficers[0]?.user_id ? String(deptOfficers[0].user_id) : "")
      );
    } catch (err) {
      setMessage({ type: "error", text: err.response?.data?.message || "Failed to load eligible officers." });
    }
  };

  const handleAssignSubmit = async (e) => {
    e.preventDefault();
    if (!assignModalComplaint || !selectedOfficerId) return;
    const isReassignment = Boolean(assignModalComplaint.assigned_officer_id);
    if (isReassignment && !assignmentRemarks.trim()) {
      setMessage({ type: "error", text: "Please provide a reason for reassigning this complaint." });
      return;
    }
    setSubmitting(true);
    setMessage(null);

    try {
      const res = await api.post(`/complaints/${assignModalComplaint.complaint_id}/assign`, {
        officer_id: Number(selectedOfficerId),
        notes: assignmentRemarks.trim()
      });
      setMessage({ type: "success", text: res.data.message || "Assigned successfully!" });
      setAssignModalComplaint(null);
      await loadAllData();
      if (onUpdateSummary) onUpdateSummary();
    } catch (err) {
      setMessage({ type: "error", text: err.response?.data?.message || "Assignment failed." });
    } finally {
      setSubmitting(false);
    }
  };

  const openVerifyModal = (item, defaultDecision = "APPROVE") => {
    setVerifyModalTarget(item);
    setVerifyDecision(defaultDecision);
    setSupervisorRemarks(
      defaultDecision === "REJECT"
        ? ""
        : "Field verification approved. Quality standard met."
    );
    setMessage(null);
  };

  const handleVerifySubmit = async (e) => {
    e.preventDefault();
    if (!verifyModalTarget) return;
    if (verifyDecision === "REJECT" && supervisorRemarks.trim().length < 5) {
      setMessage({ type: "error", text: "Mandatory rejection remarks (at least 5 characters) are required." });
      return;
    }
    setSubmitting(true);
    setMessage(null);

    try {
      const res = await api.patch(`/complaints/${verifyModalTarget.complaint_id}/verify`, {
        action: verifyDecision,
        supervisor_remarks: supervisorRemarks.trim()
      });
      setMessage({ type: "success", text: res.data.message });
      setVerifyModalTarget(null);
      await loadAllData();
      if (onUpdateSummary) onUpdateSummary();
    } catch (err) {
      setMessage({ type: "error", text: err.response?.data?.message || "Verification audit failed." });
    } finally {
      setSubmitting(false);
    }
  };

  const previewBaseScore = Number((20 * (0.40 * Number(severity) + 0.30 * Number(impact) + 0.30 * Number(urgency))).toFixed(2));
  const summaries = dashboard?.summaries;

  return (
    <div className="supervisor-triage-section">
      <div className="supervisor-header-row">
        <div>
          <h2>Supervisor Control Station</h2>
          <p className="muted">
            {user?.department_name
              ? `Department Scope: ${user.department_name} — Triage grievances, assign department field officers, and audit resolutions.`
              : "Review grievances, assign eligible field officers, and audit resolution proofs."}
          </p>
        </div>
        <div className="supervisor-tabs">
          <button
            className={`tab-btn ${activeTab === "triage" ? "active" : ""}`}
            onClick={() => setActiveTab("triage")}
          >
            Grievances & Assignment ({complaints.length})
          </button>
          <button
            className={`tab-btn ${activeTab === "verifications" ? "active" : ""}`}
            onClick={() => setActiveTab("verifications")}
          >
            Resolution Audits {verifications.length > 0 && <span className="tab-badge">{verifications.length}</span>}
          </button>
        </div>
      </div>

      {/* Department Summaries (Priority, Category, Age, Officer Workload) */}
      {summaries && (
        <div className="supervisor-analytics-grid">
          <div className="analytics-card">
            <h4>Priority Tiers</h4>
            <div className="analytics-chips">
              {Object.entries(summaries.by_priority_tier || {}).map(([tier, cnt]) => (
                <span key={tier} className="analytics-chip">{tier}: {cnt}</span>
              ))}
            </div>
          </div>
          <div className="analytics-card">
            <h4>Categories</h4>
            <div className="analytics-chips">
              {(summaries.by_category || []).length === 0 ? (
                <span className="analytics-chip">No complaints</span>
              ) : (
                summaries.by_category.map((c) => (
                  <span key={c.category} className="analytics-chip">{c.category}: {c.count}</span>
                ))
              )}
            </div>
          </div>
          <div className="analytics-card">
            <h4>Complaint Age & SLA</h4>
            <div className="analytics-chips">
              <span className="analytics-chip">Avg Age: {summaries.avg_age_hours}h</span>
              <span className="analytics-chip">SLA Target: {dashboard?.department_sla_hours || 72}h</span>
              <span className="analytics-chip">Overdue: {dashboard?.overdue_complaints ?? 0}</span>
            </div>
          </div>
          <div className="analytics-card">
            <h4>Department Officer Workload</h4>
            <div className="analytics-chips">
              {(summaries.officer_workload || []).length === 0 ? (
                <span className="analytics-chip">No field officers assigned to dept</span>
              ) : (
                summaries.officer_workload.map((o) => (
                  <span key={o.user_id} className="analytics-chip">{o.name}: {o.active_workload} active</span>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {message && (
        <div className={message.type === "error" ? "alert" : "success-banner"}>
          <div className="success-text">{message.text}</div>
          <button className="close-banner-btn" onClick={() => setMessage(null)}><X size={16} /></button>
        </div>
      )}

      {activeTab === "triage" && (
        <div className="filter-bar">
          <form className="search-form" onSubmit={handleSearchSubmit}>
            <Search size={16} />
            <input
              type="text"
              placeholder="Search title, description, address, city..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <button type="submit" className="btn-secondary" style={{ border: "none", background: "transparent", cursor: "pointer", fontWeight: 700, color: "#17634f" }}>
              Search
            </button>
          </form>

          <div className="filter-selects">
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All Statuses</option>
              <option value="SUBMITTED">Submitted</option>
              <option value="UNDER_REVIEW">Under Review</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="RESOLVED">Resolved</option>
              <option value="CLOSED">Closed</option>
              <option value="REJECTED">Rejected</option>
            </select>

            <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="">All Categories</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>

            <select value={priorityTierFilter} onChange={(e) => setPriorityTierFilter(e.target.value)}>
              <option value="">All Tiers</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="HIGH">HIGH</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="LOW">LOW</option>
            </select>

            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700 }}>
              <input type="checkbox" checked={overdueOnly} onChange={(e) => setOverdueOnly(e.target.checked)} />
              Overdue
            </label>

            <div className="sort-toggles">
              <button type="button" className={`sort-pill ${sortBy === "aged" ? "active" : ""}`} onClick={() => setSortBy("aged")}>
                Aged Priority
              </button>
              <button type="button" className={`sort-pill ${sortBy === "priority" ? "active" : ""}`} onClick={() => setSortBy("priority")}>
                Base Score
              </button>
              <button type="button" className={`sort-pill ${sortBy === "date" ? "active" : ""}`} onClick={() => setSortBy("date")}>
                Newest
              </button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <div className="empty-state">Loading supervisor records...</div>
      ) : activeTab === "triage" ? (
        <div className="table-wrap">
          <table className="triage-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Title / Category / Age</th>
                <th>Status</th>
                <th>S / I / U</th>
                <th>Priority (Base / Aged)</th>
                <th>Assigned Officer</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {complaints.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: "center", padding: "2rem" }}>
                    No complaints match the current department filter.
                  </td>
                </tr>
              ) : (
                complaints.map((item) => {
                  const canTriage = ["SUBMITTED", "UNDER_REVIEW", "ASSIGNED", "IN_PROGRESS"].includes(item.status);
                  const canAssign = ["SUBMITTED", "UNDER_REVIEW", "ASSIGNED", "IN_PROGRESS"].includes(item.status);
                  return (
                    <tr key={item.complaint_id} className={item.priority_tier === "CRITICAL" ? "row-critical" : ""}>
                      <td><strong>#{item.complaint_id}</strong></td>
                      <td>
                        <div className="citizen-name">{item.title || "Untitled Complaint"}</div>
                        <div>
                          <span className="category-tag-sm">{item.category}</span>{" "}
                          <small className="muted">{item.department_name} · {item.age_in_hours}h old</small>
                          {item.is_overdue && <span className="overdue-badge">OVERDUE</span>}
                        </div>
                        {item.verification_status === "REJECTED" && item.supervisor_remarks && (
                          <div className="rework-hint">Rework Remarks: {item.supervisor_remarks}</div>
                        )}
                      </td>
                      <td>
                        <span className={`status-badge status-${item.status.toLowerCase()}`}>
                          {item.status.replace("_", " ")}
                        </span>
                      </td>
                      <td>
                        {item.is_assessed ? (
                          <span>{item.severity} / {item.impact} / {item.urgency}</span>
                        ) : (
                          <span className="muted">Default ({item.severity}/{item.impact}/{item.urgency})</span>
                        )}
                      </td>
                      <td>
                        <div className="aged-score-cell">
                          <span className="aged-score-val">{Number(item.aged_priority_score).toFixed(1)}</span>
                          <small className="muted">Base {Number(item.base_priority_score).toFixed(1)} ({item.priority_tier})</small>
                        </div>
                      </td>
                      <td>
                        {item.assigned_officer_name ? (
                          <span className="officer-assigned-pill">{item.assigned_officer_name}</span>
                        ) : (
                          <span className="muted">Unassigned</span>
                        )}
                      </td>
                      <td>
                        <div className="action-buttons">
                          <button
                            type="button"
                            className="view-evidence-btn"
                            title="Inspect full details"
                            onClick={() => setDetailComplaint(item)}
                          >
                            <Eye size={14} />
                          </button>
                          <button
                            type="button"
                            className="edit-dept-btn"
                            disabled={!canTriage}
                            onClick={() => openTriageModal(item)}
                          >
                            Review
                          </button>
                          <button
                            type="button"
                            className="triage-action-btn"
                            disabled={!canAssign}
                            onClick={() => openAssignModal(item)}
                          >
                            {item.assigned_officer_id ? "Reassign" : "Assign"}
                          </button>
                          {item.status === "RESOLVED" && (
                            <button
                              type="button"
                              className="edit-dept-btn"
                              onClick={() => {
                                setActiveTab("verifications");
                                openVerifyModal(item, "APPROVE");
                              }}
                            >
                              Verify
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="verifications-panel">
          {verifications.length === 0 ? (
            <div className="empty-state">
              <p>All resolved complaints in your department have been verified.</p>
            </div>
          ) : (
            <div className="verification-cards-grid">
              {verifications.map((item) => (
                <div key={item.complaint_id} className="verification-card">
                  <div className="verification-card-header">
                    <div>
                      <span className="complaint-id">Complaint #{item.complaint_id}</span>
                      <h3>{item.title}</h3>
                      <small className="muted">{item.address}, {item.city}</small>
                    </div>
                    <span className="status-badge status-resolved">PENDING AUDIT</span>
                  </div>

                  <div className="resolution-audit-box">
                    <h4>Field Officer Resolution Report</h4>
                    <p className="res-details-text">{item.resolution_details || "No notes provided."}</p>

                    <EvidenceViewer
                      items={item.resolution_evidence}
                      title="Work Done Photographic / Document Proof:"
                      onPreviewImage={setPreviewImage}
                    />

                    <div className="audit-officer-row">
                      <span>Officer: <strong>{item.officer_name || item.officer_email || "Field Officer"}</strong></span>
                      <span>Submitted: {new Date(item.resolution_submitted_at || item.created_at).toLocaleString()}</span>
                    </div>
                  </div>

                  <div className="verification-actions">
                    <button
                      type="button"
                      className="approve-btn"
                      onClick={() => openVerifyModal(item, "APPROVE")}
                    >
                      Approve & Close
                    </button>
                    <button
                      type="button"
                      className="reject-btn"
                      onClick={() => openVerifyModal(item, "REJECT")}
                    >
                      Reject (Require Rework)
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Details Modal */}
      {detailComplaint && (
        <div className="modal-backdrop">
          <div className="modal-content">
            <div className="modal-header">
              <div>
                <h3>Complaint #{detailComplaint.complaint_id} Details</h3>
                <p className="muted">{detailComplaint.department_name} · {detailComplaint.status}</p>
              </div>
              <button className="modal-close" onClick={() => setDetailComplaint(null)}><X size={20} /></button>
            </div>
            <div className="intake-form">
              <div className="complaint-inspect-box">
                <div className="inspect-row"><strong>Title:</strong> {detailComplaint.title}</div>
                <div className="inspect-row"><strong>Category:</strong> {detailComplaint.category}</div>
                <div className="inspect-row"><strong>Citizen:</strong> {detailComplaint.citizen_name} ({detailComplaint.citizen_phone || detailComplaint.citizen_email})</div>
                <div className="inspect-row"><strong>Location:</strong> {detailComplaint.address}, {detailComplaint.city}</div>
                <div className="inspect-row"><strong>Priority:</strong> Base {Number(detailComplaint.base_priority_score).toFixed(1)} / Aged {Number(detailComplaint.aged_priority_score).toFixed(1)} ({detailComplaint.priority_tier})</div>
                <div className="inspect-row"><strong>Age / SLA:</strong> {detailComplaint.age_in_hours}h / {detailComplaint.sla_hours}h {detailComplaint.is_overdue ? "(OVERDUE)" : ""}</div>
                <div className="inspect-row"><strong>Submitted:</strong> {new Date(detailComplaint.created_at).toLocaleString()}</div>
                {detailComplaint.assigned_officer_name && (
                  <div className="inspect-row"><strong>Assigned Officer:</strong> {detailComplaint.assigned_officer_name} ({new Date(detailComplaint.assigned_at).toLocaleString()})</div>
                )}
                {detailComplaint.supervisor_notes && (
                  <div className="inspect-row"><strong>Supervisor Notes:</strong> {detailComplaint.supervisor_notes}</div>
                )}
              </div>
              <div className="form-group">
                <label>Description</label>
                <p style={{ margin: 0, fontSize: 13 }}>{detailComplaint.description}</p>
              </div>
              <EvidenceViewer items={detailComplaint.evidence} title="Citizen Attachments:" onPreviewImage={setPreviewImage} />
              {detailComplaint.resolution_details && (
                <div className="resolution-audit-box">
                  <h4>Resolution Submission ({detailComplaint.verification_status})</h4>
                  <p className="res-details-text">{detailComplaint.resolution_details}</p>
                  {detailComplaint.supervisor_remarks && (
                    <p style={{ margin: "4px 0", fontSize: 12 }}><strong>Audit Remarks:</strong> {detailComplaint.supervisor_remarks}</p>
                  )}
                  <EvidenceViewer items={detailComplaint.resolution_evidence} title="Resolution Proof:" onPreviewImage={setPreviewImage} />
                </div>
              )}
              <div className="modal-actions">
                <button type="button" className="primary-btn" onClick={() => setDetailComplaint(null)}>Close</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Prioritization & Review Modal */}
      {selectedComplaint && (
        <div className="modal-backdrop">
          <div className="modal-content">
            <div className="modal-header">
              <div>
                <h3>Review & Triage: #{selectedComplaint.complaint_id}</h3>
                <p className="muted">{selectedComplaint.title}</p>
              </div>
              <button className="modal-close" onClick={() => setSelectedComplaint(null)}><X size={20} /></button>
            </div>

            <form onSubmit={handleTriageSubmit} className="intake-form">
              <div className="formula-box">
                <div className="formula-title">Dynamic Priority Formula</div>
                <div className="formula-math">B = 20 × (0.40×S + 0.30×I + 0.30×U)</div>
                <div className="formula-eval">Preview Base Score: <strong>{previewBaseScore}</strong></div>
                <div className="formula-aging">
                  With Aging ({selectedComplaint.age_in_hours}h × 2.5):{" "}
                  <span className="aged-score-highlight">
                    {Math.min(150, previewBaseScore + 2.5 * Number(selectedComplaint.age_in_hours || 0)).toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="slider-group">
                <div className="slider-label">
                  <label>Severity (1–5)</label>
                  <span className="slider-value-pill">{severity}</span>
                </div>
                <input type="range" min="1" max="5" value={severity} onChange={(e) => setSeverity(e.target.value)} />
              </div>

              <div className="slider-group">
                <div className="slider-label">
                  <label>Impact (1–5)</label>
                  <span className="slider-value-pill">{impact}</span>
                </div>
                <input type="range" min="1" max="5" value={impact} onChange={(e) => setImpact(e.target.value)} />
              </div>

              <div className="slider-group">
                <div className="slider-label">
                  <label>Urgency (1–5)</label>
                  <span className="slider-value-pill">{urgency}</span>
                </div>
                <input type="range" min="1" max="5" value={urgency} onChange={(e) => setUrgency(e.target.value)} />
              </div>

              {["SUBMITTED", "UNDER_REVIEW"].includes(selectedComplaint.status) && (
                <div className="form-group">
                  <label>Review Decision</label>
                  <select value={triageDecision} onChange={(e) => setTriageDecision(e.target.value)}>
                    <option value="UNDER_REVIEW">Approve Triage (Move / Keep Under Review)</option>
                    <option value="REJECTED">Reject Complaint (Invalid / Out of Scope)</option>
                  </select>
                </div>
              )}

              <div className="form-group">
                <label>Supervisor Notes {triageDecision === "REJECTED" ? "*" : "(Optional)"}</label>
                <textarea
                  rows="3"
                  required={triageDecision === "REJECTED"}
                  value={triageNotes}
                  onChange={(e) => setTriageNotes(e.target.value)}
                  placeholder="Enter triage remarks or mandatory rejection reason..."
                />
              </div>

              <div className="modal-actions">
                <button type="button" className="cancel-btn" onClick={() => setSelectedComplaint(null)}>
                  Cancel
                </button>
                <button type="submit" className="primary-btn" disabled={submitting}>
                  {submitting ? "Saving..." : triageDecision === "REJECTED" ? "Confirm Rejection" : "Save Assessment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Assignment Modal */}
      {assignModalComplaint && (
        <div className="modal-backdrop">
          <div className="modal-content">
            <div className="modal-header">
              <div>
                <h3>Assign Grievance #{assignModalComplaint.complaint_id}</h3>
                <p className="muted">{assignModalComplaint.title} ({assignModalComplaint.department_name})</p>
              </div>
              <button className="modal-close" onClick={() => setAssignModalComplaint(null)}><X size={20} /></button>
            </div>

            <form onSubmit={handleAssignSubmit} className="intake-form">
              <div className="form-group">
                <label>Eligible Field Officers in Department *</label>
                <select
                  value={selectedOfficerId}
                  onChange={(e) => setSelectedOfficerId(e.target.value)}
                  required
                >
                  <option value="">-- Select Field Officer --</option>
                  {officers.map((off) => (
                    <option key={off.user_id} value={off.user_id}>
                      {off.name} ({off.department_name || "Unassigned Dept"}) — Active Workload: {off.active_workload}
                    </option>
                  ))}
                </select>
                {officers.length === 0 && (
                  <small className="alert">No eligible Field Officers belong to this department.</small>
                )}
              </div>

              <div className="form-group">
                <label>{assignModalComplaint.assigned_officer_id ? "Reassignment Reason *" : "Assignment Instructions / Notes"}</label>
                <textarea
                  rows="3"
                  required={Boolean(assignModalComplaint.assigned_officer_id)}
                  placeholder={assignModalComplaint.assigned_officer_id ? "Explain why this complaint must be reassigned..." : "Inspect site and submit photographic proof..."}
                  value={assignmentRemarks}
                  onChange={(e) => setAssignmentRemarks(e.target.value)}
                />
              </div>

              <div className="modal-actions">
                <button type="button" className="cancel-btn" onClick={() => setAssignModalComplaint(null)}>
                  Cancel
                </button>
                <button type="submit" className="primary-btn" disabled={submitting || !selectedOfficerId}>
                  {submitting ? "Assigning..." : "Confirm Assignment"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Verification Audit Modal */}
      {verifyModalTarget && (
        <div className="modal-backdrop">
          <div className="modal-content">
            <div className={`decision-banner ${verifyDecision === "APPROVE" ? "banner-approve" : "banner-reject"}`}>
              <h3>{verifyDecision === "APPROVE" ? "Approve Resolution & Close" : "Reject Resolution & Request Rework"}</h3>
              <p>Complaint #{verifyModalTarget.complaint_id}: {verifyModalTarget.title}</p>
            </div>

            <form onSubmit={handleVerifySubmit} className="intake-form">
              <div className="form-group">
                <label>Audit Decision</label>
                <select
                  value={verifyDecision}
                  onChange={(e) => {
                    const dec = e.target.value;
                    setVerifyDecision(dec);
                    setSupervisorRemarks(dec === "REJECT" ? "" : "Field verification approved. Quality standard met.");
                  }}
                >
                  <option value="APPROVE">Approve Resolution (Close Grievance)</option>
                  <option value="REJECT">Reject Resolution (Return to In-Progress for Rework)</option>
                </select>
              </div>

              <div className="form-group">
                <label>Supervisor Audit Remarks {verifyDecision === "REJECT" ? "*" : ""}</label>
                <textarea
                  rows="4"
                  value={supervisorRemarks}
                  onChange={(e) => setSupervisorRemarks(e.target.value)}
                  placeholder="Enter remarks explaining approval or mandatory rework instructions..."
                  required={verifyDecision === "REJECT"}
                />
              </div>

              <div className="modal-actions">
                <button type="button" className="cancel-btn" onClick={() => setVerifyModalTarget(null)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className={verifyDecision === "APPROVE" ? "approve-btn" : "reject-btn"}
                  disabled={submitting}
                >
                  {submitting
                    ? "Processing..."
                    : verifyDecision === "APPROVE"
                      ? "Confirm Approval & Close"
                      : "Confirm Rejection & Send Rework"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Image Preview Lightbox */}
      {previewImage && (
        <div className="lightbox-backdrop" onClick={() => setPreviewImage(null)}>
          <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
            <img src={previewImage} alt="Evidence Full Preview" />
            <button className="close-lightbox-btn" onClick={() => setPreviewImage(null)}><X size={18} /></button>
          </div>
        </div>
      )}
    </div>
  );
}
