const express = require("express");
const router = express.Router();
const { Students } = require("../data/mockData");

// POST /api/auth/signin
router.post("/signin", (req, res) => {
  const { email, password } = req.body || {};

  if (!email || !password) {
    return res.status(400).json({
      success: false,
      message: "Please enter both your university email and password."
    });
  }

  const normalizedEmail = email.trim().toLowerCase();

  // Look up student in in-memory store (fallback to demo student if seeded)
  const student = (Students || []).find(
    (s) => s.email && s.email.toLowerCase() === normalizedEmail
  );

  if (!student) {
    return res.status(401).json({
      success: false,
      message: "No verified account found with that email. Please complete student verification first."
    });
  }

  if (student.password && student.password !== password) {
    return res.status(401).json({
      success: false,
      message: "Incorrect password. Please try again."
    });
  }

  // Strip password before sending student profile back to client
  const { password: _ignored, ...safeStudent } = student;

  return res.json({
    success: true,
    message: `Welcome back, ${safeStudent.fullName}!`,
    student: safeStudent
  });
});

module.exports = router;