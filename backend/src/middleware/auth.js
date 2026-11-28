import pool from "../config/db.js";
import { AUTH_COOKIE, verifyAccessToken } from "../utils/tokens.js";

export async function authenticate(req, res, next) {
  try {
    const token = req.cookies?.[AUTH_COOKIE] ||
      (req.headers.authorization?.startsWith("Bearer ")
        ? req.headers.authorization.slice(7)
        : null);

    if (!token) return res.status(401).json({ message: "Authentication required." });

    const payload = verifyAccessToken(token);
    const [rows] = await pool.execute(
      `SELECT 
        u.user_id, u.role_name, u.name, u.email, u.phone, u.address, u.department_id,
        d.department_name,
        dept_managed.department_id AS supervised_dept_id,
        dept_managed.department_name AS supervised_dept_name,
        dept_managed.base_priority AS supervised_dept_base_priority
       FROM users u
       LEFT JOIN departments d ON u.department_id = d.department_id
       LEFT JOIN departments dept_managed ON dept_managed.supervisor_id = u.user_id
       WHERE u.user_id = ? LIMIT 1`,
      [payload.sub]
    );

    if (!rows.length) return res.status(401).json({ message: "Account no longer exists." });
    
    const user = rows[0];
    // Attach consolidated department context
    user.active_department_id = user.supervised_dept_id || user.department_id || null;
    user.active_department_name = user.supervised_dept_name || user.department_name || null;
    user.active_department_base_priority = user.supervised_dept_base_priority || null;

    req.user = user;
    next();
  } catch {
    return res.status(401).json({ message: "Invalid or expired authentication token." });
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: "Authentication required." });
    if (!roles.includes(req.user.role_name)) {
      return res.status(403).json({ message: "You do not have permission to perform this action." });
    }
    next();
  };
}
