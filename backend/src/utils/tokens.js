import jwt from "jsonwebtoken";
import crypto from "node:crypto";

export const AUTH_COOKIE = "nv_access";
export const CSRF_COOKIE = "nv_csrf";

export function signAccessToken(user) {
  return jwt.sign(
    { sub: String(user.user_id), role: user.role_name, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "15m", issuer: "civic-issue-api", audience: "civic-issue-web" }
  );
}

export function verifyAccessToken(token) {
  return jwt.verify(token, process.env.JWT_SECRET, {
    issuer: ["civic-issue-api", "nagrikvoice-api"],
    audience: ["civic-issue-web", "nagrikvoice-web"]
  });
}

export function createCsrfToken() {
  return crypto.randomBytes(32).toString("hex");
}

export function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === "true",
    sameSite: "lax",
    path: "/"
  };
}
