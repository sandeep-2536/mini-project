import { useState, useEffect } from "react";
import { PlusCircle, FileText, Image as ImageIcon, MapPin, Building, AlertCircle, CheckCircle2, Clock, X, Upload } from "lucide-react";
import { api } from "../lib/api";

const CATEGORIES = [
  "Road Damage",
  "Water Supply",
  "Sanitation",
  "Street Lighting",
  "Public Health",
  "Other Civic Issue"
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

export default function CitizenComplaintSection({ onComplaintSubmitted }) {
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [successInfo, setSuccessInfo] = useState(null);
  const [previewImage, setPreviewImage] = useState(null);

  // Form State
  const [formData, setFormData] = useState({
    title: "",
    category: "Road Damage",
    description: "",
    address: "",
    city: "Hubballi",
    latitude: "15.3647",
    longitude: "75.1240"
  });

  const [evidenceFile, setEvidenceFile] = useState(null);
  const [evidencePreviewUrl, setEvidencePreviewUrl] = useState(null);

  useEffect(() => {
    fetchMyComplaints();
  }, []);

  async function fetchMyComplaints() {
    setLoading(true);
    try {
      const { data } = await api.get("/complaints/my");
      setComplaints(data.complaints || []);
    } catch (err) {
      console.error("Failed to load complaints:", err);
    } finally {
      setLoading(false);
    }
  }

  function handleFileChange(e) {
    const file = e.target.files[0];
    if (!file) return;

    // Validate size (5MB max)
    if (file.size > 5 * 1024 * 1024) {
      setFormError("Evidence file size must not exceed 5MB.");
      return;
    }

    const validExtensions = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
    if (!validExtensions.includes(file.type)) {
      setFormError("Invalid file type. Supported formats: JPG, PNG, WEBP, PDF.");
      return;
    }

    setFormError("");
    setEvidenceFile(file);

    if (file.type.startsWith("image/")) {
      const url = URL.createObjectURL(file);
      setEvidencePreviewUrl(url);
    } else {
      setEvidencePreviewUrl(null);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setFormError("");
    setSubmitting(true);

    try {
      let evidencePaths = [];

      // 1. Upload evidence file if selected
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

      // 2. Submit Complaint payload according to FR-02 contract
      const payload = {
        title: formData.title,
        category: formData.category,
        description: formData.description,
        location: {
          address: formData.address,
          city: formData.city,
          latitude: formData.latitude ? parseFloat(formData.latitude) : null,
          longitude: formData.longitude ? parseFloat(formData.longitude) : null
        },
        evidence: evidencePaths
      };

      const { data } = await api.post("/complaints", payload);

      setSuccessInfo({
        complaintId: data.complaintId,
        department: data.department,
        status: data.status,
        message: data.message || "Complaint registered successfully."
      });

      // Reset form
      setFormData({
        title: "",
        category: "Road Damage",
        description: "",
        address: "",
        city: "Hubballi",
        latitude: "15.3647",
        longitude: "75.1240"
      });
      setEvidenceFile(null);
      setEvidencePreviewUrl(null);
      setIsModalOpen(false);

      fetchMyComplaints();
      if (onComplaintSubmitted) onComplaintSubmitted();
    } catch (err) {
      console.error(err);
      setFormError(err.response?.data?.message || "Failed to submit complaint. Please check all fields.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="complaint-section">
      <div className="section-toolbar">
        <div>
          <h2>My Civic Grievances</h2>
          <p className="muted">Report civic problems and monitor live status & department routing.</p>
        </div>
        <button className="primary-action-btn" onClick={() => setIsModalOpen(true)}>
          <PlusCircle size={18} /> Report Civic Problem (FR-02)
        </button>
      </div>

      {successInfo && (
        <div className="success-banner">
          <CheckCircle2 size={22} className="success-icon" />
          <div className="success-text">
            <strong>Complaint #{successInfo.complaintId} Created!</strong>
            <p>
              Auto-classified Department: <span>{successInfo.department}</span> | Status: <span>{successInfo.status}</span>.
              Our civic supervisors are reviewing priority assignment.
            </p>
          </div>
          <button className="close-banner-btn" onClick={() => setSuccessInfo(null)}><X size={16}/></button>
        </div>
      )}

      {loading ? (
        <div className="empty-state">Loading your complaints...</div>
      ) : complaints.length === 0 ? (
        <div className="empty-state">
          <FileText size={38} className="empty-icon" />
          <h3>No complaints reported yet</h3>
          <p>Have an issue with road damage, water leaks, or garbage? Submit a report now.</p>
          <button className="secondary-action-btn" onClick={() => setIsModalOpen(true)}>
            Submit First Complaint
          </button>
        </div>
      ) : (
        <div className="complaint-grid">
          {complaints.map((item) => {
            const statusStyle = STATUS_COLORS[item.status] || STATUS_COLORS.SUBMITTED;
            return (
              <article className="complaint-card" key={item.complaint_id}>
                <div className="complaint-card-header">
                  <div>
                    <span className="complaint-id">#{item.complaint_id}</span>
                    <span className="category-tag">{item.category}</span>
                  </div>
                  <span className="status-badge" style={{ backgroundColor: statusStyle.bg, color: statusStyle.text }}>
                    {item.status.replace("_", " ")}
                  </span>
                </div>

                <h3 className="complaint-title">{item.title || "Civic Grievance Report"}</h3>
                <p className="complaint-desc">{item.description}</p>

                <div className="complaint-meta">
                  <div className="meta-row">
                    <Building size={14} />
                    <span>{item.department_name || "Department Auto-Triage Pending"}</span>
                  </div>
                  <div className="meta-row">
                    <MapPin size={14} />
                    <span>{item.address}, {item.city}</span>
                  </div>
                  <div className="meta-row">
                    <Clock size={14} />
                    <span>{new Date(item.created_at).toLocaleDateString()} ({item.age_in_hours}h ago)</span>
                  </div>
                </div>

                {item.evidence && item.evidence.length > 0 && (
                  <div className="complaint-evidence">
                    <small>Attached Evidence:</small>
                    <div className="evidence-thumbnails">
                      {item.evidence.map((path, idx) => {
                        const imgUrl = `http://localhost:5000/${path}`;
                        return (
                          <button
                            key={idx}
                            type="button"
                            className="evidence-thumb-btn"
                            onClick={() => setPreviewImage(imgUrl)}
                          >
                            <ImageIcon size={14} /> View Photo
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="complaint-card-footer">
                  <span className="priority-pill">
                    Priority Score: <strong>{Number(item.priority_score).toFixed(1)}</strong> ({item.priority_tier})
                  </span>
                  {item.supervisor_assessed_at && (
                    <span className="assessed-badge">Supervisor Assessed</span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* MODAL: FR-02 Complaint Intake Form */}
      {isModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-content">
            <div className="modal-header">
              <div>
                <h3>Report a Civic Problem (FR-02)</h3>
                <p className="muted">Enter complaint details. E2 algorithm will classify department automatically.</p>
              </div>
              <button className="modal-close" onClick={() => setIsModalOpen(false)}><X size={20} /></button>
            </div>

            {formError && <div className="alert">{formError}</div>}

            <form onSubmit={handleSubmit} className="intake-form">
              <div className="form-group">
                <label>Complaint Title *</label>
                <input
                  type="text"
                  required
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
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Location Address *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Near the bus stop, Vidyanagar"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                />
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
                  rows={4}
                  placeholder="Describe the issue, hazards caused, and exact landmarks..."
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label>Attach Evidence (Photo / Document)</label>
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
                <button
                  type="button"
                  className="cancel-btn"
                  onClick={() => setIsModalOpen(false)}
                  disabled={submitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="primary-btn"
                  disabled={submitting}
                >
                  {submitting ? "Submitting..." : "Submit Complaint"}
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
