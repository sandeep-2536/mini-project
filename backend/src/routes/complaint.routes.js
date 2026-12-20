import { Router } from "express";
import { body, param } from "express-validator";
import multer from "multer";
import path from "path";
import fs from "fs";
import pool from "../config/db.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { requireCsrf } from "../middleware/csrf.js";
import { handleValidation } from "../middleware/validate.js";
import {
  classifyComplaint,
  calculateBasePriority,
  calculateAgedPriority,
  getPriorityTier,
  validateStateTransition
} from "../utils/algorithms.js";

const router = Router();

// Enforce CSRF protection on all state-changing complaint endpoints
router.use(requireCsrf);

export const ALLOWED_CATEGORIES = [
  "Road Damage",
  "Water Supply",
  "Sanitation",
  "Street Lighting",
  "Public Health",
  "Other Civic Issue"
];

const ALLOWED_MIME_BY_EXT = {
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".png": ["image/png"],
  ".webp": ["image/webp"],
  ".pdf": ["application/pdf"]
};

// Ensure uploads folder exists
const uploadDir = path.resolve(process.cwd(), "uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `evidence-${uniqueSuffix}${ext}`);
  }
});

const fileFilter = (req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  const allowedMimes = ALLOWED_MIME_BY_EXT[ext];
  if (!allowedMimes || !allowedMimes.includes(file.mimetype)) {
    return cb(new Error("Invalid file type. Only JPG, PNG, WEBP, and PDF files are allowed."));
  }
  cb(null, true);
};

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
  fileFilter
});

function hasValidMagicBytes(filePath, ext) {
  let fd;
  try {
    fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buf, 0, 12, 0);
    if (bytesRead < 4) return false;

    if (ext === ".jpg" || ext === ".jpeg") {
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    }
    if (ext === ".png") {
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    }
    if (ext === ".webp") {
      return bytesRead >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP";
    }
    if (ext === ".pdf") {
      return buf.toString("ascii", 0, 4) === "%PDF";
    }
    return false;
  } catch {
    return false;
  } finally {
    if (fd !== undefined) {
      try { fs.closeSync(fd); } catch {}
    }
  }
}

function parseEvidenceArray(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : (parsed ? [String(parsed)] : []);
    } catch {
      return [raw];
    }
  }
  return [];
}

function resolveSupervisorDepartment(req, res) {
  if (req.user.role_name !== "SUPERVISOR") return null;
  const supDeptId = req.user.active_department_id;
  if (!supDeptId) {
    res.status(403).json({
      message: "Access Denied: Your supervisor account does not have an assigned department."
    });
    return undefined;
  }
  return Number(supDeptId);
}

/**
 * POST /api/complaints/upload
 * Standalone evidence file upload endpoint with extension, MIME, magic-byte, and size validation.
 */
