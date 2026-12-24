require("dotenv").config();
const path = require("path");
const express = require("express");
const cors = require("cors");
const { initDb } = require("./db");

const verificationRoutes = require("./routes/verification.routes");
const authRoutes = require("./routes/auth.routes");
const marketplaceRoutes = require("./routes/marketplace.routes");
const ordersRoutes = require("./routes/orders.routes");
const dashboardRoutes = require("./routes/dashboard.routes");

const app = express();
const PORT = process.env.PORT;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static HTML/CSS/JS files from public/
app.use(express.static(path.join(__dirname, "public")));

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.status(200).json({ status: "ok", service: "campus-ehizi-api" });
});

// API Routes
app.use("/api/verification", verificationRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/marketplace", marketplaceRoutes);
app.use("/api/orders", ordersRoutes);
app.use("/api/dashboard", dashboardRoutes);

// 404 fallback for unknown routes
app.use((req, res) => {
  if (req.path.startsWith("/api/")) {
    return res.status(404).json({ success: false, message: "API endpoint not found." });
  }
  return res.status(404).sendFile(path.join(__dirname, "public", "index.html"));
});

async function startServer() {
  try {
    await initDb();
  } catch (error) {
    console.error("Error initializing database:", error);
    process.exit(1);
  }

  app.listen(PORT, () => {
    const host = `${process.env.APP_BASE_URL}`;
    console.log(`Campus Ehizi server running on ${host}`);
  });
}

startServer();