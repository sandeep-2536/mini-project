import dotenv from "dotenv";
import pool from "../src/config/db.js";

dotenv.config();

async function run() {
  const [cols] = await pool.query(
    "SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'resolution_verification'"
  );
  const colSet = new Set(cols.map(c => c.COLUMN_NAME));
  if (!colSet.has("supervisor_remarks")) {
    await pool.query(
      "ALTER TABLE resolution_verification ADD COLUMN supervisor_remarks TEXT NULL AFTER verification_status"
    );
    console.log("Added supervisor_remarks column to resolution_verification table.");
  } else {
    console.log("supervisor_remarks column already exists.");
  }

  const [finalCols] = await pool.query("DESCRIBE resolution_verification");
  console.log("Columns:", finalCols.map(c => c.Field));
}

run()
  .then(async () => {
    await pool.end();
    process.exit(0);
  })
  .catch(async (e) => {
    console.error(e);
    await pool.end();
    process.exit(1);
  });
