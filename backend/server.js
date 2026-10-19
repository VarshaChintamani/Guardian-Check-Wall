
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");
const pool = require("./db");

const app = express();
const PORT = Number(process.env.PORT || 5000);
const isProduction = process.env.NODE_ENV === "production";
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  throw new Error("SESSION_SECRET must contain at least 32 characters.");
}

if (isProduction && !FRONTEND_URL.startsWith("https://")) {
  throw new Error("Production FRONTEND_URL must use HTTPS.");
}

app.disable("x-powered-by");

if (isProduction) {
  // Set this only when deployed behind one trusted proxy.
  app.set("trust proxy", 1);
}

app.use(helmet());

app.use(
  cors({
    origin: FRONTEND_URL,
    credentials: true,
    methods: ["GET", "POST"],
    allowedHeaders: ["Content-Type"],
  })
);

app.use(express.json({ limit: "10kb" }));

// Reject cross-origin state-changing requests.
// Requests without an Origin header can be used by trusted non-browser clients;
// those clients must still authenticate.
app.use((req, res, next) => {
  if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    const origin = req.get("origin");

    if (origin && origin !== FRONTEND_URL) {
      return res.status(403).json({ message: "Origin not allowed." });
    }
  }

  next();
});

const sessionCookieName = isProduction ? "__Host-gw.sid" : "gw.sid";

app.use(
  session({
    name: sessionCookieName,
    store: new PgSession({
      pool,
      tableName: "user_sessions",
      createTableIfMissing: true,
      pruneSessionInterval: 15 * 60,
    }),
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      maxAge: 1000 * 60 * 60 * 8,
      path: "/",
    },
  })
);

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many login attempts. Try again later." },
});

function requireAuth(req, res, next) {
  if (!req.session.user) {
    return res.status(401).json({ message: "Please log in." });
  }

  next();
}

// Health check: confirms the API and database are available.
app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", database: "connected" });
  } catch (error) {
    console.error("Health check failed:", error.message);
    res.status(503).json({ status: "error", database: "unavailable" });
  }
});

// Login: verify credentials and rotate the session ID.
app.post("/auth/login", loginLimiter, async (req, res, next) => {
  try {
    const email =
      typeof req.body.email === "string"
        ? req.body.email.trim().toLowerCase()
        : "";
    const password =
      typeof req.body.password === "string" ? req.body.password : "";

    if (!email || !password || email.length > 255 || password.length > 1024) {
      return res.status(400).json({ message: "Enter a valid email and password." });
    }

    const result = await pool.query(
      `SELECT id, full_name, email, password_hash, role, is_active
       FROM users
       WHERE email = $1`,
      [email]
    );

    const user = result.rows[0];

    // Use the same public error for unknown, inactive, and wrong-password users.
    const passwordMatches = user
      ? await bcrypt.compare(password, user.password_hash)
      : false;

    if (!user || !user.is_active || !passwordMatches) {
      return res.status(401).json({ message: "Invalid email or password." });
    }

    req.session.regenerate((error) => {
      if (error) return next(error);

      req.session.user = {
        id: user.id,
        name: user.full_name,
        email: user.email,
        role: user.role,
      };

      req.session.save((saveError) => {
        if (saveError) return next(saveError);

        res.json({ user: req.session.user });
      });
    });
  } catch (error) {
    next(error);
  }
});

// Restore the logged-in user after a page refresh.
app.get("/auth/me", requireAuth, (req, res) => {
  res.json({ user: req.session.user });
});

// Logout: destroy the server-side session and clear its cookie.
app.post("/auth/logout", requireAuth, (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);

    res.clearCookie(sessionCookieName, {
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      path: "/",
    });

    res.json({ message: "Logged out successfully." });
  });
});

// Return audit records to authenticated users.
app.get("/audit-logs", requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
         a.id,
         a.user_id,
         COALESCE(u.full_name, 'Deleted user') AS user_name,
         COALESCE(c.name, 'Deleted company') AS company,
         COALESCE(c.sector, 'Unknown') AS class_name,
         a.action,
         a.outcome,
         a.reason,
         a.request_id,
         a.accessed_at
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.user_id
       LEFT JOIN companies c ON c.id = a.company_id
       ORDER BY a.accessed_at DESC, a.id DESC
       LIMIT 200`
    );

    res.json(result.rows);
  } catch (error) {
    next(error);
  }
});

// Access requests: company permissions are checked on the server.
app.post("/access-vault", requireAuth, async (req, res, next) => {
  const companyId = Number(req.body.companyId);
  const userId = req.session.user.id;

  if (!Number.isSafeInteger(companyId) || companyId < 1) {
    return res.status(400).json({ message: "A valid companyId is required." });
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const companyResult = await client.query(
      `SELECT id, name, is_active
       FROM companies
       WHERE id = $1`,
      [companyId]
    );

    const company = companyResult.rows[0];

    let allowed = false;
    let reason = "Permission not granted.";

    if (!company) {
      reason = "Company not found.";
    } else if (!company.is_active) {
      reason = "Company is inactive.";
    } else {
      const permissionResult = await client.query(
        `SELECT can_access
         FROM access_permissions
         WHERE user_id = $1 AND company_id = $2`,
        [userId, companyId]
      );

      allowed = permissionResult.rows[0]?.can_access === true;

      if (allowed) {
        reason = "Permission granted.";
      }
    }

    const outcome = allowed ? "GRANTED" : "DENIED";

    await client.query(
      `INSERT INTO audit_logs
         (user_id, company_id, action, outcome, reason, request_id)
       VALUES ($1, $2, 'ACCESS_REQUEST', $3, $4, gen_random_uuid())`,
      [userId, company ? company.id : null, outcome, reason]
    );

    await client.query("COMMIT");

    if (!allowed) {
      return res.status(403).json({ message: reason });
    }

    // This demo authorizes a request. It does not retrieve a real vault or IP.
    res.json({
      message: `Access request authorized for ${company.name}.`,
      company: company.name,
      outcome,
    });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    next(error);
  } finally {
    client.release();
  }
});

// Do not expose internal database errors to clients.
app.use((error, req, res, next) => {
  console.error("API error:", error.message);

  if (res.headersSent) return next(error);

  res.status(500).json({ message: "An internal server error occurred." });
});

const server = app.listen(PORT, () => {
  console.log(`GuardianWall API running on http://localhost:${PORT}`);
});

async function shutdown() {
  server.close(async () => {
    try {
      await pool.end();
      process.exit(0);
    } catch (error) {
      console.error("Shutdown error:", error.message);
      process.exit(1);
    }
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
