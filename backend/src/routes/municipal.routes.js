import { Router } from "express";
import bcrypt from "bcryptjs";
import { body } from "express-validator";
import pool from "../config/db.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { requireCsrf } from "../middleware/csrf.js";
import { handleValidation } from "../middleware/validate.js";

const router = Router();

// Municipal Officers oversee supervisors and can create SUPERVISOR & FIELD_OFFICER accounts.
// Admins also have access for administrative visibility.
router.use(authenticate, requireRole("MUNICIPAL_OFFICER", "ADMIN"), requireCsrf);

/**
 * GET /api/municipal/departments
 * List all departments with their designated supervisor, SLA, base priority, and field officer count.
 */
router.get("/departments", async (req, res, next) => {
  try {
    const [departments] = await pool.query(
      `SELECT
        d.department_id,
        d.department_name,
        d.sla_hours,
        d.base_priority,
        d.supervisor_id,
        u.name AS supervisor_name,
        u.email AS supervisor_email,
        u.phone AS supervisor_phone,
        (SELECT COUNT(*) FROM users fo WHERE fo.department_id = d.department_id AND fo.role_name = 'FIELD_OFFICER') AS field_officer_count,
        (SELECT COUNT(*) FROM complaints c WHERE c.department_id = d.department_id) AS complaint_count
       FROM departments d
       LEFT JOIN users u ON d.supervisor_id = u.user_id
       ORDER BY d.department_name ASC`
    );
    res.json({ departments });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/municipal/supervisors
 * Oversight view of every department and its designated supervisor, with live complaint
 * and SLA performance metrics derived directly from department routing.
 */
router.get("/supervisors", async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT
        d.department_id,
        d.department_name,
        d.sla_hours,
        d.base_priority,
        d.supervisor_id AS user_id,
        u.name,
        u.email,
        u.phone,
        (SELECT COUNT(*) FROM users fo
         WHERE fo.department_id = d.department_id AND fo.role_name = 'FIELD_OFFICER') AS field_officer_count,
        COUNT(c.complaint_id) AS total_complaints,
        COALESCE(SUM(CASE WHEN c.status IN ('SUBMITTED', 'UNDER_REVIEW') THEN 1 ELSE 0 END), 0) AS pending_triage,
        COALESCE(SUM(CASE WHEN c.status = 'ASSIGNED' THEN 1 ELSE 0 END), 0) AS assigned_count,
        COALESCE(SUM(CASE WHEN c.status = 'IN_PROGRESS' THEN 1 ELSE 0 END), 0) AS in_progress_count,
        COALESCE(SUM(CASE WHEN c.status = 'RESOLVED' THEN 1 ELSE 0 END), 0) AS awaiting_verification,
        COALESCE(SUM(CASE WHEN c.status = 'CLOSED' THEN 1 ELSE 0 END), 0) AS closed_count,
        COALESCE(SUM(CASE WHEN c.status = 'REJECTED' THEN 1 ELSE 0 END), 0) AS rejected_count,
        COALESCE(SUM(CASE WHEN c.status NOT IN ('CLOSED', 'REJECTED') THEN 1 ELSE 0 END), 0) AS active_workload,
        COALESCE(SUM(CASE WHEN c.status NOT IN ('CLOSED', 'REJECTED')
                          AND TIMESTAMPDIFF(HOUR, c.created_at, NOW()) > COALESCE(d.sla_hours, 72)
                          THEN 1 ELSE 0 END), 0) AS overdue_count
       FROM departments d
       LEFT JOIN users u ON u.user_id = d.supervisor_id AND u.role_name = 'SUPERVISOR'
       LEFT JOIN complaints c ON c.department_id = d.department_id
       GROUP BY d.department_id, d.department_name, d.sla_hours, d.base_priority, d.supervisor_id, u.name, u.email, u.phone
       ORDER BY d.department_name ASC`
    );

    const supervisors = rows.map((row) => ({
      department_id: Number(row.department_id),
      department_name: row.department_name,
      sla_hours: Number(row.sla_hours || 72),
      base_priority: Number(row.base_priority ?? 50),
      user_id: row.user_id ? Number(row.user_id) : null,
      name: row.name || null,
      email: row.email || null,
      phone: row.phone || null,
      field_officer_count: Number(row.field_officer_count || 0),
      total_complaints: Number(row.total_complaints || 0),
      pending_triage: Number(row.pending_triage || 0),
      assigned_count: Number(row.assigned_count || 0),
      in_progress_count: Number(row.in_progress_count || 0),
      awaiting_verification: Number(row.awaiting_verification || 0),
      closed_count: Number(row.closed_count || 0),
      rejected_count: Number(row.rejected_count || 0),
      active_workload: Number(row.active_workload || 0),
      overdue_count: Number(row.overdue_count || 0)
    }));

    res.json({ supervisors });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/municipal/staff
 * List all SUPERVISOR and FIELD_OFFICER accounts with department and active task information.
 */
router.get("/staff", async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT
        u.user_id,
        u.role_name,
        u.name,
        u.email,
        u.phone,
        u.address,
        u.created_at,
        u.department_id,
        d.department_name,
        dept_managed.department_id AS supervised_dept_id,
        dept_managed.department_name AS supervised_dept_name,
        (
          SELECT COUNT(*)
          FROM assignments a
          JOIN complaints c ON a.complaint_id = c.complaint_id
          WHERE a.user_id = u.user_id AND c.status IN ('ASSIGNED', 'IN_PROGRESS')
        ) AS active_tasks
       FROM users u
       LEFT JOIN departments d ON u.department_id = d.department_id
       LEFT JOIN departments dept_managed ON dept_managed.supervisor_id = u.user_id
       WHERE u.role_name IN ('SUPERVISOR', 'FIELD_OFFICER')
       ORDER BY FIELD(u.role_name, 'SUPERVISOR', 'FIELD_OFFICER'), u.name ASC`
    );

    const staff = rows.map((row) => ({
      ...row,
      active_tasks: Number(row.active_tasks || 0)
    }));

    res.json({ staff });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/municipal/staff
 * Municipal Officer creates a SUPERVISOR or FIELD_OFFICER account.
 * Cannot create ADMIN or MUNICIPAL_OFFICER accounts.
 * If creating a SUPERVISOR for a department without a supervisor, links them automatically.
 */
router.post(
  "/staff",
  [
    body("name").trim().isLength({ min: 2, max: 120 }).withMessage("Name is required (2-120 chars)."),
    body("email").trim().isEmail().normalizeEmail().withMessage("Valid email is required."),
    body("password").isLength({ min: 8, max: 72 }).withMessage("Password must be at least 8 characters."),
    body("role_name")
      .isIn(["SUPERVISOR", "FIELD_OFFICER"])
      .withMessage("Municipal Officers can only create Supervisor or Field Officer accounts."),
    body("phone").optional({ values: "falsy" }).isMobilePhone("any").withMessage("Invalid phone number."),
    body("department_id").optional({ nullable: true, values: "falsy" }).isInt({ min: 1 }).toInt(),
    body("address").optional({ values: "falsy" }).trim().isLength({ max: 500 })
  ],
  handleValidation,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const {
        name,
        email,
        password,
        role_name,
        phone = null,
        department_id = null,
        address = null
      } = req.body;

      if (role_name === "FIELD_OFFICER" && !department_id) {
        return res.status(400).json({ message: "Please assign a department for the Field Officer." });
      }

      const [existing] = await connection.query(
        "SELECT user_id FROM users WHERE email = ? LIMIT 1",
        [email]
      );
      if (existing.length) {
        return res.status(409).json({ message: "An account with this email already exists." });
      }

      let deptRecord = null;
      if (department_id) {
        const [deptRows] = await connection.query(
          "SELECT department_id, department_name, supervisor_id FROM departments WHERE department_id = ? LIMIT 1",
          [department_id]
        );
        if (!deptRows.length) {
          return res.status(400).json({ message: "Specified department does not exist." });
        }
        deptRecord = deptRows[0];
      }

      const passwordHash = await bcrypt.hash(password, 12);

      await connection.beginTransaction();

      const [result] = await connection.query(
        `INSERT INTO users (role_name, department_id, name, email, phone, password_hash, address)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [role_name, department_id, name, email, phone, passwordHash, address]
      );
      const newUserId = result.insertId;

      let assignedAsDepartmentSupervisor = false;
      if (role_name === "SUPERVISOR" && deptRecord && !deptRecord.supervisor_id) {
        await connection.query(
          "UPDATE departments SET supervisor_id = ? WHERE department_id = ?",
          [newUserId, deptRecord.department_id]
        );
        assignedAsDepartmentSupervisor = true;
      }

      await connection.commit();

      const roleLabel = role_name === "SUPERVISOR" ? "Supervisor" : "Field Officer";
      let message = `${roleLabel} account created successfully.`;
      if (assignedAsDepartmentSupervisor) {
        message += ` Automatically assigned as supervisor for ${deptRecord.department_name}.`;
      } else if (role_name === "SUPERVISOR" && deptRecord && deptRecord.supervisor_id) {
        message += ` Note: ${deptRecord.department_name} already has a designated supervisor.`;
      }

      return res.status(201).json({
        success: true,
        user: {
          user_id: newUserId,
          role_name,
          name,
          email,
          phone,
          department_id: deptRecord ? deptRecord.department_id : null,
          department_name: deptRecord ? deptRecord.department_name : null,
          assigned_as_department_supervisor: assignedAsDepartmentSupervisor
        },
        message
      });
    } catch (error) {
      try { await connection.rollback(); } catch {}
      next(error);
    } finally {
      connection.release();
    }
  }
);

export default router;
