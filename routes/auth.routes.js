const express = require("express");
const router = express.Router();
const crypto = require("crypto");
const { Resend } = require("resend");
const { verifyPassword, hashPassword, hashToken } = require("./utils");
const { pool } = require("../db");

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;

// POST /api/auth/signup
router.post("/signup", async (req, res) => {
  const client = await pool.connect();

  try {
    const { fullName, matricNumber, faculty, department, phone, email, password } = req.body || {};

    if (!fullName || !matricNumber || !faculty || !department || !phone || !email || !password) {
      return res.status(400).json({
        success: false,
        message: "All student verification fields are required."
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const normalizedMatric = String(matricNumber).trim().toUpperCase();
    const id = `stu-${Date.now()}`;
    const passwordHash = hashPassword(password);

    const existing = await client.query(
      `SELECT id FROM students WHERE LOWER(email) = $1 LIMIT 1`,
      [normalizedEmail]
    );

    if (existing.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: "A student account with this email already exists."
      });
    }

    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    await client.query("BEGIN");

    const { rows } = await client.query(
      `
      INSERT INTO students (
        id,
        verified,
        verified_at,
        verified_by,
        email_verified,
        email_verified_at,
        name,
        email,
        matric_number,
        faculty,
        department,
        phone_number,
        password_hash,
        wallet_balance,
        opay_connected
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
      RETURNING
        id,
        verified,
        verified_at,
        verified_by,
        email_verified,
        email_verified_at,
        name,
        email,
        matric_number,
        faculty,
        department,
        phone_number,
        wallet_balance,
        opay_connected,
        created_at
      `,
      [
        id,
        false,
        null,
        null,
        false,
        null,
        String(fullName).trim(),
        normalizedEmail,
        normalizedMatric,
        String(faculty).trim(),
        String(department).trim(),
        String(phone).trim(),
        passwordHash,
        0,
        false
      ]
    );

    await client.query(
      `
      UPDATE email_verification_tokens
      SET used_at = NOW()
      WHERE student_id = $1 AND used_at IS NULL
      `,
      [id]
    );

    await client.query(
      `
      INSERT INTO email_verification_tokens (student_id, token_hash, expires_at)
      VALUES ($1, $2, $3)
      `,
      [id, tokenHash, expiresAt]
    );

    await client.query("COMMIT");

    const appBaseUrl = process.env.APP_BASE_URL || "http://localhost:3000";
    const verifyUrl = `${appBaseUrl}/verify-email.html?token=${encodeURIComponent(rawToken)}`;

    let emailSent = true;
    try {
      await sendVerificationEmail({ to: normalizedEmail, verifyUrl });
    } catch (emailErr) {
      emailSent = false;
      console.error("Failed to send verification email on signup:", emailErr);
    }

    const row = rows[0];
    const studentRecord = {
      id: row.id,
      fullName: row.name,
      matricNumber: row.matric_number,
      faculty: row.faculty,
      department: row.department,
      phone: row.phone_number,
      email: row.email,
      verified: row.verified,
      verifiedAt: row.verified_at,
      verifiedBy: row.verified_by,
      emailVerified: Boolean(row.email_verified),
      emailVerifiedAt: row.email_verified_at,
      walletBalance: Number(row.wallet_balance),
      opayConnected: row.opay_connected,
      createdAt: row.created_at
    };

    return res.status(201).json({
      success: true,
      requiresVerification: true,
      emailSent,
      message: emailSent
        ? "Account created. Check your email to verify your address before signing in."
        : "Account created, but we couldn't send the verification email right now. Use resend on the sign-in page.",
      student: studentRecord
    });
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {}

    if (err.code === "23505") {
      return res.status(409).json({
        success: false,
        message: "A student account with this email already exists."
      });
    }

    console.error("Error registering student:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to register student."
    });
  } finally {
    client.release();
  }
});

