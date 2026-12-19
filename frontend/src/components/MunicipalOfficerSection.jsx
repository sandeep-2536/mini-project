import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, Building2, RefreshCw, Search, UserCheck } from "lucide-react";
import { api } from "../lib/api";
import "./MunicipalOfficerSection.css";

const TERMINAL_STATUSES = ["CLOSED", "REJECTED"];

export default function MunicipalOfficerSection({ onUpdateSummary }) {
  const [complaints, setComplaints] = useState([]);
  const [supervisors, setSupervisors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [department, setDepartment] = useState("");
  const [remarks, setRemarks] = useState({});
  const [notice, setNotice] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setNotice(null);
    try {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      if (department) params.set("department_id", department);
      if (search.trim()) params.set("search", search.trim());
      params.set("sort", "aged");
      const [complaintResponse, supervisorResponse] = await Promise.all([
        api.get(`/complaints?${params.toString()}`),
        api.get("/complaints/municipal/supervisors")
      ]);
      setComplaints(complaintResponse.data.complaints || []);
      setSupervisors(supervisorResponse.data.supervisors || []);
    } catch (error) {
      setNotice({ type: "error", text: error.response?.data?.message || "Unable to load municipal monitoring data." });
    } finally {
      setLoading(false);
    }
  }, [status, department, search]);

  useEffect(() => { loadData(); }, [loadData]);

  const departments = useMemo(() => {
    const byId = new Map();
    supervisors.forEach((item) => byId.set(String(item.department_id), item.department_name));
    complaints.forEach((item) => {
      if (item.department_id && item.department_name) byId.set(String(item.department_id), item.department_name);
    });
    return [...byId.entries()].map(([id, name]) => ({ id, name }));
  }, [complaints, supervisors]);

  async function allocateComplaint(item) {
    const supervisor = supervisors.find((entry) => Number(entry.department_id) === Number(item.department_id));
    if (!supervisor?.user_id) {
      setNotice({ type: "error", text: `No supervisor is configured for ${item.department_name || "this department"}. Ask an administrator to assign one.` });
      return;
    }
    setSavingId(item.complaint_id);
    setNotice(null);
    try {
      const response = await api.post(`/complaints/${item.complaint_id}/municipal-assign`, {
        supervisor_id: supervisor.user_id,
        remarks: remarks[item.complaint_id] || ""
      });
      setNotice({ type: "success", text: response.data.message || "Complaint allocated successfully." });
      await loadData();
      onUpdateSummary?.();
    } catch (error) {
      setNotice({ type: "error", text: error.response?.data?.message || "Complaint allocation failed." });
    } finally {
      setSavingId(null);
    }
  }

  const activeCount = complaints.filter((item) => !TERMINAL_STATUSES.includes(item.status)).length;
  const unallocatedCount = complaints.filter((item) => !item.assigned_supervisor_id && !TERMINAL_STATUSES.includes(item.status)).length;
  const overdueCount = complaints.filter((item) => item.is_overdue).length;

  return (
    <section className="municipal-workspace">
      <div className="municipal-heading">
        <div>
          <p className="municipal-eyebrow">MUNICIPAL ADMINISTRATION</p>
          <h2>Complaint monitoring & supervisor allocation</h2>
          <p>Monitor complaints across departments and route each complaint to its department's configured supervisor.</p>
        </div>
        <button type="button" className="municipal-refresh" onClick={loadData} disabled={loading}>
          <RefreshCw size={16} /> Refresh
        </button>
      </div>

      {notice && <div className={`municipal-notice ${notice.type}`} role="status">{notice.text}</div>}

      <div className="municipal-stat-grid">
        <article><span><Activity size={17} /> Active in view</span><strong>{activeCount}</strong></article>
        <article><span><UserCheck size={17} /> Awaiting supervisor</span><strong>{unallocatedCount}</strong></article>
        <article><span><AlertTriangle size={17} /> SLA overdue</span><strong>{overdueCount}</strong></article>
        <article><span><Building2 size={17} /> Departments</span><strong>{departments.length}</strong></article>
      </div>

      <div className="municipal-supervisor-panel">
        <div className="municipal-panel-heading"><h3>Department supervisor workload</h3><span>Active complaints allocated</span></div>
        {supervisors.length === 0 ? (
          <p className="municipal-no-supervisors">No department supervisors are configured yet. Ask an administrator to assign supervisors to departments.</p>
        ) : (
          <div className="municipal-supervisor-grid">
            {supervisors.map((item) => (
              <article key={item.department_id}>
                <span>{item.department_name}</span>
                <strong>{item.name}</strong>
                <small>{item.email}</small>
                <b>{Number(item.active_workload || 0)} active</b>
              </article>
            ))}
          </div>
        )}
      </div>

      <div className="municipal-filter-row">
        <label className="municipal-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search complaint, category or location" /></label>
        <select value={department} onChange={(event) => setDepartment(event.target.value)} aria-label="Filter by department">
          <option value="">All departments</option>
          {departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          {["SUBMITTED", "UNDER_REVIEW", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "CLOSED", "REJECTED"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}
        </select>
      </div>

      {loading ? <div className="municipal-empty">Loading complaints…</div> : complaints.length === 0 ? (
        <div className="municipal-empty">No complaints match the selected filters.</div>
      ) : (
        <div className="municipal-complaint-list">
          {complaints.map((item) => {
            const supervisor = supervisors.find((entry) => Number(entry.department_id) === Number(item.department_id));
            const terminal = TERMINAL_STATUSES.includes(item.status);
            return (
              <article className="municipal-complaint-card" key={item.complaint_id}>
                <div className="municipal-card-top">
                  <div><span className="municipal-id">Complaint #{item.complaint_id}</span><h3>{item.title || item.category || "Civic complaint"}</h3></div>
                  <div className="municipal-tags">
                    <span className={`municipal-status status-${String(item.status).toLowerCase()}`}>{String(item.status).replaceAll("_", " ")}</span>
                    {item.is_overdue && <span className="municipal-overdue">SLA overdue</span>}
                  </div>
                </div>
                <p className="municipal-description">{item.description}</p>
                <div className="municipal-meta">
                  <span><b>Department:</b> {item.department_name || "Not mapped"}</span>
                  <span><b>Category:</b> {item.category || "—"}</span>
                  <span><b>Priority:</b> {item.priority_tier || "—"} ({Number(item.effective_priority ?? item.priority_score ?? 0).toFixed(1)})</span>
                  <span><b>Location:</b> {[item.address, item.city].filter(Boolean).join(", ") || "—"}</span>
                  <span><b>Citizen:</b> {item.citizen_name || "—"}</span>
                </div>
                <div className="municipal-allocation-row">
                  <div className="municipal-current-supervisor">
                    <b>Supervisor:</b> {item.assigned_supervisor_name || "Not allocated"}
                    {supervisor?.name && !item.assigned_supervisor_name && <small> Department supervisor: {supervisor.name}</small>}
                  </div>
                  {!terminal && item.department_id && supervisor?.user_id && (
                    <div className="municipal-allocation-controls">
                      <input
                        value={remarks[item.complaint_id] || ""}
                        onChange={(event) => setRemarks((current) => ({ ...current, [item.complaint_id]: event.target.value }))}
                        maxLength={1000}
                        placeholder="Allocation note (optional)"
                        aria-label={`Allocation note for complaint ${item.complaint_id}`}
                      />
                      <button type="button" onClick={() => allocateComplaint(item)} disabled={savingId === item.complaint_id}>
                        {savingId === item.complaint_id ? "Allocating…" : item.assigned_supervisor_id ? "Reassign supervisor" : "Allocate to supervisor"}
                      </button>
                    </div>
                  )}
                  {!terminal && item.department_id && !supervisor?.user_id && <span className="municipal-warning">No supervisor configured for this department.</span>}
                  {!item.department_id && <span className="municipal-warning">Department mapping required before allocation.</span>}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
