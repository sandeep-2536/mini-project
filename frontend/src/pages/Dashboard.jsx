import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Activity, Users, ClipboardList, ShieldCheck, LogOut, UserRound, Building } from "lucide-react";
import { api } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import CitizenComplaintSection from "../components/CitizenComplaintSection";
import SupervisorTriageSection from "../components/SupervisorTriageSection";
import AdminDepartmentManager from "../components/AdminDepartmentManager";
import FieldOfficerTaskSection from "../components/FieldOfficerTaskSection";
import MunicipalOfficerSection from "../components/MunicipalOfficerSection";
import GeographicComplaintMap from "../components/GeographicComplaintMap";

const roleLabel = {
  CITIZEN: "Citizen",
  FIELD_OFFICER: "Field Officer",
  MUNICIPAL_OFFICER: "Municipal Officer",
  SUPERVISOR: "Supervisor",
  ADMIN: "Administrator"
};

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [dashboard, setDashboard] = useState(null);
  const [error, setError] = useState("");
  const [users, setUsers] = useState([]);

  function reloadSummary() {
    setError("");
    api.get("/dashboard")
      .then(({ data }) => setDashboard(data.dashboard))
      .catch((err) => setError(err.response?.data?.message || "Unable to load dashboard data."));
    if (user.role_name === "ADMIN") {
      api.get("/admin/users")
        .then(({ data }) => setUsers(data.users))
        .catch(() => setError("Unable to load administrator user directory."));
    }
  }

  useEffect(() => {
    reloadSummary();
  }, [user.role_name]);

  async function signOut() {
    await logout();
    navigate("/login");
  }

  const excludedMetricKeys = new Set([
    "role",
    "display_name",
    "description",
    "department_id",
    "department_base_priority",
    "department_sla_hours",
    "department_complaints",
    "pending_triage",
    "critical_priority"
  ]);

  const metrics = dashboard ? Object.entries(dashboard)
    .filter(([key, value]) => !excludedMetricKeys.has(key) && typeof value === "number")
    : [];

  return (
    <div className="dashboard-shell">
      <header className="topbar">
        <div className="brand-small"><span className="brand-dot">C</span> Civic Issue</div>
        <div className="top-user"><span className="avatar"><UserRound size={17}/></span><span>{user.name}</span><button className="logout-btn" onClick={signOut}><LogOut size={16}/> Logout</button></div>
      </header>
      <main className="dashboard-main">
        <div className="welcome-row">
          <div><p className="eyebrow dark">ACCOUNT OVERVIEW</p><h1>Welcome, {user.name.split(" ")[0]}</h1><p className="muted">Your access is managed through role-based permissions.</p></div>
          <div className="role-pill-group">
            <span className="role-pill"><ShieldCheck size={15}/> {roleLabel[user.role_name]}</span>
            {user.department_name && (
              <span className="dept-pill"><Building size={14}/> {user.department_name}</span>
            )}
          </div>
        </div>
        {error && <div className="alert">{error}</div>}
        {dashboard && <section className="summary-card">
          <div className="summary-icon"><Activity size={22}/></div>
          <div><h3>{roleLabel[user.role_name]} dashboard</h3><p>{dashboard.description}</p></div>
        </section>}
        <section className="metric-grid">
          {metrics.map(([key,value])=><article className="metric-card" key={key}>
            <div className="metric-icon"><ClipboardList size={19}/></div>
            <p>{key.replaceAll("_"," ")}</p><strong>{value}</strong>
          </article>)}
          <article className="metric-card">
            <div className="metric-icon"><ShieldCheck size={19}/></div>
            <p>Account role</p><strong className="role-value">{roleLabel[user.role_name]}</strong>
          </article>
        </section>

        {/* FEATURE 1: Geographic Complaint Heatmap (read-only; role-scoped by backend) */}
        <GeographicComplaintMap />

        {/* ADMIN WORKFLOW: Department & Staff Management */}
        {user.role_name === "ADMIN" && (
          <AdminDepartmentManager onRefreshSummary={reloadSummary} />
        )}

        {/* CITIZEN WORKFLOW: Complaint submission & tracking */}
        {user.role_name === "CITIZEN" && (
          <CitizenComplaintSection onComplaintSubmitted={reloadSummary} />
        )}

        {/* FIELD OFFICER WORKFLOW: Task execution & resolution */}
        {user.role_name === "FIELD_OFFICER" && (
          <FieldOfficerTaskSection user={user} onUpdateSummary={reloadSummary} />
        )}

        {/* MUNICIPAL OFFICER WORKFLOW: Supervisor oversight & creating Supervisor / Field Officer accounts */}
        {user.role_name === "MUNICIPAL_OFFICER" && (
          <MunicipalOfficerSection onUpdateSummary={reloadSummary} />
        )}

        {/* SUPERVISOR & ADMIN WORKFLOW: Priority Assessment, Assignment & Triage */}
        {(user.role_name === "SUPERVISOR" || user.role_name === "ADMIN") && (
          <SupervisorTriageSection user={user} dashboard={dashboard} onUpdateSummary={reloadSummary} />
        )}

        <section className="profile-card">
          <div className="section-heading"><h2>Account information</h2><span className="status">Authenticated</span></div>
          <div className="profile-grid">
            <div><small>Full name</small><p>{user.name}</p></div>
            <div><small>Email</small><p>{user.email}</p></div>
            <div><small>Phone</small><p>{user.phone || "Not provided"}</p></div>
            <div><small>Role</small><p>{roleLabel[user.role_name]}</p></div>
            {user.department_name && (
              <div><small>Department</small><p>{user.department_name}</p></div>
            )}
          </div>
        </section>

        {user.role_name === "ADMIN" && <section className="profile-card">
          <div className="section-heading"><h2>Municipal Staff & User Directory</h2><span className="muted">{users.length} accounts registered</span></div>
          <div className="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Department</th><th>Phone</th></tr></thead>
            <tbody>{users.map(item=><tr key={item.user_id}><td>{item.name}</td><td>{item.email}</td><td><span className="table-role">{roleLabel[item.role_name] || item.role_name}</span></td><td>{item.supervised_dept_name || item.department_name || "—"}</td><td>{item.phone || "—"}</td></tr>)}</tbody>
          </table></div>
        </section>}
      </main>
    </div>
  );
}
