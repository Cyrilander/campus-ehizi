const express = require("express");
const router = express.Router();
const { orders, vendors, listings, Students } = require("../data/mockData");

const SERVICE_FEE = 500;

// POST /api/orders
router.post("/", (req, res) => {
  const {
    vendorId,
    itemId,
    quantity,
    // date,
    // time,
    location,
    instructions,
    paymentMethod,
    studentId
  } = req.body;

  if (!vendorId || !itemId || !location) {
    return res.status(400).json({
      success: false,
      message: "Vendor, item and location are required."
    });
  }

  const vendor = vendors.find((v) => v.id === vendorId);
  if (!vendor) {
    return res.status(404).json({ success: false, message: "Vendor not found." });
  }

  // const catalog = [...vendor.services, ...vendor.products];
  const item = listings.find((l) => l.id === itemId);
  if (!item) {
    return res.status(404).json({ success: false, message: "Selected item not found." });
  }

  const subtotal = item.price * (Number(quantity) || 1);
  const totalAmount = subtotal + SERVICE_FEE;

  const newOrder = {
    orderId: `CE-ORD-${1000 + orders.length + 1}`,
    studentId,
    vendorId: vendor.id,
    vendorName: vendor.name,
    itemName: item.name,
    itemType: item.type,
    quantity: Number(quantity) || 1,
    location: location.trim(),
    instructions: instructions.trim(),
    subtotal,
    serviceFee: SERVICE_FEE,
    totalAmount,
    paymentMethod,
    status: "Paid",
    createdAt: new Date().toISOString()
  };

  orders.unshift(newOrder);

  item.inStock = Math.max(0, (item.inStock || 0) - newOrder.quantity);

  return res.status(201).json({
    success: true,
    message: "Order confirmed and paid.",
    order: newOrder
  });
});

// GET /api/orders/:orderId
router.get("/:orderId", (req, res) => {
  const order = orders.find((o) => o.orderId === req.params.orderId);
  if (!order) {
    return res.status(404).json({ success: false, message: "Order not found." });
  }
  res.json({ success: true, order });
});

// GET /api/orders/vendor/:vendorId
router.get("/vendor/:vendorId", (req, res) => {
  const { vendorId } = req.params;
  const statusFilter = String(req.query.status || "").trim().toLowerCase();

  if (!vendorId) {
    return res.status(400).json({
      success: false,
      message: "Vendor ID is required."
    });
  }

  let vendorOrders = (typeof orders !== "undefined" && Array.isArray(orders) ? orders : [])
    .filter((order) => {
      const matchesVendor = String(order.vendorId || "") === String(vendorId);
      if (!matchesVendor) return false;
      if (statusFilter && statusFilter !== "all") {
        return String(order.status || "pending").toLowerCase() === statusFilter;
      }
      return true;
    })
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));

  const studentNamesMap = {};
  vendorOrders.forEach((order) => {
    if (!studentNamesMap[order.studentId]) {
      studentNamesMap[order.studentId] = Students.find((s) => s.id === order.studentId)?.fullName || "Unknown Student";
    }
  });

  vendorOrders = vendorOrders.map((order) => {
    return {
      ...order,
      buyerName: studentNamesMap[order.studentId]
    };
  });


  return res.json({
    success: true,
    count: vendorOrders.length,
    orders: vendorOrders
  });

});

module.exports = router;