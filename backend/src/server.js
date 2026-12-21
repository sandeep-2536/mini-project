import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import dotenv from "dotenv";
import path from "path";
import { pathToFileURL } from "node:url";
import pool from "./config/db.js";
import authRoutes from "./routes/auth.routes.js";
import dashboardRoutes from "./routes/dashboard.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import rbacRoutes from "./routes/rbac.routes.js";
import complaintRoutes from "./routes/complaint.routes.js";
import mapRoutes from "./routes/map.routes.js";
import municipalRoutes from "./routes/municipal.routes.js";

dotenv.config();
const app = express();
const PORT = Number(process.env.PORT || 5000);

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error("JWT_SECRET must be configured and contain at least 32 characters.");
}

app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use(cors({
  origin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  credentials: true,
  methods: ["GET", "POST", "PATCH", "OPTIONS"],
  allowedHeaders: ["Content-Type", "X-CSRF-Token", "Authorization"]
}));
app.use(express.json({ limit: "5mb" }));
app.use(cookieParser());

// Static serving for uploaded evidence images
app.use("/uploads", express.static(path.resolve(process.cwd(), "uploads")));

app.get("/api/health", async (req, res, next) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", service: "civic-issue-api", database: "connected" });
  } catch (error) { next(error); }
});

app.use("/api/auth", authRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/rbac", rbacRoutes);
app.use("/api/complaints", complaintRoutes);
app.use("/api/map", mapRoutes);
app.use("/api/municipal", municipalRoutes);

app.use((req, res) => res.status(404).json({ message: "API endpoint not found." }));

app.use((err, req, res, next) => {
  console.error(err);
  if (err.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "A record with these details already exists." });
  res.status(500).json({ message: "An unexpected server error occurred." });
});

export default app;

const isMainModule = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMainModule) {
  app.listen(PORT, () => console.log(`Civic Issue API listening on http://localhost:${PORT}`));
}
