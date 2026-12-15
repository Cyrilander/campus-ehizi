const express = require("express");
const router = express.Router();
const { pool } = require("../db");
const { Students, vendors } = require("../data/mockData");

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derivedKey = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${derivedKey}`;
}

function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(":")) return false;
  const [salt, originalHex] = storedHash.split(":");
  const originalBuf = Buffer.from(originalHex, "hex");
  const derivedBuf = crypto.scryptSync(String(password), salt, 64);
  if (originalBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(originalBuf, derivedBuf);
}

// POST /api/verification
router.post("/", (req, res) => {
  const { fullName, matricNumber, faculty, department, phone, email, password } = req.body;

  if (!fullName || !matricNumber || !faculty || !department || !phone || !email || !password) {
    return res.status(400).json({
      success: false,
      message: "All student verification fields are required."
    });
  }

  const normalizedEmail = email.trim().toLowerCase();
  // if (!normalizedEmail.endsWith("@unijos.edu.ng") && !normalizedEmail.endsWith(".edu.ng")) {
  //   return res.status(400).json({
  //     success: false,
  //     message: "Please provide a valid university email address (@unijos.edu.ng)."
  //   });
  // }

  // const existingIndex = Students.findIndex(
  //   (s) => s.matricNumber.toLowerCase() === matricNumber.trim().toLowerCase()
  // );

  const studentRecord = {
    id: `stu-${Date.now()}`,
    fullName: fullName.trim(),
    matricNumber: matricNumber.trim().toUpperCase(),
    faculty: faculty.trim(),
    department: department.trim(),
    // level: existingIndex >= 0 ? Students[existingIndex].level : "200 Level",
    phone: phone.trim(),
    email: normalizedEmail,
    password: password,
    // verified: true,
    // walletBalance: existingIndex >= 0 ? Students[existingIndex].walletBalance : 0,
    // opayConnected: true
  };

  Students.push(studentRecord);

  return res.status(201).json({
    success: true,
    message: "Student verified successfully.",
    student: studentRecord
  });

});

function findStudentByQuery(rawQuery) {
  const normalized = String(rawQuery || "").trim().toLowerCase();
  if (!normalized) return null;

  return (
    Students.find(
      (s) =>
        String(s.id || "").toLowerCase() === normalized ||
        String(s.matricNumber || "").toLowerCase() === normalized ||
        String(s.email || "").toLowerCase() === normalized
    ) || null
  );
}

function syncStudentVerification(student) {
  if (!student) return [];

  const isVerified = Boolean(student.verified);
  const matchedVendors = vendors.filter(
    (v) =>
      (student.id && String(v.studentId || "") === String(student.id)) ||
      (student.email && v.email && String(v.email).toLowerCase() === String(student.email).toLowerCase()) ||
      (student.vendorId && String(v.id || "") === String(student.vendorId))
  );

  matchedVendors.forEach((vendor) => {
    vendor.verified = isVerified;
    vendor.verifiedAt = isVerified ? student.verifiedAt || new Date().toISOString() : null;
    vendor.verifiedBy = isVerified ? student.verifiedBy || null : null;
  });

  // Keep standalone listings' denormalized vendorVerified flag aligned if stored
  // if (typeof listings !== "undefined" && Array.isArray(listings) && matchedVendors.length) {
  //   const vendorIds = new Set(matchedVendors.map((v) => String(v.id)));
  //   listings.forEach((item) => {
  //     if (vendorIds.has(String(item.vendorId))) {
  //       item.vendorVerified = isVerified;
  //     }
  //   });
  // }

  return matchedVendors;
}

// GET /api/verification/lookup?q=...
router.get("/lookup", (req, res) => {
  const q = String(req.query.q || "").trim();
  if (!q) {
    return res.status(400).json({
      success: false,
      message: "Please enter a student ID, matric number, or email."
    });
  }

  const student = findStudentByQuery(q);
  if (!student) {
    return res.status(404).json({
      success: false,
      message: "No student record matched that query."
    });
  }

  const ownedVendors = vendors.filter(
    (v) =>
      (student.id && String(v.studentId || "") === String(student.id)) ||
      (student.email &&
        v.email &&
        String(v.email).toLowerCase() === String(student.email).toLowerCase()) ||
      (student.vendorId && String(v.id || "") === String(student.vendorId))
  );

  return res.json({
    success: true,
    student,
    vendors: ownedVendors
  });
});

// POST /api/verification/approve
router.post("/approve", (req, res) => {
  const { query, studentId, verifierName, passkey, notes } = req.body || {};

  const expectedPasskey = process.env.VERIFIER_PASSKEY;
  if (!passkey || String(passkey).trim() !== expectedPasskey) {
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

  const student = Students.find((s) =>
      String(s.id || "").toLowerCase() === normalizedQuery ||
      String(s.matricNumber || "").toLowerCase() === normalizedQuery ||
      String(s.email || "").toLowerCase() === normalizedQuery
  );

  if (!student) {
    return res.status(404).json({
      success: false,
      message: "Student record not found."
    });
  }

  student.verified = true;
  student.verifiedAt = new Date().toISOString();
  student.verifiedBy = (verifierName || "").trim() || "Authorized Verifier";
  if (notes && String(notes).trim()) {
    student.verificationNotes = String(notes).trim();
  }

  const updatedVendors = syncStudentVerification(student);

  return res.json({
    success: true,
    message: `${student.fullName || student.email} is now verified.`,
    student,
    vendors: updatedVendors
  });
});

// PUT /api/verification/students/:id (Update student profile details)
router.put("/students/:id", (req, res) => {
  const { id } = req.params;
  const { fullName, phone, department, level, bio } = req.body || {};

  const student = Students.find(
    (s) => String(s.id) === String(id) || (s.email && String(s.email).toLowerCase() === String(id).toLowerCase())
  );

  if (!student) {
    return res.status(404).json({
      success: false,
      message: "Student account not found."
    });
  }

  if (typeof fullName === "string" && fullName.trim()) {
    student.fullName = fullName.trim();
  }
  if (typeof phone === "string") {
    student.phone = phone.trim();
  }
  if (typeof department === "string") {
    student.department = department.trim();
  }
  if (typeof level === "string") {
    student.level = level.trim();
  }
  if (typeof bio === "string") {
    student.bio = bio.trim();
  }
  student.updatedAt = new Date().toISOString();

  // if (typeof syncStudentVerification === "function") {
  //   syncStudentVerification(student);
  // }

  return res.json({
    success: true,
    message: "Profile updated!",
    student
  });
});

module.exports = router;