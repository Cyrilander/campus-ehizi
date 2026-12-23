const express = require("express");
const router = express.Router();
const { formatVendorRow, formatListingRow, shouldFeatureVendor, isRecentVendor, sanitizePhone } = require("./utils");
const { CATEGORIES } = require("./config");
const { findSimilarVendorsFallback, findSimilarVendors } = require("./similarity");
const { pool } = require("../db");


// GET /api/marketplace?q=&category= 
router.get("/", async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const category = String(req.query.category || "").trim();

    const categoryPattern = category ? `%${category}%` : null;
    const qPattern = q ? `%${q}%` : null;

    const { rows: vendorRows } = await pool.query(
      `
      SELECT
        v.id,
        v.student_id,
        v.category,
        v.name,
        v.rating,
        v.reviews_count,
        v.completed_transactions,
        v.verified,
        v.featured,
        v.call_contact,
        v.whatsapp_contact,
        v.created_at
      FROM vendors v
      WHERE ($1::text IS NULL OR COALESCE(v.category, '') ILIKE $1)
        AND (
          $2::text IS NULL
          OR COALESCE(v.name, '') ILIKE $2
          OR COALESCE(v.category, '') ILIKE $2
          OR EXISTS (
            SELECT 1
            FROM listings l
            WHERE l.vendor_id = v.id
              AND COALESCE(l.name, '') ILIKE $2
          )
        )
      ORDER BY v.created_at DESC
      `,
      [categoryPattern, qPattern]
    );

    const { rows: listingRows } = await pool.query(
      `
      SELECT
        l.id,
        l.vendor_id,
        l.name,
        l.type,
        l.price,
        l.stock,
        l.created_at,
        v.name AS vendor_name,
        v.category AS vendor_category,
        v.verified AS vendor_verified
      FROM listings l
      LEFT JOIN vendors v ON v.id = l.vendor_id
      WHERE ($1::text IS NULL OR COALESCE(v.category, '') ILIKE $1)
        AND (
          $2::text IS NULL
          OR COALESCE(l.name, '') ILIKE $2
          OR COALESCE(v.category, '') ILIKE $2
          OR COALESCE(v.name, '') ILIKE $2
        )
      ORDER BY l.created_at DESC
      `,
      [categoryPattern, qPattern]
    );

    const filtered = vendorRows.map(formatVendorRow);
    const matchingListings = listingRows.map(formatListingRow);

    const topRated = filtered
      .filter((v) => v.rating >= 4)
      .sort((a, b) => (b.rating || 0) - (a.rating || 0))
      .slice(0, 4);

    const recentMatches = filtered.filter((v) => isRecentVendor(v));
    const recentlyAdded = (
      recentMatches.length > 0
        ? [...recentMatches].sort(
            (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          )
        : []
    ).slice(0, 4);

    return res.json({
      success: true,
      categories: CATEGORIES,
      featured: filtered.filter((v) => v.featured),
      topRated,
      recentlyAdded,
      results: filtered,
      listings: matchingListings
    });
  } catch (err) {
    console.error("Error loading marketplace:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to load marketplace data."
    });
  }
});

// GET /api/marketplace/categories
router.get("/categories", (req, res) => {
  const all = Object.values(CATEGORIES).flat();
  res.status(201).json({ categories: CATEGORIES, all: all });
});

