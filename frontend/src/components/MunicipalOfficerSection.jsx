import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Building2,
  ClipboardCheck,
  RefreshCw,
  Search,
  ShieldCheck,
  UserPlus,
  Users,
  X
} from "lucide-react";
import { api } from "../lib/api";
import "./MunicipalOfficerSection.css";

const TERMINAL_STATUSES = ["CLOSED", "REJECTED"];

const INITIAL_STAFF_FORM = {
  name: "",
  email: "",
  phone: "",
  role_name: "SUPERVISOR",
  department_id: "",
  password: ""
};

export default function MunicipalOfficerSection({ onUpdateSummary }) {
  const [activeTab, setActiveTab] = useState("oversight"); // "oversight" | "staff"
  const [complaints, setComplaints] = useState([]);
  const [supervisors, setSupervisors] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [department, setDepartment] = useState("");
  const [staffRoleFilter, setStaffRoleFilter] = useState("");

  const [notice, setNotice] = useState(null);
  const [isStaffModalOpen, setIsStaffModalOpen] = useState(false);
  const [staffForm, setStaffForm] = useState(INITIAL_STAFF_FORM);
  const [creating, setCreating] = useState(false);
  const [modalError, setModalError] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      if (department) params.set("department_id", department);
      if (search.trim()) params.set("search", search.trim());
      params.set("sort", "aged");

      const [complaintRes, supervisorRes, deptRes, staffRes] = await Promise.all([
        api.get(`/complaints?${params.toString()}`),
        api.get("/municipal/supervisors"),
        api.get("/municipal/departments"),
        api.get("/municipal/staff")
      ]);

      setComplaints(complaintRes.data.complaints || []);
      setSupervisors(supervisorRes.data.supervisors || []);
      setDepartments(deptRes.data.departments || []);
      setStaff(staffRes.data.staff || []);
    } catch (error) {
      setNotice({
        type: "error",
        text: error.response?.data?.message || "Unable to load municipal oversight data."
      });
    } finally {
      setLoading(false);
    }
  }, [status, department, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  function openStaffModal(defaultRole = "SUPERVISOR") {
    setStaffForm({ ...INITIAL_STAFF_FORM, role_name: defaultRole });
    setModalError("");
    setIsStaffModalOpen(true);
  }

  async function handleCreateStaff(event) {
    event.preventDefault();
    setModalError("");
    setCreating(true);
    try {
      const payload = {
        name: staffForm.name.trim(),
        email: staffForm.email.trim(),
        password: staffForm.password,
        role_name: staffForm.role_name,
        phone: staffForm.phone.trim() || undefined,
        department_id: staffForm.department_id ? Number(staffForm.department_id) : null
      };
      const response = await api.post("/municipal/staff", payload);
      setNotice({
        type: "success",
        text: response.data.message || "Staff account created successfully."
      });
      setIsStaffModalOpen(false);
      setStaffForm(INITIAL_STAFF_FORM);
      await loadData();
      onUpdateSummary?.();
    } catch (error) {
      const validationMsg = error.response?.data?.errors?.[0]?.msg;
      setModalError(
        validationMsg || error.response?.data?.message || "Failed to create staff account."
      );
    } finally {
      setCreating(false);
    }
  }

  const totalSupervisors = staff.filter((item) => item.role_name === "SUPERVISOR").length;
  const totalFieldOfficers = staff.filter((item) => item.role_name === "FIELD_OFFICER").length;
  const activeCount = complaints.filter((item) => !TERMINAL_STATUSES.includes(item.status)).length;
  const pendingVerificationCount = complaints.filter((item) => item.status === "RESOLVED").length;
  const overdueCount = complaints.filter((item) => item.is_overdue).length;

  const filteredStaff = staff.filter((item) =>
    !staffRoleFilter ? true : item.role_name === staffRoleFilter
  );

  return (
    <section className="municipal-workspace">
      <div className="municipal-heading">
        <div>
          <p className="municipal-eyebrow">MUNICIPAL ADMINISTRATION</p>
          <h2>Supervisor oversight &amp; staff management</h2>
          <p>
            Supervise department supervisors and cross-department performance, and create
            Supervisor or Field Officer accounts. Complaints are routed directly to each
            department&apos;s supervisor for field officer assignment.
          </p>
        </div>
        <div className="municipal-heading-actions">
          <button
            type="button"
            className="municipal-create-btn"
            onClick={() => openStaffModal("SUPERVISOR")}
          >
            <UserPlus size={16} /> Create Supervisor / Field Officer
          </button>
          <button
            type="button"
            className="municipal-refresh"
            onClick={loadData}
            disabled={loading}
          >
            <RefreshCw size={16} /> Refresh
          </button>
        </div>
      </div>

      {notice && (
        <div className={`municipal-notice ${notice.type}`} role="status">
          <span>{notice.text}</span>
          <button
            type="button"
            className="municipal-notice-close"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notification"
          >
            <X size={15} />
          </button>
        </div>
      )}

      <div className="municipal-stat-grid">
        <article>
          <span><ShieldCheck size={17} /> Supervisors</span>
          <strong>{totalSupervisors}</strong>
        </article>
        <article>
          <span><Users size={17} /> Field officers</span>
          <strong>{totalFieldOfficers}</strong>
        </article>
        <article>
          <span><Activity size={17} /> Active complaints</span>
          <strong>{activeCount}</strong>
        </article>
        <article>
          <span><ClipboardCheck size={17} /> Awaiting audit</span>
          <strong>{pendingVerificationCount}</strong>
        </article>
        <article>
          <span><AlertTriangle size={17} /> SLA overdue</span>
          <strong>{overdueCount}</strong>
        </article>
        <article>
          <span><Building2 size={17} /> Departments</span>
          <strong>{departments.length}</strong>
        </article>
      </div>

      <div className="municipal-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "oversight"}
          className={`municipal-tab ${activeTab === "oversight" ? "active" : ""}`}
          onClick={() => setActiveTab("oversight")}
        >
          Supervisor Oversight
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "staff"}
          className={`municipal-tab ${activeTab === "staff" ? "active" : ""}`}
          onClick={() => setActiveTab("staff")}
        >
          Supervisors &amp; Field Officers ({staff.length})
        </button>
      </div>

      {activeTab === "oversight" ? (
        <>
          <div className="municipal-supervisor-panel">
            <div className="municipal-panel-heading">
              <h3>Department supervisor performance</h3>
              <span>Complaints route directly to each department&apos;s supervisor</span>
            </div>
            {supervisors.length === 0 ? (
              <p className="municipal-no-supervisors">
                No departments configured yet. Ask an administrator to create departments.
              </p>
            ) : (
              <div className="municipal-supervisor-grid">
                {supervisors.map((item) => (
                  <article key={item.department_id}>
                    <div className="municipal-sup-header">
                      <span className="municipal-dept-label">{item.department_name}</span>
                      <span className="municipal-sla-chip">SLA {item.sla_hours}h</span>
                    </div>
                    {item.user_id ? (
                      <>
                        <strong>{item.name}</strong>
                        <small>{item.email}</small>
                      </>
                    ) : (
                      <>
                        <strong className="municipal-unassigned-text">No supervisor assigned</strong>
                        <button
                          type="button"
                          className="municipal-inline-create"
                          onClick={() => {
                            setStaffForm({
                              ...INITIAL_STAFF_FORM,
                              role_name: "SUPERVISOR",
                              department_id: String(item.department_id)
                            });
                            setModalError("");
                            setIsStaffModalOpen(true);
                          }}
                        >
                          + Create supervisor for department
                        </button>
                      </>
                    )}
                    <div className="municipal-sup-metrics">
                      <div><span>Pending triage</span><b>{item.pending_triage}</b></div>
                      <div><span>Assigned</span><b>{item.assigned_count}</b></div>
                      <div><span>In progress</span><b>{item.in_progress_count}</b></div>
                      <div><span>Awaiting audit</span><b>{item.awaiting_verification}</b></div>
                      <div><span>Closed</span><b>{item.closed_count}</b></div>
                      <div className={item.overdue_count > 0 ? "overdue" : ""}>
                        <span>Overdue</span><b>{item.overdue_count}</b>
                      </div>
                    </div>
                    <div className="municipal-sup-footer">
                      <span>{item.field_officer_count} field officer(s)</span>
                      <b>{item.active_workload} active</b>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>

          <div className="municipal-panel-heading municipal-list-heading">
            <h3>Cross-department complaint monitoring</h3>
            <span>Read-only oversight view</span>
          </div>

          <div className="municipal-filter-row">
            <label className="municipal-search">
              <Search size={16} />
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search complaint, category or location"
              />
            </label>
            <select
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
              aria-label="Filter by department"
            >
              <option value="">All departments</option>
              {departments.map((item) => (
                <option key={item.department_id} value={item.department_id}>
                  {item.department_name}
                </option>
              ))}
            </select>
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              aria-label="Filter by status"
            >
              <option value="">All statuses</option>
              {["SUBMITTED", "UNDER_REVIEW", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "CLOSED", "REJECTED"].map(
                (item) => (
                  <option key={item} value={item}>
                    {item.replaceAll("_", " ")}
                  </option>
                )
              )}
            </select>
          </div>

          {loading ? (
            <div className="municipal-empty">Loading complaints…</div>
          ) : complaints.length === 0 ? (
            <div className="municipal-empty">No complaints match the selected filters.</div>
          ) : (
            <div className="municipal-complaint-list">
              {complaints.map((item) => (
                <article className="municipal-complaint-card" key={item.complaint_id}>
                  <div className="municipal-card-top">
                    <div>
                      <span className="municipal-id">Complaint #{item.complaint_id}</span>
                      <h3>{item.title || item.category || "Civic complaint"}</h3>
                    </div>
                    <div className="municipal-tags">
                      <span className={`municipal-status status-${String(item.status).toLowerCase()}`}>
                        {String(item.status).replaceAll("_", " ")}
                      </span>
                      {item.is_overdue && <span className="municipal-overdue">SLA overdue</span>}
                    </div>
                  </div>
                  <p className="municipal-description">{item.description}</p>
                  <div className="municipal-meta">
                    <span><b>Department:</b> {item.department_name || "Not mapped"}</span>
                    <span><b>Category:</b> {item.category || "—"}</span>
                    <span>
                      <b>Priority:</b> {item.priority_tier || "—"} (
                      {Number(item.effective_priority ?? item.priority_score ?? 0).toFixed(1)})
                    </span>
                    <span>
                      <b>Location:</b> {[item.address, item.city].filter(Boolean).join(", ") || "—"}
                    </span>
                    <span><b>Citizen:</b> {item.citizen_name || "—"}</span>
                  </div>
                  <div className="municipal-ownership-row">
                    <div>
                      <b>Department Supervisor:</b>{" "}
                      {item.department_supervisor_name ? (
                        <span>
                          {item.department_supervisor_name}
                          {item.department_supervisor_email ? ` (${item.department_supervisor_email})` : ""}
                        </span>
                      ) : (
                        <span className="municipal-warning">No supervisor configured</span>
                      )}
                    </div>
                    <div>
                      <b>Assigned Field Officer:</b>{" "}
                      {item.assigned_officer_name || "Pending supervisor assignment"}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="municipal-staff-panel">
          <div className="municipal-staff-toolbar">
            <select
              value={staffRoleFilter}
              onChange={(event) => setStaffRoleFilter(event.target.value)}
              aria-label="Filter staff by role"
            >
              <option value="">All staff (Supervisors &amp; Field Officers)</option>
              <option value="SUPERVISOR">Supervisors only</option>
              <option value="FIELD_OFFICER">Field Officers only</option>
            </select>
            <div className="municipal-quick-add">
              <button
                type="button"
                className="municipal-quick-btn"
                onClick={() => openStaffModal("SUPERVISOR")}
              >
                <UserPlus size={15} /> Add Supervisor
              </button>
              <button
                type="button"
                className="municipal-quick-btn secondary"
                onClick={() => openStaffModal("FIELD_OFFICER")}
              >
                <UserPlus size={15} /> Add Field Officer
              </button>
            </div>
          </div>

          {filteredStaff.length === 0 ? (
            <div className="municipal-empty">No matching supervisors or field officers found.</div>
          ) : (
            <div className="municipal-table-wrap">
              <table className="municipal-staff-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Department</th>
                    <th>Phone</th>
                    <th>Active Tasks</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStaff.map((member) => (
                    <tr key={member.user_id}>
                      <td><strong>{member.name}</strong></td>
                      <td>{member.email}</td>
                      <td>
                        <span
                          className={`municipal-role-badge role-${member.role_name.toLowerCase()}`}
                        >
                          {member.role_name === "SUPERVISOR" ? "Supervisor" : "Field Officer"}
                        </span>
                      </td>
                      <td>
                        {member.supervised_dept_name || member.department_name || (
                          <span className="municipal-warning">Unassigned</span>
                        )}
                      </td>
                      <td>{member.phone || "—"}</td>
                      <td>
                        {member.role_name === "FIELD_OFFICER"
                          ? `${member.active_tasks} active`
                          : member.supervised_dept_id
                            ? "Oversees dept"
                            : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {isStaffModalOpen && (
        <div className="municipal-modal-backdrop" role="dialog" aria-modal="true">
          <div className="municipal-modal">
            <div className="municipal-modal-header">
              <div>
                <h3>Create Supervisor or Field Officer</h3>
                <p>Provision a staff account under your municipal oversight.</p>
              </div>
              <button
                type="button"
                className="municipal-modal-close"
                onClick={() => setIsStaffModalOpen(false)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            {modalError && <div className="municipal-notice error">{modalError}</div>}

            <form onSubmit={handleCreateStaff} className="municipal-staff-form">
              <label>
                Full Name *
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  placeholder="e.g. Suresh Kulkarni"
                  value={staffForm.name}
                  onChange={(event) => setStaffForm({ ...staffForm, name: event.target.value })}
                />
              </label>

              <div className="municipal-form-row">
                <label>
                  Email Address *
                  <input
                    type="email"
                    required
                    placeholder="e.g. suresh.water@civicissue.local"
                    value={staffForm.email}
                    onChange={(event) => setStaffForm({ ...staffForm, email: event.target.value })}
                  />
                </label>

                <label>
                  Phone Number
                  <input
                    type="text"
                    placeholder="e.g. 9876543210"
                    value={staffForm.phone}
                    onChange={(event) => setStaffForm({ ...staffForm, phone: event.target.value })}
                  />
                </label>
              </div>

              <div className="municipal-form-row">
                <label>
                  Role *
                  <select
                    value={staffForm.role_name}
                    onChange={(event) =>
                      setStaffForm({ ...staffForm, role_name: event.target.value })
                    }
                  >
                    <option value="SUPERVISOR">Supervisor</option>
                    <option value="FIELD_OFFICER">Field Officer</option>
                  </select>
                </label>

                <label>
                  Department {staffForm.role_name === "FIELD_OFFICER" ? "*" : "(Optional)"}
                  <select
                    required={staffForm.role_name === "FIELD_OFFICER"}
                    value={staffForm.department_id}
                    onChange={(event) =>
                      setStaffForm({ ...staffForm, department_id: event.target.value })
                    }
                  >
                    <option value="">-- Select department --</option>
                    {departments.map((dept) => (
                      <option key={dept.department_id} value={dept.department_id}>
                        {dept.department_name}
                        {staffForm.role_name === "SUPERVISOR" && dept.supervisor_name
                          ? ` (Supervisor: ${dept.supervisor_name})`
                          : ""}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {staffForm.role_name === "SUPERVISOR" && (
                <p className="municipal-form-hint">
                  If the selected department does not yet have a supervisor, this new account will
                  automatically become that department&apos;s designated supervisor.
                </p>
              )}

              <label>
                Temporary Password *
                <input
                  type="password"
                  required
                  minLength={8}
                  maxLength={72}
                  placeholder="Minimum 8 characters"
                  value={staffForm.password}
                  onChange={(event) =>
                    setStaffForm({ ...staffForm, password: event.target.value })
                  }
                />
              </label>

              <div className="municipal-modal-actions">
                <button
                  type="button"
                  className="municipal-cancel-btn"
                  onClick={() => setIsStaffModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="municipal-create-btn" disabled={creating}>
                  {creating
                    ? "Creating…"
                    : `Create ${staffForm.role_name === "SUPERVISOR" ? "Supervisor" : "Field Officer"}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
