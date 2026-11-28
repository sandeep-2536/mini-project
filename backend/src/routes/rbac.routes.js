import { Router } from "express";
import { authenticate } from "../middleware/auth.js";

const router = Router();

const permissions = {
  CITIZEN: ["profile:read:self", "dashboard:read:self", "complaint:read:self"],
  FIELD_OFFICER: ["profile:read:self", "dashboard:read:field", "assignment:read:assigned"],
  SUPERVISOR: ["profile:read:self", "dashboard:read:supervisor", "verification:read:queue"],
  ADMIN: ["profile:read:self", "dashboard:read:admin", "users:read:any", "rbac:read"]
};

router.get("/permissions", authenticate, (req, res) => {
  res.json({
    role: req.user.role_name,
    permissions: permissions[req.user.role_name] || [],
    note: "This is the current module's access matrix; future workflows may add permissions."
  });
});

export default router;