// GET /api/marketplace/:vendorId/catalog/:itemId (Get vendor item by ID)
router.get("/:vendorId/catalog/:itemId", async (req, res) => {
  try {
    const vendorId = String(req.params.vendorId || "").trim();
    const itemId = String(req.params.itemId || "").trim();

    if (!vendorId || !itemId) {
      return res.status(400).json({
        success: false,
        message: "Vendor ID and item ID are required."
      });
    }

    const { rows: vendorRows } = await pool.query(
      `
      SELECT
        id,
        name,
        category,
        verified,
        call_contact,
        whatsapp_contact
      FROM vendors
      WHERE id = $1
      LIMIT 1
      `,
      [vendorId]
    );

    if (vendorRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Vendor not found."
      });
    }

    const { rows: itemRows } = await pool.query(
      `
      SELECT
        id,
        vendor_id,
        name,
        type,
        price,
        stock,
        created_at
      FROM listings
      WHERE id = $1
        AND vendor_id = $2
      LIMIT 1
      `,
      [itemId, vendorId]
    );

    if (itemRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Service or product not found for this vendor."
      });
    }

    const v = vendorRows[0];
    const l = itemRows[0];

    return res.json({
      success: true,
      vendor: formatVendorRow(v),
      item: formatListingRow(l)
    });
  } catch (err) {
    console.error("Error fetching catalog item:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to load catalog item."
    });
  }
});

// POST /api/marketplace/vendors (Create a new vendor storefront)
router.post("/vendors", async (req, res) => {
  try {
    const { name, category, phone, whatsapp, studentId, verified } = req.body || {};

    if (!name || !category || !phone || !whatsapp) {
      return res.status(400).json({
        success: false,
        message: "Storefront name, category, and contact numbers are required."
      });
    }

    const trimmedName = String(name).trim();
    const trimmedCategory = String(category).trim();
    const trimmedStudentId =
      studentId && String(studentId).trim() ? String(studentId).trim() : null;

    if (trimmedStudentId) {
      const { rows: studentRows } = await pool.query(
        `
        SELECT id, verified
        FROM students
        WHERE LOWER(id) = LOWER($1)
        LIMIT 1
        `,
        [trimmedStudentId]
      );

      if (studentRows.length === 0) {
        return res.status(404).json({
          success: false,
          message: "Student account not found."
        });
      }
    }

    const { rows: existingRows } = await pool.query(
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
      WHERE LOWER(name) = LOWER($1)
         OR ($2::text IS NOT NULL AND student_id = $2)
      LIMIT 1
      `,
      [trimmedName, trimmedStudentId]
    );

    if (existingRows.length > 0) {
      const ex = existingRows[0];
      return res.status(409).json({
        success: false,
        message: `You already have a vendor storefront or there is an existing storefront with name (${ex.name}).`,
        vendor: formatVendorRow(ex)
      });
    }

    const cleanPhone = String(phone).replace(/\D/g, "");
    const cleanWhatsApp = String(whatsapp).replace(/\D/g, "");
    const waPhone = cleanWhatsApp.startsWith("0") ? `234${cleanWhatsApp.slice(1)}` : cleanWhatsApp;

    const vendorId = `vendor-${Date.now()}`;
    // const resolvedType = trimmedCategory.toLowerCase().includes("service") ? "service" : "product";

    const { rows: insertedRows } = await pool.query(
      `
      INSERT INTO vendors (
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
        whatsapp_contact
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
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
      [
        vendorId,
        trimmedStudentId,
        trimmedCategory,
        trimmedName,
        0,
        0,
        0,
        Boolean(verified),
        false,
        cleanPhone,
        waPhone
      ]
    );

    const v = insertedRows[0];
    const newVendor = formatVendorRow(v);

    return res.status(201).json({
      success: true,
      message: "Vendor storefront created!",
      vendor: newVendor
    });
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({
        success: false,
        message: "A vendor storefront with that identifier already exists."
      });
    }

    console.error("Error creating vendor storefront:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to create vendor storefront."
    });
  }
});

// Add a product or service directly to a vendor's catalog
// router.post("/:vendorId/catalog", (req, res) => {
//   const { vendorId } = req.params;
//   const { type, name, price, inStock } = req.body || {};

//   const vendor = vendors.find((v) => v.id === vendorId);
//   if (!vendor) {
//     return res.status(404).json({
//       success: false,
//       message: "Vendor storefront not found."
//     });
//   }

//   const normalizedType = type === "product" ? "product" : "service";
//   const numericPrice = Number(price);

