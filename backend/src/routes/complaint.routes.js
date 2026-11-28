import { Router } from "express";
import { body, param, query } from "express-validator";
import multer from "multer";
import path from "path";
import fs from "fs";
import pool from "../config/db.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { requireCsrf } from "../middleware/csrf.js";
import { handleValidation } from "../middleware/validate.js";
import { classifyComplaint, calculateBasePriority, calculateAgedPriority, getPriorityTier } from "../utils/algorithms.js";

const router = Router();

// Ensure uploads folder exists
const uploadDir = path.resolve(process.cwd(), "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Multer storage for evidence uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `evidence-${uniqueSuffix}${ext}`);
  }
});

const fileFilter = (req, file, cb) => {
  const allowedExts = [".jpg", ".jpeg", ".png", ".webp", ".pdf"];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowedExts.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error("Invalid file type. Only JPG, PNG, WEBP, and PDF files are allowed."));
  }
};

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter
});

/**
 * POST /api/complaints/upload
 * Standalone evidence file upload endpoint with type and size validation.
 */
router.post(
  "/upload",
  authenticate,
  upload.single("evidence"),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ message: "No file provided or invalid file format." });
    }
    const relativePath = `uploads/${req.file.filename}`;
    return res.status(201).json({
      success: true,
      filePath: relativePath,
      fileName: req.file.originalname,
      size: req.file.size
    });
  },
  (err, req, res, next) => {
    if (err) {
      return res.status(400).json({ message: err.message });
    }
    next();
  }
);

/**
 * GET /api/complaints/departments
 * Returns list of civic departments.
 */
