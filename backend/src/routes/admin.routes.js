import { Router } from "express";
import bcrypt from "bcryptjs";
import { body, param } from "express-validator";
import pool from "../config/db.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { requireCsrf } from "../middleware/csrf.js";
import { handleValidation } from "../middleware/validate.js";

const router = Router();

// Restrict all routes in this file to ADMIN and enforce CSRF on mutations
router.use(authenticate, requireRole("ADMIN"), requireCsrf);

/**
 * GET /api/admin/departments
 * Returns all departments with their assigned supervisor, base priority, and metrics.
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
        (SELECT COUNT(*) FROM users off WHERE off.department_id = d.department_id AND off.role_name IN ('MUNICIPAL_OFFICER', 'FIELD_OFFICER')) AS officer_count,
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
 * POST /api/admin/departments
 * Admin creates a new department with SLA, base priority, and optional supervisor.
 */
router.post(
  "/departments",
  [
    body("department_name").trim().notEmpty().withMessage("Department name is required.").isLength({ max: 120 }),
    body("sla_hours").optional().isInt({ min: 1, max: 720 }).withMessage("SLA hours must be between 1 and 720."),
    body("base_priority").optional().isFloat({ min: 20, max: 100 }).withMessage("Base priority must be between 20.00 and 100.00."),
    body("supervisor_id").optional({ nullable: true }).isInt().toInt()
  ],
  handleValidation,
  async (req, res, next) => {
    try {
      const {
        department_name,
        sla_hours = 72,
        base_priority = 50.00,
        supervisor_id = null
      } = req.body;

      // Check if department name already exists
      const [existing] = await pool.query(
        "SELECT department_id FROM departments WHERE department_name = ? LIMIT 1",
        [department_name]
      );
      if (existing.length) {
        return res.status(409).json({ message: "A department with this name already exists." });
      }

      // If supervisor_id is provided, verify user is a SUPERVISOR
      if (supervisor_id) {
        const [supRows] = await pool.query(
          "SELECT user_id, role_name FROM users WHERE user_id = ? AND role_name = 'SUPERVISOR' LIMIT 1",
          [supervisor_id]
        );
        if (!supRows.length) {
          return res.status(400).json({ message: "Selected user is not a valid Supervisor." });
        }
      }

      const [result] = await pool.query(
        `INSERT INTO departments (department_name, sla_hours, base_priority, supervisor_id)
         VALUES (?, ?, ?, ?)`,
        [department_name, sla_hours, base_priority, supervisor_id]
      );

      const newDeptId = result.insertId;

      // If supervisor is set, link supervisor user's department_id
      if (supervisor_id) {
        await pool.query(
          "UPDATE users SET department_id = ? WHERE user_id = ?",
          [newDeptId, supervisor_id]
        );
      }

      res.status(201).json({
        success: true,
        department_id: newDeptId,
        department_name,
        sla_hours,
        base_priority,
        supervisor_id,
        message: "Department created successfully."
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * PATCH /api/admin/departments/:id
 * Admin updates department details: assign/change supervisor, base priority, or SLA.
 */
router.patch(
  "/departments/:id",
  [
    param("id").isInt().toInt(),
    body("department_name").optional().trim().notEmpty().isLength({ max: 120 }),
    body("sla_hours").optional().isInt({ min: 1, max: 720 }),
    body("base_priority").optional().isFloat({ min: 20, max: 100 }),
    body("supervisor_id").optional({ nullable: true })
  ],
  handleValidation,
  async (req, res, next) => {
    try {
      const departmentId = req.params.id;
      const { department_name, sla_hours, base_priority, supervisor_id } = req.body;

      // Check existence
      const [existing] = await pool.query(
        "SELECT department_id, supervisor_id FROM departments WHERE department_id = ? LIMIT 1",
        [departmentId]
      );
      if (!existing.length) {
        return res.status(404).json({ message: "Department not found." });
      }

      const currentDept = existing[0];

      // Validate supervisor if provided
      let supIdToSet = currentDept.supervisor_id;
      if (supervisor_id !== undefined) {
        if (supervisor_id === null || supervisor_id === "") {
          supIdToSet = null;
        } else {
          const supId = Number(supervisor_id);
          const [supRows] = await pool.query(
            "SELECT user_id, role_name FROM users WHERE user_id = ? AND role_name = 'SUPERVISOR' LIMIT 1",
            [supId]
          );
          if (!supRows.length) {
            return res.status(400).json({ message: "Selected user is not a valid Supervisor." });
          }
          supIdToSet = supId;
        }
      }

      const updates = [];
      const params = [];

      if (department_name !== undefined) {
        updates.push("department_name = ?");
        params.push(department_name);
      }
      if (sla_hours !== undefined) {
        updates.push("sla_hours = ?");
        params.push(sla_hours);
      }
      if (base_priority !== undefined) {
        updates.push("base_priority = ?");
        params.push(base_priority);
      }
      if (supervisor_id !== undefined) {
        updates.push("supervisor_id = ?");
        params.push(supIdToSet);
      }

      if (updates.length > 0) {
        params.push(departmentId);
        await pool.query(
          `UPDATE departments SET ${updates.join(", ")} WHERE department_id = ?`,
          params
        );
      }

      // If supervisor was updated, also update that supervisor's department_id
      if (supervisor_id !== undefined && supIdToSet !== null) {
        await pool.query(
          "UPDATE users SET department_id = ? WHERE user_id = ?",
          [departmentId, supIdToSet]
        );
      }

      res.json({
        success: true,
        department_id: departmentId,
        message: "Department updated successfully."
      });
    } catch (error) {
      next(error);
    }
  }
);

/**
 * GET /api/admin/supervisors
 * Returns all supervisors with their current assigned department for dropdown selection.
 */
router.get("/supervisors", async (req, res, next) => {
  try {
    const [supervisors] = await pool.query(
      `SELECT 
        u.user_id,
        u.name,
        u.email,
        u.phone,
        u.department_id,
        d.department_name AS assigned_department_name,
        dept_managed.department_id AS managed_department_id,
        dept_managed.department_name AS managed_department_name
       FROM users u
       LEFT JOIN departments d ON u.department_id = d.department_id
       LEFT JOIN departments dept_managed ON dept_managed.supervisor_id = u.user_id
       WHERE u.role_name = 'SUPERVISOR'
       ORDER BY u.name ASC`
    );
    res.json({ supervisors });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/admin/users
 * Returns user directory with department information.
 */
router.get("/users", async (req, res, next) => {
  try {
    const [users] = await pool.query(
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
        dept_managed.department_name AS supervised_dept_name
       FROM users u
       LEFT JOIN departments d ON u.department_id = d.department_id
       LEFT JOIN departments dept_managed ON dept_managed.supervisor_id = u.user_id
       ORDER BY u.created_at DESC LIMIT 250`
    );
    res.json({ users });
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/admin/users
 * Admin provisions staff users: MUNICIPAL_OFFICER, FIELD_OFFICER, SUPERVISOR, or ADMIN.
 */
router.post(
  "/users",
  [
    body("name").trim().isLength({ min: 2, max: 120 }).withMessage("Name is required (2-120 chars)."),
    body("email").trim().isEmail().normalizeEmail().withMessage("Valid email is required."),
    body("password").isLength({ min: 8, max: 72 }).withMessage("Password must be at least 8 characters."),
    body("role_name").isIn(["MUNICIPAL_OFFICER", "FIELD_OFFICER", "SUPERVISOR", "ADMIN"]).withMessage("Invalid staff role."),
    body("phone").optional({ values: "falsy" }).isMobilePhone("any"),
    body("department_id").optional({ nullable: true }).isInt().toInt(),
    body("address").optional({ values: "falsy" }).isLength({ max: 500 })
  ],
  handleValidation,
  async (req, res, next) => {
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

      // Check for existing email
      const [existing] = await pool.query("SELECT user_id FROM users WHERE email = ? LIMIT 1", [email]);
      if (existing.length) {
        return res.status(409).json({ message: "An account with this email already exists." });
      }

      // If department_id is provided, verify it exists
      if (department_id) {
        const [deptRows] = await pool.query(
          "SELECT department_id FROM departments WHERE department_id = ? LIMIT 1",
          [department_id]
        );
        if (!deptRows.length) {
          return res.status(400).json({ message: "Specified department does not exist." });
        }
      }

      const passwordHash = await bcrypt.hash(password, 12);

      const [result] = await pool.query(
        `INSERT INTO users (role_name, department_id, name, email, phone, password_hash, address)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [role_name, department_id, name, email, phone, passwordHash, address]
      );

      const newUserId = result.insertId;

      // If role is SUPERVISOR and department_id is provided, check if department needs supervisor
      if (role_name === "SUPERVISOR" && department_id) {
        const [dept] = await pool.query(
          "SELECT supervisor_id FROM departments WHERE department_id = ? LIMIT 1",
          [department_id]
        );
        if (dept.length && !dept[0].supervisor_id) {
          await pool.query(
            "UPDATE departments SET supervisor_id = ? WHERE department_id = ?",
            [newUserId, department_id]
          );
        }
      }

      res.status(201).json({
        success: true,
        user: {
          user_id: newUserId,
          role_name,
          name,
          email,
          phone,
          department_id
        },
        message: `${role_name.replace("_", " ")} account created successfully.`
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;
