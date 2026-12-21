/**
 * End-to-End HTTP Integration & Security Test Suite for CITIZEN & SUPERVISOR Workflows
 *
 * Exercises the real Express application, routes, express-validator rules, JWT/HttpOnly cookies,
 * CSRF double-submit protection, RBAC, department scoping, state machine, classification,
 * priority/aging formulas, and upload validation against a deterministic in-memory MySQL pool mock
 * (with transaction snapshots, rollback, and serialized row locks).
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { PassThrough } from "node:stream";
import bcrypt from "bcryptjs";

process.env.JWT_SECRET = "test_only_jwt_secret_minimum_32_characters_long_001";
process.env.NODE_ENV = "test";
process.env.COOKIE_SECURE = "false";

const { default: pool } = await import("../src/config/db.js");

// ============================================================================
// In-Memory Relational Store & Transaction/Row-Lock Mock for mysql2/promise
// ============================================================================
const passwordHash = await bcrypt.hash("Civic@12345", 10);

function createInitialStore() {
  return {
    seq: { users: 10, departments: 5, locations: 1, complaints: 1, assignments: 1, resolution_verification: 1 },
    departments: [
      { department_id: 1, department_name: "Roads & Infrastructure", supervisor_id: 2, sla_hours: 48, base_priority: 60.0 },
      { department_id: 2, department_name: "Water Supply", supervisor_id: 3, sla_hours: 24, base_priority: 70.0 },
      { department_id: 3, department_name: "Sanitation", supervisor_id: null, sla_hours: 24, base_priority: 55.0 },
      { department_id: 4, department_name: "Street Lighting", supervisor_id: null, sla_hours: 48, base_priority: 45.0 },
      { department_id: 5, department_name: "Public Health", supervisor_id: null, sla_hours: 12, base_priority: 65.0 }
    ],
    users: [
      { user_id: 1, role_name: "ADMIN", department_id: null, name: "System Admin", email: "admin@civicissue.local", phone: "9000000001", password_hash: passwordHash, address: "HQ" },
      { user_id: 2, role_name: "SUPERVISOR", department_id: 1, name: "Roads Supervisor", email: "sup.roads@civicissue.local", phone: "9000000002", password_hash: passwordHash, address: "Hubballi" },
      { user_id: 3, role_name: "SUPERVISOR", department_id: 2, name: "Water Supervisor", email: "sup.water@civicissue.local", phone: "9000000003", password_hash: passwordHash, address: "Hubballi" },
      { user_id: 4, role_name: "SUPERVISOR", department_id: null, name: "Unassigned Supervisor", email: "sup.none@civicissue.local", phone: "9000000004", password_hash: passwordHash, address: "Hubballi" },
      { user_id: 5, role_name: "FIELD_OFFICER", department_id: 1, name: "Roads Officer A", email: "off.roads1@civicissue.local", phone: "9000000005", password_hash: passwordHash, address: "Hubballi" },
      { user_id: 6, role_name: "FIELD_OFFICER", department_id: 1, name: "Roads Officer B", email: "off.roads2@civicissue.local", phone: "9000000006", password_hash: passwordHash, address: "Hubballi" },
      { user_id: 7, role_name: "FIELD_OFFICER", department_id: 2, name: "Water Officer", email: "off.water@civicissue.local", phone: "9000000007", password_hash: passwordHash, address: "Dharwad" },
      { user_id: 8, role_name: "MUNICIPAL_OFFICER", department_id: null, name: "Municipal Chief", email: "muni.chief@civicissue.local", phone: "9000000008", password_hash: passwordHash, address: "HQ" }
    ],
    locations: [],
    complaints: [],
    assignments: [],
    resolution_verification: []
  };
}

let db = createInitialStore();
let txMutex = Promise.resolve();

function cloneDb(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function hoursBetween(isoDate) {
  const created = new Date(isoDate).getTime();
  return Math.max(0, Math.floor((Date.now() - created) / (1000 * 60 * 60)));
}

function executeSql(sqlText, params = []) {
  const sql = sqlText.replace(/\s+/g, " ").trim();

  // Health
  if (sql === "SELECT 1") return [[{ 1: 1 }], []];

  // Auth: authenticate & login
  if (sql.includes("FROM users u") && sql.includes("WHERE u.user_id = ?")) {
    const user = db.users.find((u) => u.user_id === Number(params[0]));
    if (!user) return [[], []];
    const d = db.departments.find((dept) => dept.department_id === user.department_id);
    const managed = db.departments.find((dept) => dept.supervisor_id === user.user_id);
    return [[{
      ...user,
      department_name: d?.department_name || null,
      supervised_dept_id: managed?.department_id || null,
      supervised_dept_name: managed?.department_name || null,
      supervised_dept_base_priority: managed?.base_priority ?? null
    }], []];
  }

  if (sql.includes("FROM users u") && sql.includes("WHERE u.email = ?")) {
    const user = db.users.find((u) => u.email === params[0]);
    if (!user) return [[], []];
    const d = db.departments.find((dept) => dept.department_id === user.department_id);
    const managed = db.departments.find((dept) => dept.supervisor_id === user.user_id);
    return [[{
      ...user,
      department_name: d?.department_name || null,
      supervised_dept_id: managed?.department_id || null,
      supervised_dept_name: managed?.department_name || null,
      supervised_dept_base_priority: managed?.base_priority ?? null
    }], []];
  }

  if (sql.startsWith("SELECT user_id FROM users WHERE email = ?")) {
    const found = db.users.filter((u) => u.email === params[0]).map((u) => ({ user_id: u.user_id }));
    return [found, []];
  }

  if (sql.startsWith("INSERT INTO users (role_name, name, email, phone, password_hash, address) VALUES ('CITIZEN'")) {
    const user_id = db.seq.users++;
    db.users.push({
      user_id,
      role_name: "CITIZEN",
      department_id: null,
      name: params[0],
      email: params[1],
      phone: params[2],
      password_hash: params[3],
      address: params[4]
    });
    return [{ insertId: user_id }, []];
  }

  // Dashboard: Citizen
  if (sql.includes("AS total_complaints") && sql.includes("AS pending_complaints") && sql.includes("FROM complaints WHERE user_id = ?")) {
    const mine = db.complaints.filter((c) => c.user_id === Number(params[0]));
    return [[{
      total_complaints: mine.length,
      pending_complaints: mine.filter((c) => ["SUBMITTED", "UNDER_REVIEW", "ASSIGNED"].includes(c.status)).length,
      in_progress_complaints: mine.filter((c) => c.status === "IN_PROGRESS").length,
      resolved_complaints: mine.filter((c) => c.status === "RESOLVED").length,
      closed_complaints: mine.filter((c) => c.status === "CLOSED").length,
      rejected_complaints: mine.filter((c) => c.status === "REJECTED").length
    }], []];
  }

  // Dashboard: Supervisor dept info
  if (sql.startsWith("SELECT department_id, department_name, sla_hours, base_priority FROM departments WHERE department_id = ?")) {
    const dept = db.departments.find((d) => d.department_id === Number(params[0]));
    return [dept ? [dept] : [], []];
  }

  // Dashboard: Supervisor counts
  if (sql.includes("AS submitted_complaints") && sql.includes("FROM complaints WHERE department_id = ?")) {
    const sla = Number(params[0]);
    const deptId = Number(params[1]);
    const rows = db.complaints.filter((c) => c.department_id === deptId);
    const avgAge = rows.length
      ? Number((rows.reduce((acc, c) => acc + hoursBetween(c.created_at), 0) / rows.length).toFixed(1))
      : 0;
    return [[{
      total_complaints: rows.length,
      submitted_complaints: rows.filter((c) => c.status === "SUBMITTED").length,
      under_review_complaints: rows.filter((c) => c.status === "UNDER_REVIEW").length,
      assigned_complaints: rows.filter((c) => c.status === "ASSIGNED").length,
      in_progress_complaints: rows.filter((c) => c.status === "IN_PROGRESS").length,
      resolved_complaints: rows.filter((c) => c.status === "RESOLVED").length,
      closed_complaints: rows.filter((c) => c.status === "CLOSED").length,
      rejected_complaints: rows.filter((c) => c.status === "REJECTED").length,
      overdue_complaints: rows.filter((c) => !["CLOSED", "REJECTED"].includes(c.status) && hoursBetween(c.created_at) > sla).length,
      critical_priority: rows.filter((c) => c.priority_score >= 85).length,
      high_priority: rows.filter((c) => c.priority_score >= 65 && c.priority_score < 85).length,
      medium_priority: rows.filter((c) => c.priority_score >= 45 && c.priority_score < 65).length,
      low_priority: rows.filter((c) => c.priority_score < 45).length,
      avg_age_hours: avgAge
    }], []];
  }

  // Dashboard: Supervisor pending verifications count
  if (sql.includes("SELECT COUNT(*) AS verifications FROM resolution_verification rv JOIN complaints c")) {
    const deptId = Number(params[0]);
    const cnt = db.resolution_verification.filter((rv) => {
      const c = db.complaints.find((x) => x.complaint_id === rv.complaint_id);
      return c && c.department_id === deptId && rv.verification_status === "PENDING" && c.status === "RESOLVED";
    }).length;
    return [[{ verifications: cnt }], []];
  }

  // Dashboard: Supervisor category summary
  if (sql.includes("AS category, COUNT(*) AS count FROM complaints WHERE department_id = ?")) {
    const deptId = Number(params[0]);
    const map = new Map();
    for (const c of db.complaints.filter((x) => x.department_id === deptId)) {
      const k = c.category || "Uncategorized";
      map.set(k, (map.get(k) || 0) + 1);
    }
    return [[...map.entries()].map(([category, count]) => ({ category, count })), []];
  }

  // Dashboard / Officers: Field Officer workload
  if (sql.includes("FROM users u") && sql.includes("u.role_name = 'FIELD_OFFICER'")) {
    let list = db.users.filter((u) => u.role_name === "FIELD_OFFICER");
    const deptParam = sql.includes("u.department_id = ?") ? Number(params[params.length - 1]) : null;
    if (deptParam) {
      list = list.filter((u) => u.department_id === deptParam);
    }
    const result = list.map((u) => {
      const dept = db.departments.find((d) => d.department_id === u.department_id);
      const active_workload = db.assignments.filter((a) => {
        if (a.user_id !== u.user_id) return false;
        const c = db.complaints.find((x) => x.complaint_id === a.complaint_id);
        return c && ["ASSIGNED", "IN_PROGRESS"].includes(c.status);
      }).length;
      return {
        user_id: u.user_id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        role_name: u.role_name,
        department_id: u.department_id,
        department_name: dept?.department_name || null,
        active_workload
      };
    });
    result.sort((a, b) => a.active_workload - b.active_workload || a.name.localeCompare(b.name));
    return [result, []];
  }

  // Duplicate complaint check
  if (sql.startsWith("SELECT complaint_id, status, created_at FROM complaints WHERE user_id = ? AND LOWER(TRIM(title))")) {
    const [uid, title, desc] = params;
    const t = title.trim().toLowerCase();
    const d = desc.trim().toLowerCase();
    const found = db.complaints.filter((c) => {
      if (c.user_id !== Number(uid)) return false;
      if ((c.title || "").trim().toLowerCase() !== t) return false;
      if ((c.description || "").trim().toLowerCase() !== d) return false;
      const recent = (Date.now() - new Date(c.created_at).getTime()) <= 10 * 60 * 1000;
      return !["CLOSED", "REJECTED"].includes(c.status) || recent;
    });
    return [found.slice(0, 1), []];
  }

  // Department lookup by name / fallback (includes designated supervisor join)
  if (sql.includes("FROM departments d") && sql.includes("WHERE d.department_name = ?")) {
    const d = db.departments.find((x) => x.department_name === params[0]);
    if (!d) return [[], []];
    const sup = d.supervisor_id ? db.users.find((u) => u.user_id === d.supervisor_id && u.role_name === "SUPERVISOR") : null;
    return [[{ ...d, supervisor_name: sup?.name || null }], []];
  }
  if (sql.includes("FROM departments d") && sql.includes("ORDER BY d.department_id ASC LIMIT 1")) {
    const d = db.departments[0];
    if (!d) return [[], []];
    const sup = d.supervisor_id ? db.users.find((u) => u.user_id === d.supervisor_id && u.role_name === "SUPERVISOR") : null;
    return [[{ ...d, supervisor_name: sup?.name || null }], []];
  }
  if (sql.startsWith("SELECT department_id, department_name, base_priority FROM departments WHERE department_name = ?")) {
    const d = db.departments.find((x) => x.department_name === params[0]);
    return [d ? [d] : [], []];
  }
  if (sql.startsWith("SELECT department_id, department_name, base_priority FROM departments ORDER BY department_id ASC LIMIT 1")) {
    return [[db.departments[0]], []];
  }

  // Insert location
  if (sql.startsWith("INSERT INTO locations")) {
    const location_id = db.seq.locations++;
    db.locations.push({
      location_id,
      address: params[0],
      city: params[1],
      zip_code: params[2],
      latitude: params[3],
      longitude: params[4]
    });
    return [{ insertId: location_id }, []];
  }

  // Insert complaint
  if (sql.startsWith("INSERT INTO complaints")) {
    const complaint_id = db.seq.complaints++;
    const now = new Date().toISOString();
    db.complaints.push({
      complaint_id,
      user_id: Number(params[0]),
      department_id: params[1] ? Number(params[1]) : null,
      location_id: Number(params[2]),
      title: params[3],
      category: params[4],
      description: params[5],
      evidence: params[6],
      priority_score: Number(params[7]),
      severity: Number(params[8]),
      impact: Number(params[9]),
      urgency: Number(params[10]),
      supervisor_notes: null,
      supervisor_assessed_at: null,
      assessed_by: null,
      status: "SUBMITTED",
      created_at: now,
      updated_at: now
    });
    return [{ insertId: complaint_id }, []];
  }

  // Helper to enrich complaint record
  const enrichComplaint = (c) => {
    const u = db.users.find((x) => x.user_id === c.user_id);
    const d = db.departments.find((x) => x.department_id === c.department_id);
    const l = db.locations.find((x) => x.location_id === c.location_id);
    const a = db.assignments.find((x) => x.complaint_id === c.complaint_id);
    const off = a ? db.users.find((x) => x.user_id === a.user_id) : null;
    const assessor = c.assessed_by ? db.users.find((x) => x.user_id === c.assessed_by) : null;
    const rv = db.resolution_verification.find((x) => x.complaint_id === c.complaint_id);
    const verifier = rv?.verified_by ? db.users.find((x) => x.user_id === rv.verified_by) : null;
    return {
      ...c,
      citizen_name: u?.name || null,
      citizen_email: u?.email || null,
      citizen_phone: u?.phone || null,
      department_name: d?.department_name || null,
      sla_hours: d?.sla_hours || 72,
      department_base_priority: d?.base_priority ?? 50,
      address: l?.address || null,
      city: l?.city || null,
      zip_code: l?.zip_code || null,
      latitude: l?.latitude ?? null,
      longitude: l?.longitude ?? null,
      age_in_hours: hoursBetween(c.created_at),
      assignment_id: a?.assignment_id || null,
      assigned_at: a?.assigned_at || null,
      assignment_notes: a?.assignment_notes || null,
      assigned_officer_id: off?.user_id || null,
      assigned_officer_name: off?.name || null,
      assigned_officer_email: off?.email || null,
      assessed_by_name: assessor?.name || null,
      resolution_id: rv?.resolution_id || null,
      resolution_details: rv?.resolution_details || null,
      resolution_evidence: rv?.evidence || null,
      verification_status: rv?.verification_status || null,
      supervisor_remarks: rv?.supervisor_remarks || null,
      verified_at: rv?.verified_at || null,
      resolution_submitted_at: rv?.created_at || null,
      verified_by_name: verifier?.name || null
    };
  };

  // Citizen GET /my
  if (sql.includes("FROM complaints c") && sql.includes("WHERE c.user_id = ?")) {
    const mine = db.complaints
      .filter((c) => c.user_id === Number(params[0]))
      .map(enrichComplaint)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    return [mine, []];
  }

  // Officer GET /assigned/my
  if (sql.includes("FROM assignments a JOIN complaints c ON a.complaint_id = c.complaint_id") && sql.includes("WHERE a.user_id = ?")) {
    const uid = Number(params[0]);
    const assignedIds = db.assignments.filter((a) => a.user_id === uid).map((a) => a.complaint_id);
    const list = db.complaints.filter((c) => assignedIds.includes(c.complaint_id)).map((c) => {
      const e = enrichComplaint(c);
      return { ...e, hours_since_assigned: hoursBetween(e.assigned_at) };
    });
    return [list, []];
  }

  // Supervisor GET /verifications/pending
  if (sql.includes("WHERE rv.verification_status = 'PENDING' AND c.status = 'RESOLVED'")) {
    let rows = db.complaints
      .map(enrichComplaint)
      .filter((c) => c.verification_status === "PENDING" && c.status === "RESOLVED");
    if (sql.includes("AND c.department_id = ?")) {
      rows = rows.filter((c) => c.department_id === Number(params[0]));
    }
    return [rows.map((r) => ({
      ...r,
      officer_id: r.assigned_officer_id,
      officer_name: r.assigned_officer_name,
      officer_email: r.assigned_officer_email
    })), []];
  }

  // Supervisor GET /complaints
  if (sql.includes("FROM complaints c JOIN users u ON c.user_id = u.user_id") && sql.includes("WHERE 1=1")) {
    let idx = 0;
    let list = db.complaints.map(enrichComplaint);
    if (sql.includes("AND c.department_id = ?")) {
      const deptId = Number(params[idx++]);
      list = list.filter((c) => c.department_id === deptId);
    }
    if (sql.includes("AND c.status = ?")) {
      const st = params[idx++];
      list = list.filter((c) => c.status === st);
    }
    if (sql.includes("AND c.category = ?")) {
      const cat = params[idx++];
      list = list.filter((c) => c.category === cat);
    }
    if (sql.includes("c.title LIKE ?")) {
      const pat = params[idx].replace(/%/g, "").toLowerCase();
      list = list.filter((c) =>
        `${c.title} ${c.description} ${c.category} ${c.address} ${c.city}`.toLowerCase().includes(pat)
      );
    }
    list.sort((a, b) => b.priority_score - a.priority_score || new Date(a.created_at) - new Date(b.created_at));
    return [list, []];
  }

  // Single complaint GET /:id
  if (sql.includes("FROM complaints c JOIN users u ON c.user_id = u.user_id") && sql.includes("WHERE c.complaint_id = ?")) {
    const c = db.complaints.find((x) => x.complaint_id === Number(params[0]));
    return [c ? [enrichComplaint(c)] : [], []];
  }

  // FOR UPDATE / SELECT single complaint
  if (sql.startsWith("SELECT complaint_id, department_id, status, created_at FROM complaints WHERE complaint_id = ?") ||
      sql.startsWith("SELECT complaint_id, department_id, status FROM complaints WHERE complaint_id = ?") ||
      sql.startsWith("SELECT complaint_id, status FROM complaints WHERE complaint_id = ?")) {
    const c = db.complaints.find((x) => x.complaint_id === Number(params[0]));
    return [c ? [{ ...c }] : [], []];
  }

  // UPDATE complaints (priority assessment)
  if (sql.startsWith("UPDATE complaints SET severity = ?")) {
    const [sev, imp, urg, score, notes, assessorId, status, cid] = params;
    const c = db.complaints.find((x) => x.complaint_id === Number(cid));
    if (!c) return [{ affectedRows: 0 }, []];
    c.severity = Number(sev);
    c.impact = Number(imp);
    c.urgency = Number(urg);
    c.priority_score = Number(score);
    c.supervisor_notes = notes;
    c.supervisor_assessed_at = new Date().toISOString();
    c.assessed_by = Number(assessorId);
    c.status = status;
    c.updated_at = new Date().toISOString();
    return [{ affectedRows: 1 }, []];
  }

  // UPDATE complaints status via /status
  if (sql.startsWith("UPDATE complaints SET status = ?, assessed_by = ?, supervisor_assessed_at = NOW()")) {
    let idx = 0;
    const status = params[idx++];
    const assessorId = Number(params[idx++]);
    const notes = sql.includes("supervisor_notes = ?") ? params[idx++] : null;
    const deptId = sql.includes("department_id = ?") ? Number(params[idx++]) : null;
    const cid = Number(params[idx]);
    const c = db.complaints.find((x) => x.complaint_id === cid);
    if (!c) return [{ affectedRows: 0 }, []];
    c.status = status;
    c.assessed_by = assessorId;
    c.supervisor_assessed_at = new Date().toISOString();
    if (notes !== null) c.supervisor_notes = notes;
    if (deptId !== null) c.department_id = deptId;
    c.updated_at = new Date().toISOString();
    return [{ affectedRows: 1 }, []];
  }

  // Officer lookup for assign
  if (sql.startsWith("SELECT user_id, name, email, role_name, department_id FROM users WHERE user_id = ? AND role_name = 'FIELD_OFFICER'")) {
    const u = db.users.find((x) => x.user_id === Number(params[0]) && x.role_name === "FIELD_OFFICER");
    return [u ? [{ ...u }] : [], []];
  }

  // Existing assignment lookup
  if (sql.startsWith("SELECT assignment_id, user_id FROM assignments WHERE complaint_id = ?") ||
      sql.startsWith("SELECT assignment_id FROM assignments WHERE complaint_id = ? AND user_id = ?")) {
    const cid = Number(params[0]);
    const uid = params.length > 1 ? Number(params[1]) : null;
    const found = db.assignments.filter((a) => a.complaint_id === cid && (uid === null || a.user_id === uid));
    return [found.map((a) => ({ ...a })), []];
  }

  // Upsert assignment
  if (sql.startsWith("UPDATE assignments SET user_id = ?, assigned_by = ?, assignment_notes = ?")) {
    const [uid, by, notes, cid] = params;
    const a = db.assignments.find((x) => x.complaint_id === Number(cid));
    if (a) {
      a.user_id = Number(uid);
      a.assigned_by = Number(by);
      a.assignment_notes = notes;
      a.assigned_at = new Date().toISOString();
    }
    return [{ affectedRows: a ? 1 : 0 }, []];
  }
  if (sql.startsWith("INSERT INTO assignments (complaint_id, user_id, assigned_by, assignment_notes")) {
    const assignment_id = db.seq.assignments++;
    db.assignments.push({
      assignment_id,
      complaint_id: Number(params[0]),
      user_id: Number(params[1]),
      assigned_by: Number(params[2]),
      assignment_notes: params[3],
      assigned_at: new Date().toISOString()
    });
    return [{ insertId: assignment_id }, []];
  }

  // UPDATE complaints status = 'ASSIGNED'
  if (sql.startsWith("UPDATE complaints SET status = 'ASSIGNED'")) {
    const hasNotes = sql.includes("supervisor_notes = ?");
    const cid = Number(hasNotes ? params[1] : params[0]);
    const c = db.complaints.find((x) => x.complaint_id === cid);
    if (c) {
      c.status = "ASSIGNED";
      if (hasNotes) c.supervisor_notes = params[0];
      c.updated_at = new Date().toISOString();
    }
    return [{ affectedRows: c ? 1 : 0 }, []];
  }

  // UPDATE complaints status = 'IN_PROGRESS' / 'RESOLVED' / generic status = ?
  if (sql.startsWith("UPDATE complaints SET status = 'IN_PROGRESS' WHERE complaint_id = ?")) {
    const c = db.complaints.find((x) => x.complaint_id === Number(params[0]));
    if (c) c.status = "IN_PROGRESS";
    return [{ affectedRows: c ? 1 : 0 }, []];
  }
  if (sql.startsWith("UPDATE complaints SET status = 'RESOLVED' WHERE complaint_id = ?")) {
    const c = db.complaints.find((x) => x.complaint_id === Number(params[0]));
    if (c) c.status = "RESOLVED";
    return [{ affectedRows: c ? 1 : 0 }, []];
  }
  if (sql.startsWith("UPDATE complaints SET status = ? WHERE complaint_id = ?")) {
    const c = db.complaints.find((x) => x.complaint_id === Number(params[1]));
    if (c) c.status = params[0];
    return [{ affectedRows: c ? 1 : 0 }, []];
  }

  // resolution_verification queries
  if (sql.startsWith("SELECT resolution_id FROM resolution_verification WHERE complaint_id = ?") ||
      sql.startsWith("SELECT resolution_id, verification_status FROM resolution_verification WHERE complaint_id = ?")) {
    const rv = db.resolution_verification.find((x) => x.complaint_id === Number(params[0]));
    return [rv ? [{ ...rv }] : [], []];
  }
  if (sql.startsWith("UPDATE resolution_verification SET resolution_details = ?")) {
    const [details, ev, cid] = params;
    const rv = db.resolution_verification.find((x) => x.complaint_id === Number(cid));
    if (rv) {
      rv.resolution_details = details;
      rv.evidence = ev;
      rv.verification_status = "PENDING";
      rv.verified_by = null;
      rv.verified_at = null;
      rv.supervisor_remarks = null;
      rv.created_at = new Date().toISOString();
    }
    return [{ affectedRows: rv ? 1 : 0 }, []];
  }
  if (sql.startsWith("INSERT INTO resolution_verification (complaint_id, resolution_details, evidence, verification_status)")) {
    const resolution_id = db.seq.resolution_verification++;
    db.resolution_verification.push({
      resolution_id,
      complaint_id: Number(params[0]),
      resolution_details: params[1],
      evidence: params[2],
      verified_by: null,
      verification_status: "PENDING",
      supervisor_remarks: null,
      verified_at: null,
      created_at: new Date().toISOString()
    });
    return [{ insertId: resolution_id }, []];
  }
  if (sql.startsWith("UPDATE resolution_verification SET verification_status = ?, verified_by = ?, verified_at = NOW(), supervisor_remarks = ?")) {
    const [vStatus, by, remarks, cid] = params;
    const rv = db.resolution_verification.find((x) => x.complaint_id === Number(cid));
    if (rv) {
      rv.verification_status = vStatus;
      rv.verified_by = Number(by);
      rv.verified_at = new Date().toISOString();
      rv.supervisor_remarks = remarks;
    }
    return [{ affectedRows: rv ? 1 : 0 }, []];
  }

  throw new Error(`Unhandled SQL in mock DB: ${sql}`);
}

// Patch pool methods
pool.query = async (sql, params) => executeSql(sql, params);
pool.execute = async (sql, params) => executeSql(sql, params);
pool.getConnection = async () => {
  let snapshot = null;
  let releaseLock = null;
  let inTx = false;

  return {
    async beginTransaction() {
      // Serialize concurrent FOR UPDATE transactions deterministically
      let prev = txMutex;
      let resolveNext;
      txMutex = new Promise((r) => { releaseLock = r; });
      await prev;
      snapshot = cloneDb(db);
      inTx = true;
    },
    async query(sql, params) {
      return executeSql(sql, params);
    },
    async execute(sql, params) {
      return executeSql(sql, params);
    },
    async commit() {
      snapshot = null;
      inTx = false;
      if (releaseLock) {
        const fn = releaseLock;
        releaseLock = null;
        fn();
      }
    },
    async rollback() {
      if (inTx && snapshot) {
        db = snapshot;
        snapshot = null;
      }
      inTx = false;
      if (releaseLock) {
        const fn = releaseLock;
        releaseLock = null;
        fn();
      }
    },
    release() {
      if (releaseLock) {
        const fn = releaseLock;
        releaseLock = null;
        fn();
      }
    }
  };
};

// Now import the real Express app!
const { default: app } = await import("../src/server.js");

// ============================================================================
// In-Process Express HTTP + Cookie Session Helper (No TCP sockets required)
// ============================================================================
class ClientSession {
  constructor(expressApp, apiPrefix = "/api") {
    this.app = expressApp;
    this.apiPrefix = apiPrefix;
    this.cookies = new Map();
  }

  _updateCookies(setCookieHeaders) {
    const list = Array.isArray(setCookieHeaders)
      ? setCookieHeaders
      : (setCookieHeaders ? [setCookieHeaders] : []);
    for (const raw of list) {
      const [nv] = String(raw).split(";");
      const eq = nv.indexOf("=");
      if (eq === -1) continue;
      const name = nv.slice(0, eq).trim();
      const val = nv.slice(eq + 1).trim();
      if (!val || raw.toLowerCase().includes("max-age=0") || raw.toLowerCase().includes("expires=thu, 01 jan 1970")) {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, val);
      }
    }
  }

  cookieHeader() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  csrfToken() {
    return this.cookies.get("nv_csrf") || "";
  }

  async request(method, route, { body, isForm = false, sendCsrf = true, customCsrf, bearerToken } = {}) {
    const headers = { host: "localhost:5000" };
    const cookieStr = this.cookieHeader();
    if (cookieStr) headers.cookie = cookieStr;
    if (bearerToken) headers.authorization = `Bearer ${bearerToken}`;

    if (!["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase()) && sendCsrf) {
      const token = customCsrf !== undefined ? customCsrf : this.csrfToken();
      if (token) headers["x-csrf-token"] = token;
    }

    let rawBody = Buffer.alloc(0);
    if (body !== undefined) {
      if (isForm) {
        const tempReq = new Request("http://localhost:5000", { method, body });
        const ct = tempReq.headers.get("content-type");
        if (ct) headers["content-type"] = ct;
        rawBody = Buffer.from(await tempReq.arrayBuffer());
      } else {
        headers["content-type"] = "application/json";
        rawBody = Buffer.from(JSON.stringify(body), "utf8");
      }
      headers["content-length"] = String(rawBody.length);
    }

    return new Promise((resolve, reject) => {
      const reqSocket = new PassThrough();
      const resSocket = new PassThrough();
      reqSocket.remoteAddress = "127.0.0.1";
      const req = new http.IncomingMessage(reqSocket);
      req.method = method.toUpperCase();
      req.url = `${this.apiPrefix}${route}`;
      req.headers = headers;

      const res = new http.ServerResponse(req);
      const chunks = [];

      const origWrite = res.write.bind(res);
      const origEnd = res.end.bind(res);

      res.write = (chunk, encoding, cb) => {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
        return origWrite(chunk, encoding, cb);
      };

      res.end = (chunk, encoding, cb) => {
        if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encoding));
        const resHeaders = res.getHeaders();
        this._updateCookies(resHeaders["set-cookie"]);
        const text = Buffer.concat(chunks).toString("utf8");
        const bodyStart = text.indexOf("\r\n\r\n");
        const jsonPart = bodyStart !== -1 && text.startsWith("HTTP/") ? text.slice(bodyStart + 4) : text;
        let data = {};
        try { data = jsonPart ? JSON.parse(jsonPart) : {}; } catch { data = { raw: jsonPart }; }
        origEnd(chunk, encoding, cb);
        resolve({ status: res.statusCode, data });
      };

      res.assignSocket(resSocket);
      this.app(req, res, (err) => {
        if (err) reject(err);
      });

      setImmediate(() => {
        if (rawBody.length > 0) req.push(rawBody);
        req.complete = true;
        req.push(null);
      });
    });
  }
}

// ============================================================================
// Test Runner
// ============================================================================
const results = [];
const uploadedFiles = [];

async function test(name, fn) {
  try {
    await fn();
    results.push({ name, status: "PASS" });
    console.log(`[PASS] ${name}`);
  } catch (err) {
    results.push({ name, status: "FAIL", error: err.message });
    console.error(`[FAIL] ${name} -> ${err.message}`);
  }
}

try {
  // ---------------- CITIZEN TESTS (1-18) ----------------
  const citizen1 = new ClientSession(app);
  const citizen2 = new ClientSession(app);
  const anon = new ClientSession(app);

  await test("Citizen 1: Successful registration", async () => {
    const r = await citizen1.request("POST", "/auth/register", {
      body: { name: "Asha Rao", email: "asha@example.com", phone: "9876543210", address: "Vidyanagar", password: "StrongPass123" }
    });
    assert.equal(r.status, 201);
    assert.equal(r.data.user.role_name, "CITIZEN");
    assert.equal(r.data.user.password_hash, undefined);
    assert.ok(citizen1.cookies.get("nv_access"));
  });

  await test("Citizen 2: Duplicate registration returns 409", async () => {
    const r = await anon.request("POST", "/auth/register", {
      body: { name: "Asha Two", email: "asha@example.com", password: "StrongPass123" }
    });
    assert.equal(r.status, 409);
  });

  await test("Citizen 3: Invalid registration data returns 400", async () => {
    const r = await anon.request("POST", "/auth/register", {
      body: { name: "A", email: "bad-email", password: "short" }
    });
    assert.equal(r.status, 400);
  });

  await test("Citizen 4: Successful login & /auth/me", async () => {
    const r = await citizen1.request("POST", "/auth/login", {
      body: { email: "asha@example.com", password: "StrongPass123" }
    });
    assert.equal(r.status, 200);
    assert.equal(r.data.user.email, "asha@example.com");
    const me = await citizen1.request("GET", "/auth/me");
    assert.equal(me.status, 200);
    assert.equal(me.data.user.role_name, "CITIZEN");
  });

  await test("Citizen 5: Invalid login returns 401", async () => {
    const r = await anon.request("POST", "/auth/login", {
      body: { email: "asha@example.com", password: "WrongPassword1" }
    });
    assert.equal(r.status, 401);
  });

  await test("Citizen 6: Successful logout clears session & blocks /auth/me", async () => {
    const temp = new ClientSession(app);
    await temp.request("POST", "/auth/login", { body: { email: "asha@example.com", password: "StrongPass123" } });
    const out = await temp.request("POST", "/auth/logout");
    assert.equal(out.status, 200);
    const me = await temp.request("GET", "/auth/me");
    assert.equal(me.status, 401);
  });

  await test("Citizen 7: Unauthorized dashboard & invalid JWT access rejected (401)", async () => {
    const r1 = await anon.request("GET", "/dashboard");
    assert.equal(r1.status, 401);
    const r2 = await anon.request("GET", "/dashboard", { bearerToken: "invalid.jwt.token" });
    assert.equal(r2.status, 401);
  });

  let validEvidencePath = null;
  await test("Citizen 8: Successful evidence upload & complaint submission", async () => {
    // Valid PNG magic bytes
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const form = new FormData();
    form.append("evidence", new Blob([pngBytes], { type: "image/png" }), "pothole.png");
    const up = await citizen1.request("POST", "/complaints/upload", { body: form, isForm: true });
    assert.equal(up.status, 201, `Upload failed: ${JSON.stringify(up.data)}`);
    validEvidencePath = up.data.filePath;
    uploadedFiles.push(path.resolve(process.cwd(), validEvidencePath));

    const r = await citizen1.request("POST", "/complaints", {
      body: {
        title: "Deep pothole near Vidyanagar bus stop",
        category: "Road Damage",
        description: "Dangerous road crater causing traffic and accidents daily.",
        location: { address: "Vidyanagar Main Road", city: "Hubballi", latitude: 15.3647, longitude: 75.124 },
        evidence: [validEvidencePath]
      }
    });
    assert.equal(r.status, 201);
    assert.equal(r.data.status, "SUBMITTED");
    assert.equal(r.data.department, "Roads & Infrastructure");
    assert.equal(r.data.priorityScore, 60);
  });

  await test("Citizen 9: Complaint submission with missing mandatory fields returns 400", async () => {
    const r = await citizen1.request("POST", "/complaints", {
      body: { title: "Hi", category: "Road Damage", description: "short", location: { address: "", city: "" } }
    });
    assert.equal(r.status, 400);
  });

  await test("Citizen 10: Complaint submission with invalid/corrupted attachment rejected (400)", async () => {
    const fakeForm = new FormData();
    fakeForm.append("evidence", new Blob(["not a real png"], { type: "image/png" }), "spoof.png");
    const r = await citizen1.request("POST", "/complaints/upload", { body: fakeForm, isForm: true });
    assert.equal(r.status, 400);
    assert.match(r.data.message, /empty, corrupted, or does not match/i);
  });

  await test("Citizen 11: Complaint submission with invalid category rejected (400)", async () => {
    const r = await citizen1.request("POST", "/complaints", {
      body: {
        title: "Invalid category test",
        category: "AliensLanding",
        description: "This category does not exist in allowed categories.",
        location: { address: "Test Road", city: "Hubballi" }
      }
    });
    assert.equal(r.status, 400);
  });

  await test("Citizen 18: Duplicate submission prevented with 409", async () => {
    const r = await citizen1.request("POST", "/complaints", {
      body: {
        title: "Deep pothole near Vidyanagar bus stop",
        category: "Road Damage",
        description: "Dangerous road crater causing traffic and accidents daily.",
        location: { address: "Vidyanagar Main Road", city: "Hubballi" }
      }
    });
    assert.equal(r.status, 409);
  });

  await test("Citizen CSRF: Missing/invalid CSRF token rejected with 403", async () => {
    const r = await citizen1.request("POST", "/complaints", {
      sendCsrf: false,
      body: {
        title: "CSRF check complaint",
        category: "Road Damage",
        description: "Checking CSRF enforcement on complaint creation.",
        location: { address: "Test St", city: "Hubballi" }
      }
    });
    assert.equal(r.status, 403);
  });

  await test("Citizen 12 & 13: View own complaints & cannot view another Citizen's complaint", async () => {
    await citizen2.request("POST", "/auth/register", {
      body: { name: "Ravi Kumar", email: "ravi@example.com", password: "StrongPass123" }
    });
    const own = await citizen1.request("GET", "/complaints/my");
    assert.equal(own.status, 200);
    assert.equal(own.data.complaints.length, 1);

    const otherList = await citizen2.request("GET", "/complaints/my");
    assert.equal(otherList.status, 200);
    assert.equal(otherList.data.complaints.length, 0);

    const forbiddenDetail = await citizen2.request("GET", `/complaints/${own.data.complaints[0].complaint_id}`);
    assert.equal(forbiddenDetail.status, 403);
  });

  await test("Citizen 16: Citizen dashboard counts are accurate", async () => {
    const r = await citizen1.request("GET", "/dashboard");
    assert.equal(r.status, 200);
    assert.equal(r.data.dashboard.total_complaints, 1);
    assert.equal(r.data.dashboard.pending_complaints, 1);
    assert.equal(r.data.dashboard.closed_complaints, 0);
  });

  await test("Citizen 17: Citizen cannot call Supervisor or Admin APIs (403)", async () => {
    const s1 = await citizen1.request("GET", "/complaints");
    const s2 = await citizen1.request("GET", "/complaints/verifications/pending");
    const a1 = await citizen1.request("GET", "/admin/users");
    assert.equal(s1.status, 403);
    assert.equal(s2.status, 403);
    assert.equal(a1.status, 403);
  });

  // ---------------- SUPERVISOR TESTS (1-22) ----------------
  const supRoads = new ClientSession(app);
  const supWater = new ClientSession(app);
  const supNone = new ClientSession(app);
  const offRoads1 = new ClientSession(app);
  const offRoads2 = new ClientSession(app);
  const muniOfficer = new ClientSession(app);

  // Create a Water Supply complaint to verify cross-department isolation
  await citizen2.request("POST", "/complaints", {
    body: {
      title: "Water pipeline burst in Saptapur",
      category: "Water Supply",
      description: "Clean drinking water leaking continuously from main pipe.",
      location: { address: "Saptapur Main Road", city: "Dharwad" }
    }
  });

  await test("Supervisor 1 & 2: Successful login returns department info immediately", async () => {
    const r = await supRoads.request("POST", "/auth/login", {
      body: { email: "sup.roads@civicissue.local", password: "Civic@12345" }
    });
    assert.equal(r.status, 200);
    assert.equal(r.data.user.role_name, "SUPERVISOR");
    assert.equal(r.data.user.department_id, 1);
    assert.equal(r.data.user.department_name, "Roads & Infrastructure");
  });

  await test("Supervisor 3: Dashboard returns department-specific counts & summaries", async () => {
    const r = await supRoads.request("GET", "/dashboard");
    assert.equal(r.status, 200);
    assert.equal(r.data.dashboard.department_id, 1);
    assert.equal(r.data.dashboard.total_complaints, 1);
    assert.equal(r.data.dashboard.submitted_complaints, 1);
    assert.ok(Array.isArray(r.data.dashboard.summaries.officer_workload));
  });

  await test("Supervisor 4 & 5: Views own department complaints; blocked from other department", async () => {
    const roadsList = await supRoads.request("GET", "/complaints");
    assert.equal(roadsList.status, 200);
    assert.equal(roadsList.data.complaints.length, 1);
    assert.equal(roadsList.data.complaints[0].department_id, 1);

    const crossQuery = await supRoads.request("GET", "/complaints?department_id=2");
    assert.equal(crossQuery.status, 403);

    await supWater.request("POST", "/auth/login", {
      body: { email: "sup.water@civicissue.local", password: "Civic@12345" }
    });
    const waterCrossDetail = await supWater.request("GET", "/complaints/1");
    assert.equal(waterCrossDetail.status, 403);
    const waterCrossStatus = await supWater.request("PATCH", "/complaints/1/status", {
      body: { status: "UNDER_REVIEW" }
    });
    assert.equal(waterCrossStatus.status, 403);
  });

  await test("Supervisor 6: Supervisor without assigned department receives 403 everywhere", async () => {
    await supNone.request("POST", "/auth/login", {
      body: { email: "sup.none@civicissue.local", password: "Civic@12345" }
    });
    assert.equal((await supNone.request("GET", "/dashboard")).status, 403);
    assert.equal((await supNone.request("GET", "/complaints")).status, 403);
    assert.equal((await supNone.request("GET", "/complaints/officers/available")).status, 403);
    assert.equal((await supNone.request("GET", "/complaints/verifications/pending")).status, 403);
  });

  await test("Supervisor 7 & 8: Review eligible complaint & recalculate priority formula", async () => {
    const r = await supRoads.request("PATCH", "/complaints/1/priority", {
      body: { severity: 5, impact: 4, urgency: 5, notes: "High-risk arterial road crater." }
    });
    assert.equal(r.status, 200);
    assert.equal(r.data.priorityScore, 94);
    assert.equal(r.data.priorityTier, "CRITICAL");
    assert.equal(r.data.status, "UNDER_REVIEW");
  });

  await test("Supervisor 9 & 10: View eligible department officers & reject cross-dept officer assignment", async () => {
    const offRes = await supRoads.request("GET", "/complaints/officers/available");
    assert.equal(offRes.status, 200);
    assert.equal(offRes.data.officers.length, 2);
    assert.ok(offRes.data.officers.every((o) => o.department_id === 1 && o.role_name === "FIELD_OFFICER"));

    // Attempt to assign Water officer (user_id: 7) to Roads complaint (#1)
    const crossAssign = await supRoads.request("POST", "/complaints/1/assign", {
      body: { officer_id: 7, notes: "Cross dept attempt" }
    });
    assert.equal(crossAssign.status, 403);
  });

  await test("Supervisor 11 & 12: Assign eligible officer & handle concurrent duplicate assignments safely", async () => {
    const [resA, resB] = await Promise.all([
      supRoads.request("POST", "/complaints/1/assign", { body: { officer_id: 5, notes: "Dispatching Officer A" } }),
      supRoads.request("POST", "/complaints/1/assign", { body: { officer_id: 5, notes: "Duplicate concurrent call" } })
    ]);
    const statuses = [resA.status, resB.status].sort();
    assert.deepEqual(statuses, [200, 409]);
    assert.equal(db.assignments.filter((a) => a.complaint_id === 1).length, 1);

    // Reassignment while ASSIGNED to another eligible officer (user_id: 6, then back to 5) works
    const reassign = await supRoads.request("POST", "/complaints/1/assign", {
      body: { officer_id: 6, notes: "Reassigned to Officer B" }
    });
    assert.equal(reassign.status, 200);
    assert.equal(reassign.data.assignedOfficerId, 6);
  });

  await test("Supervisor 20: Invalid state transitions rejected (409)", async () => {
    // Cannot jump ASSIGNED directly to CLOSED via /status or /verify
    const badStatus = await supRoads.request("PATCH", "/complaints/1/status", { body: { status: "CLOSED" } });
    assert.equal(badStatus.status, 409);
    const badVerify = await supRoads.request("PATCH", "/complaints/1/verify", { body: { action: "APPROVE" } });
    assert.equal(badVerify.status, 409);
  });

  await test("Supervisor 21 & 22: Supervisor cannot access Admin APIs or Municipal Officer-only actions", async () => {
    assert.equal((await supRoads.request("GET", "/admin/users")).status, 403);
    assert.equal((await supRoads.request("POST", "/admin/departments", { body: { department_name: "Hack" } })).status, 403);
    // Supervisor cannot impersonate field officer start/resolve
    assert.equal((await supRoads.request("PATCH", "/complaints/1/start")).status, 403);
    // Municipal Officer cannot run supervisor priority/assign/verify
    await muniOfficer.request("POST", "/auth/login", { body: { email: "muni.chief@civicissue.local", password: "Civic@12345" } });
    assert.equal((await muniOfficer.request("PATCH", "/complaints/1/priority", { body: { severity: 1, impact: 1, urgency: 1 } })).status, 403);
  });

  // ---------------- INTEGRATION TESTS: REJECT/REWORK & APPROVE/CLOSE ----------------
  await test("Integration Workflow B & A: Officer executes -> Supervisor rejects w/ remarks -> Rework -> Officer resubmits -> Supervisor approves -> Citizen sees CLOSED + resolution", async () => {
    await offRoads2.request("POST", "/auth/login", {
      body: { email: "off.roads2@civicissue.local", password: "Civic@12345" }
    });

    // Officer starts work
    const started = await offRoads2.request("PATCH", "/complaints/1/start");
    assert.equal(started.status, 200);
    assert.equal(started.data.status, "IN_PROGRESS");

    // Supervisor monitors progress
    const monitor = await supRoads.request("GET", "/complaints/1");
    assert.equal(monitor.status, 200);
    assert.equal(monitor.data.complaint.status, "IN_PROGRESS");

    // Officer submits initial resolution
    const res1 = await offRoads2.request("POST", "/complaints/1/resolve", {
      body: { resolution_details: "Applied temporary cold-mix asphalt patch.", evidence: [validEvidencePath] }
    });
    assert.equal(res1.status, 201);
    assert.equal(res1.data.status, "RESOLVED");

    // Supervisor views pending verification
    const pend = await supRoads.request("GET", "/complaints/verifications/pending");
    assert.equal(pend.status, 200);
    assert.equal(pend.data.verifications.length, 1);

    // Supervisor rejects WITHOUT remarks -> 400
    const badRej = await supRoads.request("PATCH", "/complaints/1/verify", {
      body: { action: "REJECT", supervisor_remarks: "" }
    });
    assert.equal(badRej.status, 400);

    // Supervisor rejects WITH mandatory remarks -> returns to IN_PROGRESS
    const rej = await supRoads.request("PATCH", "/complaints/1/verify", {
      body: { action: "REJECT", supervisor_remarks: "Patch sank after rain; hot-mix compaction required." }
    });
    assert.equal(rej.status, 200);
    assert.equal(rej.data.status, "IN_PROGRESS");
    assert.equal(rej.data.verificationStatus, "REJECTED");

    // Citizen 14 & 15 (during rework): Citizen sees IN_PROGRESS + rejection remarks
    const cViewRej = await citizen1.request("GET", "/complaints/my");
    assert.equal(cViewRej.data.complaints[0].status, "IN_PROGRESS");
    assert.equal(cViewRej.data.complaints[0].verification_status, "REJECTED");
    assert.match(cViewRej.data.complaints[0].supervisor_remarks, /hot-mix/i);

    // Officer resubmits after rework
    const res2 = await offRoads2.request("POST", "/complaints/1/resolve", {
      body: { resolution_details: "Excavated base, compacted hot-mix asphalt, and sealed edges.", evidence: [validEvidencePath] }
    });
    assert.equal(res2.status, 201);

    // Concurrent verification race check (19): simultaneous APPROVE & REJECT cannot conflict
    const [v1, v2] = await Promise.all([
      supRoads.request("PATCH", "/complaints/1/verify", {
        body: { action: "APPROVE", supervisor_remarks: "Verified hot-mix repair in person." }
      }),
      supRoads.request("PATCH", "/complaints/1/verify", {
        body: { action: "REJECT", supervisor_remarks: "Competing concurrent decision." }
      })
    ]);
    const vStatuses = [v1.status, v2.status].sort();
    assert.deepEqual(vStatuses, [200, 409]);

    // Repeated verification rejected (18)
    const repeatVerify = await supRoads.request("PATCH", "/complaints/1/verify", {
      body: { action: "APPROVE", supervisor_remarks: "Duplicate approval attempt" }
    });
    assert.equal(repeatVerify.status, 409);

    // Citizen sees CLOSED status, resolution details, proof, and verified remarks
    const cFinal = await citizen1.request("GET", "/complaints/my");
    assert.equal(cFinal.data.complaints[0].status, "CLOSED");
    assert.equal(cFinal.data.complaints[0].verification_status, "VERIFIED");
    assert.match(cFinal.data.complaints[0].resolution_details, /hot-mix asphalt/i);
    assert.equal(cFinal.data.complaints[0].resolution_evidence.length, 1);

    const cDash = await citizen1.request("GET", "/dashboard");
    assert.equal(cDash.data.dashboard.closed_complaints, 1);
    assert.equal(cDash.data.dashboard.pending_complaints, 0);
  });

  await test("Supervisor direct complaint rejection (SUBMITTED -> REJECTED)", async () => {
    // Complaint #2 is Water Supply (SUBMITTED); Water Supervisor rejects with reason
    const r = await supWater.request("PATCH", "/complaints/2/priority", {
      body: { severity: 1, impact: 1, urgency: 1, status: "REJECTED", notes: "Duplicate private plumbing issue outside municipal main." }
    });
    assert.equal(r.status, 200);
    assert.equal(r.data.status, "REJECTED");
    const c2Dash = await citizen2.request("GET", "/dashboard");
    assert.equal(c2Dash.data.dashboard.rejected_complaints, 1);
  });

  await test("Municipal Officer hierarchy: cannot assign complaints to supervisor, can only create SUPERVISOR/FIELD_OFFICER", async () => {
    // Complaint-to-supervisor allocation endpoint removed
    const oldAssign = await muniOfficer.request("POST", "/complaints/1/municipal-assign", {
      body: { supervisor_id: 2 }
    });
    assert.equal(oldAssign.status, 404);

    // Municipal Officer cannot create ADMIN or MUNICIPAL_OFFICER
    const badRoleAdmin = await muniOfficer.request("POST", "/municipal/staff", {
      body: {
        name: "Unauthorized Admin",
        email: "bad.admin@civicissue.local",
        password: "StrongPassword@1",
        role_name: "ADMIN"
      }
    });
    assert.equal(badRoleAdmin.status, 400);

    const badRoleMuni = await muniOfficer.request("POST", "/municipal/staff", {
      body: {
        name: "Unauthorized Muni",
        email: "bad.muni@civicissue.local",
        password: "StrongPassword@1",
        role_name: "MUNICIPAL_OFFICER"
      }
    });
    assert.equal(badRoleMuni.status, 400);

    // Lower roles cannot access /municipal/staff
    assert.equal((await supRoads.request("GET", "/municipal/staff")).status, 403);
    assert.equal((await citizen1.request("POST", "/municipal/staff", {
      body: { name: "Hacker", email: "hack@example.com", password: "StrongPassword@1", role_name: "SUPERVISOR" }
    })).status, 403);
  });

} finally {
  for (const f of uploadedFiles) {
    try { fs.unlinkSync(f); } catch {}
  }
}

const passed = results.filter((r) => r.status === "PASS").length;
const failed = results.filter((r) => r.status === "FAIL").length;
console.log(`\nSummary: ${passed} PASSED, ${failed} FAILED (Total: ${results.length})`);
if (failed > 0) process.exit(1);
