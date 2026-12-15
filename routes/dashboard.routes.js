const express = require("express");
const router = express.Router();
const { Students, orders, vendors } = require("../data/mockData");

// GET /api/dashboard
router.get("/", (req, res) => {
  const studentId = req.query.studentId;

  if (!studentId) {
    return res.status(400).json({
      success: false,
      message: "Student ID required."
    });
  }

  const student = Students.find((s) => s.id === studentId);
  if (!student) {
    return res.status(400).json({
      success: false,
      message: "Student not found."
    });
  }
  
  const studentOrders = orders.filter((o) => o.studentId === student.id);

  const activeOrders = studentOrders.filter((o) => o.status !== "Paid").length;
  const completedTransactions = studentOrders.filter((o) => o.status === "Paid").length;
  const totalSpent = studentOrders.reduce((sum, o) => sum + o.totalAmount, 0);

  let vendorData = null;
  let totalEarnings = 0;

  if (student.vendorId) {
    vendorData = vendors.find((v) => v.id === student.vendorId);
    const vendorOrders = orders.filter((o) => o.vendorId === student.vendorId && o.status === "Paid");
    totalEarnings = vendorOrders.reduce((sum, o) => sum + o.subtotal, 0);
  }

  res.json({
    success: true,
    student,
    stats: {
      activeOrders,
      completedTransactions,
      totalSpent,
      totalEarnings
    },
    orders: studentOrders,
    vendorData: vendorData ? vendorData : null
  });
});

module.exports = router;