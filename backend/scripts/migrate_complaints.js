import dotenv from "dotenv";
import pool from "../src/config/db.js";
dotenv.config();

async function migrate() {
  const [existingCols] = await pool.query(
    "SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'complaints'"
  );
  const colSet = new Set(existingCols.map(c => c.COLUMN_NAME));

  const columnsToAdd = [
    { name: "title", sql: "ALTER TABLE complaints ADD COLUMN title VARCHAR(255) NULL AFTER location_id" },
    { name: "category", sql: "ALTER TABLE complaints ADD COLUMN category VARCHAR(100) NULL AFTER title" },
    { name: "evidence", sql: "ALTER TABLE complaints ADD COLUMN evidence JSON NULL AFTER description" },
    { name: "severity", sql: "ALTER TABLE complaints ADD COLUMN severity TINYINT UNSIGNED NULL DEFAULT 3 AFTER priority_score" },
    { name: "impact", sql: "ALTER TABLE complaints ADD COLUMN impact TINYINT UNSIGNED NULL DEFAULT 3 AFTER severity" },
    { name: "urgency", sql: "ALTER TABLE complaints ADD COLUMN urgency TINYINT UNSIGNED NULL DEFAULT 3 AFTER impact" },
    { name: "supervisor_notes", sql: "ALTER TABLE complaints ADD COLUMN supervisor_notes TEXT NULL AFTER urgency" },
    { name: "supervisor_assessed_at", sql: "ALTER TABLE complaints ADD COLUMN supervisor_assessed_at DATETIME NULL AFTER supervisor_notes" }
  ];

  for (const item of columnsToAdd) {
    if (!colSet.has(item.name)) {
      await pool.query(item.sql);
      console.log(`Added column ${item.name} to complaints table.`);
    } else {
      console.log(`Column ${item.name} already exists.`);
    }
  }

  const [cols] = await pool.query("DESCRIBE complaints");
  console.log("Complaints table fields:", cols.map(c => c.Field));
}

migrate()
  .then(() => {
    console.log("Migration successful.");
    process.exit(0);
  })
  .catch((err) => {
    console.error("Migration failed:", err);
    process.exit(1);
  });