//   if (!name || !String(name).trim() || Number.isNaN(numericPrice) || numericPrice <= 0) {
//     return res.status(400).json({
//       success: false,
//       message: "Please provide a valid item name and price."
//     });
//   }

//   const newItem = {
//     id: `${normalizedType === "product" ? "prd" : "srv"}-${Date.now()}`,
//     vendorId: vendor.id,
//     name: String(name).trim(),
//     price: numericPrice,
//     type: normalizedType,
//     kind: normalizedType,
//   };

//   if (inStock > 0) newItem.inStock = inStock;

//   listings.push(newItem);

//   return res.status(201).json({
//     success: true,
//     message: "Item added to storefront.",
//     item: newItem,
//     vendor
//   });
// });

// Add a product or service directly to a vendor's catalog
router.post("/:vendorId/catalog", async (req, res) => {
  try {
    const vendorId = String(req.params.vendorId || "").trim();
    const { type, name, price, inStock, stock } = req.body || {};

    if (!vendorId) {
      return res.status(400).json({
        success: false,
        message: "Vendor ID is required."
      });
    }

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
      WHERE id = $1
      LIMIT 1
      `,
      [vendorId]
    );

    if (vendorRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Vendor storefront not found."
      });
    }

    const normalizedType = String(type || "").trim().toLowerCase() === "product" ? "product" : "service";
    const trimmedName = String(name || "").trim();
    const numericPrice = Number(price);

    if (!trimmedName || Number.isNaN(numericPrice) || numericPrice <= 0) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid item name and price."
      });
    }

    const rawStock = stock !== undefined && stock !== null && stock !== "" ? stock : inStock;
    const parsedStock =
      rawStock !== undefined && rawStock !== null && rawStock !== "" ? Math.max(0, Number(rawStock) || 0) : 1;

    const itemId = `${normalizedType === "product" ? "prd" : "srv"}-${Date.now()}`;

    const { rows: listingRows } = await pool.query(
      `
      INSERT INTO listings (
        id,
        vendor_id,
        name,
        type,
        price,
        stock
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING
        id,
        vendor_id,
        name,
        type,
        price,
        stock,
        created_at
      `,
      [itemId, vendorRows[0].id, trimmedName, normalizedType, numericPrice, parsedStock]
    );

    const v = vendorRows[0];
    const l = listingRows[0];

    const vendor = formatVendorRow(v);
    const newItem = formatListingRow(l);

    return res.status(201).json({
      success: true,
      message: "Item added to storefront.",
      item: newItem,
      vendor
    });
  } catch (err) {
    console.error("Error adding catalog item:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to add item to storefront."
    });
  }
});

// Remove a product or service from a vendor's catalog
router.delete("/:vendorId/catalog/:type/:itemId", async (req, res) => {
  try {
    const vendorId = String(req.params.vendorId || "").trim();
    const typeParam = String(req.params.type || "").trim().toLowerCase();
    const itemId = String(req.params.itemId || "").trim();

    if (!vendorId || !itemId) {
      return res.status(400).json({
        success: false,
        message: "Vendor ID and item ID are required."
      });
    }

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
      WHERE id = $1
      LIMIT 1
      `,
      [vendorId]
    );

    if (vendorRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Vendor storefront not found."
      });
    }

    const params = [itemId, vendorRows[0].id];

    const { rows: deletedRows } = await pool.query(
      `
      DELETE FROM listings
      WHERE id = $1
        AND vendor_id = $2
      RETURNING id
      `,
      params
    );

    if (deletedRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Catalog item not found."
      });
    }

    const v = vendorRows[0];
    const vendor = formatVendorRow(v);

    return res.json({
      success: true,
      message: "Item removed from storefront.",
      vendor
    });
  } catch (err) {
    console.error("Error deleting catalog item:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to remove item from storefront."
    });
  }
});