// POST /api/auth/signin
router.post("/signin", async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Please enter both your email and password."
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    const { rows } = await pool.query(
      `
      SELECT
        id,
        verified,
        verified_at,
        verified_by,
        email_verified,
        name,
        email,
        matric_number,
        faculty,
        department,
        phone_number,
        password_hash,
        wallet_balance,
        opay_connected,
        created_at
      FROM students
      WHERE LOWER(email) = $1
      LIMIT 1
      `,
      [normalizedEmail]
    );

    if (rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: "No account found with that email. Please complete student verification first."
      });
    }

    const row = rows[0];

    if (!row.password_hash || !verifyPassword(password, row.password_hash)) {
      return res.status(401).json({
        success: false,
        message: "Incorrect password. Please try again."
      });
    }

    if (!row.email_verified) {
      return res.status(403).json({
        success: false,
        code: "EMAIL_NOT_VERIFIED",
        message: "Please verify your email address before signing in."
      });
    }

    const safeStudent = {
      id: row.id,
      fullName: row.name,
      matricNumber: row.matric_number,
      faculty: row.faculty,
      department: row.department,
      phone: row.phone_number,
      email: row.email,
      verified: Boolean(row.verified),
      verifiedAt: row.verified_at,
      verifiedBy: row.verified_by,
      walletBalance: Number(row.wallet_balance),
      opayConnected: Boolean(row.opay_connected),
      createdAt: row.created_at
    };

    return res.json({
      success: true,
      message: `Welcome back, ${safeStudent.fullName}!`,
      student: safeStudent
    });
  } catch (err) {
    console.error("Error during sign-in:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to sign in. Please try again."
    });
  }
});

