import { Router } from "express";
import pool from "../config/db.js";
import { authenticate } from "../middleware/auth.js";

const router = Router();

router.get("/", authenticate, async (req, res, next) => {
  try {
    const role = req.user.role_name;
    const summary = { role, display_name: req.user.name };

    if (role === "CITIZEN") {
      const [[row]] = await pool.execute(
        "SELECT COUNT(*) AS total_complaints FROM complaints WHERE user_id = ?",
        [req.user.user_id]
      );
      const [[pendingRow]] = await pool.execute(
        "SELECT COUNT(*) AS pending_complaints FROM complaints WHERE user_id = ? AND status IN ('SUBMITTED', 'UNDER_REVIEW', 'ASSIGNED', 'IN_PROGRESS')",
        [req.user.user_id]
      );
      const [[resolvedRow]] = await pool.execute(
        "SELECT COUNT(*) AS resolved_complaints FROM complaints WHERE user_id = ? AND status IN ('RESOLVED', 'CLOSED')",
        [req.user.user_id]
      );
      summary.total_complaints = row.total_complaints;
      summary.pending_complaints = pendingRow.pending_complaints;
      summary.resolved_complaints = resolvedRow.resolved_complaints;
      summary.description = "Track your civic problem submissions and real-time resolution status.";
    } else if (role === "FIELD_OFFICER" || role === "MUNICIPAL_OFFICER") {
      const [[row]] = await pool.execute(
        "SELECT COUNT(*) AS assigned_items FROM assignments WHERE user_id = ?",
        [req.user.user_id]
      );
      summary.assigned_items = row.assigned_items;
      summary.department_name = req.user.active_department_name || "General Civic Administration";
      summary.description = `${role === "MUNICIPAL_OFFICER" ? "Municipal Officer" : "Field Officer"} access active. Inspect and resolve civic tasks.`;
    } else if (role === "SUPERVISOR") {
      const deptId = req.user.active_department_id || req.user.department_id;
      summary.department_id = deptId;
      summary.department_name = req.user.active_department_name || "General Administration";
      summary.department_base_priority = req.user.active_department_base_priority || 50.00;

      const whereDept = deptId ? "WHERE department_id = ?" : "WHERE 1=1";
      const params = deptId ? [deptId] : [];

      const [[totalComplaints]] = await pool.execute(
        `SELECT COUNT(*) AS total FROM complaints ${whereDept}`,
        params
      );
      const [[pendingReview]] = await pool.execute(
        `SELECT COUNT(*) AS pending FROM complaints ${whereDept} ${deptId ? "AND" : "WHERE"} status IN ('SUBMITTED', 'UNDER_REVIEW')`,
        params
      );
      const [[critical]] = await pool.execute(
        `SELECT COUNT(*) AS high_priority FROM complaints ${whereDept} ${deptId ? "AND" : "WHERE"} priority_score >= 80`,
        params
      );
      const [[pendingVerifications]] = await pool.execute(
        `SELECT COUNT(*) AS verifications FROM resolution_verification rv
         JOIN complaints c ON rv.complaint_id = c.complaint_id
         ${whereDept} ${deptId ? "AND" : "WHERE"} rv.verification_status = 'PENDING'`,
        params
      );
      summary.department_complaints = totalComplaints.total;
      summary.pending_triage = pendingReview.pending;
      summary.critical_priority = critical.high_priority;
      summary.pending_verifications = pendingVerifications.verifications;
      summary.description = `Supervisor for ${summary.department_name}. Triage grievances, manage department priority and officer dispatch.`;
    } else if (role === "ADMIN") {
      const [[users]] = await pool.execute("SELECT COUNT(*) AS total_users FROM users");
      const [[complaints]] = await pool.execute("SELECT COUNT(*) AS total_complaints FROM complaints");
      const [[depts]] = await pool.execute("SELECT COUNT(*) AS total_departments FROM departments");
      summary.total_departments = depts.total_departments;
      summary.total_users = users.total_users;
      summary.total_complaints = complaints.total_complaints;
      summary.description = "Administrative authority: Manage departments, assign supervisors, initialize base priorities, and provision staff.";
    }
    res.json({ dashboard: summary });
  } catch (error) { next(error); }
});

export default router;
