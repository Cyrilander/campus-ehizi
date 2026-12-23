const express = require("express");
const router = express.Router();
const { SERVICE_FEE } = require("./config");
const { formatOrderRow } = require("./utils");
const { pool } = require("../db");

// POST /api/orders (Submit new Order and update listing stock level)
router.post("/", async (req, res) => {
  const client = await pool.connect();

  try {
    const {
      vendorId,
      itemId,
      quantity,
      location,
      instructions,
      paymentMethod,
      studentId
    } = req.body || {};

    if (!vendorId || !itemId || !location) {
      return res.status(400).json({
        success: false,
        message: "Vendor, item and location are required."
      });
    }

    const trimmedVendorId = String(vendorId).trim();
    const trimmedItemId = String(itemId).trim();
    const trimmedLocation = String(location).trim();
    const trimmedStudentId = studentId && String(studentId).trim() ? String(studentId).trim() : null;
    const trimmedInstructions = typeof instructions === "string" ? instructions.trim() : "";
    const parsedQuantity = Math.max(1, Number(quantity) || 1);

    await client.query("BEGIN");

    const { rows: vendorRows } = await client.query(
      `
      SELECT id, name
      FROM vendors
      WHERE id = $1
      LIMIT 1
      `,
      [trimmedVendorId]
    );

    if (vendorRows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Vendor not found."
      });
    }

    const { rows: itemRows } = await client.query(
      `
      SELECT id, vendor_id, name, type, price, stock
      FROM listings
      WHERE id = $1
      LIMIT 1
      `,
      [trimmedItemId]
    );

    if (itemRows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Selected item not found."
      });
    }

    const vendor = vendorRows[0];
    const item = itemRows[0];

    if (item.vendor_id !== vendor.id) {
      await client.query("ROLLBACK");
      return res.status(400).json({
        success: false,
        message: "Selected item does not belong to this vendor."
      });
    }

    if (trimmedStudentId) {
      const { rows: studentRows } = await client.query(
        `
        SELECT id
        FROM students
        WHERE id = $1
        LIMIT 1
        `,
        [trimmedStudentId]
      );

      if (studentRows.length === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({
          success: false,
          message: "Student not found."
        });
      }
    }

    const subtotal = Number(item.price) * parsedQuantity;
    const totalAmount = subtotal + SERVICE_FEE;
    const orderId = `CE-ORD-${Date.now()}`;

    const { rows: insertedRows } = await client.query(
      `
      INSERT INTO orders (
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
        status
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
      RETURNING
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
      `,
      [
        orderId,
        vendor.id,
        trimmedStudentId,
        item.id,
        vendor.name,
        item.name,
        item.type,
        parsedQuantity,
        subtotal,
        SERVICE_FEE,
        totalAmount,
        trimmedLocation,
        trimmedInstructions,
        paymentMethod || null,
        "Paid"
      ]
    );

    await client.query(
      `
      UPDATE listings
      SET stock = GREATEST(0, stock - $2)
      WHERE id = $1
      `,
      [item.id, parsedQuantity]
    );

    await client.query("COMMIT");

    return res.status(201).json({
      success: true,
      message: "Order confirmed and paid.",
      order: formatOrderRow(insertedRows[0])
    });
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {}

    console.error("Error creating order:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to create order."
    });
  } finally {
    client.release();
  }
});

// GET /api/orders/:orderId (Get an Order)
router.get("/:orderId", async (req, res) => {
  try {
    const orderId = String(req.params.orderId || "").trim();

    const { rows } = await pool.query(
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
      WHERE id = $1
      LIMIT 1
      `,
      [orderId]
    );

    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Order not found."
      });
    }

    return res.json({
      success: true,
      order: formatOrderRow(rows[0])
    });
  } catch (err) {
    console.error("Error fetching order:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch order."
    });
  }
});

// GET /api/orders/vendor/:vendorId (Get Orders made to a Vendor)
router.get("/vendor/:vendorId", async (req, res) => {
  try {
    const vendorId = String(req.params.vendorId || "").trim();
    const statusFilter = String(req.query.status || "").trim().toLowerCase();

    if (!vendorId) {
      return res.status(400).json({
        success: false,
        message: "Vendor ID is required."
      });
    }

    const params = [vendorId];
    let statusClause = "";

    if (statusFilter && statusFilter !== "all") {
      params.push(statusFilter);
      statusClause = `AND LOWER(COALESCE(o.status, 'pending')) = $2`;
    }

    const { rows } = await pool.query(
      `
      SELECT
        o.id,
        o.vendor_id,
        o.student_id,
        o.listing_id,
        o.vendor_name,
        o.item_name,
        o.item_type,
        o.quantity,
        o.subtotal,
        o.service_fee,
        o.total_amount,
        o.location,
        o.instructions,
        o.payment_method,
        o.status,
        o.created_at,
        s.name AS buyer_name
      FROM orders o
      LEFT JOIN students s ON s.id = o.student_id
      WHERE o.vendor_id = $1
        ${statusClause}
      ORDER BY o.created_at DESC
      `,
      params
    );

    const vendorOrders = rows.map((row) =>
      formatOrderRow(row, row.buyer_name || "Unknown Student")
    );

    return res.json({
      success: true,
      count: vendorOrders.length,
      orders: vendorOrders
    });
  } catch (err) {
    console.error("Error fetching vendor orders:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to fetch vendor orders."
    });
  }
});

module.exports = router;