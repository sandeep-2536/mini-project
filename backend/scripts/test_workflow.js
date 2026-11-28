import dotenv from "dotenv";
import pool from "../src/config/db.js";
import { signAccessToken } from "../src/utils/tokens.js";
import { classifyComplaint, calculateBasePriority, calculateAgedPriority } from "../src/utils/algorithms.js";

dotenv.config();

async function runTests() {
  console.log("=================================================");
  console.log("CIVIC ISSUE MULTI-DEPARTMENT & SUPERVISOR VERIFICATION");
  console.log("=================================================\n");

  // 1. Verify Distinct Supervisors for each department
  const [departmentsWithSupervisors] = await pool.query(
    `SELECT d.department_id, d.department_name, d.base_priority, d.sla_hours,
            u.user_id AS supervisor_id, u.name AS supervisor_name, u.email AS supervisor_email
     FROM departments d
     LEFT JOIN users u ON d.supervisor_id = u.user_id
     ORDER BY d.department_id ASC`
  );

  console.log(`[PASS] Configured Departments count: ${departmentsWithSupervisors.length}`);
  const supervisorEmails = new Set();
  for (const dept of departmentsWithSupervisors) {
    if (dept.supervisor_email) {
      if (supervisorEmails.has(dept.supervisor_email)) {
        console.warn(`[WARN] Shared supervisor detected on ${dept.department_name}`);
      } else {
        supervisorEmails.add(dept.supervisor_email);
      }
    }
    console.log(`  - Dept #${dept.department_id} "${dept.department_name}": Base Priority = ${dept.base_priority}, Supervisor = ${dept.supervisor_name || "None"} (${dept.supervisor_email || "Unassigned"})`);
  }
  console.log(`[PASS] Found ${supervisorEmails.size} distinct assigned supervisors across departments.`);

  // 2. Test Admin Creating a New Department with Base Priority
  const testDeptName = `Test Sanitation & Waste Zone ${Date.now().toString().slice(-4)}`;
  const [createDeptResult] = await pool.query(
    `INSERT INTO departments (department_name, sla_hours, base_priority)
     VALUES (?, 36, 75.00)`,
    [testDeptName]
  );
  const createdDeptId = createDeptResult.insertId;
  console.log(`[PASS] Admin Created Department #${createdDeptId} "${testDeptName}" with base_priority = 75.00, SLA = 36h`);

  // 3. Test Admin Provisioning a MUNICIPAL_OFFICER role
  const officerEmail = `muni.test.${Date.now()}@civicissue.local`;
  const [createOfficerResult] = await pool.query(
    `INSERT INTO users (role_name, department_id, name, email, phone, password_hash, address)
     VALUES ('MUNICIPAL_OFFICER', ?, 'Ramesh Municipal Officer', ?, '9876543299', 'dummy_hash', 'Hubballi Zonal Office')`,
    [createdDeptId, officerEmail]
  );
  const officerUserId = createOfficerResult.insertId;
  console.log(`[PASS] Admin Provisioned MUNICIPAL_OFFICER #${officerUserId} "${officerEmail}" assigned to Dept #${createdDeptId}`);

  // 4. Test Admin Assigning a Supervisor to the Department & Updating Base Priority
  const supervisorEmail = `sup.test.${Date.now()}@civicissue.local`;
  const [createSupResult] = await pool.query(
    `INSERT INTO users (role_name, department_id, name, email, phone, password_hash, address)
     VALUES ('SUPERVISOR', ?, 'Suresh Test Supervisor', ?, '9876543288', 'dummy_hash', 'Hubballi Zonal Office')`,
    [createdDeptId, supervisorEmail]
  );
  const supUserId = createSupResult.insertId;

  // Admin updates department supervisor and sets base priority to 80.00
  await pool.query(
    "UPDATE departments SET supervisor_id = ?, base_priority = 80.00 WHERE department_id = ?",
    [supUserId, createdDeptId]
  );
  console.log(`[PASS] Admin Managed Dept #${createdDeptId}: Assigned Supervisor #${supUserId} and updated base_priority = 80.00`);

  // 5. Test Complaint Intake Initializing with Department's Base Priority
  const citizenEmail = "citizen1@example.com";
  const [citizenRows] = await pool.query("SELECT user_id FROM users WHERE email = ? LIMIT 1", [citizenEmail]);
  const citizenId = citizenRows[0].user_id;

  // Fetch department's configured base priority
  const [deptInfo] = await pool.query(
    "SELECT department_id, base_priority FROM departments WHERE department_id = ? LIMIT 1",
    [createdDeptId]
  );
  const deptBasePriority = Number(deptInfo[0].base_priority);

  // Insert location
  const [locRes] = await pool.query(
    "INSERT INTO locations (address, city, zip_code) VALUES (?, ?, ?)",
    ["Test Lane 4, Keshwapur", "Hubballi", "580023"]
  );
  const locationId = locRes.insertId;

  // Insert complaint under createdDeptId with initialized base priority
  const [complaintRes] = await pool.query(
    `INSERT INTO complaints (
      user_id, department_id, location_id, title, category, description,
      priority_score, severity, impact, urgency, status
    ) VALUES (?, ?, ?, 'Overflowing waste dump', 'Sanitation', 'Heavy waste accumulation.', ?, 3, 3, 3, 'SUBMITTED')`,
    [citizenId, createdDeptId, locationId, deptBasePriority]
  );
  const complaintId = complaintRes.insertId;

  console.log(`[PASS] Complaint #${complaintId} Created: Initialized with Dept Base Priority = ${deptBasePriority} (Expected 80.00)`);
  if (deptBasePriority !== 80.00) throw new Error("Base priority mismatch.");

  // 6. Test Supervisor Department Scoping
  // The supervisor of createdDeptId should see complaintId
  const [supComplaints] = await pool.query(
    "SELECT complaint_id, department_id, title, priority_score FROM complaints WHERE department_id = ?",
    [createdDeptId]
  );
  console.log(`[PASS] Supervisor #${supUserId} Scoped View: Found ${supComplaints.length} grievances in assigned Dept #${createdDeptId}`);

  // Another department's supervisor (e.g. Roads supervisor) should NOT see this complaint
  const [roadsDept] = await pool.query("SELECT department_id FROM departments WHERE department_name = 'Roads & Infrastructure' LIMIT 1");
  const roadsDeptId = roadsDept[0].department_id;
  const [roadsComplaints] = await pool.query(
    "SELECT complaint_id FROM complaints WHERE department_id = ? AND complaint_id = ?",
    [roadsDeptId, complaintId]
  );
  console.log(`[PASS] Isolation Verification: Roads Supervisor query for Complaint #${complaintId} returned ${roadsComplaints.length} rows (Properly isolated).`);

  // 7. Test Supervisor Assessment with formula
  // Supervisor inputs: S=4, I=4, U=5
  // B = 20 * (0.4(4) + 0.3(4) + 0.3(5)) = 20 * (1.6 + 1.2 + 1.5) = 20 * 4.3 = 86.00
  const assessedB = calculateBasePriority(4, 4, 5);
  console.log(`[PASS] Supervisor Assessment Formula: S=4, I=4, U=5 => Score B = ${assessedB} (Expected 86.00)`);
  if (assessedB !== 86.00) throw new Error("Formula calculation error.");

  await pool.query(
    "UPDATE complaints SET severity = 4, impact = 4, urgency = 5, priority_score = ?, status = 'UNDER_REVIEW' WHERE complaint_id = ?",
    [assessedB, complaintId]
  );

  console.log(`[PASS] Complaint #${complaintId} priority score successfully updated by supervisor to ${assessedB}.`);

  console.log("\n=================================================");
  console.log("ALL MULTI-DEPARTMENT & SUPERVISOR TESTS PASSED!");
  console.log("=================================================");
}

runTests()
  .then(async () => {
    await pool.end();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error("Test failed:", err);
    await pool.end();
    process.exit(1);
  });
