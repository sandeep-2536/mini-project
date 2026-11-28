import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import pool from "../src/config/db.js";

dotenv.config();

const newPassword = "Civic@12345";

async function updateEmailsAndPasswords() {
  console.log("Updating database accounts from @nagrikvoice.local to @civicissue.local...");
  const hash = await bcrypt.hash(newPassword, 12);

  // Update emails replacing @nagrikvoice.local with @civicissue.local
  await pool.query(
    "UPDATE users SET email = REPLACE(email, '@nagrikvoice.local', '@civicissue.local'), password_hash = ? WHERE email LIKE '%@nagrikvoice.local' OR email LIKE '%@civicissue.local'",
    [hash]
  );

  // Also update citizen passwords so Civic@12345 works everywhere
  await pool.query(
    "UPDATE users SET password_hash = ? WHERE email IN ('citizen1@example.com', 'citizen2@example.com', 'citizen3@example.com')",
    [hash]
  );

  const [users] = await pool.query(
    "SELECT user_id, role_name, name, email FROM users ORDER BY user_id ASC"
  );
  console.log("Updated accounts:");
  console.table(users);
}

updateEmailsAndPasswords()
  .then(async () => {
    await pool.end();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error("Update failed:", err);
    await pool.end();
    process.exit(1);
  });