router.post(
  "/upload",
  authenticate,
  upload.single("evidence"),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({ message: "No file provided or invalid file format." });
    }
    const ext = path.extname(req.file.originalname).toLowerCase();
    if (req.file.size === 0 || !hasValidMagicBytes(req.file.path, ext)) {
      try { fs.unlinkSync(req.file.path); } catch {}
      return res.status(400).json({ message: "Uploaded file is empty, corrupted, or does not match its declared format." });
    }
    const relativePath = `uploads/${req.file.filename}`;
    return res.status(201).json({
      success: true,
      filePath: relativePath,
      fileName: req.file.originalname,
      mimeType: req.file.mimetype,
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
 * FR-02: Citizen creates complaint record with auto-classification, initial priority, and duplicate prevention.
 */
router.post(
  "/",
  authenticate,
  requireRole("CITIZEN"),
  [
    body("title").trim().isLength({ min: 3, max: 255 }).withMessage("Complaint title must be 3 to 255 characters."),
    body("category").trim().isIn(ALLOWED_CATEGORIES).withMessage("Invalid complaint category."),
    body("description").trim().isLength({ min: 10, max: 5000 }).withMessage("Description must be at least 10 characters."),
    body("location.address").trim().isLength({ min: 3, max: 500 }).withMessage("Location address is required."),
    body("location.city").trim().isLength({ min: 2, max: 100 }).withMessage("City is required."),
    body("location.zip_code").optional({ nullable: true, values: "falsy" }).trim().isLength({ max: 12 }),
    body("location.latitude").optional({ nullable: true, values: "falsy" }).isFloat({ min: -90, max: 90 }),
    body("location.longitude").optional({ nullable: true, values: "falsy" }).isFloat({ min: -180, max: 180 }),
    body("evidence").optional().isArray({ max: 5 }).withMessage("Evidence must be an array of up to 5 file paths.")
  ],
  handleValidation,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const { title, category, description, location, evidence = [] } = req.body;
      const citizenId = req.user.user_id;

      // Validate evidence paths
      const cleanEvidence = [];
      for (const item of evidence) {
        if (typeof item !== "string" || !item.startsWith("uploads/") || item.includes("..")) {
          return res.status(400).json({ message: "Invalid evidence path provided." });
        }
        cleanEvidence.push(item);
      }

      // Duplicate submission prevention (same citizen + title + description while active or within 10 mins)
      const [dupRows] = await connection.query(
        `SELECT complaint_id, status, created_at
         FROM complaints
         WHERE user_id = ?
           AND LOWER(TRIM(title)) = LOWER(TRIM(?))
           AND LOWER(TRIM(description)) = LOWER(TRIM(?))
           AND (status NOT IN ('CLOSED', 'REJECTED') OR created_at >= DATE_SUB(NOW(), INTERVAL 10 MINUTE))
         LIMIT 1`,
        [citizenId, title, description]
      );
      if (dupRows.length > 0) {
        return res.status(409).json({
          message: `A matching complaint (#${dupRows[0].complaint_id}) has already been submitted.`,
          existingComplaintId: dupRows[0].complaint_id
        });
      }

      // 1. Trigger FR-03 Rule-based classification
      const classification = classifyComplaint({ title, category, description });

      // 2. Look up department_id and its initialized base_priority
      const [deptRows] = await connection.query(
        "SELECT department_id, department_name, base_priority FROM departments WHERE department_name = ? LIMIT 1",
        [classification.departmentName]
      );
      let departmentId = deptRows.length > 0 ? deptRows[0].department_id : null;
      let resolvedDepartmentName = deptRows.length > 0 ? deptRows[0].department_name : classification.departmentName;
      let initialPriorityScore = deptRows.length > 0 && deptRows[0].base_priority != null
        ? Number(deptRows[0].base_priority)
        : calculateBasePriority(3, 3, 3);

      // Fallback if classified department doesn't exist in DB
      if (!departmentId) {
        const [fallbackDepts] = await connection.query(
          "SELECT department_id, department_name, base_priority FROM departments ORDER BY department_id ASC LIMIT 1"
        );
        if (fallbackDepts.length > 0) {
          departmentId = fallbackDepts[0].department_id;
          resolvedDepartmentName = fallbackDepts[0].department_name;
          initialPriorityScore = Number(fallbackDepts[0].base_priority ?? 50.00);
        }
      }

      const defaultSeverity = 3;
      const defaultImpact = 3;
      const defaultUrgency = 3;
      const evidenceJson = JSON.stringify(cleanEvidence);

      // 3. ACID Transaction for Location + Complaint
      await connection.beginTransaction();

      const [locResult] = await connection.query(
        `INSERT INTO locations (address, city, zip_code, latitude, longitude)
         VALUES (?, ?, ?, ?, ?)`,
        [
          location.address,
          location.city,
          location.zip_code || null,
          location.latitude !== undefined && location.latitude !== "" ? location.latitude : null,
          location.longitude !== undefined && location.longitude !== "" ? location.longitude : null
        ]
      );
      const locationId = locResult.insertId;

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

      return res.status(201).json({
        success: true,
        complaintId,
        status: "SUBMITTED",
        department: resolvedDepartmentName,
        departmentId,
        priorityScore: initialPriorityScore,
        priorityTier: getPriorityTier(initialPriorityScore),
        classificationMatches: classification.matches,
        message: "Complaint submitted successfully."
      });
    } catch (err) {
      try { await connection.rollback(); } catch {}
      next(err);
    } finally {
      connection.release();
    }
  }
);

/**
 * GET /api/complaints/my
 * Citizen views their own submitted complaints including assignment and resolution verification details.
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
        c.updated_at,
        c.supervisor_notes,
        c.supervisor_assessed_at,
        d.department_id,
        d.department_name,
        d.sla_hours,
        l.address,
        l.city,
        l.zip_code,
        l.latitude,
        l.longitude,
        TIMESTAMPDIFF(HOUR, c.created_at, NOW()) AS age_in_hours,
        a.assigned_at,
        off.name AS assigned_officer_name,
        rv.resolution_id,
        rv.resolution_details,
        rv.evidence AS resolution_evidence,
        rv.verification_status,
        rv.supervisor_remarks,
        rv.verified_at,
        rv.created_at AS resolution_submitted_at,
        verifier.name AS verified_by_name
       FROM complaints c
       LEFT JOIN departments d ON c.department_id = d.department_id
       LEFT JOIN locations l ON c.location_id = l.location_id
       LEFT JOIN assignments a ON a.complaint_id = c.complaint_id
       LEFT JOIN users off ON a.user_id = off.user_id
       LEFT JOIN resolution_verification rv ON rv.complaint_id = c.complaint_id
       LEFT JOIN users verifier ON rv.verified_by = verifier.user_id
       WHERE c.user_id = ?
       ORDER BY c.created_at DESC`,
      [req.user.user_id]
    );

    const complaints = rows.map(item => {
      const aged = calculateAgedPriority(Number(item.priority_score), Number(item.age_in_hours));
      const slaHours = Number(item.sla_hours || 72);
      const isOverdue = !["CLOSED", "REJECTED"].includes(item.status) && Number(item.age_in_hours) > slaHours;
      return {
        ...item,
        evidence: parseEvidenceArray(item.evidence),
        resolution_evidence: parseEvidenceArray(item.resolution_evidence),
        base_priority_score: aged.baseScore,
        aged_priority_score: aged.agedScore,
        priority_tier: getPriorityTier(Number(item.priority_score)),
        is_overdue: isOverdue
      };
    });

    res.json({ complaints });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/complaints
 * Supervisor, Municipal Officer & Admin endpoint to list/filter complaints with dynamic aging.
 * Security: Supervisors must have an assigned department and can only view that department.
 */
