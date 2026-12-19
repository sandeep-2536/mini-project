import { Router } from "express";
import bcrypt from "bcryptjs";
import { body } from "express-validator";
import rateLimit from "express-rate-limit";
import pool from "../config/db.js";
import { authenticate } from "../middleware/auth.js";
import { requireCsrf } from "../middleware/csrf.js";
import { handleValidation } from "../middleware/validate.js";
import { AUTH_COOKIE, CSRF_COOKIE, cookieOptions, createCsrfToken, signAccessToken } from "../utils/tokens.js";

const router = Router();
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });

const safeUser = (user) => ({
  user_id: user.user_id,
  role_name: user.role_name,
  name: user.name,
  email: user.email,
  phone: user.phone,
  address: user.address,
  department_id: user.active_department_id || user.department_id || null,
  department_name: user.active_department_name || user.department_name || null,
  department_base_priority: user.active_department_base_priority || null
});

function issueCookies(res, user) {
  const token = signAccessToken(user);
  const csrf = createCsrfToken();
  const secure = process.env.COOKIE_SECURE === "true";
  res.cookie(AUTH_COOKIE, token, { ...cookieOptions(), maxAge: 15 * 60 * 1000 });
  res.cookie(CSRF_COOKIE, csrf, {
    httpOnly: false, secure, sameSite: "lax", path: "/", maxAge: 15 * 60 * 1000
  });
}

router.post("/register", authLimiter, [
  body("name").trim().isLength({ min: 2, max: 120 }),
  body("email").trim().isEmail().normalizeEmail(),
  body("phone").optional({ values: "falsy" }).isMobilePhone("any"),
  body("address").optional({ values: "falsy" }).isLength({ max: 500 }),
  body("password").isLength({ min: 10, max: 72 })
    .matches(/[a-z]/).matches(/[A-Z]/).matches(/[0-9]/)
], handleValidation, async (req, res, next) => {
  try {
    const { name, email, phone = null, address = null, password } = req.body;
    const [existing] = await pool.execute("SELECT user_id FROM users WHERE email = ?", [email]);
    if (existing.length) return res.status(409).json({ message: "An account with this email already exists." });

    const passwordHash = await bcrypt.hash(password, 12);
    const [result] = await pool.execute(
      `INSERT INTO users (role_name, name, email, phone, password_hash, address)
       VALUES ('CITIZEN', ?, ?, ?, ?, ?)`,
      [name, email, phone, passwordHash, address]
    );
    const user = { user_id: result.insertId, role_name: "CITIZEN", name, email, phone, address };
    issueCookies(res, user);
    return res.status(201).json({ message: "Citizen account created.", user: safeUser(user) });
  } catch (error) { next(error); }
});

router.post("/login", authLimiter, [
  body("email").trim().isEmail().normalizeEmail(),
  body("password").isString().isLength({ min: 1, max: 72 })
], handleValidation, async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const [rows] = await pool.execute(
      `SELECT 
        u.user_id, u.role_name, u.name, u.email, u.phone, u.address, u.password_hash, u.department_id,
        d.department_name,
        dept_managed.department_id AS supervised_dept_id,
        dept_managed.department_name AS supervised_dept_name,
        dept_managed.base_priority AS supervised_dept_base_priority
       FROM users u
       LEFT JOIN departments d ON u.department_id = d.department_id
       LEFT JOIN departments dept_managed ON dept_managed.supervisor_id = u.user_id
       WHERE u.email = ? LIMIT 1`, [email]
    );
    const user = rows[0];
    const valid = user ? await bcrypt.compare(password, user.password_hash) : false;
    if (!valid) return res.status(401).json({ message: "Invalid email or password." });
    user.active_department_id = user.supervised_dept_id || user.department_id || null;
    user.active_department_name = user.supervised_dept_name || user.department_name || null;
    user.active_department_base_priority = user.supervised_dept_base_priority || null;
    issueCookies(res, user);
    return res.json({ message: "Login successful.", user: safeUser(user) });
  } catch (error) { next(error); }
});

router.post("/logout", authenticate, requireCsrf, (req, res) => {
  const options = cookieOptions();
  res.clearCookie(AUTH_COOKIE, options);
  res.clearCookie(CSRF_COOKIE, { ...options, httpOnly: false });
  return res.json({ message: "Logged out successfully." });
});

router.get("/me", authenticate, (req, res) => res.json({ user: safeUser(req.user) }));

export default router;
