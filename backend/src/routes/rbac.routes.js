import { Router } from "express";
import { authenticate } from "../middleware/auth.js";

const router = Router();

const permissions = {
  CITIZEN: [
    "profile:read:self",
    "dashboard:read:self",
    "complaint:create:self",
    "complaint:read:self",
    "evidence:upload:self"
  ],
  FIELD_OFFICER: [
    "profile:read:self",
    "dashboard:read:field",
    "assignment:read:assigned",
    "complaint:execute:assigned"
  ],
  SUPERVISOR: [
    "profile:read:self",
    "dashboard:read:department",
    "complaint:read:department",
    "complaint:triage:department",
    "complaint:assign:department",
    "verification:read:department",
    "verification:decide:department"
  ],
  MUNICIPAL_OFFICER: [
    "profile:read:self",
    "dashboard:read:municipal",
    "supervisors:oversee:all",
    "complaint:read:all",
    "staff:read:supervisors_and_officers",
    "staff:create:supervisor",
    "staff:create:field_officer"
  ],
  ADMIN: [
    "profile:read:self",
    "dashboard:read:admin",
    "users:read:any",
    "users:create:staff",
    "departments:manage:any",
    "rbac:read"
  ]
};

router.get("/permissions", authenticate, (req, res) => {
  res.json({
    role: req.user.role_name,
    permissions: permissions[req.user.role_name] || [],
    note: "This is the current module's access matrix; future workflows may add permissions."
  });
});

export default router;