router.get(
  "/",
  authenticate,
  requireRole("SUPERVISOR", "ADMIN", "MUNICIPAL_OFFICER"),
  async (req, res, next) => {
    try {
      const { status, category, priority_tier, overdue, department_id, search, sort = "aged" } = req.query;

      const supDeptId = resolveSupervisorDepartment(req, res);
      if (supDeptId === undefined) return;

      if (req.user.role_name === "SUPERVISOR" && department_id && Number(department_id) !== supDeptId) {
        return res.status(403).json({
          message: "Access Denied: You cannot view complaints from another department."
        });
      }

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
          c.assessed_by,
          c.assigned_supervisor_id,
          c.status,
          c.created_at,
          c.updated_at,
          u.name AS citizen_name,
          u.email AS citizen_email,
          u.phone AS citizen_phone,
          d.department_id,
          d.department_name,
          d.sla_hours,
          d.base_priority AS department_base_priority,
          l.address,
          l.city,
          l.zip_code,
          l.latitude,
          l.longitude,
          TIMESTAMPDIFF(HOUR, c.created_at, NOW()) AS age_in_hours,
          a.assignment_id,
          a.assigned_at,
          a.assignment_notes,
          off.user_id AS assigned_officer_id,
          off.name AS assigned_officer_name,
          off.email AS assigned_officer_email,
          assessor.name AS assessed_by_name,
          assigned_sup.name AS assigned_supervisor_name,
          assigned_sup.email AS assigned_supervisor_email,
          rv.resolution_id,
          rv.resolution_details,
          rv.evidence AS resolution_evidence,
          rv.verification_status,
          rv.supervisor_remarks,
          rv.verified_at,
          rv.created_at AS resolution_submitted_at
        FROM complaints c
        JOIN users u ON c.user_id = u.user_id
        LEFT JOIN departments d ON c.department_id = d.department_id
        LEFT JOIN locations l ON c.location_id = l.location_id
        LEFT JOIN assignments a ON a.complaint_id = c.complaint_id
        LEFT JOIN users off ON a.user_id = off.user_id
        LEFT JOIN users assessor ON c.assessed_by = assessor.user_id
        LEFT JOIN users assigned_sup ON c.assigned_supervisor_id = assigned_sup.user_id
        LEFT JOIN resolution_verification rv ON rv.complaint_id = c.complaint_id
        WHERE 1=1
      `;
      const params = [];

      if (req.user.role_name === "SUPERVISOR") {
        queryStr += " AND c.department_id = ?";
        params.push(supDeptId);
      } else if (department_id) {
        queryStr += " AND c.department_id = ?";
        params.push(department_id);
      }

      if (status) {
        queryStr += " AND c.status = ?";
        params.push(status);
      }
      if (category) {
        queryStr += " AND c.category = ?";
        params.push(category);
      }
      if (search) {
        queryStr += " AND (c.title LIKE ? OR c.description LIKE ? OR c.category LIKE ? OR l.address LIKE ? OR l.city LIKE ?)";
        const searchPattern = `%${search}%`;
        params.push(searchPattern, searchPattern, searchPattern, searchPattern, searchPattern);
      }

      queryStr += " ORDER BY c.priority_score DESC, c.created_at ASC";

      const [rows] = await pool.query(queryStr, params);

      let complaints = rows.map(item => {
        const aged = calculateAgedPriority(Number(item.priority_score), Number(item.age_in_hours));
        const slaHours = Number(item.sla_hours || 72);
        const isOverdue = !["CLOSED", "REJECTED"].includes(item.status) && Number(item.age_in_hours) > slaHours;
        const tier = getPriorityTier(aged.baseScore);

        return {
          ...item,
          evidence: parseEvidenceArray(item.evidence),
          resolution_evidence: parseEvidenceArray(item.resolution_evidence),
          base_priority_score: aged.baseScore,
          aged_priority_score: aged.agedScore,
          effective_priority: sort === "aged" ? aged.agedScore : aged.baseScore,
          priority_tier: tier,
          is_overdue: isOverdue,
          is_assessed: item.supervisor_assessed_at !== null
        };
      });

      if (priority_tier) {
        complaints = complaints.filter(c => c.priority_tier === priority_tier);
      }
      if (overdue === "true") {
        complaints = complaints.filter(c => c.is_overdue);
      }

      if (sort === "aged") {
        complaints.sort((a, b) => {
          if (b.aged_priority_score !== a.aged_priority_score) {
            return b.aged_priority_score - a.aged_priority_score;
          }
          return new Date(a.created_at) - new Date(b.created_at);
        });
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
 * GET /api/complaints/municipal/supervisors
 * Municipal Officer: list department supervisors with current active workload.
 */
router.get(
  "/municipal/supervisors",
  authenticate,
  requireRole("MUNICIPAL_OFFICER", "ADMIN"),
  async (req, res, next) => {
    try {
      const [supervisors] = await pool.query(
        `SELECT d.department_id, d.department_name, d.supervisor_id AS user_id,
                u.name, u.email, u.phone,
                (SELECT COUNT(*) FROM complaints c
                 WHERE c.assigned_supervisor_id = u.user_id
                   AND c.status NOT IN ('CLOSED', 'REJECTED')) AS active_workload
         FROM departments d
         JOIN users u ON u.user_id = d.supervisor_id AND u.role_name = 'SUPERVISOR'
         ORDER BY d.department_name ASC`
      );
      res.json({ supervisors });
    } catch (err) { next(err); }
  }
);

/**
 * POST /api/complaints/:complaintId/municipal-assign
 * Municipal Officer allocates a complaint to its department's configured supervisor.
 */
router.post(
  "/:complaintId/municipal-assign",
  authenticate,
  requireRole("MUNICIPAL_OFFICER", "ADMIN"),
  [
    param("complaintId").isInt({ min: 1 }),
    body("supervisor_id").isInt({ min: 1 }).withMessage("A valid supervisor is required."),
    body("remarks").optional({ values: "falsy" }).trim().isLength({ max: 1000 })
  ],
  handleValidation,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const complaintId = Number(req.params.complaintId);
      const supervisorId = Number(req.body.supervisor_id);
      const remarks = req.body.remarks?.trim() || null;

      const [[complaint]] = await connection.query(
        `SELECT c.complaint_id, c.department_id, c.status, c.assigned_supervisor_id,
                d.supervisor_id AS department_supervisor_id
         FROM complaints c
         LEFT JOIN departments d ON d.department_id = c.department_id
         WHERE c.complaint_id = ? FOR UPDATE`,
        [complaintId]
      );
      if (!complaint) {
        await connection.rollback();
        return res.status(404).json({ message: "Complaint not found." });
      }
      if (!complaint.department_id) {
        await connection.rollback();
        return res.status(409).json({ message: "This complaint has no mapped department and requires administrative review." });
      }
      if (["CLOSED", "REJECTED"].includes(complaint.status)) {
        await connection.rollback();
        return res.status(409).json({ message: "Closed or rejected complaints cannot be allocated." });
      }
      if (Number(complaint.department_supervisor_id) !== supervisorId) {
        await connection.rollback();
        return res.status(400).json({ message: "The selected supervisor is not assigned to this complaint's department." });
      }

      const [[supervisor]] = await connection.query(
        "SELECT user_id FROM users WHERE user_id = ? AND role_name = 'SUPERVISOR' LIMIT 1",
        [supervisorId]
      );
      if (!supervisor) {
        await connection.rollback();
        return res.status(400).json({ message: "Selected account is not an active supervisor." });
      }

      await connection.query(
        "UPDATE complaints SET assigned_supervisor_id = ? WHERE complaint_id = ?",
        [supervisorId, complaintId]
      );
      await connection.query(
        `INSERT INTO complaint_supervisor_assignments
          (complaint_id, supervisor_id, assigned_by, remarks) VALUES (?, ?, ?, ?)`,
        [complaintId, supervisorId, req.user.user_id, remarks]
      );
      await connection.commit();
      return res.json({
        success: true,
        message: "Complaint allocated to the department supervisor.",
        complaint_id: complaintId,
        supervisor_id: supervisorId
      });
    } catch (err) {
      await connection.rollback();
      next(err);
    } finally { connection.release(); }
  }
);

/**
 * GET /api/complaints/officers/available
 * Returns eligible Field Officers in the Supervisor's department (or requested dept for Admin) with active workload.
 */
router.get(
  "/officers/available",
  authenticate,
  requireRole("SUPERVISOR", "ADMIN"),
  async (req, res, next) => {
    try {
      const supDeptId = resolveSupervisorDepartment(req, res);
      if (supDeptId === undefined) return;

      const { department_id } = req.query;
      if (req.user.role_name === "SUPERVISOR" && department_id && Number(department_id) !== supDeptId) {
        return res.status(403).json({
          message: "Access Denied: You can only view eligible field officers in your assigned department."
        });
      }

      const targetDeptId = req.user.role_name === "SUPERVISOR"
        ? supDeptId
        : (department_id ? Number(department_id) : null);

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
        WHERE u.role_name = 'FIELD_OFFICER'
      `;
      const params = [];

      if (targetDeptId) {
        queryStr += " AND u.department_id = ?";
        params.push(targetDeptId);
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
 * GET /api/complaints/assigned/my
 * Field Officer views tasks assigned to them.
 */
router.get(
  "/assigned/my",
  authenticate,
  requireRole("FIELD_OFFICER"),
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
          a.assignment_notes,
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

      const complaints = rows.map(item => ({
        ...item,
        evidence: parseEvidenceArray(item.evidence),
        resolution_evidence: parseEvidenceArray(item.resolution_evidence),
        priority_tier: getPriorityTier(item.priority_score)
      }));

      res.json({ complaints });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/complaints/verifications/pending
 * Supervisor views pending resolutions awaiting verification in their department.
 */
router.get(
  "/verifications/pending",
  authenticate,
  requireRole("SUPERVISOR", "ADMIN"),
  async (req, res, next) => {
    try {
      const supDeptId = resolveSupervisorDepartment(req, res);
      if (supDeptId === undefined) return;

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
          d.sla_hours,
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
        WHERE rv.verification_status = 'PENDING' AND c.status = 'RESOLVED'
      `;
      const params = [];

      if (req.user.role_name === "SUPERVISOR") {
        queryStr += " AND c.department_id = ?";
        params.push(supDeptId);
      }

      queryStr += " ORDER BY c.priority_score DESC, rv.created_at ASC";

      const [rows] = await pool.query(queryStr, params);

      const verifications = rows.map(item => ({
        ...item,
        resolution_evidence: parseEvidenceArray(item.resolution_evidence)
      }));

      res.json({ verifications });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * GET /api/complaints/:id
 * Single complaint detail retrieval with strict Citizen ownership and Supervisor department scoping.
 */
router.get(
  "/:id",
  authenticate,
  requireRole("CITIZEN", "SUPERVISOR", "ADMIN"),
  param("id").isInt().toInt(),
  handleValidation,
  async (req, res, next) => {
    try {
      const complaintId = req.params.id;
      const supDeptId = resolveSupervisorDepartment(req, res);
      if (supDeptId === undefined) return;

      const [rows] = await pool.query(
        `SELECT 
          c.*,
          u.name AS citizen_name,
          u.email AS citizen_email,
          u.phone AS citizen_phone,
          d.department_name,
          d.sla_hours,
          l.address,
          l.city,
          l.zip_code,
          l.latitude,
          l.longitude,
          TIMESTAMPDIFF(HOUR, c.created_at, NOW()) AS age_in_hours,
          a.assigned_at,
          a.assignment_notes,
          off.user_id AS assigned_officer_id,
          off.name AS assigned_officer_name,
          off.email AS assigned_officer_email,
          rv.resolution_id,
          rv.resolution_details,
          rv.evidence AS resolution_evidence,
          rv.verification_status,
          rv.supervisor_remarks,
          rv.verified_at,
          rv.created_at AS resolution_submitted_at,
          verifier.name AS verified_by_name
         FROM complaints c
         JOIN users u ON c.user_id = u.user_id
         LEFT JOIN departments d ON c.department_id = d.department_id
         LEFT JOIN locations l ON c.location_id = l.location_id
         LEFT JOIN assignments a ON a.complaint_id = c.complaint_id
         LEFT JOIN users off ON a.user_id = off.user_id
         LEFT JOIN resolution_verification rv ON rv.complaint_id = c.complaint_id
         LEFT JOIN users verifier ON rv.verified_by = verifier.user_id
         WHERE c.complaint_id = ?
         LIMIT 1`,
        [complaintId]
      );

      if (!rows.length) {
        return res.status(404).json({ message: "Complaint not found." });
      }

      const item = rows[0];
      if (req.user.role_name === "CITIZEN" && Number(item.user_id) !== Number(req.user.user_id)) {
        return res.status(403).json({ message: "Access Denied: You can only view your own complaints." });
      }
      if (req.user.role_name === "SUPERVISOR" && Number(item.department_id) !== supDeptId) {
        return res.status(403).json({ message: "Access Denied: Complaint belongs to another department." });
      }

      const aged = calculateAgedPriority(Number(item.priority_score), Number(item.age_in_hours));
      const slaHours = Number(item.sla_hours || 72);

      // Strip citizen PII/internal emails when citizen views own record if unnecessary, keep safe fields
      const complaint = {
        ...item,
        evidence: parseEvidenceArray(item.evidence),
        resolution_evidence: parseEvidenceArray(item.resolution_evidence),
        base_priority_score: aged.baseScore,
        aged_priority_score: aged.agedScore,
        priority_tier: getPriorityTier(aged.baseScore),
        is_overdue: !["CLOSED", "REJECTED"].includes(item.status) && Number(item.age_in_hours) > slaHours
      };

      res.json({ complaint });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * PATCH /api/complaints/:id/priority
 * Supervisor assessment endpoint: Severity (1-5), Impact (1-5), Urgency (1-5), notes, optional UNDER_REVIEW / REJECTED status.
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
    body("status").optional().isIn(["UNDER_REVIEW", "REJECTED"])
  ],
  handleValidation,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const supDeptId = resolveSupervisorDepartment(req, res);
      if (supDeptId === undefined) return;

      const complaintId = req.params.id;
      const { severity, impact, urgency, notes = "", status } = req.body;
      const baseScore = calculateBasePriority(severity, impact, urgency);

      await connection.beginTransaction();

      const [existing] = await connection.query(
        "SELECT complaint_id, department_id, status, created_at FROM complaints WHERE complaint_id = ? FOR UPDATE",
        [complaintId]
      );
      if (!existing.length) {
        await connection.rollback();
        return res.status(404).json({ message: "Complaint not found." });
      }

      const current = existing[0];
      if (req.user.role_name === "SUPERVISOR" && Number(current.department_id) !== supDeptId) {
        await connection.rollback();
        return res.status(403).json({
          message: "Access Denied: You are only authorized to assess grievances for your assigned civic department."
        });
      }

      if (["RESOLVED", "CLOSED", "REJECTED"].includes(current.status)) {
        await connection.rollback();
        return res.status(409).json({
          message: `Cannot modify priority of a complaint in status '${current.status}'.`
        });
      }

      let nextStatus = current.status;
      if (status === "REJECTED") {
        if (!notes || notes.trim().length < 5) {
          await connection.rollback();
          return res.status(400).json({ message: "Rejection reason (notes, at least 5 characters) is required." });
        }
        const check = validateStateTransition(current.status, "REJECT", req.user.role_name);
        if (!check.valid) {
          await connection.rollback();
          return res.status(409).json({ message: check.error });
        }
        nextStatus = check.nextState;
      } else if (current.status === "SUBMITTED") {
        const check = validateStateTransition(current.status, "TRIAGE", req.user.role_name);
        if (!check.valid) {
          await connection.rollback();
          return res.status(409).json({ message: check.error });
        }
        nextStatus = check.nextState;
      }

      await connection.query(
        `UPDATE complaints 
         SET severity = ?,
             impact = ?,
             urgency = ?,
             priority_score = ?,
             supervisor_notes = ?,
             supervisor_assessed_at = NOW(),
             assessed_by = ?,
             status = ?
         WHERE complaint_id = ?`,
        [severity, impact, urgency, baseScore, notes, req.user.user_id, nextStatus, complaintId]
      );

      await connection.commit();

      const aged = calculateAgedPriority(baseScore, current.created_at);

      return res.json({
        success: true,
        complaintId,
        priorityScore: baseScore,
        agedPriorityScore: aged.agedScore,
        severity,
        impact,
        urgency,
        status: nextStatus,
        priorityTier: getPriorityTier(baseScore),
        message: nextStatus === "REJECTED"
          ? "Complaint rejected with remarks."
          : "Complaint priority assessed and recorded successfully."
      });
    } catch (err) {
      try { await connection.rollback(); } catch {}
      next(err);
    } finally {
      connection.release();
    }
  }
);

/**
 * PATCH /api/complaints/:id/status
 * Supervisor moves SUBMITTED -> UNDER_REVIEW or rejects SUBMITTED/UNDER_REVIEW -> REJECTED with mandatory remarks.
 * Admin may also adjust department_id.
 */
router.patch(
  "/:id/status",
  authenticate,
  requireRole("SUPERVISOR", "ADMIN"),
  [
    param("id").isInt().toInt(),
    body("status").isIn(["SUBMITTED", "UNDER_REVIEW", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "CLOSED", "REJECTED"]),
    body("notes").optional().trim().isLength({ max: 1000 }),
    body("department_id").optional({ nullable: true }).isInt().toInt()
  ],
  handleValidation,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const supDeptId = resolveSupervisorDepartment(req, res);
      if (supDeptId === undefined) return;

      const complaintId = req.params.id;
      const { status, notes = "", department_id } = req.body;

      if (req.user.role_name === "SUPERVISOR" && department_id !== undefined && department_id !== null && Number(department_id) !== supDeptId) {
        return res.status(403).json({
          message: "Access Denied: Supervisors cannot transfer complaints to another department."
        });
      }

      await connection.beginTransaction();

      const [existing] = await connection.query(
        "SELECT complaint_id, department_id, status FROM complaints WHERE complaint_id = ? FOR UPDATE",
        [complaintId]
      );
      if (!existing.length) {
        await connection.rollback();
        return res.status(404).json({ message: "Complaint not found." });
      }

      const current = existing[0];
      if (req.user.role_name === "SUPERVISOR" && Number(current.department_id) !== supDeptId) {
        await connection.rollback();
        return res.status(403).json({
          message: "Access Denied: You can only update complaints belonging to your assigned department."
        });
      }

      // Enforce state transition rules on Supervisor actions
      if (req.user.role_name === "SUPERVISOR") {
        if (status === "UNDER_REVIEW") {
          const check = validateStateTransition(current.status, "TRIAGE", req.user.role_name);
          if (!check.valid) {
            await connection.rollback();
            return res.status(409).json({ message: check.error });
          }
        } else if (status === "REJECTED") {
          if (!notes || notes.trim().length < 5) {
            await connection.rollback();
            return res.status(400).json({ message: "Rejection reason (notes, at least 5 characters) is required." });
          }
          const check = validateStateTransition(current.status, "REJECT", req.user.role_name);
          if (!check.valid) {
            await connection.rollback();
            return res.status(409).json({ message: check.error });
          }
        } else {
          await connection.rollback();
          return res.status(409).json({
            message: `Invalid direct transition to '${status}'. Use the dedicated assign or verify workflow endpoints.`
          });
        }
      }

      let updateQuery = "UPDATE complaints SET status = ?, assessed_by = ?, supervisor_assessed_at = NOW()";
      const params = [status, req.user.user_id];

      if (notes) {
        updateQuery += ", supervisor_notes = ?";
        params.push(notes);
      }
      if (req.user.role_name === "ADMIN" && department_id) {
        updateQuery += ", department_id = ?";
        params.push(department_id);
      }

      updateQuery += " WHERE complaint_id = ?";
      params.push(complaintId);

      await connection.query(updateQuery, params);
      await connection.commit();

      res.json({
        success: true,
        complaintId,
        status,
        message: `Complaint status updated to ${status}.`
      });
    } catch (err) {
      try { await connection.rollback(); } catch {}
      next(err);
    } finally {
      connection.release();
    }
  }
);

/**
 * POST /api/complaints/:id/assign
 * Supervisor assigns or reassigns complaint to an eligible Field Officer in the same department.
 * Uses FOR UPDATE row locking to prevent duplicate/concurrent conflicting assignments.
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
      const supDeptId = resolveSupervisorDepartment(req, res);
      if (supDeptId === undefined) return;

      const complaintId = req.params.id;
      const { officer_id, notes = "" } = req.body;

      await connection.beginTransaction();

      // 1. Lock complaint row and verify department scope
      const [compRows] = await connection.query(
        "SELECT complaint_id, department_id, status FROM complaints WHERE complaint_id = ? FOR UPDATE",
        [complaintId]
      );
      if (!compRows.length) {
        await connection.rollback();
        return res.status(404).json({ message: "Complaint not found." });
      }

      const complaint = compRows[0];
      if (req.user.role_name === "SUPERVISOR" && Number(complaint.department_id) !== supDeptId) {
        await connection.rollback();
        return res.status(403).json({
          message: "Access Denied: You can only assign grievances for your assigned department."
        });
      }

      // 2. Validate DFA transition (SUBMITTED / UNDER_REVIEW -> ASSIGN_OFFICER, ASSIGNED -> REASSIGN)
      const [existingAss] = await connection.query(
        "SELECT assignment_id, user_id FROM assignments WHERE complaint_id = ? FOR UPDATE",
        [complaintId]
      );
      const isReassignment = existingAss.length > 0;
      const action = isReassignment ? "REASSIGN" : "ASSIGN_OFFICER";
      const transition = validateStateTransition(complaint.status, action, req.user.role_name);
      if (!transition.valid) {
        await connection.rollback();
        return res.status(409).json({
          message: transition.error || `Cannot assign complaint in status '${complaint.status}'.`
        });
      }

      // 3. Verify officer exists, is an eligible FIELD_OFFICER, and belongs to the complaint's department
      const [offRows] = await connection.query(
        "SELECT user_id, name, email, role_name, department_id FROM users WHERE user_id = ? AND role_name = 'FIELD_OFFICER' LIMIT 1",
        [officer_id]
      );
      if (!offRows.length) {
        await connection.rollback();
        return res.status(400).json({ message: "Selected user is not an eligible Field Officer." });
      }
      const officer = offRows[0];
      if (!officer.department_id || Number(officer.department_id) !== Number(complaint.department_id)) {
        await connection.rollback();
        return res.status(403).json({
          message: "Access Denied: Selected Field Officer does not belong to this complaint's department."
        });
      }

      // 4. Prevent redundant assignment and require a reason when transferring an existing task.
      if (isReassignment && Number(existingAss[0].user_id) === Number(officer_id)) {
        await connection.rollback();
        return res.status(409).json({
          message: `Complaint #${complaintId} is already assigned to ${officer.name}.`
        });
      }

      if (isReassignment && !String(notes || "").trim()) {
        await connection.rollback();
        return res.status(400).json({ message: "Please provide a reason for reassigning this complaint." });
      }

      if (isReassignment) {
        await connection.query(
          "UPDATE assignments SET user_id = ?, assigned_by = ?, assignment_notes = ?, assigned_at = NOW() WHERE complaint_id = ?",
          [officer_id, req.user.user_id, notes || null, complaintId]
        );
      } else {
        await connection.query(
          "INSERT INTO assignments (complaint_id, user_id, assigned_by, assignment_notes, assigned_at) VALUES (?, ?, ?, ?, NOW())",
          [complaintId, officer_id, req.user.user_id, notes || null]
        );
      }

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
      try { await connection.rollback(); } catch {}
      next(err);
    } finally {
      connection.release();
    }
  }
);

/**
 * PATCH /api/complaints/:id/start
 * Field Officer starts work on an assigned complaint (ASSIGNED -> IN_PROGRESS).
 */
router.patch(
  "/:id/start",
  authenticate,
  requireRole("FIELD_OFFICER"),
  param("id").isInt().toInt(),
  handleValidation,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const complaintId = req.params.id;
      await connection.beginTransaction();

      const [compRows] = await connection.query(
        "SELECT complaint_id, status FROM complaints WHERE complaint_id = ? FOR UPDATE",
        [complaintId]
      );
      if (!compRows.length) {
        await connection.rollback();
        return res.status(404).json({ message: "Complaint not found." });
      }

      const [assRows] = await connection.query(
        "SELECT assignment_id FROM assignments WHERE complaint_id = ? AND user_id = ? LIMIT 1",
        [complaintId, req.user.user_id]
      );
      if (!assRows.length) {
        await connection.rollback();
        return res.status(403).json({ message: "You are not assigned to this complaint." });
      }

      const check = validateStateTransition(compRows[0].status, "START_WORK", req.user.role_name);
      if (!check.valid) {
        await connection.rollback();
        return res.status(409).json({ message: check.error });
      }

      await connection.query(
        "UPDATE complaints SET status = 'IN_PROGRESS' WHERE complaint_id = ?",
        [complaintId]
      );
      await connection.commit();

      res.json({
        success: true,
        complaintId,
        status: "IN_PROGRESS",
        message: "Work marked as in progress."
      });
    } catch (err) {
      try { await connection.rollback(); } catch {}
      next(err);
    } finally {
      connection.release();
    }
  }
);

