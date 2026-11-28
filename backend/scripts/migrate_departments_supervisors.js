import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import pool from "../src/config/db.js";

dotenv.config();

const demoPassword = "Civic@12345";

async function runMigration() {
  console.log("Starting Department & Supervisor Migration...");

  // 1. Update role_name ENUM in users table to include MUNICIPAL_OFFICER
  try {
    await pool.query(
      `ALTER TABLE users MODIFY COLUMN role_name 
       ENUM('CITIZEN','FIELD_OFFICER','MUNICIPAL_OFFICER','SUPERVISOR','ADMIN') 
       NOT NULL DEFAULT 'CITIZEN'`
    );
    console.log("Updated users.role_name ENUM to include MUNICIPAL_OFFICER.");
  } catch (err) {
    console.warn("Notice updating role_name ENUM:", err.message);
  }

  // 2. Add department_id to users if not present
  const [userCols] = await pool.query(
    "SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'users'"
  );
  const userColSet = new Set(userCols.map(c => c.COLUMN_NAME));

  if (!userColSet.has("department_id")) {
    await pool.query(
      "ALTER TABLE users ADD COLUMN department_id BIGINT UNSIGNED NULL AFTER role_name"
    );
    await pool.query(
      "ALTER TABLE users ADD CONSTRAINT fk_users_department FOREIGN KEY (department_id) REFERENCES departments(department_id) ON DELETE SET NULL"
    );
    console.log("Added department_id column with FK to users table.");
  }

  // 3. Add supervisor_id and base_priority to departments if not present
  const [deptCols] = await pool.query(
    "SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'departments'"
  );
  const deptColSet = new Set(deptCols.map(c => c.COLUMN_NAME));

  if (!deptColSet.has("supervisor_id")) {
    await pool.query(
      "ALTER TABLE departments ADD COLUMN supervisor_id BIGINT UNSIGNED NULL AFTER department_name"
    );
    await pool.query(
      "ALTER TABLE departments ADD CONSTRAINT fk_departments_supervisor FOREIGN KEY (supervisor_id) REFERENCES users(user_id) ON DELETE SET NULL"
    );
    console.log("Added supervisor_id column with FK to departments table.");
  }

  if (!deptColSet.has("base_priority")) {
    await pool.query(
      "ALTER TABLE departments ADD COLUMN base_priority DECIMAL(6,2) NOT NULL DEFAULT 50.00 AFTER sla_hours"
    );
    console.log("Added base_priority column to departments table.");
  }

  // 4. Provision Distinct Supervisors for each department and a sample Municipal Officer
  const passwordHash = await bcrypt.hash(demoPassword, 12);

  const supervisorsToSeed = [
    {
      name: "North Zone Supervisor (Roads)",
      email: "supervisor.north@civicissue.local",
      phone: "9000000002",
      role: "SUPERVISOR",
      deptName: "Roads & Infrastructure",
      basePriority: 60.00
    },
    {
      name: "Water Supply Supervisor",
      email: "supervisor.water@civicissue.local",
      phone: "9000000010",
      role: "SUPERVISOR",
      deptName: "Water Supply",
      basePriority: 70.00
    },
    {
      name: "Sanitation Supervisor",
      email: "supervisor.sanitation@civicissue.local",
      phone: "9000000011",
      role: "SUPERVISOR",
      deptName: "Sanitation",
      basePriority: 55.00
    },
    {
      name: "Street Lighting Supervisor",
      email: "supervisor.lighting@civicissue.local",
      phone: "9000000012",
      role: "SUPERVISOR",
      deptName: "Street Lighting",
      basePriority: 45.00
    },
    {
      name: "Public Health Supervisor",
      email: "supervisor.health@civicissue.local",
      phone: "9000000013",
      role: "SUPERVISOR",
      deptName: "Public Health",
      basePriority: 65.00
    }
  ];

  // Also seed a Municipal Officer
  const officersToSeed = [
    {
      name: "Municipal Officer (Civic Works)",
      email: "muni.officer@civicissue.local",
      phone: "9000000020",
      role: "MUNICIPAL_OFFICER",
      deptName: "Roads & Infrastructure"
    }
  ];

  for (const s of supervisorsToSeed) {
    // 1. Get or create department
    const [depts] = await pool.query(
      "SELECT department_id FROM departments WHERE department_name = ? LIMIT 1",
      [s.deptName]
    );
    let deptId = depts.length ? depts[0].department_id : null;
    if (!deptId) {
      const [newDept] = await pool.query(
        "INSERT INTO departments (department_name, sla_hours, base_priority) VALUES (?, 48, ?)",
        [s.deptName, s.basePriority]
      );
      deptId = newDept.insertId;
    } else {
      await pool.query(
        "UPDATE departments SET base_priority = ? WHERE department_id = ?",
        [s.basePriority, deptId]
      );
    }

    // 2. Insert or update supervisor user
    await pool.query(
      `INSERT INTO users (role_name, department_id, name, email, phone, password_hash, address)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE 
         role_name = VALUES(role_name),
         department_id = VALUES(department_id),
         name = VALUES(name),
         phone = VALUES(phone)`,
      [s.role, deptId, s.name, s.email, s.phone, passwordHash, "Hubballi-Dharwad Municipal Corporation"]
    );

    // 3. Link supervisor to department
    const [uRows] = await pool.query("SELECT user_id FROM users WHERE email = ? LIMIT 1", [s.email]);
    if (uRows.length) {
      const supervisorId = uRows[0].user_id;
      await pool.query(
        "UPDATE departments SET supervisor_id = ? WHERE department_id = ?",
        [supervisorId, deptId]
      );
    }
  }

  for (const off of officersToSeed) {
    const [depts] = await pool.query(
      "SELECT department_id FROM departments WHERE department_name = ? LIMIT 1",
      [off.deptName]
    );
    const deptId = depts.length ? depts[0].department_id : null;
    await pool.query(
      `INSERT INTO users (role_name, department_id, name, email, phone, password_hash, address)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE 
         role_name = VALUES(role_name),
         department_id = VALUES(department_id),
         name = VALUES(name),
         phone = VALUES(phone)`,
      [off.role, deptId, off.name, off.email, off.phone, passwordHash, "HDMC Civic Works Zone 1"]
    );
  }

  // Verify departments and supervisors
  const [report] = await pool.query(
    `SELECT d.department_id, d.department_name, d.sla_hours, d.base_priority,
            u.user_id AS supervisor_id, u.name AS supervisor_name, u.email AS supervisor_email
     FROM departments d
     LEFT JOIN users u ON d.supervisor_id = u.user_id
     ORDER BY d.department_id ASC`
  );

  console.log("Departments configured with distinct supervisors and base priority:");
  console.table(report);

  console.log("Migration complete.");
}

runMigration()
  .then(async () => {
    await pool.end();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error("Migration failed:", err);
    await pool.end();
    process.exit(1);
  });
