import { useState, useEffect } from "react";
import { Wrench, CheckCircle2, Clock, MapPin, Building, Phone, Play, Upload, Image as ImageIcon, X, AlertTriangle, FileText } from "lucide-react";
import { api } from "../lib/api";

const STATUS_COLORS = {
  ASSIGNED: { bg: "#f3e8ff", text: "#7e22ce" },
  IN_PROGRESS: { bg: "#e0f2fe", text: "#0369a1" },
  RESOLVED: { bg: "#dcfce7", text: "#15803d" },
  CLOSED: { bg: "#f1f5f9", text: "#475569" }
};

export default function FieldOfficerTaskSection({ user, onUpdateSummary }) {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [resolvingTask, setResolvingTask] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);
  const [startingTaskId, setStartingTaskId] = useState(null);

  // Resolution Form State
  const [resolutionDetails, setResolutionDetails] = useState("");
  const [evidenceFile, setEvidenceFile] = useState(null);
  const [evidencePreviewUrl, setEvidencePreviewUrl] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  useEffect(() => {
    fetchAssignedTasks();
  }, []);

  async function fetchAssignedTasks() {
    setLoading(true);
    try {
      const { data } = await api.get("/complaints/assigned/my");
      setTasks(data.complaints || []);
    } catch (err) {
      console.error("Failed to load assigned tasks:", err);
    } finally {
      setLoading(false);
    }
  }

  async function handleStartWork(taskId) {
    setStartingTaskId(taskId);
    try {
      await api.patch(`/complaints/${taskId}/start`);
      setSuccessMsg(`Task #${taskId} is now In Progress.`);
      fetchAssignedTasks();
      if (onUpdateSummary) onUpdateSummary();
    } catch (err) {
      alert(err.response?.data?.message || "Failed to start task.");
    } finally {
      setStartingTaskId(null);
    }
  }

  function openResolutionModal(task) {
    setResolvingTask(task);
    setResolutionDetails("");
    setEvidenceFile(null);
    setEvidencePreviewUrl(null);
    setFormError("");
  }

  function handleFileChange(e) {
    const file = e.target.files[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setFormError("Evidence file size must not exceed 5MB.");
      return;
    }

    const validExtensions = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!validExtensions.includes(file.type)) {
      setFormError("Invalid file format. Please upload JPG, PNG, WEBP, or PDF.");
      return;
    }

    setFormError("");
    setEvidenceFile(file);
    if (file.type.startsWith("image/")) {
      setEvidencePreviewUrl(URL.createObjectURL(file));
    } else {
      setEvidencePreviewUrl(null);
    }
  }

  async function handleSubmitResolution(e) {
    e.preventDefault();
    if (!resolvingTask) return;
    setFormError("");
    if (!evidenceFile) {
      setFormError("Please attach at least one proof file before submitting the resolution.");
      return;
    }
    if (resolutionDetails.trim().length < 10) {
      setFormError("Please provide at least 10 characters describing the completed work.");
      return;
    }
    setSubmitting(true);

    try {
      let evidencePaths = [];
      if (evidenceFile) {
        const uploadForm = new FormData();
        uploadForm.append("evidence", evidenceFile);
        const uploadRes = await api.post("/complaints/upload", uploadForm, {
          headers: { "Content-Type": "multipart/form-data" }
        });
        if (uploadRes.data?.filePath) {
          evidencePaths.push(uploadRes.data.filePath);
        }
      }

      await api.post(`/complaints/${resolvingTask.complaint_id}/resolve`, {
        resolution_details: resolutionDetails,
        evidence: evidencePaths
      });

      setSuccessMsg(`Resolution confirmation for Complaint #${resolvingTask.complaint_id} submitted! Waiting for supervisor approval.`);
      setResolvingTask(null);
      fetchAssignedTasks();
      if (onUpdateSummary) onUpdateSummary();
    } catch (err) {
      setFormError(err.response?.data?.message || "Failed to submit resolution confirmation.");
    } finally {
      setSubmitting(false);
    }
  }

  const inProgressCount = tasks.filter(t => t.status === "IN_PROGRESS").length;
  const pendingAssignCount = tasks.filter(t => t.status === "ASSIGNED").length;
  const resolvedCount = tasks.filter(t => t.status === "RESOLVED" || t.status === "CLOSED").length;

  return (
    <div className="field-officer-section">
      <div className="section-toolbar">
        <div>
          <h2>Field Operations Queue & Task Resolutions</h2>
          <p className="muted">Execute field repairs, mark progress, and submit photographic proof for supervisor sign-off.</p>
        </div>
      </div>

      {successMsg && (
        <div className="success-banner">
          <CheckCircle2 size={20} className="success-icon" />
          <div className="success-text">{successMsg}</div>
          <button className="close-banner-btn" onClick={() => setSuccessMsg("")}><X size={16}/></button>
        </div>
      )}

      {/* Task Summary Badges */}
      <div className="officer-metrics-row">
        <div className="officer-metric-pill">
          <Clock size={16} /> Pending Start: <strong>{pendingAssignCount}</strong>
        </div>
        <div className="officer-metric-pill in-progress">
          <Wrench size={16} /> In Progress: <strong>{inProgressCount}</strong>
        </div>
        <div className="officer-metric-pill resolved">
          <CheckCircle2 size={16} /> Resolved / Closed: <strong>{resolvedCount}</strong>
        </div>
      </div>

      {loading ? (
        <div className="empty-state">Loading assigned tasks...</div>
      ) : tasks.length === 0 ? (
        <div className="empty-state">
          <Wrench size={38} className="empty-icon" />
          <h3>No tasks currently assigned</h3>
          <p>You have zero pending field operations. New tasks assigned by your supervisor will appear here.</p>
        </div>
      ) : (
        <div className="complaint-grid">
          {tasks.map((task) => {
            const statusStyle = STATUS_COLORS[task.status] || STATUS_COLORS.ASSIGNED;
            const isRejected = task.verification_status === "REJECTED" && task.status === "IN_PROGRESS";

            return (
              <article key={task.complaint_id} className={`complaint-card ${isRejected ? "card-rejected-rework" : ""}`}>
                <div className="complaint-card-header">
                  <div>
                    <span className="complaint-id">#{task.complaint_id}</span>
                    <span className="category-tag">{task.category}</span>
                  </div>
                  <span className="status-badge" style={{ backgroundColor: statusStyle.bg, color: statusStyle.text }}>
                    {task.status.replace("_", " ")}
                  </span>
                </div>

                <h3 className="complaint-title">{task.title}</h3>
                <p className="complaint-desc">{task.description}</p>

                {/* Supervisor Notes if any */}
                {task.supervisor_notes && (
                  <div className="supervisor-note-box">
                    <small>Supervisor Instructions:</small>
                    <p>{task.supervisor_notes}</p>
                  </div>
                )}

                {/* Rejection Remarks from Supervisor if previously rejected */}
                {isRejected && (
                  <div className="rework-alert-box">
                    <AlertTriangle size={16} className="rework-icon" />
                    <div>
                      <strong>Resolution Rejected — Rework Required:</strong>
                      <p>{task.supervisor_remarks || "Please rectify according to department standards."}</p>
                    </div>
                  </div>
                )}

                <div className="complaint-meta">
                  <div className="meta-row">
                    <Building size={14} />
                    <span>{task.department_name} (SLA: {task.sla_hours}h)</span>
                  </div>
                  <div className="meta-row">
                    <MapPin size={14} />
                    <span>{task.address}, {task.city}</span>
                  </div>
                  <div className="meta-row">
                    <Phone size={14} />
                    <span>Citizen: {task.citizen_name} ({task.citizen_phone || "No phone"})</span>
                  </div>
                  <div className="meta-row">
                    <Clock size={14} />
                    <span>Assigned {task.hours_since_assigned}h ago</span>
                  </div>
                </div>

                {/* Attached citizen evidence */}
                {task.evidence && task.evidence.length > 0 && (
                  <div className="complaint-evidence">
                    <small>Citizen Problem Evidence:</small>
                    <div className="evidence-thumbnails">
                      {task.evidence.map((path, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className="evidence-thumb-btn"
                          onClick={() => setPreviewImage(`http://localhost:5000/${path}`)}
                        >
                          <ImageIcon size={14} /> View Problem Photo
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Officer Resolution Evidence if already submitted */}
                {task.resolution_evidence && task.resolution_evidence.length > 0 && (
                  <div className="complaint-evidence">
                    <small>Your Submitted Resolution Proof:</small>
                    <div className="evidence-thumbnails">
                      {task.resolution_evidence.map((path, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className="evidence-thumb-btn res-proof-btn"
                          onClick={() => setPreviewImage(`http://localhost:5000/${path}`)}
                        >
                          <CheckCircle2 size={14} /> View Work Proof
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="complaint-card-footer">
                  <span className="priority-pill">
                    Priority: <strong>{Number(task.priority_score).toFixed(1)}</strong> ({task.priority_tier})
                  </span>

                  {/* Dynamic Action Buttons based on status */}
                  <div className="officer-actions">
                    {task.status === "ASSIGNED" && (
                      <button
                        type="button"
                        className="start-work-btn"
                        onClick={() => handleStartWork(task.complaint_id)}
                        disabled={startingTaskId === task.complaint_id}
                      >
                        <Play size={14} /> {startingTaskId === task.complaint_id ? "Starting..." : "Start Work"}
                      </button>
                    )}

                    {task.status === "IN_PROGRESS" && (
                      <button
                        type="button"
                        className="resolve-work-btn"
                        onClick={() => openResolutionModal(task)}
                      >
                        <Wrench size={14} /> Confirm Resolution
                      </button>
                    )}

                    {task.status === "RESOLVED" && (
                      <span className="awaiting-pill">Awaiting Supervisor Verification</span>
                    )}

                    {task.status === "CLOSED" && (
                      <span className="verified-pill"><CheckCircle2 size={13} /> Verified & Closed</span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* MODAL: Resolution Confirmation Form */}
      {resolvingTask && (
        <div className="modal-backdrop">
          <div className="modal-content">
            <div className="modal-header">
              <div>
                <h3>Submit Resolution Confirmation</h3>
                <p className="muted">Grievance #{resolvingTask.complaint_id}: {resolvingTask.title}</p>
              </div>
              <button className="modal-close" onClick={() => setResolvingTask(null)}><X size={20}/></button>
            </div>

            {formError && <div className="alert">{formError}</div>}

            <form onSubmit={handleSubmitResolution} className="intake-form">
              <div className="form-group">
                <label>Resolution Summary & Work Performed *</label>
                <textarea
                  required
                  rows={4}
                  placeholder="Detail the physical repair completed, materials utilized, and verification of civic functionality..."
                  value={resolutionDetails}
                  onChange={(e) => setResolutionDetails(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label>Attach Photographic Proof / Work Evidence *</label>
                <div className="file-drop-area">
                  <Upload size={22} className="upload-icon" />
                  <p>Upload proof photo of completed repair (JPG, PNG, WEBP, PDF up to 5MB)</p>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.pdf"
                    onChange={handleFileChange}
                  />
                  {evidenceFile && (
                    <div className="file-selected-badge">
                      <FileText size={15} /> {evidenceFile.name} ({(evidenceFile.size / 1024).toFixed(1)} KB)
                    </div>
                  )}
                </div>
                {evidencePreviewUrl && (
                  <div className="img-preview-box">
                    <img src={evidencePreviewUrl} alt="Resolution Proof Preview" />
                  </div>
                )}
              </div>

              <div className="modal-actions">
                <button
                  type="button"
                  className="cancel-btn"
                  onClick={() => setResolvingTask(null)}
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="primary-btn"
                  disabled={submitting}
                >
                  {submitting ? "Submitting Proof..." : "Submit for Verification"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Image Lightbox */}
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
