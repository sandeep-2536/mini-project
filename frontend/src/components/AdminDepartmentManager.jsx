import { useState, useEffect } from "react";
import { Building, UserPlus, Users, PlusCircle, Edit3, Shield, CheckCircle2, AlertCircle, X, Sparkles, Clock } from "lucide-react";
import { api } from "../lib/api";

export default function AdminDepartmentManager({ onRefreshSummary }) {
  const [departments, setDepartments] = useState([]);
  const [supervisors, setSupervisors] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Modals state
  const [isDeptModalOpen, setIsDeptModalOpen] = useState(false);
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState(null);

  // New Department Form State
  const [deptForm, setDeptForm] = useState({
    department_name: "",
    sla_hours: 72,
    base_priority: 60.00,
    supervisor_id: ""
  });

  // Provision Staff Form State
  const [userForm, setUserForm] = useState({
    name: "",
    email: "",
    password: "Civic@12345",
    phone: "",
    role_name: "MUNICIPAL_OFFICER",
    department_id: ""
  });

  useEffect(() => {
    loadAllData();
  }, []);

  async function loadAllData() {
    setLoading(true);
    try {
      const [deptRes, supRes, userRes] = await Promise.all([
        api.get("/admin/departments"),
        api.get("/admin/supervisors"),
        api.get("/admin/users")
      ]);
      setDepartments(deptRes.data.departments || []);
      setSupervisors(supRes.data.supervisors || []);
      setUsers(userRes.data.users || []);
    } catch (err) {
      console.error(err);
      setError("Failed to load department or staff administrative data.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateDepartment(e) {
    e.preventDefault();
    setError("");
    try {
      await api.post("/admin/departments", {
        department_name: deptForm.department_name,
        sla_hours: Number(deptForm.sla_hours),
        base_priority: Number(deptForm.base_priority),
        supervisor_id: deptForm.supervisor_id ? Number(deptForm.supervisor_id) : null
      });

      setSuccessMsg(`Department "${deptForm.department_name}" created with base priority ${deptForm.base_priority}!`);
      setIsDeptModalOpen(false);
      setDeptForm({ department_name: "", sla_hours: 72, base_priority: 60.00, supervisor_id: "" });
      loadAllData();
      if (onRefreshSummary) onRefreshSummary();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to create department.");
    }
  }

  function openEditDept(dept) {
    setEditingDept({
      department_id: dept.department_id,
      department_name: dept.department_name,
      sla_hours: dept.sla_hours,
      base_priority: dept.base_priority,
      supervisor_id: dept.supervisor_id || ""
    });
    setError("");
  }

  async function handleUpdateDepartment(e) {
    e.preventDefault();
    if (!editingDept) return;
    setError("");
    try {
      await api.patch(`/admin/departments/${editingDept.department_id}`, {
        department_name: editingDept.department_name,
        sla_hours: Number(editingDept.sla_hours),
        base_priority: Number(editingDept.base_priority),
        supervisor_id: editingDept.supervisor_id ? Number(editingDept.supervisor_id) : null
      });

      setSuccessMsg(`Department "${editingDept.department_name}" settings updated successfully!`);
      setEditingDept(null);
      loadAllData();
      if (onRefreshSummary) onRefreshSummary();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update department.");
    }
  }

  async function handleProvisionStaff(e) {
    e.preventDefault();
    setError("");
    try {
      await api.post("/admin/users", {
        name: userForm.name,
        email: userForm.email,
        password: userForm.password,
        phone: userForm.phone,
        role_name: userForm.role_name,
        department_id: userForm.department_id ? Number(userForm.department_id) : null
      });

      setSuccessMsg(`Account for ${userForm.name} (${userForm.role_name}) created successfully!`);
      setIsUserModalOpen(false);
      setUserForm({
        name: "",
        email: "",
        password: "Civic@12345",
        phone: "",
        role_name: "MUNICIPAL_OFFICER",
        department_id: ""
      });
      loadAllData();
      if (onRefreshSummary) onRefreshSummary();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to create user account.");
    }
  }

  return (
    <div className="admin-dept-manager">
      <div className="section-toolbar">
        <div>
          <h2>Civic Department & Supervisor Management</h2>
          <p className="muted">
            Configure civic departments, assign distinct supervisors, initialize base priorities, and provision municipal officers.
          </p>
        </div>
        <div className="toolbar-actions">
          <button className="primary-action-btn" onClick={() => setIsDeptModalOpen(true)}>
            <PlusCircle size={18} /> Create Department
          </button>
          <button className="secondary-action-btn" onClick={() => setIsUserModalOpen(true)}>
            <UserPlus size={18} /> Provision Municipal Officer / Staff
          </button>
        </div>
      </div>

      {successMsg && (
        <div className="success-banner">
          <CheckCircle2 size={20} className="success-icon" />
          <div className="success-text">{successMsg}</div>
          <button className="close-banner-btn" onClick={() => setSuccessMsg("")}><X size={16}/></button>
        </div>
      )}

      {error && <div className="alert">{error}</div>}

      {/* Departments Table */}
      <section className="dept-catalog-card">
        <div className="section-heading">
          <h2>Active Civic Departments ({departments.length})</h2>
          <span className="muted">Each department is managed by a designated supervisor</span>
        </div>

        {loading ? (
          <div className="empty-state">Loading departments...</div>
        ) : (
          <div className="table-wrap">
            <table className="dept-table">
              <thead>
                <tr>
                  <th>Department</th>
                  <th>Designated Supervisor</th>
                  <th>Base Priority (B_dept)</th>
                  <th>SLA</th>
                  <th>Officers</th>
                  <th>Complaints</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {departments.map((d) => (
                  <tr key={d.department_id}>
                    <td>
                      <div className="dept-name-cell">
                        <Building size={16} className="dept-icon" />
                        <div>
                          <strong>{d.department_name}</strong>
                          <small className="muted">ID: #{d.department_id}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      {d.supervisor_id ? (
                        <div className="supervisor-cell">
                          <span className="supervisor-name">{d.supervisor_name}</span>
                          <small className="muted">{d.supervisor_email}</small>
                        </div>
                      ) : (
                        <span className="unassigned-pill">Unassigned</span>
                      )}
                    </td>
                    <td>
                      <div className="base-priority-cell">
                        <Sparkles size={14} className="sparkle-icon" />
                        <strong>{Number(d.base_priority).toFixed(1)}</strong>
                        <small className="muted">/ 100</small>
                      </div>
                    </td>
                    <td>
                      <div className="sla-cell">
                        <Clock size={13} />
                        <span>{d.sla_hours} hrs</span>
                      </div>
                    </td>
                    <td>
                      <span className="count-pill">{d.officer_count} officers</span>
                    </td>
                    <td>
                      <span className="count-pill">{d.complaint_count} issues</span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="edit-dept-btn"
                        onClick={() => openEditDept(d)}
                      >
                        <Edit3 size={14} /> Configure
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* MODAL 1: Create Department */}
      {isDeptModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-content">
            <div className="modal-header">
              <div>
                <h3>Create Civic Department</h3>
                <p className="muted">Initialize department with base priority score and SLA</p>
              </div>
              <button className="modal-close" onClick={() => setIsDeptModalOpen(false)}><X size={20}/></button>
            </div>

            <form onSubmit={handleCreateDepartment} className="intake-form">
              <div className="form-group">
                <label>Department Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Electrical & Power Grid"
                  value={deptForm.department_name}
                  onChange={(e) => setDeptForm({ ...deptForm, department_name: e.target.value })}
                />
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label>Initial Base Priority (B_dept) *</label>
                  <input
                    type="number"
                    min="20"
                    max="100"
                    step="0.5"
                    required
                    value={deptForm.base_priority}
                    onChange={(e) => setDeptForm({ ...deptForm, base_priority: e.target.value })}
                  />
                  <small className="hint">Initial score given to complaints falling in this department (20-100).</small>
                </div>

                <div className="form-group">
                  <label>SLA Standard (Hours) *</label>
                  <input
                    type="number"
                    min="1"
                    max="720"
                    required
                    value={deptForm.sla_hours}
                    onChange={(e) => setDeptForm({ ...deptForm, sla_hours: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Assign Department Supervisor (Optional)</label>
                <select
                  value={deptForm.supervisor_id}
                  onChange={(e) => setDeptForm({ ...deptForm, supervisor_id: e.target.value })}
                >
                  <option value="">-- Choose Supervisor (Or assign later) --</option>
                  {supervisors.map((s) => (
                    <option key={s.user_id} value={s.user_id}>
                      {s.name} ({s.email}) {s.managed_department_name ? `[Current: ${s.managed_department_name}]` : "[Available]"}
                    </option>
                  ))}
                </select>
              </div>

              <div className="modal-actions">
                <button type="button" className="cancel-btn" onClick={() => setIsDeptModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="primary-btn">
                  Create Department
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Edit Department / Supervisor / Base Priority */}
      {editingDept && (
        <div className="modal-backdrop">
          <div className="modal-content">
            <div className="modal-header">
              <div>
                <h3>Configure Department: {editingDept.department_name}</h3>
                <p className="muted">Manage designated supervisor and update department base priority</p>
              </div>
              <button className="modal-close" onClick={() => setEditingDept(null)}><X size={20}/></button>
            </div>

            <form onSubmit={handleUpdateDepartment} className="intake-form">
              <div className="form-group">
                <label>Department Name</label>
                <input
                  type="text"
                  required
                  value={editingDept.department_name}
                  onChange={(e) => setEditingDept({ ...editingDept, department_name: e.target.value })}
                />
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label>Department Base Priority (B_dept)</label>
                  <input
                    type="number"
                    min="20"
                    max="100"
                    step="0.5"
                    required
                    value={editingDept.base_priority}
                    onChange={(e) => setEditingDept({ ...editingDept, base_priority: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label>SLA Standard (Hours)</label>
                  <input
                    type="number"
                    min="1"
                    max="720"
                    required
                    value={editingDept.sla_hours}
                    onChange={(e) => setEditingDept({ ...editingDept, sla_hours: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Designated Department Supervisor</label>
                <select
                  value={editingDept.supervisor_id}
                  onChange={(e) => setEditingDept({ ...editingDept, supervisor_id: e.target.value })}
                >
                  <option value="">-- No Supervisor Assigned --</option>
                  {supervisors.map((s) => (
                    <option key={s.user_id} value={s.user_id}>
                      {s.name} ({s.email}) {s.managed_department_name ? `[Current: ${s.managed_department_name}]` : "[Available]"}
                    </option>
                  ))}
                </select>
              </div>

              <div className="modal-actions">
                <button type="button" className="cancel-btn" onClick={() => setEditingDept(null)}>
                  Cancel
                </button>
                <button type="submit" className="primary-btn">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Provision Municipal Officer / Staff */}
      {isUserModalOpen && (
        <div className="modal-backdrop">
          <div className="modal-content">
            <div className="modal-header">
              <div>
                <h3>Provision Municipal Officer / Staff Role</h3>
                <p className="muted">Create an authenticated staff account and assign to a civic department</p>
              </div>
              <button className="modal-close" onClick={() => setIsUserModalOpen(false)}><X size={20}/></button>
            </div>

            <form onSubmit={handleProvisionStaff} className="intake-form">
              <div className="form-group">
                <label>Full Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Ramesh Patil"
                  value={userForm.name}
                  onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                />
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label>Email Address *</label>
                  <input
                    type="email"
                    required
                    placeholder="e.g. ramesh.officer@civicissue.local"
                    value={userForm.email}
                    onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label>Phone Number</label>
                  <input
                    type="text"
                    placeholder="9876543210"
                    value={userForm.phone}
                    onChange={(e) => setUserForm({ ...userForm, phone: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-row-2">
                <div className="form-group">
                  <label>Staff Role *</label>
                  <select
                    value={userForm.role_name}
                    onChange={(e) => setUserForm({ ...userForm, role_name: e.target.value })}
                  >
                    <option value="MUNICIPAL_OFFICER">Municipal Officer</option>
                    <option value="SUPERVISOR">Supervisor</option>
                    <option value="FIELD_OFFICER">Field Officer</option>
                    <option value="ADMIN">Administrator</option>
                  </select>
                </div>

                <div className="form-group">
                  <label>Assigned Department</label>
                  <select
                    value={userForm.department_id}
                    onChange={(e) => setUserForm({ ...userForm, department_id: e.target.value })}
                  >
                    <option value="">-- General / No Department --</option>
                    {departments.map((d) => (
                      <option key={d.department_id} value={d.department_id}>
                        {d.department_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="form-group">
                <label>Temporary Password *</label>
                <input
                  type="text"
                  required
                  value={userForm.password}
                  onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
                />
              </div>

              <div className="modal-actions">
                <button type="button" className="cancel-btn" onClick={() => setIsUserModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="primary-btn">
                  Create Staff Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
