const express = require("express");
const router = express.Router();
const { formatVendorRow } = require("./utils");
const { pool } = require("../db");


// GET /api/verification/lookup?q=...
router.get("/lookup", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    if (!q) {
      return res.status(400).json({
        success: false,
        message: "Please enter a student ID, matric number, or email."
      });
    }

    const normalizedQ = q.toLowerCase();

    const { rows: studentRows } = await pool.query(
      `
      SELECT
        id,
        verified,
        verified_at,
        verified_by,
        name,
        email,
        matric_number,
        faculty,
        department,
        phone_number,
        wallet_balance,
        opay_connected,
        created_at
      FROM students
      WHERE LOWER(id) = $1
         OR LOWER(COALESCE(matric_number, '')) = $1
         OR LOWER(email) = $1
      LIMIT 1
      `,
      [normalizedQ]
    );

    if (studentRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No student record matched that query."
      });
    }

    const s = studentRows[0];
    const student = {
      id: s.id,
      fullName: s.name,
      matricNumber: s.matric_number,
      faculty: s.faculty,
      department: s.department,
      phone: s.phone_number,
      email: s.email,
      verified: Boolean(s.verified),
      verifiedAt: s.verified_at,
      verifiedBy: s.verified_by,
      walletBalance: Number(s.wallet_balance),
      opayConnected: Boolean(s.opay_connected),
      createdAt: s.created_at
    };

    const { rows: vendorRows } = await pool.query(
      `
      SELECT
        id,
        student_id,
        category,
        name,
        rating,
        reviews_count,
        completed_transactions,
        verified,
        featured,
        call_contact,
        whatsapp_contact,
        created_at
      FROM vendors
      WHERE student_id = $1
      ORDER BY created_at DESC
      `,
      [student.id]
    );

    const ownedVendors = vendorRows.map((v) => formatVendorRow(v));

    return res.json({
      success: true,
      student,
      vendors: ownedVendors
    });
  } catch (err) {
    console.error("Error looking up student:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to look up student record."
    });
  }
});

// POST /api/verification/approve
// router.post("/approve", (req, res) => {
//   const { query, studentId, verifierName, passkey, notes } = req.body || {};

//   const expectedPasskey = process.env.VERIFIER_PASSKEY;
//   if (!passkey || String(passkey).trim() !== expectedPasskey) {
//     return res.status(401).json({
//       success: false,
//       message: "Invalid verifier passkey."
//     });
//   }

//   const normalizedQuery = String(query || studentId || "").trim().toLowerCase();
//   if (!normalizedQuery) {
//     return res.status(400).json({
//       success: false,
//       message: "Provide a student ID, matric number, or email to look up."
//     });
//   }

//   const student = Students.find((s) =>
//       String(s.id || "").toLowerCase() === normalizedQuery ||
//       String(s.matricNumber || "").toLowerCase() === normalizedQuery ||
//       String(s.email || "").toLowerCase() === normalizedQuery
//   );

//   if (!student) {
//     return res.status(404).json({
//       success: false,
//       message: "Student record not found."
//     });
//   }

//   student.verified = true;
//   student.verifiedAt = new Date().toISOString();
//   student.verifiedBy = (verifierName || "").trim() || "Authorized Verifier";
//   if (notes && String(notes).trim()) {
//     student.verificationNotes = String(notes).trim();
//   }

//   const updatedVendors = syncStudentVerification(student);

//   return res.json({
//     success: true,
//     message: `${student.fullName || student.email} is now verified.`,
//     student,
//     vendors: updatedVendors
//   });
// });

