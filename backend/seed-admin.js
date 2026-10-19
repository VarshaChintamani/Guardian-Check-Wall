
require("dotenv").config();

const bcrypt = require("bcryptjs");
const pool = require("./db");

async function seedAdmin() {
  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;

  if (!ADMIN_NAME || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
    throw new Error(
      "Set ADMIN_NAME, ADMIN_EMAIL and ADMIN_PASSWORD in .env"
    );
  }

  if (ADMIN_PASSWORD.length < 12) {
    throw new Error("Use an admin password of at least 12 characters.");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);

    const result = await client.query(
      `INSERT INTO users (full_name, email, password_hash, role)
       VALUES ($1, LOWER($2), $3, 'admin')
       ON CONFLICT (email)
       DO UPDATE SET
         full_name = EXCLUDED.full_name,
         password_hash = EXCLUDED.password_hash,
         role = 'admin',
         is_active = TRUE,
         updated_at = NOW()
       RETURNING id, full_name, email, role`,
      [ADMIN_NAME, ADMIN_EMAIL, passwordHash]
    );

    const admin = result.rows[0];

    // Admin access is still checked on the server.
    // Explicit permission rows are created for each company.
    await client.query(
      `INSERT INTO access_permissions
         (user_id, company_id, can_access, granted_by)
       SELECT $1, id, TRUE, $1
       FROM companies
       ON CONFLICT (user_id, company_id)
       DO UPDATE SET
         can_access = TRUE,
         granted_by = EXCLUDED.granted_by,
         updated_at = NOW()`,
      [admin.id]
    );

    await client.query("COMMIT");

    console.log("Admin account ready:", {
      id: admin.id,
      email: admin.email,
      role: admin.role,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

seedAdmin().catch((error) => {
  console.error("Admin setup failed:", error.message);
  process.exitCode = 1;
});
