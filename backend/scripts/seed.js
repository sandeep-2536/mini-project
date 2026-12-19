import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import pool from "../src/config/db.js";
dotenv.config();

const demoPassword = "Civic@12345";

const users = [
  ["ADMIN", "System Administrator", "admin@civicissue.local", "9000000001", "Admin Office, Hubballi"],
  ["SUPERVISOR", "North Zone Supervisor", "supervisor.north@civicissue.local", "9000000002", "North Zone Office, Hubballi"],
  ["FIELD_OFFICER", "Hubballi Field Officer", "officer.hubli@civicissue.local", "9000000003", "Hubballi"],
  ["FIELD_OFFICER", "Dharwad Field Officer", "officer.dharwad@civicissue.local", "9000000004", "Dharwad"],
  ["CITIZEN", "Ananya Patil", "citizen1@example.com", "9876501001", "Vidyanagar, Hubballi"],
  ["CITIZEN", "Rahul Kulkarni", "citizen2@example.com", "9876501002", "Saptapur, Dharwad"],
  ["CITIZEN", "Meera Joshi", "citizen3@example.com", "9876501003", "Keshwapur, Hubballi"]
];

async function seed() {
  const hash = await bcrypt.hash(demoPassword, 12);
  for (const [role, name, email, phone, address] of users) {
    await pool.execute(
      `INSERT INTO users (role_name, name, email, phone, password_hash, address)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE role_name=VALUES(role_name), name=VALUES(name),
       phone=VALUES(phone), address=VALUES(address)`,
      [role, name, email, phone, hash, address]
    );
  }

  const departments = [
    ["Roads & Infrastructure", 72],
    ["Water Supply", 24],
    ["Sanitation", 24],
    ["Street Lighting", 48],
    ["Public Health", 12]
  ];
  for (const [name, sla] of departments) {
    await pool.execute(
      "INSERT INTO departments (department_name, sla_hours) VALUES (?, ?) ON DUPLICATE KEY UPDATE sla_hours=VALUES(sla_hours)",
      [name, sla]
    );
  }

  // Link seeded supervisor & field officers to departments if not already linked
  const [allDepts] = await pool.execute("SELECT department_id, department_name FROM departments");
  const deptIdByName = Object.fromEntries(allDepts.map(d => [d.department_name, d.department_id]));
  if (deptIdByName["Roads & Infrastructure"]) {
    await pool.execute(
      "UPDATE users SET department_id = ? WHERE email IN (?, ?) AND department_id IS NULL",
      [deptIdByName["Roads & Infrastructure"], "supervisor.north@civicissue.local", "officer.hubli@civicissue.local"]
    );
    await pool.execute(
      `UPDATE departments d
       JOIN users u ON u.email = 'supervisor.north@civicissue.local'
       SET d.supervisor_id = u.user_id
       WHERE d.department_id = ? AND d.supervisor_id IS NULL`,
      [deptIdByName["Roads & Infrastructure"]]
    );
  }
  if (deptIdByName["Water Supply"]) {
    await pool.execute(
      "UPDATE users SET department_id = ? WHERE email = ? AND department_id IS NULL",
      [deptIdByName["Water Supply"], "officer.dharwad@civicissue.local"]
    );
  }

  const locations = [
    ["Vidyanagar Main Road", "Hubballi", "580031", 15.3647, 75.1240],
    ["Saptapur", "Dharwad", "580001", 15.4589, 75.0078],
    ["Keshwapur", "Hubballi", "580023", 15.3580, 75.1370],
    ["Unkal Cross", "Hubballi", "580031", 15.3810, 75.1150],
    ["Jubilee Circle", "Dharwad", "580001", 15.4580, 75.0070]
  ];
  for (const [address, city, zip, lat, lng] of locations) {
    const [found] = await pool.execute(
      "SELECT location_id FROM locations WHERE address=? AND city=? LIMIT 1", [address, city]
    );
    if (!found.length) {
      await pool.execute(
        "INSERT INTO locations (address, city, zip_code, latitude, longitude) VALUES (?, ?, ?, ?, ?)",
        [address, city, zip, lat, lng]
      );
    }
  }


  // Small, differentiated sample dataset across the complaint workflow tables.
  // Rows are inserted only when the matching sample description is not present.
  const [citizens] = await pool.execute(
    "SELECT user_id, email FROM users WHERE email IN (?, ?, ?)",
    ["citizen1@example.com", "citizen2@example.com", "citizen3@example.com"]
  );
  const [officers] = await pool.execute(
    "SELECT user_id, email FROM users WHERE email IN (?, ?)",
    ["officer.hubli@civicissue.local", "officer.dharwad@civicissue.local"]
  );
  const [departmentsRows] = await pool.execute("SELECT department_id, department_name FROM departments");
  const [locationRows] = await pool.execute("SELECT location_id, address FROM locations");
  const citizenByEmail = Object.fromEntries(citizens.map(x => [x.email, x.user_id]));
  const officerByEmail = Object.fromEntries(officers.map(x => [x.email, x.user_id]));
  const departmentByName = Object.fromEntries(departmentsRows.map(x => [x.department_name, x.department_id]));
  const locationByAddress = Object.fromEntries(locationRows.map(x => [x.address, x.location_id]));

  const sampleComplaints = [
    ["Pothole causing traffic congestion near the main junction.", 82, "IN_PROGRESS", "citizen1@example.com", "Roads & Infrastructure", "Vidyanagar Main Road", "officer.hubli@civicissue.local"],
    ["Irregular water supply reported for the residential lane.", 67, "ASSIGNED", "citizen2@example.com", "Water Supply", "Saptapur", "officer.dharwad@civicissue.local"],
    ["Street light not functioning near the bus stop.", 48, "SUBMITTED", "citizen3@example.com", "Street Lighting", "Keshwapur", null],
    ["Garbage accumulation near the market entrance.", 73, "RESOLVED", "citizen1@example.com", "Sanitation", "Unkal Cross", "officer.hubli@civicissue.local"],
    ["Damaged footpath creates difficulty for pedestrians.", 55, "UNDER_REVIEW", "citizen2@example.com", "Roads & Infrastructure", "Jubilee Circle", null]
  ];

  for (const [description, priority, status, citizenEmail, departmentName, locationAddress, officerEmail] of sampleComplaints) {
    const [existing] = await pool.execute(
      "SELECT complaint_id FROM complaints WHERE description = ? LIMIT 1", [description]
    );
    if (existing.length) continue;
    const [created] = await pool.execute(
      `INSERT INTO complaints (user_id, department_id, location_id, description, priority_score, status)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        citizenByEmail[citizenEmail],
        departmentByName[departmentName],
        locationByAddress[locationAddress],
        description, priority, status
      ]
    );
    if (officerEmail) {
      await pool.execute(
        "INSERT INTO assignments (complaint_id, user_id) VALUES (?, ?)",
        [created.insertId, officerByEmail[officerEmail]]
      );
    }
    if (status === "RESOLVED") {
      await pool.execute(
        `INSERT INTO resolution_verification
         (complaint_id, resolution_details, evidence, verification_status)
         VALUES (?, ?, ?, 'PENDING')`,
        [created.insertId, "Temporary repair completed; awaiting supervisor verification.", "seed-evidence/road-repair-demo.jpg"]
      );
    }
  }

  console.log(`Seed complete. Demo accounts share password: ${demoPassword}`);
}

seed().catch((error) => {
  console.error("Seed failed:", error);
  process.exitCode = 1;
}).finally(async () => {
  await pool.end();
});