router.get("/departments", authenticate, async (req, res, next) => {
  try {
    const [departments] = await pool.query(
      `SELECT 
        d.department_id, 
        d.department_name, 
        d.sla_hours, 
        d.base_priority, 
        d.supervisor_id,
        u.name AS supervisor_name,
        u.email AS supervisor_email
       FROM departments d
       LEFT JOIN users u ON d.supervisor_id = u.user_id
       ORDER BY d.department_name ASC`
    );
    res.json({ departments });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/complaints
 * FR-02: Complaint submission (E4)
 * Citizen creates complaint record.
 * 
 * Strict RBAC: Frontend identity is completely ignored.
 * User ID is extracted from req.user.user_id.
 * Department is auto-classified on backend via E2 rule-based classifier.
 * Initial baseline priority is calculated on backend.
 */
router.post(
  "/",
  authenticate,
  requireRole("CITIZEN"),
  [
    body("title").trim().notEmpty().withMessage("Complaint title is required.").isLength({ max: 255 }),
    body("category").trim().notEmpty().withMessage("Category is required.").isLength({ max: 100 }),
    body("description").trim().notEmpty().withMessage("Description is required.").isLength({ min: 10 }),
    body("location.address").trim().notEmpty().withMessage("Location address is required."),
    body("location.city").trim().notEmpty().withMessage("City is required."),
    body("location.latitude").optional({ nullable: true }).isFloat({ min: -90, max: 90 }),
    body("location.longitude").optional({ nullable: true }).isFloat({ min: -180, max: 180 }),
    body("evidence").optional().isArray().withMessage("Evidence must be an array of file paths.")
  ],
  handleValidation,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const { title, category, description, location, evidence = [] } = req.body;
      const citizenId = req.user.user_id;

      // 1. Trigger FR-03 (E2) Rule-based classification
      const classification = classifyComplaint({ title, category, description });

      // Look up department_id and its initialized base_priority
      const [deptRows] = await connection.query(
        "SELECT department_id, department_name, base_priority FROM departments WHERE department_name = ? LIMIT 1",
        [classification.departmentName]
      );
      let departmentId = deptRows.length > 0 ? deptRows[0].department_id : null;
      let initialPriorityScore = deptRows.length > 0 && deptRows[0].base_priority != null
        ? Number(deptRows[0].base_priority)
        : 50.00;

      // Fallback: If not found, assign first available department
      if (!departmentId) {
        const [fallbackDepts] = await connection.query("SELECT department_id, base_priority FROM departments LIMIT 1");
        if (fallbackDepts.length > 0) {
          departmentId = fallbackDepts[0].department_id;
          initialPriorityScore = Number(fallbackDepts[0].base_priority || 50.00);
        }
      }

      // Default middle assessment parameters
      const defaultSeverity = 3;
      const defaultImpact = 3;
      const defaultUrgency = 3;

      // Validate evidence array
      const evidenceJson = JSON.stringify(evidence);

      // 3. E3 Database Operations: ACID Transaction for Location + Complaint
      await connection.beginTransaction();

      // Insert or reuse location
      const [locResult] = await connection.query(
        `INSERT INTO locations (address, city, zip_code, latitude, longitude)
         VALUES (?, ?, ?, ?, ?)`,
        [
          location.address,
          location.city,
          location.zip_code || null,
          location.latitude || null,
          location.longitude || null
        ]
      );
      const locationId = locResult.insertId;

      // Insert complaint record
      const [complaintResult] = await connection.query(
        `INSERT INTO complaints (
          user_id,
          department_id,
          location_id,
          title,
          category,
          description,
          evidence,
          priority_score,
          severity,
          impact,
          urgency,
          status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED')`,
        [
          citizenId,
          departmentId,
          locationId,
          title,
          category,
          description,
          evidenceJson,
          initialPriorityScore,
          defaultSeverity,
          defaultImpact,
          defaultUrgency
        ]
      );

      const complaintId = complaintResult.insertId;
      await connection.commit();

      // 4. Return planned API contract
      return res.status(201).json({
        success: true,
        complaintId,
        status: "Submitted",
        department: classification.departmentName,
        classificationMatches: classification.matches,
        message: "Complaint submitted successfully"
      });
    } catch (err) {
      await connection.rollback();
      next(err);
    } finally {
      connection.release();
    }
  }
);

/**
 * GET /api/complaints/my
 * Citizen views their own submitted complaints.
 */
router.get("/my", authenticate, requireRole("CITIZEN"), async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT 
        c.complaint_id,
        c.title,
        c.category,
        c.description,
        c.evidence,
        c.priority_score,
        c.severity,
        c.impact,
        c.urgency,
        c.status,
        c.created_at,
        c.supervisor_notes,
        c.supervisor_assessed_at,
        d.department_name,
        d.sla_hours,
        l.address,
        l.city,
        l.latitude,
        l.longitude,
        TIMESTAMPDIFF(HOUR, c.created_at, NOW()) AS age_in_hours
       FROM complaints c
       LEFT JOIN departments d ON c.department_id = d.department_id
       LEFT JOIN locations l ON c.location_id = l.location_id
       WHERE c.user_id = ?
       ORDER BY c.created_at DESC`,
      [req.user.user_id]
    );

    const complaints = rows.map(item => {
      let evidenceList = [];
      try {
        evidenceList = typeof item.evidence === "string" ? JSON.parse(item.evidence) : (item.evidence || []);
      } catch {
        evidenceList = [];
      }
      return {
        ...item,
        evidence: evidenceList,
        priority_tier: getPriorityTier(item.priority_score)
      };
    });

    res.json({ complaints });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/complaints
 * Supervisor & Staff endpoint to view and filter complaints with dynamic aging.
 * Scoping rule: Supervisors are scoped to their assigned department.
 */
router.get(
  "/",
  authenticate,
  requireRole("SUPERVISOR", "ADMIN", "FIELD_OFFICER", "MUNICIPAL_OFFICER"),
  async (req, res, next) => {
    try {
      const { status, department_id, search, sort = "priority" } = req.query;

      let queryStr = `
        SELECT 
          c.complaint_id,
          c.user_id,
          c.title,
          c.category,
          c.description,
          c.evidence,
          c.priority_score,
          c.severity,
          c.impact,
          c.urgency,
          c.supervisor_notes,
          c.supervisor_assessed_at,
          c.status,
          c.created_at,
          u.name AS citizen_name,
          u.email AS citizen_email,
          u.phone AS citizen_phone,
          d.department_id,
          d.department_name,
          d.sla_hours,
          d.base_priority AS department_base_priority,
          l.address,
          l.city,
          l.latitude,
          l.longitude,
          TIMESTAMPDIFF(HOUR, c.created_at, NOW()) AS age_in_hours,
          a.assignment_id,
          a.assigned_at,
          off.user_id AS assigned_officer_id,
          off.name AS assigned_officer_name,
          off.email AS assigned_officer_email,
          rv.resolution_id,
          rv.resolution_details,
          rv.evidence AS resolution_evidence,
          rv.verification_status,
          rv.supervisor_remarks
        FROM complaints c
        JOIN users u ON c.user_id = u.user_id
        LEFT JOIN departments d ON c.department_id = d.department_id
        LEFT JOIN locations l ON c.location_id = l.location_id
        LEFT JOIN assignments a ON a.complaint_id = c.complaint_id
        LEFT JOIN users off ON a.user_id = off.user_id
        LEFT JOIN resolution_verification rv ON rv.complaint_id = c.complaint_id
        WHERE 1=1
      `;
      const params = [];

      // Enforce department scoping for SUPERVISOR
      if (req.user.role_name === "SUPERVISOR") {
        const supDeptId = req.user.active_department_id || req.user.department_id;
        if (supDeptId) {
          queryStr += " AND c.department_id = ?";
          params.push(supDeptId);
        }
      } else if (req.user.role_name === "MUNICIPAL_OFFICER" && (req.user.active_department_id || req.user.department_id)) {
        queryStr += " AND c.department_id = ?";
        params.push(req.user.active_department_id || req.user.department_id);
      } else if (department_id) {
        queryStr += " AND c.department_id = ?";
        params.push(department_id);
      }

      if (status) {
        queryStr += " AND c.status = ?";
        params.push(status);
      }
      if (search) {
        queryStr += " AND (c.title LIKE ? OR c.description LIKE ? OR c.category LIKE ? OR l.address LIKE ? OR l.city LIKE ?)";
        const searchPattern = `%${search}%`;
        params.push(searchPattern, searchPattern, searchPattern, searchPattern, searchPattern);
      }

      queryStr += " ORDER BY c.priority_score DESC, c.created_at ASC";

      const [rows] = await pool.query(queryStr, params);

      const complaints = rows.map(item => {
        let evidenceList = [];
        try {
          evidenceList = typeof item.evidence === "string" ? JSON.parse(item.evidence) : (item.evidence || []);
        } catch {
          evidenceList = [];
        }

        const aged = calculateAgedPriority(Number(item.priority_score), Number(item.age_in_hours));

        return {
          ...item,
          evidence: evidenceList,
          base_priority_score: aged.baseScore,
          aged_priority_score: aged.agedScore,
          effective_priority: sort === "aged" ? aged.agedScore : aged.baseScore,
          priority_tier: getPriorityTier(aged.baseScore),
          is_assessed: item.supervisor_assessed_at !== null
        };
      });

      if (sort === "aged") {
        complaints.sort((a, b) => b.aged_priority_score - a.aged_priority_score);
      } else if (sort === "date") {
        complaints.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
      }

      res.json({ complaints });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PATCH /api/complaints/:id/priority
 * Supervisor assessment endpoint:
 * Input: Severity (1-5), Impact (1-5), Urgency (1-5), supervisor_notes, optional status update
 * Calculates B = 20*(0.40S + 0.30I + 0.30U)
 */
router.patch(
  "/:id/priority",
  authenticate,
  requireRole("SUPERVISOR", "ADMIN"),
  [
    param("id").isInt().toInt(),
    body("severity").isInt({ min: 1, max: 5 }).withMessage("Severity must be an integer between 1 and 5."),
    body("impact").isInt({ min: 1, max: 5 }).withMessage("Impact must be an integer between 1 and 5."),
    body("urgency").isInt({ min: 1, max: 5 }).withMessage("Urgency must be an integer between 1 and 5."),
    body("notes").optional().trim().isLength({ max: 1000 }),
    body("status").optional().isIn(["SUBMITTED", "UNDER_REVIEW", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "REJECTED"])
  ],
  handleValidation,
  async (req, res, next) => {
    try {
      const complaintId = req.params.id;
      const { severity, impact, urgency, notes = "", status } = req.body;

      // Calculate priority using the verified formula
      const baseScore = calculateBasePriority(severity, impact, urgency);

      // Check existence and department authority
      const [existing] = await pool.query(
        "SELECT complaint_id, department_id, status FROM complaints WHERE complaint_id = ? LIMIT 1",
        [complaintId]
      );
      if (!existing.length) {
        return res.status(404).json({ message: "Complaint not found." });
      }

      // Department scope authorization for SUPERVISOR
      if (req.user.role_name === "SUPERVISOR") {
        const supDeptId = req.user.active_department_id || req.user.department_id;
        if (supDeptId && Number(existing[0].department_id) !== Number(supDeptId)) {
          return res.status(403).json({
            message: "Access Denied: You are only authorized to assess grievances for your assigned civic department."
          });
        }
      }

      // Determine updated status (if still SUBMITTED, transition to UNDER_REVIEW)
      let nextStatus = status || existing[0].status;
      if (nextStatus === "SUBMITTED") {
        nextStatus = "UNDER_REVIEW";
      }

      await pool.query(
        `UPDATE complaints 
         SET severity = ?,
             impact = ?,
             urgency = ?,
             priority_score = ?,
             supervisor_notes = ?,
             supervisor_assessed_at = NOW(),
             status = ?
         WHERE complaint_id = ?`,
        [severity, impact, urgency, baseScore, notes, nextStatus, complaintId]
      );

      return res.json({
        success: true,
        complaintId,
        priorityScore: baseScore,
        severity,
        impact,
        urgency,
        status: nextStatus,
        priorityTier: getPriorityTier(baseScore),
        message: "Complaint priority assessed and recorded successfully."
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PATCH /api/complaints/:id/status
 * Supervisor updates status and optional department assignment.
 */
router.patch(
  "/:id/status",
  authenticate,
  requireRole("SUPERVISOR", "ADMIN"),
  [
    param("id").isInt().toInt(),
    body("status").isIn(["SUBMITTED", "UNDER_REVIEW", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "CLOSED", "REJECTED"]),
    body("department_id").optional({ nullable: true }).isInt()
  ],
  handleValidation,
  async (req, res, next) => {
    try {
      const complaintId = req.params.id;
      const { status, department_id } = req.body;

      let updateQuery = "UPDATE complaints SET status = ?";
      const params = [status];

      if (department_id) {
        updateQuery += ", department_id = ?";
        params.push(department_id);
      }

      updateQuery += " WHERE complaint_id = ?";
      params.push(complaintId);

      const [result] = await pool.query(updateQuery, params);
      if (result.affectedRows === 0) {
        return res.status(404).json({ message: "Complaint not found." });
      }

      res.json({
        success: true,
        complaintId,
        status,
        message: `Complaint status updated to ${status}.`
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/complaints/officers
 * Returns available field officers / municipal officers with active workload count.
 */
router.get(
  "/officers/available",
  authenticate,
  requireRole("SUPERVISOR", "ADMIN"),
  async (req, res, next) => {
    try {
      const { department_id } = req.query;
      let queryStr = `
        SELECT 
          u.user_id,
          u.name,
          u.email,
          u.phone,
          u.role_name,
          u.department_id,
          d.department_name,
          (
            SELECT COUNT(*) 
            FROM assignments a 
            JOIN complaints c ON a.complaint_id = c.complaint_id 
            WHERE a.user_id = u.user_id AND c.status IN ('ASSIGNED', 'IN_PROGRESS')
          ) AS active_workload
        FROM users u
        LEFT JOIN departments d ON u.department_id = d.department_id
        WHERE u.role_name IN ('FIELD_OFFICER', 'MUNICIPAL_OFFICER')
      `;
      const params = [];

      if (department_id) {
        queryStr += " AND (u.department_id = ? OR u.department_id IS NULL)";
        params.push(department_id);
      }

      queryStr += " ORDER BY active_workload ASC, u.name ASC";

      const [officers] = await pool.query(queryStr, params);
      res.json({ officers });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/complaints/:id/assign
 * Supervisor assigns complaint to a designated Field Officer / Municipal Officer.
 */
router.post(
  "/:id/assign",
  authenticate,
  requireRole("SUPERVISOR", "ADMIN"),
  [
    param("id").isInt().toInt(),
    body("officer_id").isInt().toInt().withMessage("Valid officer ID is required."),
    body("notes").optional().trim().isLength({ max: 500 })
  ],
  handleValidation,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const complaintId = req.params.id;
      const { officer_id, notes } = req.body;

      // 1. Verify complaint existence and department scope
      const [compRows] = await connection.query(
        "SELECT complaint_id, department_id, status FROM complaints WHERE complaint_id = ? LIMIT 1",
        [complaintId]
      );
      if (!compRows.length) {
        return res.status(404).json({ message: "Complaint not found." });
      }

      const complaint = compRows[0];
      if (req.user.role_name === "SUPERVISOR") {
        const supDeptId = req.user.active_department_id || req.user.department_id;
        if (supDeptId && Number(complaint.department_id) !== Number(supDeptId)) {
          return res.status(403).json({
            message: "Access Denied: You can only assign grievances for your assigned department."
          });
        }
      }

      // 2. Verify officer exists and has valid role
      const [offRows] = await connection.query(
        "SELECT user_id, name, email, role_name FROM users WHERE user_id = ? AND role_name IN ('FIELD_OFFICER', 'MUNICIPAL_OFFICER') LIMIT 1",
        [officer_id]
      );
      if (!offRows.length) {
        return res.status(400).json({ message: "Selected user is not an active Field Officer or Municipal Officer." });
      }
      const officer = offRows[0];

      // 3. ACID Transaction: record assignment and update complaint status
      await connection.beginTransaction();

      // Check if assignment record already exists
      const [existingAss] = await connection.query(
        "SELECT assignment_id FROM assignments WHERE complaint_id = ? LIMIT 1",
        [complaintId]
      );

      if (existingAss.length > 0) {
        await connection.query(
          "UPDATE assignments SET user_id = ?, assigned_at = NOW() WHERE complaint_id = ?",
          [officer_id, complaintId]
        );
      } else {
        await connection.query(
          "INSERT INTO assignments (complaint_id, user_id, assigned_at) VALUES (?, ?, NOW())",
          [complaintId, officer_id]
        );
      }

      // Update complaint status to ASSIGNED and append supervisor notes if given
      let updateSql = "UPDATE complaints SET status = 'ASSIGNED'";
      const updateParams = [];
      if (notes) {
        updateSql += ", supervisor_notes = ?";
        updateParams.push(notes);
      }
      updateSql += " WHERE complaint_id = ?";
      updateParams.push(complaintId);

      await connection.query(updateSql, updateParams);
      await connection.commit();

      res.json({
        success: true,
        complaintId,
        assignedOfficerId: officer.user_id,
        assignedOfficerName: officer.name,
        status: "ASSIGNED",
        message: `Complaint #${complaintId} successfully assigned to ${officer.name}.`
      });
    } catch (err) {
      await connection.rollback();
      next(err);
    } finally {
      connection.release();
    }
  }
);

