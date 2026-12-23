const express = require("express");
const router = express.Router();
const { formatVendorRow } = require("./utils");
const { pool } = require("../db");

// GET /api/dashboard
router.get("/", async (req, res) => {
  try {
    const studentId = String(req.query.studentId || "").trim();

    if (!studentId) {
      return res.status(400).json({
        success: false,
        message: "Student ID required."
      });
    }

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
      WHERE id = $1
      LIMIT 1
      `,
      [studentId]
    );

    if (studentRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Student not found."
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

    const { rows: orderRows } = await pool.query(
      `
      SELECT
        id,
        vendor_id,
        student_id,
        listing_id,
        vendor_name,
        item_name,
        item_type,
        quantity,
        subtotal,
        service_fee,
        total_amount,
        location,
        instructions,
        payment_method,
        status,
        created_at
      FROM orders
      WHERE student_id = $1
      ORDER BY created_at DESC
      `,
      [student.id]
    );

    const studentOrders = orderRows.map((o) => ({
      id: o.id,
      vendorId: o.vendor_id,
      studentId: o.student_id,
      listingId: o.listing_id,
      vendorName: o.vendor_name,
      itemName: o.item_name,
      itemType: o.item_type,
      quantity: Number(o.quantity),
      subtotal: Number(o.subtotal),
      serviceFee: Number(o.service_fee),
      totalAmount: Number(o.total_amount),
      location: o.location,
      instructions: o.instructions,
      paymentMethod: o.payment_method,
      status: o.status,
      createdAt: o.created_at
    }));

    const activeOrders = studentOrders.filter((o) => String(o.status || "").toLowerCase() !== "paid").length;
    const completedTransactions = studentOrders.filter((o) => String(o.status || "").toLowerCase() === "paid").length;
    const totalSpent = studentOrders.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0);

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
      LIMIT 1
      `,
      [student.id]
    );

    let vendorData = null;
    let totalEarnings = 0;

    if (vendorRows.length > 0) {
      const v = vendorRows[0];
      vendorData = formatVendorRow(v);

      const { rows: earningsRows } = await pool.query(
        `
        SELECT COALESCE(SUM(subtotal), 0) AS total_earnings
        FROM orders
        WHERE vendor_id = $1 AND LOWER(status) = 'paid'
        `,
        [vendorData.id]
      );

      totalEarnings = Number(earningsRows[0]?.total_earnings || 0);
    }

    return res.json({
      success: true,
      student,
      stats: {
        activeOrders,
        completedTransactions,
        totalSpent,
        totalEarnings
      },
      orders: studentOrders,
      vendorData
    });
  } catch (err) {
    console.error("Error loading dashboard:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to load dashboard data."
    });
  }
});

module.exports = router;