// POST /api/marketplace/:vendorId/reviews (Submit a customer review and recompute whether vendor is featured)
router.post("/:vendorId/reviews", async (req, res) => {
  const client = await pool.connect();

  try {
    const vendorId = String(req.params.vendorId || "").trim();
    const { reviewerName, studentId, rating, comment } = req.body || {};

    if (!vendorId) {
      return res.status(400).json({
        success: false,
        message: "Vendor ID is required."
      });
    }

    const numericRating = Number(rating);
    if (Number.isNaN(numericRating) || numericRating < 1 || numericRating > 5) {
      return res.status(400).json({
        success: false,
        message: "Please select a rating between 1 and 5 stars."
      });
    }

    const trimmedComment = String(comment || "").trim();
    if (!trimmedComment) {
      return res.status(400).json({
        success: false,
        message: "Please enter a short review comment."
      });
    }

    const trimmedReviewerName =
      String(reviewerName || "").trim() || "Anonymous Student";
    const trimmedStudentId =
      studentId && String(studentId).trim() ? String(studentId).trim() : null;

    await client.query("BEGIN");

    const { rows: vendorRows } = await client.query(
      `
      SELECT
        id,
        category,
        name,
        completed_transactions,
        verified,
        call_contact,
        whatsapp_contact
      FROM vendors
      WHERE id = $1
      LIMIT 1
      `,
      [vendorId]
    );

    if (vendorRows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Vendor storefront not found."
      });
    }

    const currentVendor = vendorRows[0];

    let validStudentId = null;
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
      if (studentRows.length > 0) {
        validStudentId = studentRows[0].id;
      }
    }

    const reviewId = `rev-${Date.now()}`;

    const { rows: insertedReviewRows } = await client.query(
      `
      INSERT INTO reviews (
        id,
        vendor_id,
        student_id,
        reviewer_name,
        rating,
        comment
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING
        id,
        vendor_id,
        student_id,
        reviewer_name,
        rating,
        comment,
        created_at
      `,
      [
        reviewId,
        currentVendor.id,
        validStudentId,
        trimmedReviewerName,
        numericRating,
        trimmedComment
      ]
    );

    const { rows: statsRows } = await client.query(
      `
      SELECT
        COUNT(*)::int AS reviews_count,
        COALESCE(ROUND(AVG(rating)::numeric, 1), 0) AS avg_rating
      FROM reviews
      WHERE vendor_id = $1
      `,
      [currentVendor.id]
    );

    const reviewsCount = Number(statsRows[0]?.reviews_count || 0);
    const avgRating = Number(statsRows[0]?.avg_rating || 0);

    const { rows: listingRows } = await client.query(
      `
      SELECT
        id,
        name,
        type,
        price,
        stock
      FROM listings
      WHERE vendor_id = $1
      `,
      [currentVendor.id]
    );

    const isFeatured = shouldFeatureVendor(
      {
        ...currentVendor,
        reviews_count: reviewsCount,
        rating: avgRating
      },
      listingRows
    );

    const { rows: updatedVendorRows } = await client.query(
      `
      UPDATE vendors
      SET
        reviews_count = $2,
        rating = $3,
        featured = $4
      WHERE id = $1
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
      [currentVendor.id, reviewsCount, avgRating, isFeatured]
    );

    await client.query("COMMIT");

    const r = insertedReviewRows[0];
    const v = updatedVendorRows[0];

    const newReview = {
      id: r.id,
      reviewerName: r.reviewer_name,
      studentId: r.student_id,
      vendorId: r.vendor_id,
      rating: Number(r.rating),
      comment: r.comment,
      createdAt: r.created_at
    };

    const vendor = formatVendorRow(v);

    return res.status(201).json({
      success: true,
      message: "Review submitted!",
      review: newReview,
      vendor
    });
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {}

    console.error("Error submitting vendor review:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to submit review."
    });
  } finally {
    client.release();
  }
});

// PUT /api/marketplace/:vendorId/reviews/:reviewId (Edit an existing review and recompute whether venddor is featured)
router.put("/:vendorId/reviews/:reviewId", async (req, res) => {
  const client = await pool.connect();

  try {
    const vendorId = String(req.params.vendorId || "").trim();
    const reviewId = String(req.params.reviewId || "").trim();
    const { studentId, rating, comment } = req.body || {};

    if (!vendorId || !reviewId) {
      return res.status(400).json({
        success: false,
        message: "Vendor ID and review ID are required."
      });
    }

    const numericRating = Number(rating);
    if (Number.isNaN(numericRating) || numericRating < 1 || numericRating > 5) {
      return res.status(400).json({
        success: false,
        message: "Rating must be between 1 and 5."
      });
    }

    const trimmedComment = String(comment || "").trim();
    if (!trimmedComment) {
      return res.status(400).json({
        success: false,
        message: "Review comment cannot be empty."
      });
    }

    const trimmedStudentId =
      studentId && String(studentId).trim() ? String(studentId).trim() : null;

    await client.query("BEGIN");

    const { rows: vendorRows } = await client.query(
      `
      SELECT
        id,
        category,
        name,
        completed_transactions,
        verified,
        call_contact,
        whatsapp_contact
      FROM vendors
      WHERE id = $1
      LIMIT 1
      `,
      [vendorId]
    );

    if (vendorRows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Vendor storefront not found."
      });
    }

    const currentVendor = vendorRows[0];

    const { rows: existingReviewRows } = await client.query(
      `
      SELECT
        id,
        vendor_id,
        student_id
      FROM reviews
      WHERE id = $1
        AND vendor_id = $2
      LIMIT 1
      `,
      [reviewId, currentVendor.id]
    );

    if (existingReviewRows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Review not found."
      });
    }

    const existingReview = existingReviewRows[0];
    if (
      existingReview.student_id &&
      trimmedStudentId &&
      existingReview.student_id !== trimmedStudentId
    ) {
      await client.query("ROLLBACK");
      return res.status(403).json({
        success: false,
        message: "You can only edit your own review."
      });
    }

    const { rows: updatedReviewRows } = await client.query(
      `
      UPDATE reviews
      SET
        rating = $3,
        comment = $4
      WHERE id = $1
        AND vendor_id = $2
      RETURNING
        id,
        vendor_id,
        student_id,
        reviewer_name,
        rating,
        comment,
        created_at
      `,
      [reviewId, currentVendor.id, numericRating, trimmedComment]
    );

    const { rows: statsRows } = await client.query(
      `
      SELECT
        COUNT(*)::int AS reviews_count,
        COALESCE(ROUND(AVG(rating)::numeric, 1), 0) AS avg_rating
      FROM reviews
      WHERE vendor_id = $1
      `,
      [currentVendor.id]
    );

    const reviewsCount = Number(statsRows[0]?.reviews_count || 0);
    const avgRating = Number(statsRows[0]?.avg_rating || 0);

    const { rows: listingRows } = await client.query(
      `
      SELECT
        id,
        name,
        type,
        price,
        stock
      FROM listings
      WHERE vendor_id = $1
      `,
      [currentVendor.id]
    );

    const isFeatured = shouldFeatureVendor(
      {
        ...currentVendor,
        reviews_count: reviewsCount,
        rating: avgRating
      },
      listingRows
    );

    const { rows: updatedVendorRows } = await client.query(
      `
      UPDATE vendors
      SET
        reviews_count = $2,
        rating = $3,
        featured = $4
      WHERE id = $1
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
      [currentVendor.id, reviewsCount, avgRating, isFeatured]
    );

    await client.query("COMMIT");

    const r = updatedReviewRows[0];
    const v = updatedVendorRows[0];

    const review = {
      id: r.id,
      reviewerName: r.reviewer_name,
      studentId: r.student_id,
      vendorId: r.vendor_id,
      rating: Number(r.rating),
      comment: r.comment,
      createdAt: r.created_at,
      updatedAt: new Date().toISOString()
    };

    const vendor = formatVendorRow(v);

    return res.json({
      success: true,
      message: "Review updated!",
      review,
      vendor
    });
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {}

    console.error("Error updating vendor review:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to update review."
    });
  } finally {
    client.release();
  }
});

