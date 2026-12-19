import { Router } from "express";
import pool from "../config/db.js";
import { authenticate } from "../middleware/auth.js";

const router = Router();

// Read-only geographic view. Results are restricted to the signed-in user's role.
router.get("/", authenticate, async (req, res, next) => {
  try {
    const { role_name: role, user_id: userId, active_department_id: departmentId } = req.user;

    let scopeSql = "";
    const params = [];

    if (role === "CITIZEN") {
      scopeSql = "AND c.user_id = ?";
      params.push(userId);
    } else if (role === "SUPERVISOR") {
      if (!departmentId) return res.json({ complaints: [] });
      scopeSql = "AND c.department_id = ?";
      params.push(departmentId);
    } else if (role === "FIELD_OFFICER") {
      // Field officers can see only complaints assigned to them.
      scopeSql = `AND EXISTS (
        SELECT 1 FROM assignments a
        WHERE a.complaint_id = c.complaint_id AND a.user_id = ?
      )`;
      params.push(userId);
    } else if (role === "MUNICIPAL_OFFICER" || role === "ADMIN") {
      // Municipal Officers monitor complaints across all departments,
      // including complaints not yet assigned to a field officer.
      scopeSql = "";
    } else {
      return res.status(403).json({ message: "You do not have permission to view complaint locations." });
    }

    const [rows] = await pool.execute(
      `SELECT
         c.complaint_id,
         COALESCE(c.category, 'Uncategorized') AS category,
         c.status,
         c.priority_score,
         l.address,
         l.city,
         l.latitude,
         l.longitude
       FROM complaints c
       INNER JOIN locations l ON l.location_id = c.location_id
       WHERE 1 = 1
         ${scopeSql}
         AND l.latitude IS NOT NULL
         AND l.longitude IS NOT NULL
         AND l.latitude BETWEEN -90 AND 90
         AND l.longitude BETWEEN -180 AND 180
       ORDER BY c.created_at DESC
       LIMIT 1000`,
      params
    );

    const complaints = rows.map((row) => ({
      complaint_id: Number(row.complaint_id),
      category: row.category,
      status: row.status,
      priority_score: Number(row.priority_score || 0),
      address: row.address,
      city: row.city,
      latitude: Number(row.latitude),
      longitude: Number(row.longitude)
    }));

    res.json({ complaints });
  } catch (error) {
    next(error);
  }
});

export default router;