/**
 * GET /api/complaints/assigned
 * Field Officer views tasks assigned to them.
 */
router.get(
  "/assigned/my",
  authenticate,
  requireRole("FIELD_OFFICER", "MUNICIPAL_OFFICER"),
  async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        `SELECT 
          c.complaint_id,
          c.title,
          c.category,
          c.description,
          c.evidence,
          c.priority_score,
          c.severity,
          c.impact,
          c.urgency,
          c.supervisor_notes,
          c.status,
          c.created_at,
          a.assigned_at,
          d.department_name,
          d.sla_hours,
          l.address,
          l.city,
          l.latitude,
          l.longitude,
          u.name AS citizen_name,
          u.phone AS citizen_phone,
          rv.resolution_id,
          rv.resolution_details,
          rv.evidence AS resolution_evidence,
          rv.verification_status,
          rv.supervisor_remarks,
          rv.verified_at,
          TIMESTAMPDIFF(HOUR, a.assigned_at, NOW()) AS hours_since_assigned
        FROM assignments a
        JOIN complaints c ON a.complaint_id = c.complaint_id
        JOIN users u ON c.user_id = u.user_id
        LEFT JOIN departments d ON c.department_id = d.department_id
        LEFT JOIN locations l ON c.location_id = l.location_id
        LEFT JOIN resolution_verification rv ON rv.complaint_id = c.complaint_id
        WHERE a.user_id = ?
        ORDER BY 
          CASE c.status
            WHEN 'IN_PROGRESS' THEN 1
            WHEN 'ASSIGNED' THEN 2
            WHEN 'RESOLVED' THEN 3
            ELSE 4
          END ASC,
          c.priority_score DESC,
          a.assigned_at ASC`,
        [req.user.user_id]
      );

      const complaints = rows.map(item => {
        let evidenceList = [];
        let resEvidenceList = [];
        try {
          evidenceList = typeof item.evidence === "string" ? JSON.parse(item.evidence) : (item.evidence || []);
        } catch { evidenceList = []; }
        try {
          resEvidenceList = typeof item.resolution_evidence === "string" ? JSON.parse(item.resolution_evidence) : (item.resolution_evidence || []);
        } catch { resEvidenceList = []; }

        return {
          ...item,
          evidence: evidenceList,
          resolution_evidence: resEvidenceList,
          priority_tier: getPriorityTier(item.priority_score)
        };
      });

      res.json({ complaints });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PATCH /api/complaints/:id/start
 * Field Officer starts work on an assigned complaint.
 */