// DELETE /api/marketplace/:vendorId/reviews/:reviewId (Delete a review and recompute whether vendor is featured)
router.delete("/:vendorId/reviews/:reviewId", async (req, res) => {
  const client = await pool.connect();

  try {
    const vendorId = String(req.params.vendorId || "").trim();
    const reviewId = String(req.params.reviewId || "").trim();
    const { studentId } = req.body || {};

    if (!vendorId || !reviewId) {
      return res.status(400).json({
        success: false,
        message: "Vendor ID and review ID are required."
      });
    }

    const trimmedStudentId =
      studentId && String(studentId).trim() ? String(studentId).trim() : null;

    await client.query("BEGIN");

    const { rows: vendorRows } = await client.query(
      `
      SELECT
        id,
        category,
        name,
        completed_transactions,
        verified,
        call_contact,
        whatsapp_contact
      FROM vendors
      WHERE id = $1
      LIMIT 1
      `,
      [vendorId]
    );

    if (vendorRows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Vendor storefront not found."
      });
    }

    const currentVendor = vendorRows[0];

    const { rows: existingReviewRows } = await client.query(
      `
      SELECT
        id,
        vendor_id,
        student_id
      FROM reviews
      WHERE id = $1
        AND vendor_id = $2
      LIMIT 1
      `,
      [reviewId, currentVendor.id]
    );

    if (existingReviewRows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Review not found."
      });
    }

    const target = existingReviewRows[0];
    if (
      target.student_id &&
      trimmedStudentId &&
      target.student_id !== trimmedStudentId
    ) {
      await client.query("ROLLBACK");
      return res.status(403).json({
        success: false,
        message: "You can only delete your own review."
      });
    }

    await client.query(
      `
      DELETE FROM reviews
      WHERE id = $1
        AND vendor_id = $2
      `,
      [reviewId, currentVendor.id]
    );

    const { rows: statsRows } = await client.query(
      `
      SELECT
        COUNT(*)::int AS reviews_count,
        COALESCE(ROUND(AVG(rating)::numeric, 1), 0) AS avg_rating
      FROM reviews
      WHERE vendor_id = $1
      `,
      [currentVendor.id]
    );

    const reviewsCount = Number(statsRows[0]?.reviews_count || 0);
    const avgRating = Number(statsRows[0]?.avg_rating || 0);

    const { rows: listingRows } = await client.query(
      `
      SELECT
        id,
        name,
        type,
        price,
        stock
      FROM listings
      WHERE vendor_id = $1
      `,
      [currentVendor.id]
    );

    const isFeatured = shouldFeatureVendor(
      {
        ...currentVendor,
        reviews_count: reviewsCount,
        rating: avgRating
      },
      listingRows
    );

    const { rows: updatedVendorRows } = await client.query(
      `
      UPDATE vendors
      SET
        reviews_count = $2,
        rating = $3,
        featured = $4
      WHERE id = $1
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
      [currentVendor.id, reviewsCount, avgRating, isFeatured]
    );

    await client.query("COMMIT");

    const v = updatedVendorRows[0];
    const vendor = formatVendorRow(v);

    return res.json({
      success: true,
      message: "Review deleted.",
      vendor
    });
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {}

    console.error("Error deleting vendor review:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to delete review."
    });
  } finally {
    client.release();
  }
});

// DELETE /api/marketplace/vendors/:id (Delete a Vendor)
router.delete("/vendors/:id", async (req, res) => {
  const client = await pool.connect();

  try {
    const id = String(req.params.id || "").trim();
    const { studentId, email } = req.body || {};

    if (!id) {
      return res.status(400).json({
        success: false,
        message: "Storefront ID is required."
      });
    }

    const trimmedStudentId = studentId && String(studentId).trim() ? String(studentId).trim() : null;
    const trimmedEmail = email && String(email).trim() ? String(email).trim().toLowerCase() : null;

    await client.query("BEGIN");

    const { rows: vendorRows } = await client.query(
      `
      SELECT
        v.id,
        v.student_id,
        v.name,
        s.email AS student_email
      FROM vendors v
      LEFT JOIN students s ON s.id = v.student_id
      WHERE v.id = $1
      LIMIT 1
      `,
      [id]
    );

    if (vendorRows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Storefront not found."
      });
    }

    const vendor = vendorRows[0];

    // Optional ownership check when studentId or email is supplied
    const matchesStudentId = trimmedStudentId && vendor.student_id && String(vendor.student_id) === trimmedStudentId;
    const matchesEmail = trimmedEmail && vendor.student_email && String(vendor.student_email).toLowerCase() === trimmedEmail;

    if ((trimmedStudentId || trimmedEmail) && !matchesStudentId && !matchesEmail) {
      await client.query("ROLLBACK");
      return res.status(403).json({
        success: false,
        message: "You do not have permission to delete this storefront."
      });
    }

    const { rows: listingRows } = await client.query(
      `
      SELECT COUNT(*)::int AS removed_count
      FROM listings
      WHERE vendor_id = $1
      `,
      [vendor.id]
    );

    const removedListingsCount = Number(listingRows[0]?.removed_count || 0);

    await client.query(
      `
      DELETE FROM vendors
      WHERE id = $1
      `,
      [vendor.id]
    );

    await client.query("COMMIT");

    return res.json({
      success: true,
      message: `Storefront "${vendor.name || "Untitled"}" has been deleted.`,
      deletedVendorId: vendor.id,
      removedListingsCount
    });
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {}

    console.error("Error deleting storefront:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to delete storefront."
    });
  } finally {
    client.release();
  }
});

// GET /api/marketplace/vendors/:id (Get a vendor)
router.get("/vendors/:id", async (req, res) => {
  try {
    const vendorId = String(req.params.id || "").trim();

    if (!vendorId) {
      return res.status(400).json({
        success: false,
        message: "Vendor ID is required."
      });
    }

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
      WHERE id = $1
      LIMIT 1
      `,
      [vendorId]
    );

    if (vendorRows.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Vendor not found."
      });
    }

    const { rows: listingRows } = await pool.query(
      `
      SELECT
        id,
        vendor_id,
        name,
        type,
        price,
        stock,
        created_at
      FROM listings
      WHERE vendor_id = $1
      ORDER BY created_at DESC
      `,
      [vendorId]
    );

    const { rows: reviewRows } = await pool.query(
      `
      SELECT
        id,
        vendor_id,
        student_id,
        reviewer_name,
        rating,
        comment,
        created_at
      FROM reviews
      WHERE vendor_id = $1
      ORDER BY created_at DESC
      `,
      [vendorId]
    );

    const v = vendorRows[0];

    const formattedListings = listingRows.map((l) => {
      return formatListingRow(l);
    });

    const formattedReviews = reviewRows.map((r) => ({
      id: r.id,
      vendorId: r.vendor_id,
      studentId: r.student_id,
      reviewerName: r.reviewer_name,
      rating: Number(r.rating || 0),
      comment: r.comment,
      createdAt: r.created_at
    }));

    const vendor = formatVendorRow(v);
    vendor.reviews = formattedReviews;
    vendor.products = formattedListings.filter((l) => String(l.type || "").toLowerCase() === "product");
    vendor.services = formattedListings.filter((l) => String(l.type || "").toLowerCase() === "service");
    

    return res.json({
      success: true,
      vendor
    });
  } catch (err) {
    console.error("Error fetching vendor storefront:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to load vendor storefront."
    });
  }
});