async function sendVerificationEmail({ to, verifyUrl }) {
  if (!resend) {
    if (process.env.NODE_ENV !== "production") {
      console.log(`[DEV] Email verification link for ${to}: ${verifyUrl}`);
      return;
    }
    throw new Error("RESEND_API_KEY is not configured.");
  }

  const from = process.env.EMAIL_FROM || "Campus Ehizi <onboarding@resend.dev>";

  const { data, error } = await resend.emails.send({
    from,
    to,
    subject: "Verify your Campus Ehizi email",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #0f172a;">
        <h2 style="margin-bottom: 8px;">Confirm your email address</h2>
        <p style="line-height: 1.5; color: #334155;">
          Thanks for signing up for Campus Ehizi. Click the button below to verify your university email and activate your account. This link expires in 24 hours.
        </p>
        <p style="margin: 24px 0;">
          <a
            href="${verifyUrl}"
            style="display: inline-block; padding: 12px 20px; background: #2563eb; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 600;"
          >
            Verify Email
          </a>
        </p>
        <p style="font-size: 13px; color: #64748b; line-height: 1.5;">
          Or copy and paste this link:<br />
          <a href="${verifyUrl}" style="color: #2563eb;">${verifyUrl}</a>
        </p>
      </div>
    `
  });

  if (error) {
    throw new Error(`Resend error: ${error.message}`);
  }
  return data;
}

// POST /api/auth/verify-email
router.post("/verify-email", async (req, res) => {
  const client = await pool.connect();

  try {
    const rawToken = String(req.body?.token || "").trim();
    if (!rawToken) {
      return res.status(400).json({
        success: false,
        message: "Verification token is missing."
      });
    }

    const tokenHash = hashToken(rawToken);

    await client.query("BEGIN");

    const { rows } = await client.query(
      `
      SELECT id, student_id, expires_at, used_at
      FROM email_verification_tokens
      WHERE token_hash = $1
      FOR UPDATE
      LIMIT 1
      `,
      [tokenHash]
    );

    const record = rows[0];
    if (!record || record.used_at || new Date(record.expires_at) <= new Date()) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        success: false,
        message: "This verification link is invalid or has expired."
      });
    }

    await client.query(
      `
      UPDATE students
      SET email_verified = TRUE, email_verified_at = NOW()
      WHERE id = $1
      `,
      [record.student_id]
    );

    await client.query(
      `UPDATE email_verification_tokens SET used_at = NOW() WHERE id = $1`,
      [record.id]
    );

    await client.query("COMMIT");

    return res.json({
      success: true,
      message: "Email verified! You can now sign in."
    });
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {}

    console.error("Error verifying email:", err);
    return res.status(500).json({
      success: false,
      message: "Could not verify email."
    });
  } finally {
    client.release();
  }
});

// POST /api/auth/resend-verification
router.post("/resend-verification", async (req, res) => {
  const client = await pool.connect();

  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Please enter your university email address."
      });
    }

    const genericSuccess = {
      success: true,
      message: "If an unverified account exists for that email, a new verification link has been sent."
    };

    const { rows: studentRows } = await client.query(
      `
      SELECT id, email, email_verified
      FROM students
      WHERE LOWER(email) = $1
      LIMIT 1
      `,
      [email]
    );

    if (studentRows.length === 0 || studentRows[0].email_verified) {
      return res.json(genericSuccess);
    }

    const student = studentRows[0];
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours

    await client.query("BEGIN");

    await client.query(
      `
      UPDATE email_verification_tokens
      SET used_at = NOW()
      WHERE student_id = $1 AND used_at IS NULL
      `,
      [student.id]
    );

    await client.query(
      `
      INSERT INTO email_verification_tokens (student_id, token_hash, expires_at)
      VALUES ($1, $2, $3)
      `,
      [student.id, tokenHash, expiresAt]
    );

    await client.query("COMMIT");

    const appBaseUrl = process.env.APP_BASE_URL || "http://localhost:3000";
    const verifyUrl = `${appBaseUrl}/verify-email.html?token=${encodeURIComponent(rawToken)}`;

    await sendVerificationEmail({ to: student.email, verifyUrl });

    return res.json(genericSuccess);
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {}

    console.error("Error in resend-verification:", err);
    return res.status(500).json({
      success: false,
      message: "Could not resend verification email right now."
    });
  } finally {
    client.release();
  }
});

async function sendPasswordResetEmail({ to, resetUrl }) {
  if (!resend) {
    if (process.env.NODE_ENV !== "production") {
      console.log(`[DEV] Password reset link for ${to}: ${resetUrl}`);
      return;
    }
    throw new Error("RESEND_API_KEY is not configured.");
  }

  const from = process.env.EMAIL_FROM || "Campus Ehizi <onboarding@resend.dev>";

  const { data, error } = await resend.emails.send({
    from,
    to,
    subject: "Reset your Campus Ehizi password",
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #0f172a;">
        <h2 style="margin-bottom: 8px;">Reset your password</h2>
        <p style="line-height: 1.5; color: #334155;">
          We received a request to reset your Campus Ehizi password. Click the button below to choose a new one. This link expires in 20 minutes.
        </p>
        <p style="margin: 24px 0;">
          <a
            href="${resetUrl}"
            style="display: inline-block; padding: 12px 20px; background: #2563eb; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 600;"
          >
            Reset Password
          </a>
        </p>
        <p style="font-size: 13px; color: #64748b; line-height: 1.5;">
          If the button doesn't work, copy and paste this link into your browser:<br />
          <a href="${resetUrl}" style="color: #2563eb;">${resetUrl}</a>
        </p>
        <p style="font-size: 12px; color: #94a3b8; margin-top: 24px;">
          If you didn't request this, you can safely ignore this email.
        </p>
      </div>
    `
  });

  if (error) {
    throw new Error(`Resend error: ${error.message}`);
  }

  return data;
}

