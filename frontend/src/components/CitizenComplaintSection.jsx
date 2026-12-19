import { useState, useEffect } from "react";
import {
  PlusCircle, FileText, Image as ImageIcon, MapPin, Building,
  CheckCircle2, Clock, X, Upload, Eye, AlertTriangle, UserCheck
} from "lucide-react";
import { api, getMediaUrl, isPdfPath } from "../lib/api";

const CATEGORIES = [
  "Road Damage",
  "Water Supply",
  "Sanitation",
  "Street Lighting",
  "Public Health",
  "Other Civic Issue"
];

const LIFECYCLE_STEPS = [
  "SUBMITTED",
  "UNDER_REVIEW",
  "ASSIGNED",
  "IN_PROGRESS",
  "RESOLVED",
  "CLOSED"
];

const STATUS_COLORS = {
  SUBMITTED: { bg: "#eaf3ff", text: "#1d4ed8" },
  UNDER_REVIEW: { bg: "#fef3c7", text: "#b45309" },
  ASSIGNED: { bg: "#f3e8ff", text: "#7e22ce" },
  IN_PROGRESS: { bg: "#e0f2fe", text: "#0369a1" },
  RESOLVED: { bg: "#dcfce7", text: "#15803d" },
  CLOSED: { bg: "#f1f5f9", text: "#475569" },
  REJECTED: { bg: "#fee2e2", text: "#b91c1c" }
};

