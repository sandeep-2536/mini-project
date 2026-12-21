import { Router } from "express";
import pool from "../config/db.js";
import { authenticate } from "../middleware/auth.js";

const router = Router();

router.get("/", authenticate, async (req, res, next) => {
  try {
    const role = req.user.role_name;
    const summary = { role, display_name: req.user.name };

    if (role === "CITIZEN") {
      const [[counts]] = await pool.execute(
        `SELECT
          COUNT(*) AS total_complaints,
          COALESCE(SUM(CASE WHEN status IN ('SUBMITTED', 'UNDER_REVIEW', 'ASSIGNED') THEN 1 ELSE 0 END), 0) AS pending_complaints,
          COALESCE(SUM(CASE WHEN status = 'IN_PROGRESS' THEN 1 ELSE 0 END), 0) AS in_progress_complaints,
          COALESCE(SUM(CASE WHEN status = 'RESOLVED' THEN 1 ELSE 0 END), 0) AS resolved_complaints,
          COALESCE(SUM(CASE WHEN status = 'CLOSED' THEN 1 ELSE 0 END), 0) AS closed_complaints,
          COALESCE(SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END), 0) AS rejected_complaints
         FROM complaints
         WHERE user_id = ?`,
        [req.user.user_id]
      );
      summary.total_complaints = Number(counts.total_complaints || 0);
      summary.pending_complaints = Number(counts.pending_complaints || 0);
      summary.in_progress_complaints = Number(counts.in_progress_complaints || 0);
      summary.resolved_complaints = Number(counts.resolved_complaints || 0);
      summary.closed_complaints = Number(counts.closed_complaints || 0);
      summary.rejected_complaints = Number(counts.rejected_complaints || 0);
      summary.description = "Track your civic problem submissions, field progress, and final verification outcomes.";
    } else if (role === "FIELD_OFFICER") {
      const [[row]] = await pool.execute(
        "SELECT COUNT(*) AS assigned_items FROM assignments WHERE user_id = ?",
        [req.user.user_id]
      );
      summary.assigned_items = Number(row.assigned_items || 0);
      summary.department_name = req.user.active_department_name || "General Civic Administration";
      summary.description = "Field Officer access active. Inspect assigned tasks, update progress, and submit resolutions.";
    } else if (role === "MUNICIPAL_OFFICER") {
      const [[counts]] = await pool.execute(
        `SELECT COUNT(*) AS total_complaints,
          COALESCE(SUM(CASE WHEN c.status IN ('SUBMITTED','UNDER_REVIEW') THEN 1 ELSE 0 END),0) AS pending_triage,
          COALESCE(SUM(CASE WHEN c.status IN ('ASSIGNED','IN_PROGRESS') THEN 1 ELSE 0 END),0) AS active_complaints,
          COALESCE(SUM(CASE WHEN c.status = 'RESOLVED' THEN 1 ELSE 0 END),0) AS awaiting_verification,
          COALESCE(SUM(CASE WHEN c.status = 'CLOSED' THEN 1 ELSE 0 END),0) AS closed_complaints,
          COALESCE(SUM(CASE WHEN c.status NOT IN ('CLOSED','REJECTED') AND TIMESTAMPDIFF(HOUR,c.created_at,NOW()) > COALESCE(d.sla_hours,72) THEN 1 ELSE 0 END),0) AS overdue_complaints
         FROM complaints c LEFT JOIN departments d ON d.department_id = c.department_id`
      );
      const [[staffCounts]] = await pool.execute(
        `SELECT
          COALESCE(SUM(CASE WHEN role_name = 'SUPERVISOR' THEN 1 ELSE 0 END),0) AS total_supervisors,
          COALESCE(SUM(CASE WHEN role_name = 'FIELD_OFFICER' THEN 1 ELSE 0 END),0) AS total_field_officers
         FROM users`
      );
      const [supervisorRows] = await pool.execute(
        `SELECT d.department_id, d.department_name, u.user_id AS supervisor_id, u.name AS supervisor_name,
          (SELECT COUNT(*) FROM complaints c WHERE c.department_id = d.department_id
            AND c.status NOT IN ('CLOSED','REJECTED')) AS active_workload
         FROM departments d LEFT JOIN users u ON u.user_id = d.supervisor_id AND u.role_name = 'SUPERVISOR'
         ORDER BY d.department_name`
      );
      summary.total_supervisors = Number(staffCounts.total_supervisors || 0);
      summary.total_field_officers = Number(staffCounts.total_field_officers || 0);
      summary.total_complaints = Number(counts.total_complaints || 0);
      summary.active_complaints = Number(counts.active_complaints || 0);
      summary.awaiting_verification = Number(counts.awaiting_verification || 0);
      summary.closed_complaints = Number(counts.closed_complaints || 0);
      summary.overdue_complaints = Number(counts.overdue_complaints || 0);
      summary.supervisor_workload = supervisorRows.map((row) => ({
        department_id: row.department_id, department_name: row.department_name,
        supervisor_id: row.supervisor_id, supervisor_name: row.supervisor_name,
        active_workload: Number(row.active_workload || 0)
      }));
      summary.description = "Municipal oversight: supervise department supervisors, monitor cross-department complaints and SLAs, and create supervisor or field officer accounts.";
    } else if (role === "SUPERVISOR") {
      const deptId = req.user.active_department_id;
      if (!deptId) {
        return res.status(403).json({
          message: "Access Denied: Your supervisor account does not have an assigned department."
        });
      }

      const [[deptInfo]] = await pool.execute(
        "SELECT department_id, department_name, sla_hours, base_priority FROM departments WHERE department_id = ? LIMIT 1",
        [deptId]
      );
      const slaHours = Number(deptInfo?.sla_hours || 72);

      summary.department_id = deptId;
      summary.department_name = deptInfo?.department_name || req.user.active_department_name || "Assigned Department";
      summary.department_sla_hours = slaHours;
      summary.department_base_priority = Number(deptInfo?.base_priority ?? req.user.active_department_base_priority ?? 50.00);

      const [[counts]] = await pool.execute(
        `SELECT
          COUNT(*) AS total_complaints,
          COALESCE(SUM(CASE WHEN status = 'SUBMITTED' THEN 1 ELSE 0 END), 0) AS submitted_complaints,
          COALESCE(SUM(CASE WHEN status = 'UNDER_REVIEW' THEN 1 ELSE 0 END), 0) AS under_review_complaints,
          COALESCE(SUM(CASE WHEN status = 'ASSIGNED' THEN 1 ELSE 0 END), 0) AS assigned_complaints,
          COALESCE(SUM(CASE WHEN status = 'IN_PROGRESS' THEN 1 ELSE 0 END), 0) AS in_progress_complaints,
          COALESCE(SUM(CASE WHEN status = 'RESOLVED' THEN 1 ELSE 0 END), 0) AS resolved_complaints,
          COALESCE(SUM(CASE WHEN status = 'CLOSED' THEN 1 ELSE 0 END), 0) AS closed_complaints,
          COALESCE(SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END), 0) AS rejected_complaints,
          COALESCE(SUM(CASE WHEN status NOT IN ('CLOSED', 'REJECTED') AND TIMESTAMPDIFF(HOUR, created_at, NOW()) > ? THEN 1 ELSE 0 END), 0) AS overdue_complaints,
          COALESCE(SUM(CASE WHEN priority_score >= 85 THEN 1 ELSE 0 END), 0) AS critical_priority_count,
          COALESCE(SUM(CASE WHEN priority_score >= 65 AND priority_score < 85 THEN 1 ELSE 0 END), 0) AS priority_high_count,
          COALESCE(SUM(CASE WHEN priority_score >= 45 AND priority_score < 65 THEN 1 ELSE 0 END), 0) AS priority_medium_count,
          COALESCE(SUM(CASE WHEN priority_score < 45 THEN 1 ELSE 0 END), 0) AS priority_low_count,
          COALESCE(ROUND(AVG(TIMESTAMPDIFF(HOUR, created_at, NOW())), 1), 0) AS avg_age_hours
         FROM complaints
         WHERE department_id = ?`,
        [slaHours, deptId]
      );

      const [[pendingVerifications]] = await pool.execute(
        `SELECT COUNT(*) AS verifications
         FROM resolution_verification rv
         JOIN complaints c ON rv.complaint_id = c.complaint_id
         WHERE c.department_id = ? AND rv.verification_status = 'PENDING' AND c.status = 'RESOLVED'`,
        [deptId]
      );

      const [categoryRows] = await pool.execute(
        `SELECT COALESCE(category, 'Uncategorized') AS category, COUNT(*) AS count
         FROM complaints
         WHERE department_id = ?
         GROUP BY COALESCE(category, 'Uncategorized')
         ORDER BY count DESC`,
        [deptId]
      );

      const [officerRows] = await pool.execute(
        `SELECT
          u.user_id,
          u.name,
          u.email,
          (
            SELECT COUNT(*)
            FROM assignments a
            JOIN complaints c ON a.complaint_id = c.complaint_id
            WHERE a.user_id = u.user_id AND c.department_id = ? AND c.status IN ('ASSIGNED', 'IN_PROGRESS')
          ) AS active_workload
         FROM users u
         WHERE u.role_name = 'FIELD_OFFICER' AND u.department_id = ?
         ORDER BY active_workload ASC, u.name ASC`,
        [deptId, deptId]
      );

      summary.total_complaints = Number(counts.total_complaints || 0);
      summary.department_complaints = summary.total_complaints;
      summary.submitted_complaints = Number(counts.submitted_complaints || 0);
      summary.under_review_complaints = Number(counts.under_review_complaints || 0);
      summary.assigned_complaints = Number(counts.assigned_complaints || 0);
      summary.in_progress_complaints = Number(counts.in_progress_complaints || 0);
      summary.pending_verifications = Number(pendingVerifications.verifications || 0);
      summary.resolved_complaints = Number(counts.resolved_complaints || 0);
      summary.closed_complaints = Number(counts.closed_complaints || 0);
      summary.rejected_complaints = Number(counts.rejected_complaints || 0);
      summary.overdue_complaints = Number(counts.overdue_complaints || 0);
      summary.pending_triage = summary.submitted_complaints + summary.under_review_complaints;
      summary.critical_priority = Number(counts.critical_priority || 0);
      summary.summaries = {
        by_priority_tier: {
          CRITICAL: Number(counts.critical_priority || 0),
          HIGH: Number(counts.high_priority || 0),
          MEDIUM: Number(counts.medium_priority || 0),
          LOW: Number(counts.low_priority || 0)
        },
        by_category: categoryRows.map((r) => ({ category: r.category, count: Number(r.count) })),
        avg_age_hours: Number(counts.avg_age_hours || 0),
        officer_workload: officerRows.map((o) => ({
          user_id: o.user_id,
          name: o.name,
          email: o.email,
          active_workload: Number(o.active_workload || 0)
        }))
      };
      summary.description = `Supervisor for ${summary.department_name}. Triage grievances, assign department field officers, and verify resolutions.`;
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
