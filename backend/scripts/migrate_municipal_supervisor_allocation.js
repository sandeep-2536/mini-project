import dotenv from "dotenv";
import pool from "../src/config/db.js";

dotenv.config();

async function columnExists(connection, tableName, columnName) {
  const [rows] = await connection.execute(
    `SELECT COUNT(*) AS count FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
    [tableName, columnName]
  );
  return Number(rows[0].count) > 0;
}

async function tableExists(connection, tableName) {
  const [rows] = await connection.execute(
    `SELECT COUNT(*) AS count FROM information_schema.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?`,
    [tableName]
  );
  return Number(rows[0].count) > 0;
}

async function migrate() {
  const connection = await pool.getConnection();
  try {
    const hasColumn = await columnExists(connection, "complaints", "assigned_supervisor_id");
    if (!hasColumn) {
      await connection.query(
        "ALTER TABLE complaints ADD COLUMN assigned_supervisor_id BIGINT UNSIGNED NULL AFTER assessed_by"
      );
      console.log("Added complaints.assigned_supervisor_id");
    } else {
      console.log("complaints.assigned_supervisor_id already exists");
    }

    if (!(await tableExists(connection, "complaint_supervisor_assignments"))) {
      await connection.query(`
        CREATE TABLE complaint_supervisor_assignments (
          allocation_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
          complaint_id BIGINT UNSIGNED NOT NULL,
          supervisor_id BIGINT UNSIGNED NOT NULL,
          assigned_by BIGINT UNSIGNED NULL,
          remarks TEXT NULL,
          assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (allocation_id),
          KEY idx_csa_complaint (complaint_id),
          KEY idx_csa_supervisor (supervisor_id),
          KEY idx_csa_assigned_by (assigned_by),
          CONSTRAINT fk_csa_complaint FOREIGN KEY (complaint_id) REFERENCES complaints(complaint_id),
          CONSTRAINT fk_csa_supervisor FOREIGN KEY (supervisor_id) REFERENCES users(user_id),
          CONSTRAINT fk_csa_assigned_by FOREIGN KEY (assigned_by) REFERENCES users(user_id) ON DELETE SET NULL
        ) ENGINE=InnoDB
      `);
      console.log("Created complaint_supervisor_assignments");
    } else {
      console.log("complaint_supervisor_assignments already exists");
    }

    const indexRows = await connection.execute(
      `SELECT COUNT(*) AS count FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'complaints' AND INDEX_NAME = 'idx_complaints_assigned_supervisor'`
    );
    if (Number(indexRows[0][0].count) === 0) {
      await connection.query("CREATE INDEX idx_complaints_assigned_supervisor ON complaints (assigned_supervisor_id)");
      console.log("Created supervisor lookup index");
    }
    console.log("Municipal supervisor allocation migration completed. Existing records were preserved.");
  } finally {
    connection.release();
    await pool.end();
  }
}

migrate().catch((error) => {
  console.error("Municipal allocation migration failed:", error);
  process.exitCode = 1;
});