/**
 * POST /api/complaints/:id/resolve
 * Field Officer submits resolution details and proof evidence (IN_PROGRESS -> RESOLVED).
 */
router.post(
  "/:id/resolve",
  authenticate,
  requireRole("FIELD_OFFICER"),
  [
    param("id").isInt().toInt(),
    body("resolution_details").trim().isLength({ min: 10 }).withMessage("Resolution details must be at least 10 characters describing the work completed."),
    body("evidence").isArray({ min: 1 }).withMessage("At least one resolution proof file is required.")
  ],
  handleValidation,
  async (req, res, next) => {
    const connection = await pool.getConnection();
    try {
      const complaintId = req.params.id;
      const { resolution_details, evidence = [] } = req.body;

      await connection.beginTransaction();

      const [compRows] = await connection.query(
        "SELECT complaint_id, status FROM complaints WHERE complaint_id = ? FOR UPDATE",
        [complaintId]
      );
      if (!compRows.length) {
        await connection.rollback();
        return res.status(404).json({ message: "Complaint not found." });
      }

      const [assRows] = await connection.query(
        "SELECT assignment_id FROM assignments WHERE complaint_id = ? AND user_id = ? LIMIT 1",
        [complaintId, req.user.user_id]
      );
      if (!assRows.length) {
        await connection.rollback();
        return res.status(403).json({ message: "You are not authorized to submit resolution for this grievance." });
      }

      const check = validateStateTransition(compRows[0].status, "SUBMIT_RESOLUTION", req.user.role_name);
      if (!check.valid) {
        await connection.rollback();
        return res.status(409).json({ message: check.error });
      }

      // Resolution proof must reference files uploaded through this API.
      const safeEvidence = evidence.every((item) => {
        if (typeof item !== "string" || !/^uploads\/evidence-[A-Za-z0-9-]+\.(jpg|jpeg|png|webp|pdf)$/i.test(item)) return false;
        const absolutePath = path.resolve(process.cwd(), item);
        return absolutePath.startsWith(`${uploadDir}${path.sep}`) && fs.existsSync(absolutePath);
      });
      if (!safeEvidence) {
        await connection.rollback();
        return res.status(400).json({ message: "Resolution proof must contain valid files uploaded through the evidence upload endpoint." });
      }

      const evidenceJson = JSON.stringify(evidence);

      const [existingRv] = await connection.query(
        "SELECT resolution_id FROM resolution_verification WHERE complaint_id = ? FOR UPDATE",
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
      try { await connection.rollback(); } catch {}
      next(err);
    } finally {
      connection.release();
    }
  }
);

/**
 * PATCH /api/complaints/:id/verify
 * Supervisor approves or rejects pending resolution confirmation.
 * Reject requires mandatory remarks and rolls back complaint status to IN_PROGRESS.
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
      const supDeptId = resolveSupervisorDepartment(req, res);
      if (supDeptId === undefined) return;

      const complaintId = req.params.id;
      const { action, supervisor_remarks = "" } = req.body;

      if (action === "REJECT" && (!supervisor_remarks || supervisor_remarks.trim().length < 5)) {
        return res.status(400).json({
          message: "Mandatory rejection remarks (at least 5 characters) are required when rejecting a resolution."
        });
      }

      await connection.beginTransaction();

      // 1. Lock complaint row and verify department authority
      const [compRows] = await connection.query(
        "SELECT complaint_id, department_id, status FROM complaints WHERE complaint_id = ? FOR UPDATE",
        [complaintId]
      );
      if (!compRows.length) {
        await connection.rollback();
        return res.status(404).json({ message: "Complaint not found." });
      }

      const complaint = compRows[0];
      if (req.user.role_name === "SUPERVISOR" && Number(complaint.department_id) !== supDeptId) {
        await connection.rollback();
        return res.status(403).json({
          message: "Access Denied: You are only authorized to verify resolutions for your assigned department."
        });
      }

      // 2. Validate state before querying/verifying resolution_verification
      if (complaint.status !== "RESOLVED") {
        await connection.rollback();
        return res.status(409).json({
          message: `Resolution cannot be verified because current complaint status is '${complaint.status}'.`
        });
      }

      // 3. Lock resolution_verification record and prevent repeated/conflicting verification
      const [rvRows] = await connection.query(
        "SELECT resolution_id, verification_status FROM resolution_verification WHERE complaint_id = ? FOR UPDATE",
        [complaintId]
      );
      if (!rvRows.length) {
        await connection.rollback();
        return res.status(404).json({ message: "No submitted resolution found for this complaint." });
      }
      if (rvRows[0].verification_status !== "PENDING") {
        await connection.rollback();
        return res.status(409).json({
          message: `Resolution has already been finalized with verification status '${rvRows[0].verification_status}'.`
        });
      }

      const transitionAction = action === "APPROVE" ? "APPROVE_RESOLUTION" : "REJECT_RESOLUTION";
      const transition = validateStateTransition(complaint.status, transitionAction, req.user.role_name);
      if (!transition.valid) {
        await connection.rollback();
        return res.status(409).json({ message: transition.error });
      }

      const verificationStatus = action === "APPROVE" ? "VERIFIED" : "REJECTED";
      const nextComplaintStatus = transition.nextState; // CLOSED or IN_PROGRESS

      await connection.query(
        `UPDATE resolution_verification 
         SET verification_status = ?,
             verified_by = ?,
             verified_at = NOW(),
             supervisor_remarks = ?
         WHERE complaint_id = ?`,
        [verificationStatus, req.user.user_id, supervisor_remarks, complaintId]
      );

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
      try { await connection.rollback(); } catch {}
      next(err);
    } finally {
      connection.release();
    }
  }
);

export default router;
