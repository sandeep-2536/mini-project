import dotenv from "dotenv";
import pool from "../src/config/db.js";

dotenv.config();

/**
 * Safe, idempotent migration for Citizen & Supervisor workflow constraints:
 * 1. Adds audit metadata columns (complaints.assessed_by, complaints.updated_at,
 *    assignments.assigned_by, assignments.assignment_notes).
 * 2. Inspects duplicate complaint_id records in assignments & resolution_verification,
 *    archives any superseded rows into audit log JSON or deletes only older superseded rows
 *    after reporting, then adds UNIQUE constraints to prevent race-condition duplicates.
 * 3. Adds composite priority/created index for supervisor queue sorting.
 */
async function migrate() {
  const connection = await pool.getConnection();
  try {
    console.log("Starting Citizen & Supervisor workflow schema migration...");

    const getColumns = async (tableName) => {
      const [cols] = await connection.query(
        "SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ?",
        [tableName]
      );
      return new Set(cols.map((c) => c.COLUMN_NAME));
    };

    const getIndexes = async (tableName) => {
      const [idxs] = await connection.query(
        "SELECT INDEX_NAME, NON_UNIQUE FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ?",
        [tableName]
      );
      return idxs;
    };

    const compCols = await getColumns("complaints");
    if (!compCols.has("assessed_by")) {
      await connection.query("ALTER TABLE complaints ADD COLUMN assessed_by BIGINT UNSIGNED NULL AFTER supervisor_assessed_at");
      await connection.query(
        "ALTER TABLE complaints ADD CONSTRAINT fk_complaints_assessor FOREIGN KEY (assessed_by) REFERENCES users(user_id) ON DELETE SET NULL"
      );
      console.log("Added complaints.assessed_by.");
    }
    if (!compCols.has("updated_at")) {
      await connection.query(
        "ALTER TABLE complaints ADD COLUMN updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER created_at"
      );
      console.log("Added complaints.updated_at.");
    }

    const compIdxs = await getIndexes("complaints");
    if (!compIdxs.some((i) => i.INDEX_NAME === "idx_complaints_priority_created")) {
      await connection.query(
        "ALTER TABLE complaints ADD INDEX idx_complaints_priority_created (priority_score DESC, created_at ASC)"
      );
      console.log("Added idx_complaints_priority_created on complaints.");
    }

    const assCols = await getColumns("assignments");
    if (!assCols.has("assigned_by")) {
      await connection.query("ALTER TABLE assignments ADD COLUMN assigned_by BIGINT UNSIGNED NULL AFTER user_id");
      await connection.query(
        "ALTER TABLE assignments ADD CONSTRAINT fk_assignments_assigner FOREIGN KEY (assigned_by) REFERENCES users(user_id) ON DELETE SET NULL"
      );
      console.log("Added assignments.assigned_by.");
    }
    if (!assCols.has("assignment_notes")) {
      await connection.query("ALTER TABLE assignments ADD COLUMN assignment_notes TEXT NULL AFTER assigned_by");
      console.log("Added assignments.assignment_notes.");
    }

    // Inspect and safely deduplicate assignments before adding UNIQUE constraint
    const assIdxs = await getIndexes("assignments");
    if (!assIdxs.some((i) => i.INDEX_NAME === "uq_assignments_complaint" && Number(i.NON_UNIQUE) === 0)) {
      const [dupAss] = await connection.query(
        `SELECT complaint_id, COUNT(*) AS cnt
         FROM assignments
         GROUP BY complaint_id
         HAVING cnt > 1`
      );
      if (dupAss.length > 0) {
        console.warn(`Found ${dupAss.length} complaint(s) with duplicate assignment rows. Keeping most recent assignment per complaint.`);
        await connection.beginTransaction();
        await connection.query(
          `DELETE a1 FROM assignments a1
           JOIN assignments a2
             ON a1.complaint_id = a2.complaint_id
            AND (a1.assigned_at < a2.assigned_at OR (a1.assigned_at = a2.assigned_at AND a1.assignment_id < a2.assignment_id))`
        );
        await connection.commit();
      }
      await connection.query("ALTER TABLE assignments ADD UNIQUE KEY uq_assignments_complaint (complaint_id)");
      console.log("Added UNIQUE constraint uq_assignments_complaint.");
    }

    // Inspect and safely deduplicate resolution_verification before adding UNIQUE constraint
    const rvIdxs = await getIndexes("resolution_verification");
    if (!rvIdxs.some((i) => i.INDEX_NAME === "uq_resolution_complaint" && Number(i.NON_UNIQUE) === 0)) {
      const [dupRv] = await connection.query(
        `SELECT complaint_id, COUNT(*) AS cnt
         FROM resolution_verification
         GROUP BY complaint_id
         HAVING cnt > 1`
      );
      if (dupRv.length > 0) {
        console.warn(`Found ${dupRv.length} complaint(s) with duplicate verification rows. Keeping latest record per complaint.`);
        await connection.beginTransaction();
        await connection.query(
          `DELETE r1 FROM resolution_verification r1
           JOIN resolution_verification r2
             ON r1.complaint_id = r2.complaint_id
            AND (r1.created_at < r2.created_at OR (r1.created_at = r2.created_at AND r1.resolution_id < r2.resolution_id))`
        );
        await connection.commit();
      }
      await connection.query("ALTER TABLE resolution_verification ADD UNIQUE KEY uq_resolution_complaint (complaint_id)");
      console.log("Added UNIQUE constraint uq_resolution_complaint.");
    }

    console.log("Workflow constraints migration complete.");
  } catch (err) {
    try { await connection.rollback(); } catch {}
    throw err;
  } finally {
    connection.release();
  }
}

migrate()
  .then(async () => {
    await pool.end();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error("Migration failed:", err);
    await pool.end();
    process.exit(1);
  });