// POST /api/auth/forgot-password
router.post("/forgot-password", async (req, res) => {
  const client = await pool.connect();

  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Please enter your university email address."
      });
    }

    const genericSuccess = {
      success: true,
      message: "If an account exists for that email, a reset link has been sent."
    };

    const { rows: studentRows } = await client.query(
      `SELECT id, email FROM students WHERE LOWER(email) = $1 LIMIT 1`,
      [email]
    );

    if (studentRows.length === 0) {
      return res.json(genericSuccess);
    }

    const student = studentRows[0];
    const rawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 20 * 60 * 1000); // 20 minutes

    await client.query("BEGIN");

    // Invalidate any prior unused reset tokens for this student
    await client.query(
      `
      UPDATE password_reset_tokens
      SET used_at = NOW()
      WHERE student_id = $1 AND used_at IS NULL
      `,
      [student.id]
    );

    await client.query(
      `
      INSERT INTO password_reset_tokens (student_id, token_hash, expires_at)
      VALUES ($1, $2, $3)
      `,
      [student.id, tokenHash, expiresAt]
    );

    await client.query("COMMIT");

    const appBaseUrl = process.env.APP_BASE_URL || "http://localhost:3000";
    const resetUrl = `${appBaseUrl}/reset-password.html?token=${encodeURIComponent(rawToken)}`;

    await sendPasswordResetEmail({ to: student.email, resetUrl });

    return res.json(genericSuccess);
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {}

    console.error("Error in forgot-password:", err);
    return res.status(500).json({
      success: false,
      message: "Could not process password reset request."
    });
  } finally {
    client.release();
  }
});

// POST /api/auth/reset-password
router.post("/reset-password", async (req, res) => {
  const client = await pool.connect();

  try {
    const rawToken = String(req.body?.token || "").trim();
    const newPassword = String(req.body?.newPassword || "");

    if (!rawToken) {
      return res.status(400).json({
        success: false,
        message: "Reset token is missing."
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: "Password must be at least 8 characters long."
      });
    }

    const tokenHash = hashToken(rawToken);
    const nextPasswordHash = hashPassword(newPassword);

    await client.query("BEGIN");

    const { rows: tokenRows } = await client.query(
      `
      SELECT id, student_id, expires_at, used_at
      FROM password_reset_tokens
      WHERE token_hash = $1
      FOR UPDATE
      LIMIT 1
      `,
      [tokenHash]
    );

    const record = tokenRows[0];
    if (!record || record.used_at || new Date(record.expires_at) <= new Date()) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        success: false,
        message: "This reset link is invalid or has expired."
      });
    }

    await client.query(
      `UPDATE students SET password_hash = $2 WHERE id = $1`,
      [record.student_id, nextPasswordHash]
    );

    await client.query(
      `UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1`,
      [record.id]
    );

    await client.query("COMMIT");

    return res.json({
      success: true,
      message: "Password updated. You can now sign in."
    });
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {}

    console.error("Error in reset-password:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to reset password."
    });
  } finally {
    client.release();
  }
});

// DELETE /api/auth/account/:id 
router.delete("/account/:id", async (req, res) => {
  const client = await pool.connect();

  try {
    const studentId = String(req.params.id || "").trim();
    const password = String(req.body?.password || "");

    if (!studentId || !password) {
      return res.status(400).json({
        success: false,
        message: "Student ID and current password are required."
      });
    }

    const { rows } = await client.query(
      `SELECT id, password_hash FROM students WHERE id = $1 LIMIT 1`,
      [studentId]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Student account not found."
      });
    }

    if (!verifyPassword(password, rows[0].password_hash)) {
      return res.status(401).json({
        success: false,
        message: "Incorrect password. Account was not deleted."
      });
    }

    await client.query("BEGIN");

    // Clean up auth tokens and any owned storefront/listings before removing the student
    await client.query(`DELETE FROM email_verification_tokens WHERE student_id = $1`, [studentId]);
    await client.query(`DELETE FROM password_reset_tokens WHERE student_id = $1`, [studentId]);
    await client.query(`DELETE FROM vendors WHERE student_id = $1`, [studentId]);
    await client.query(`DELETE FROM students WHERE id = $1`, [studentId]);

    await client.query("COMMIT");

    return res.json({
      success: true,
      message: "Your Campus Ehizi account has been permanently deleted."
    });
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {}

    console.error("Error deleting student account:", err);
    return res.status(500).json({
      success: false,
      message: "Could not delete account right now."
    });
  } finally {
    client.release();
  }
});

module.exports = router;