// PATCH /api/marketplace/vendors/:id (Edit Vendor profile)
router.patch("/vendors/:id", async (req, res) => {
  const client = await pool.connect();

  try {
    const id = String(req.params.id || "").trim();
    const { studentId, email, name, category, callContact, whatsappContact } = req.body || {};

    if (!id) {
      return res.status(400).json({
        success: false,
        message: "Storefront ID is required."
      });
    }

    const trimmedName = String(name || "").trim();
    const trimmedCategory = String(category || "").trim();

    if (trimmedName.length < 2) {
      return res.status(400).json({
        success: false,
        message: "Storefront name must be at least 2 characters."
      });
    }

    if (!trimmedCategory) {
      return res.status(400).json({
        success: false,
        message: "Category is required."
      });
    }

    const cleanCall = sanitizePhone(callContact);
    const cleanWhatsapp = sanitizePhone(whatsappContact);

    if (cleanCall.length < 10 && cleanWhatsapp.length < 10) {
      return res.status(400).json({
        success: false,
        message: "Provide at least one valid call or WhatsApp number."
      });
    }

    const trimmedStudentId = studentId && String(studentId).trim() ? String(studentId).trim() : null;
    const trimmedEmail = email && String(email).trim() ? String(email).trim().toLowerCase() : null;

    await client.query("BEGIN");

    const { rows: existingRows } = await client.query(
      `
      SELECT
        v.id,
        v.student_id,
        v.rating,
        v.reviews_count,
        v.completed_transactions,
        v.verified,
        s.email AS student_email
      FROM vendors v
      LEFT JOIN students s ON s.id = v.student_id
      WHERE v.id = $1
      LIMIT 1
      `,
      [id]
    );

    if (existingRows.length === 0) {
      await client.query("ROLLBACK");
      return res.status(404).json({
        success: false,
        message: "Storefront not found."
      });
    }

    const existing = existingRows[0];

    const matchesStudentId = trimmedStudentId && existing.student_id && String(existing.student_id) === trimmedStudentId;
    const matchesEmail = trimmedEmail && existing.student_email && String(existing.student_email).toLowerCase() === trimmedEmail;

    if ((trimmedStudentId || trimmedEmail) && !matchesStudentId && !matchesEmail) {
      await client.query("ROLLBACK");
      return res.status(403).json({
        success: false,
        message: "You do not have permission to update this storefront."
      });
    }

    const similarVendors = await findSimilarVendors(client, trimmedName, {excludeVendorId: existing.id});
    if (similarVendors.length > 0) {
      await client.query("ROLLBACK");
      return res.status(409).json({
        success: false,
        message: `Another storefront already uses a similar name ("${similarVendors[0].name}").`
      });
    }


    const { rows: listingRows } = await client.query(
      `
      SELECT id, name, type, price, stock
      FROM listings
      WHERE vendor_id = $1
      `,
      [existing.id]
    );

    const isFeatured = shouldFeatureVendor(
      {
        name: trimmedName,
        category: trimmedCategory,
        verified: existing.verified,
        completed_transactions: existing.completed_transactions,
        reviews_count: existing.reviews_count,
        rating: existing.rating,
        call_contact: cleanCall,
        whatsapp_contact: cleanWhatsapp
      },
      listingRows
    );

    const { rows: updatedRows } = await client.query(
      `
      UPDATE vendors
      SET
        name = $2,
        category = $3,
        call_contact = $4,
        whatsapp_contact = $5,
        featured = $6
      WHERE id = $1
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
      [
        existing.id,
        trimmedName,
        trimmedCategory,
        cleanCall,
        cleanWhatsapp,
        isFeatured
      ]
    );

    await client.query("COMMIT");

    const v = updatedRows[0];
    return res.json({
      success: true,
      message: "Storefront details updated.",
      vendor: formatVendorRow(v)
    });
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch (_) {}

    console.error("Error updating storefront:", err);
    return res.status(500).json({
      success: false,
      message: "Failed to update storefront details."
    });
  } finally {
    client.release();
  }
});

module.exports = router;