router.patch(
  "/:id/start",
  authenticate,
  requireRole("FIELD_OFFICER", "MUNICIPAL_OFFICER"),
  param("id").isInt().toInt(),
  handleValidation,
  async (req, res, next) => {
    try {
      const complaintId = req.params.id;

      // Verify assignment
      const [assRows] = await pool.query(
        "SELECT assignment_id FROM assignments WHERE complaint_id = ? AND user_id = ? LIMIT 1",
        [complaintId, req.user.user_id]
      );
      if (!assRows.length) {
        return res.status(403).json({ message: "You are not assigned to this complaint." });
      }

      await pool.query(
        "UPDATE complaints SET status = 'IN_PROGRESS' WHERE complaint_id = ?",
        [complaintId]
      );

      res.json({
        success: true,
        complaintId,
        status: "IN_PROGRESS",
        message: "Work marked as in progress."
      });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * POST /api/complaints/:id/resolve
 * Field Officer submits resolution details and proof evidence.
 * Transitions complaint to RESOLVED (awaiting supervisor verification).
 */
router.post(
  "/:id/resolve",
  authenticate,
  requireRole("FIELD_OFFICER", "MUNICIPAL_OFFICER"),
  [
    param("id").isInt().toInt(),
    body("resolution_details").trim().isLength({ min: 10 }).withMessage("Resolution details must be at least 10 characters describing the work completed."),
    body("evidence").optional().isArray().withMessage("Evidence must be an array of file paths.")
  ],
  handleValidation,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const complaintId = req.params.id;
      const { resolution_details, evidence = [] } = req.body;

      // Verify that complaint is assigned to this officer
      const [assRows] = await connection.query(
        "SELECT assignment_id FROM assignments WHERE complaint_id = ? AND user_id = ? LIMIT 1",
        [complaintId, req.user.user_id]
      );
      if (!assRows.length) {
        return res.status(403).json({ message: "You are not authorized to submit resolution for this grievance." });
      }

      const evidenceJson = JSON.stringify(evidence);

      await connection.beginTransaction();

      // Check if resolution record already exists (e.g. from previous rework rejection)
      const [existingRv] = await connection.query(
        "SELECT resolution_id FROM resolution_verification WHERE complaint_id = ? LIMIT 1",
        [complaintId]
      );

      if (existingRv.length > 0) {
        await connection.query(
          `UPDATE resolution_verification 
           SET resolution_details = ?,
               evidence = ?,
               verification_status = 'PENDING',
               verified_by = NULL,
               verified_at = NULL,
               supervisor_remarks = NULL,
               created_at = NOW()
           WHERE complaint_id = ?`,
          [resolution_details, evidenceJson, complaintId]
        );
      } else {
        await connection.query(
          `INSERT INTO resolution_verification 
           (complaint_id, resolution_details, evidence, verification_status)
           VALUES (?, ?, ?, 'PENDING')`,
          [complaintId, resolution_details, evidenceJson]
        );
      }

      // Transition complaint status to RESOLVED
      await connection.query(
        "UPDATE complaints SET status = 'RESOLVED' WHERE complaint_id = ?",
        [complaintId]
      );

      await connection.commit();

      res.status(201).json({
        success: true,
        complaintId,
        status: "RESOLVED",
        message: "Resolution confirmation submitted. Waiting for supervisor approval."
      });
    } catch (err) {
      await connection.rollback();
      next(err);
    } finally {
      connection.release();
    }
  }
);

/**
 * GET /api/complaints/verifications/pending
 * Supervisor views pending resolutions awaiting their verification.
 */
router.get(
  "/verifications/pending",
  authenticate,
  requireRole("SUPERVISOR", "ADMIN"),
  async (req, res, next) => {
    try {
      let queryStr = `
        SELECT 
          c.complaint_id,
          c.title,
          c.category,
          c.description,
          c.priority_score,
          c.status,
          c.created_at,
          d.department_id,
          d.department_name,
          l.address,
          l.city,
          u.name AS citizen_name,
          u.phone AS citizen_phone,
          off.user_id AS officer_id,
          off.name AS officer_name,
          off.email AS officer_email,
          rv.resolution_id,
          rv.resolution_details,
          rv.evidence AS resolution_evidence,
          rv.verification_status,
          rv.created_at AS resolution_submitted_at
        FROM complaints c
        JOIN resolution_verification rv ON rv.complaint_id = c.complaint_id
        LEFT JOIN assignments a ON a.complaint_id = c.complaint_id
        LEFT JOIN users off ON a.user_id = off.user_id
        JOIN users u ON c.user_id = u.user_id
        LEFT JOIN departments d ON c.department_id = d.department_id
        LEFT JOIN locations l ON c.location_id = l.location_id
        WHERE rv.verification_status = 'PENDING'
      `;
      const params = [];

      if (req.user.role_name === "SUPERVISOR") {
        const supDeptId = req.user.active_department_id || req.user.department_id;
        if (supDeptId) {
          queryStr += " AND c.department_id = ?";
          params.push(supDeptId);
        }
      }

      queryStr += " ORDER BY c.priority_score DESC, rv.created_at ASC";

      const [rows] = await pool.query(queryStr, params);

      const verifications = rows.map(item => {
        let resEvidence = [];
        try {
          resEvidence = typeof item.resolution_evidence === "string" ? JSON.parse(item.resolution_evidence) : (item.resolution_evidence || []);
        } catch { resEvidence = []; }
        return {
          ...item,
          resolution_evidence: resEvidence
        };
      });

      res.json({ verifications });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PATCH /api/complaints/:id/verify
 * Supervisor approves or rejects the resolution confirmation.
 */
router.patch(
  "/:id/verify",
  authenticate,
  requireRole("SUPERVISOR", "ADMIN"),
  [
    param("id").isInt().toInt(),
    body("action").isIn(["APPROVE", "REJECT"]).withMessage("Action must be APPROVE or REJECT."),
    body("supervisor_remarks").optional().trim().isLength({ max: 1000 })
  ],
  handleValidation,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const complaintId = req.params.id;
      const { action, supervisor_remarks = "" } = req.body;

      // 1. Verify complaint and supervisor department authority
      const [compRows] = await connection.query(
        "SELECT complaint_id, department_id, status FROM complaints WHERE complaint_id = ? LIMIT 1",
        [complaintId]
      );
      if (!compRows.length) {
        return res.status(404).json({ message: "Complaint not found." });
      }

      const complaint = compRows[0];
      if (req.user.role_name === "SUPERVISOR") {
        const supDeptId = req.user.active_department_id || req.user.department_id;
        if (supDeptId && Number(complaint.department_id) !== Number(supDeptId)) {
          return res.status(403).json({
            message: "Access Denied: You are only authorized to verify resolutions for your assigned department."
          });
        }
      }

      await connection.beginTransaction();

      const verificationStatus = action === "APPROVE" ? "VERIFIED" : "REJECTED";
      const nextComplaintStatus = action === "APPROVE" ? "CLOSED" : "IN_PROGRESS"; // Rollback for rework

      // Update resolution_verification
      await connection.query(
        `UPDATE resolution_verification 
         SET verification_status = ?,
             verified_by = ?,
             verified_at = NOW(),
             supervisor_remarks = ?
         WHERE complaint_id = ?`,
        [verificationStatus, req.user.user_id, supervisor_remarks, complaintId]
      );

      // Update complaint status
      await connection.query(
        "UPDATE complaints SET status = ? WHERE complaint_id = ?",
        [nextComplaintStatus, complaintId]
      );

      await connection.commit();

      res.json({
        success: true,
        complaintId,
        action,
        status: nextComplaintStatus,
        verificationStatus,
        supervisorRemarks: supervisor_remarks,
        message: action === "APPROVE"
          ? "Resolution approved! Complaint is now closed."
          : "Resolution rejected. Complaint has been rolled back to In Progress for rework."
      });
    } catch (err) {
      await connection.rollback();
      next(err);
    } finally {
      connection.release();
    }
  }
);

export default router;