function EvidenceList({ items, label, onPreviewImage }) {
  if (!items || items.length === 0) return null;
  return (
    <div className="complaint-evidence">
      <small>{label}</small>
      <div className="evidence-thumbnails">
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
                <FileText size={14} /> View PDF #{idx + 1}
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
              <ImageIcon size={14} /> View Photo #{idx + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function LifecycleTrack({ status, verificationStatus }) {
  if (status === "REJECTED") {
    return (
      <div className="lifecycle-track">
        <span className="lifecycle-step done">SUBMITTED</span>
        <span className="lifecycle-step rejected">REJECTED</span>
      </div>
    );
  }
  const activeIdx = LIFECYCLE_STEPS.indexOf(status);
  return (
    <div className="lifecycle-track">
      {LIFECYCLE_STEPS.map((step, idx) => {
        const cls = idx < activeIdx
          ? "lifecycle-step done"
          : idx === activeIdx
            ? "lifecycle-step current"
            : "lifecycle-step";
        return (
          <span key={step} className={cls}>
            {step.replace("_", " ")}
          </span>
        );
      })}
      {status === "IN_PROGRESS" && verificationStatus === "REJECTED" && (
        <span className="lifecycle-step rejected">REWORK REQUESTED</span>
      )}
    </div>
  );
}

export default function CitizenComplaintSection({ onComplaintSubmitted }) {
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isReviewing, setIsReviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [successInfo, setSuccessInfo] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);
  const [detailComplaint, setDetailComplaint] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [formData, setFormData] = useState({
    title: "",
    category: "Road Damage",
    description: "",
    address: "",
    city: "Hubballi",
    zip_code: "",
    latitude: "",
    longitude: ""
  });

  const [evidenceFile, setEvidenceFile] = useState(null);
  const [evidencePreviewUrl, setEvidencePreviewUrl] = useState(null);

  useEffect(() => {
    fetchMyComplaints();
  }, []);

  async function fetchMyComplaints() {
    setLoading(true);
    setLoadError("");
    try {
      const { data } = await api.get("/complaints/my");
      setComplaints(data.complaints || []);
    } catch (err) {
      setLoadError(err.response?.data?.message || "Failed to load your complaints.");
    } finally {
      setLoading(false);
    }
  }

  async function openComplaintDetails(complaintId) {
    setDetailLoading(true);
    setDetailComplaint({ complaint_id: complaintId });
    try {
      const { data } = await api.get(`/complaints/${complaintId}`);
      setDetailComplaint(data.complaint);
    } catch (err) {
      setLoadError(err.response?.data?.message || "Unable to load complaint details.");
      setDetailComplaint(null);
    } finally {
      setDetailLoading(false);
    }
  }

  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      setFormError("Evidence file size must not exceed 5MB.");
      return;
    }

    const validTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!validTypes.includes(file.type)) {
      setFormError("Invalid file type. Supported formats: JPG, PNG, WEBP, PDF.");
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

  function handleProceedToReview(e) {
    e.preventDefault();
    setFormError("");

    if (formData.title.trim().length < 3) {
      setFormError("Complaint title must be at least 3 characters.");
      return;
    }
    if (formData.address.trim().length < 3 || formData.city.trim().length < 2) {
      setFormError("Valid address and city are required.");
      return;
    }
    if (formData.description.trim().length < 10) {
      setFormError("Detailed description must be at least 10 characters.");
      return;
    }
    setIsReviewing(true);
  }

  function closeIntakeModal() {
    setIsModalOpen(false);
    setIsReviewing(false);
    setFormError("");
  }

  async function handleConfirmSubmit() {
    setFormError("");
    setSubmitting(true);

    try {
      const evidencePaths = [];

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

      const payload = {
        title: formData.title.trim(),
        category: formData.category,
        description: formData.description.trim(),
        location: {
          address: formData.address.trim(),
          city: formData.city.trim(),
          zip_code: formData.zip_code.trim() || null,
          latitude: formData.latitude !== "" ? parseFloat(formData.latitude) : null,
          longitude: formData.longitude !== "" ? parseFloat(formData.longitude) : null
        },
        evidence: evidencePaths
      };

      const { data } = await api.post("/complaints", payload);

      setSuccessInfo({
        complaintId: data.complaintId,
        department: data.department,
        status: data.status,
        priorityScore: data.priorityScore,
        message: data.message || "Complaint registered successfully."
      });

      setFormData({
        title: "",
        category: "Road Damage",
        description: "",
        address: "",
        city: "Hubballi",
        zip_code: "",
        latitude: "",
        longitude: ""
      });
      setEvidenceFile(null);
      setEvidencePreviewUrl(null);
      setIsReviewing(false);
      setIsModalOpen(false);

      await fetchMyComplaints();
      if (onComplaintSubmitted) onComplaintSubmitted();
    } catch (err) {
      const validationMsg = err.response?.data?.errors?.map((x) => x.message).join(", ");
      setFormError(err.response?.data?.message || validationMsg || "Failed to submit complaint. Please check all fields.");
    } finally {
      setSubmitting(false);
    }
  }

  const filteredComplaints = statusFilter === "ALL"
    ? complaints
    : complaints.filter((c) => c.status === statusFilter);

  return (
    <div className="complaint-section">
      <div className="section-toolbar">
        <div>
          <h2>My Civic Grievances</h2>
          <p className="muted">Report civic problems and track live department routing, officer progress, and verification outcomes.</p>
        </div>
        <div className="toolbar-actions">
          <select
            aria-label="Filter complaints by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ height: 40, borderRadius: 8, border: "1px solid #dce5e0", padding: "0 10px", fontSize: 13 }}
          >
            <option value="ALL">All Statuses ({complaints.length})</option>
            <option value="SUBMITTED">Submitted</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="ASSIGNED">Assigned</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
            <option value="REJECTED">Rejected</option>
          </select>
          <button
            className="primary-action-btn"
            onClick={() => { setFormError(""); setIsReviewing(false); setIsModalOpen(true); }}
          >
            <PlusCircle size={18} /> Report Civic Problem
          </button>
        </div>
      </div>

      {loadError && <div className="alert">{loadError}</div>}

      {successInfo && (
        <div className="success-banner">
          <CheckCircle2 size={22} className="success-icon" />
          <div className="success-text">
            <strong>Complaint #{successInfo.complaintId} Created!</strong>
            <p>
              Assigned Department: <span>{successInfo.department}</span> | Status: <span>{successInfo.status}</span> | Initial Priority: <span>{Number(successInfo.priorityScore).toFixed(1)}</span>
            </p>
          </div>
          <button className="close-banner-btn" onClick={() => setSuccessInfo(null)}><X size={16} /></button>
        </div>
      )}

      {loading ? (
        <div className="empty-state">Loading your complaints...</div>
      ) : filteredComplaints.length === 0 ? (
        <div className="empty-state">
          <FileText size={38} className="empty-icon" />
          <h3>{complaints.length === 0 ? "No complaints reported yet" : "No complaints match this status filter"}</h3>
          <p>{complaints.length === 0 ? "Have an issue with road damage, water leaks, or garbage? Submit a report now." : "Try selecting a different status filter."}</p>
          {complaints.length === 0 && (
            <button className="secondary-action-btn" onClick={() => setIsModalOpen(true)}>
              Submit First Complaint
            </button>
          )}
        </div>
      ) : (
        <div className="complaint-grid">
          {filteredComplaints.map((item) => {
            const statusStyle = STATUS_COLORS[item.status] || STATUS_COLORS.SUBMITTED;
            const hasResolution = Boolean(item.resolution_details);
            return (
              <article className="complaint-card" key={item.complaint_id}>
                <div className="complaint-card-header">
                  <div>
                    <span className="complaint-id">#{item.complaint_id}</span>
                    <span className="category-tag">{item.category}</span>
                    {item.is_overdue && <span className="overdue-badge">OVERDUE</span>}
                  </div>
                  <span className="status-badge" style={{ backgroundColor: statusStyle.bg, color: statusStyle.text }}>
                    {item.status.replace("_", " ")}
                  </span>
                </div>

                <h3 className="complaint-title">{item.title || "Civic Grievance Report"}</h3>
                <p className="complaint-desc">{item.description}</p>

                <LifecycleTrack status={item.status} verificationStatus={item.verification_status} />

                <div className="complaint-meta">
                  <div className="meta-row">
                    <Building size={14} />
                    <span>{item.department_name || "Department Auto-Triage Pending"}</span>
                  </div>
                  <div className="meta-row">
                    <MapPin size={14} />
                    <span>{item.address}, {item.city}{item.zip_code ? ` (${item.zip_code})` : ""}</span>
                  </div>
                  <div className="meta-row">
                    <Clock size={14} />
                    <span>Submitted {new Date(item.created_at).toLocaleString()} ({item.age_in_hours}h ago)</span>
                  </div>
                  {item.assigned_officer_name && (
                    <div className="meta-row">
                      <UserCheck size={14} />
                      <span>Assigned to: <strong>{item.assigned_officer_name}</strong></span>
                    </div>
                  )}
                </div>

                <EvidenceList items={item.evidence} label="Your Attached Evidence:" onPreviewImage={setPreviewImage} />

                {item.status === "REJECTED" && item.supervisor_notes && (
                  <div className="resolution-summary-box rejected-box">
                    <strong><AlertTriangle size={13} /> Complaint Rejected by Supervisor:</strong>
                    <p style={{ margin: "4px 0 0" }}>{item.supervisor_notes}</p>
                  </div>
                )}

                {hasResolution && (
                  <div className={`resolution-summary-box ${item.verification_status === "REJECTED" ? "rejected-box" : ""}`}>
                    <strong>
                      Field Resolution ({item.verification_status || "PENDING"}):
                    </strong>
                    <p style={{ margin: "4px 0" }}>{item.resolution_details}</p>
                    {item.supervisor_remarks && (
                      <p style={{ margin: "4px 0" }}>
                        <strong>Supervisor Verification Remarks:</strong> {item.supervisor_remarks}
                      </p>
                    )}
                    <EvidenceList
                      items={item.resolution_evidence}
                      label="Resolution Proof:"
                      onPreviewImage={setPreviewImage}
                    />
                  </div>
                )}

                <div className="complaint-card-footer">
                  <span className="priority-pill">
                    Priority: <strong>{Number(item.priority_score).toFixed(1)}</strong> ({item.priority_tier})
                  </span>
                  <button
                    type="button"
                    className="evidence-thumb-btn"
                    onClick={() => openComplaintDetails(item.complaint_id)}
                  >
                    <Eye size={14} /> Details
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* MODAL: FR-02 Complaint Intake Form with Review Step */}
      {isModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-content">
            <div className="modal-header">
              <div>
                <h3>{isReviewing ? "Review Complaint Before Submission" : "Report a Civic Problem"}</h3>
                <p className="muted">
                  {isReviewing
                    ? "Verify all details below before submitting to the municipal grievance queue."
                    : "Enter complaint details. The rule-based classifier routes it to the right department."}
                </p>
              </div>
              <button className="modal-close" onClick={closeIntakeModal}><X size={20} /></button>
            </div>

            {formError && <div className="alert">{formError}</div>}

            {!isReviewing ? (
              <form onSubmit={handleProceedToReview} className="intake-form">
                <div className="form-group">
                  <label>Complaint Title *</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={255}
                    placeholder="e.g. Large pothole near bus stop"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  />
                </div>

                <div className="form-row-2">
                  <div className="form-group">
                    <label>Category *</label>
                    <select
                      value={formData.category}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                    >
                      {CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group">
                    <label>City *</label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={100}
                      value={formData.city}
                      onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-row-2">
                  <div className="form-group">
                    <label>Location Address *</label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={500}
                      placeholder="e.g. Near bus stop, Vidyanagar"
                      value={formData.address}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                    />
                  </div>

                  <div className="form-group">
                    <label>PIN / Zip Code (Optional)</label>
                    <input
                      type="text"
                      maxLength={12}
                      placeholder="580031"
                      value={formData.zip_code}
                      onChange={(e) => setFormData({ ...formData, zip_code: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-row-2">
                  <div className="form-group">
                    <label>Latitude (Optional)</label>
                    <input
                      type="number"
                      step="0.0001"
                      placeholder="15.3647"
                      value={formData.latitude}
                      onChange={(e) => setFormData({ ...formData, latitude: e.target.value })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Longitude (Optional)</label>
                    <input
                      type="number"
                      step="0.0001"
                      placeholder="75.1240"
                      value={formData.longitude}
                      onChange={(e) => setFormData({ ...formData, longitude: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label>Detailed Description *</label>
                  <textarea
                    required
                    minLength={10}
                    rows={4}
                    placeholder="Describe the issue, hazards caused, and exact landmarks..."
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label>Attach Evidence (Photo / PDF)</label>
                  <div className="file-drop-area">
                    <Upload size={22} className="upload-icon" />
                    <p>Click to choose file or drag & drop (JPG, PNG, WEBP, PDF up to 5MB)</p>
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
                      <img src={evidencePreviewUrl} alt="Preview" />
                    </div>
                  )}
                </div>

                <div className="modal-actions">
                  <button type="button" className="cancel-btn" onClick={closeIntakeModal}>
                    Cancel
                  </button>
                  <button type="submit" className="primary-btn">
                    Review Submission
                  </button>
                </div>
              </form>
            ) : (
              <div className="intake-form">
                <div className="review-summary-card">
                  <div><strong>Title:</strong> {formData.title}</div>
                  <div><strong>Category:</strong> {formData.category}</div>
                  <div><strong>Location:</strong> {formData.address}, {formData.city}{formData.zip_code ? ` - ${formData.zip_code}` : ""}</div>
                  {(formData.latitude || formData.longitude) && (
                    <div><strong>Coordinates:</strong> {formData.latitude || "—"}, {formData.longitude || "—"}</div>
                  )}
                  <div><strong>Description:</strong> {formData.description}</div>
                  <div><strong>Attachment:</strong> {evidenceFile ? `${evidenceFile.name} (${(evidenceFile.size / 1024).toFixed(1)} KB)` : "None"}</div>
                </div>
                {evidencePreviewUrl && (
                  <div className="img-preview-box">
                    <img src={evidencePreviewUrl} alt="Evidence Review Preview" />
                  </div>
                )}
                <div className="modal-actions">
                  <button
                    type="button"
                    className="cancel-btn"
                    onClick={() => setIsReviewing(false)}
                    disabled={submitting}
                  >
                    Back to Edit
                  </button>
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={handleConfirmSubmit}
                    disabled={submitting}
                  >
                    {submitting ? "Submitting..." : "Confirm & Submit Complaint"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: Complaint Full Details */}
      {detailComplaint && (
        <div className="modal-backdrop">
          <div className="modal-content">
            <div className="modal-header">
              <div>
                <h3>Complaint #{detailComplaint.complaint_id} Details</h3>
                <p className="muted">{detailComplaint.department_name || "Department Triage"}</p>
              </div>
              <button className="modal-close" onClick={() => setDetailComplaint(null)}><X size={20} /></button>
            </div>
            {detailLoading ? (
              <div className="empty-state">Loading complaint details...</div>
            ) : (
              <div className="intake-form">
                <LifecycleTrack status={detailComplaint.status} verificationStatus={detailComplaint.verification_status} />
                <div className="complaint-inspect-box">
                  <div className="inspect-row"><strong>Title:</strong> {detailComplaint.title}</div>
                  <div className="inspect-row"><strong>Category:</strong> {detailComplaint.category}</div>
                  <div className="inspect-row"><strong>Status:</strong> {detailComplaint.status}</div>
                  <div className="inspect-row"><strong>Priority:</strong> {Number(detailComplaint.priority_score).toFixed(1)} ({detailComplaint.priority_tier})</div>
                  <div className="inspect-row"><strong>Location:</strong> {detailComplaint.address}, {detailComplaint.city}{detailComplaint.zip_code ? ` (${detailComplaint.zip_code})` : ""}</div>
                  <div className="inspect-row"><strong>Submitted:</strong> {new Date(detailComplaint.created_at).toLocaleString()}</div>
                  {detailComplaint.assigned_officer_name && (
                    <div className="inspect-row"><strong>Assigned Officer:</strong> {detailComplaint.assigned_officer_name}</div>
                  )}
                  {detailComplaint.supervisor_notes && (
                    <div className="inspect-row"><strong>Supervisor Notes:</strong> {detailComplaint.supervisor_notes}</div>
                  )}
                </div>
                <div className="form-group">
                  <label>Description</label>
                  <p style={{ margin: 0, fontSize: 13 }}>{detailComplaint.description}</p>
                </div>
                <EvidenceList items={detailComplaint.evidence} label="Submitted Evidence:" onPreviewImage={setPreviewImage} />
                {detailComplaint.resolution_details && (
                  <div className={`resolution-summary-box ${detailComplaint.verification_status === "REJECTED" ? "rejected-box" : ""}`}>
                    <strong>Resolution Update ({detailComplaint.verification_status})</strong>
                    <p style={{ margin: "6px 0" }}>{detailComplaint.resolution_details}</p>
                    {detailComplaint.supervisor_remarks && (
                      <p style={{ margin: "6px 0" }}><strong>Supervisor Decision Remarks:</strong> {detailComplaint.supervisor_remarks}</p>
                    )}
                    {detailComplaint.verified_at && (
                      <p style={{ margin: "4px 0", color: "#556860" }}>
                        Verified by {detailComplaint.verified_by_name || "Supervisor"} at {new Date(detailComplaint.verified_at).toLocaleString()}
                      </p>
                    )}
                    <EvidenceList items={detailComplaint.resolution_evidence} label="Resolution Evidence:" onPreviewImage={setPreviewImage} />
                  </div>
                )}
                <div className="modal-actions">
                  <button type="button" className="primary-btn" onClick={() => setDetailComplaint(null)}>Close</button>
                </div>
              </div>
            )}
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