router.post("/approve", async (req, res) => {
  const client = await pool.connect();

  try {
    const { query, studentId, verifierName, passkey, /*notes*/ } = req.body || {};

    const expectedPasskey = process.env.VERIFIER_PASSKEY;
    if (!expectedPasskey || !passkey || String(passkey).trim() !== expectedPasskey) {
      return res.status(401).json({
        success: false,
        message: "Invalid verifier passkey."
      });
    }

    const normalizedQuery = String(query || studentId || "").trim().toLowerCase();
    if (!normalizedQuery) {
      return res.status(400).json({
        success: false,
        message: "Provide a student ID, matric number, or email to look up."
      });
    }

    await client.query("BEGIN");

    const { rows: foundRows } = await client.query(
      `
      SELECT id, name, email
      FROM students
      WHERE LOWER(id) = $1
         OR LOWER(COALESCE(matric_number, '')) = $1
         OR LOWER(email) = $1
      LIMIT 1
      `,
      [normalizedQuery]
    );

    if (foundRows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Student record not found."
      });
    }

    const targetId = foundRows[0].id;
    const verifiedAt = new Date().toISOString();
    const resolvedVerifier = String(verifierName || "").trim() || "Authorized Verifier";
    // const trimmedNotes = notes && String(notes).trim() ? String(notes).trim() : null;

    const { rows: updatedStudentRows } = await client.query(
      `
      UPDATE students
      SET
        verified = TRUE,
        verified_at = $2,
        verified_by = $3
      WHERE id = $1
      RETURNING
        id,
        verified,
        verified_at,
        verified_by,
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
      [targetId, verifiedAt, resolvedVerifier]
    );

    const { rows: vendorRows } = await client.query(
      `
      UPDATE vendors
      SET verified = TRUE
      WHERE student_id = $1
      RETURNING
        id,
        student_id,
        category,
        name,
        rating,
        reviews_count,
        completed_transactions,
        verified,
        featured,
        call_contact,
        whatsapp_contact,
        created_at
      `,
      [targetId]
    );

    await client.query("COMMIT");

    const s = updatedStudentRows[0];
    const student = {
      id: s.id,
      fullName: s.name,
      matricNumber: s.matric_number,
      faculty: s.faculty,
      department: s.department,
      phone: s.phone_number,
      email: s.email,
      verified: Boolean(s.verified),
      verifiedAt: s.verified_at,
      verifiedBy: s.verified_by,
      // ...(trimmedNotes ? { verificationNotes: trimmedNotes } : {}),
      walletBalance: Number(s.wallet_balance),
      opayConnected: Boolean(s.opay_connected),
      createdAt: s.created_at
    };

    const updatedVendors = vendorRows.map((v) => formatVendorRow(v));

    return res.json({
      success: true,
      message: `${student.fullName || student.email} is now verified.`,
      student,
      vendors: updatedVendors
    });
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {}

    console.error("Error approving student verification:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to approve student verification."
    });
  } finally {
    client.release();
  }
});

// PUT /api/verification/students/:id (Update student profile details)
router.put("/students/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { fullName, phone, department } = req.body || {};

    const trimmedId = String(id || "").trim();
    const normalizedId = trimmedId.toLowerCase();

    const { rows: existingRows } = await pool.query(
      `
      SELECT id
      FROM students
      WHERE id = $1 OR LOWER(email) = $2
      LIMIT 1
      `,
      [trimmedId, normalizedId]
    );

    if (existingRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Student account not found."
      });
    }

    const targetId = existingRows[0].id;

    const nextName = typeof fullName === "string" && fullName.trim() ? fullName.trim() : null;
    const nextPhone = typeof phone === "string" ? phone.trim() : null;
    const nextDepartment = typeof department === "string" ? department.trim() : null;

    const { rows } = await pool.query(
      `
      UPDATE students
      SET
        name = COALESCE($2, name),
        phone_number = COALESCE($3, phone_number),
        department = COALESCE($4, department)
      WHERE id = $1
      RETURNING
        id,
        verified,
        verified_at,
        verified_by,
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
      [targetId, nextName, nextPhone, nextDepartment]
    );

    const s = rows[0];
    const student = {
      id: s.id,
      fullName: s.name,
      matricNumber: s.matric_number,
      faculty: s.faculty,
      department: s.department,
      phone: s.phone_number,
      email: s.email,
      verified: Boolean(s.verified),
      verifiedAt: s.verified_at,
      verifiedBy: s.verified_by,
      walletBalance: Number(s.wallet_balance),
      opayConnected: Boolean(s.opay_connected),
      createdAt: s.created_at,
      updatedAt: new Date().toISOString()
    };

    return res.json({
      success: true,
      message: "Profile updated!",
      student
    });
  } catch (err) {
    console.error("Error updating student profile:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to update student profile."
    });
  }
});

module.exports = router;