const express = require("express");
const router = express.Router();
const { vendors, listings, Students, reviews } = require("../data/mockData");

const CATEGORIES = {
  services: [
    "Tutors",
    "Makeup Artists",
    "Photographers",
    "Graphic Designers",
    "Hairstylists",
    "Fashion Designers"
  ],
  products: [
    "Fashion & Clothing",
    "Food & Snacks",
    "Beauty Products",
    "Gadgets & Accessories",
    "Books & Academic Materials"
  ]
};

const RECENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function isRecentVendor(vendor) {
  if (!vendor.createdAt) return false;
  const createdTime = new Date(vendor.createdAt).getTime();
  if (Number.isNaN(createdTime)) return false;
  return Date.now() - createdTime <= RECENT_WINDOW_MS;
}

function recalculateVendorRating(vendor) {
  const list = reviews.filter((r) => r.vendorId === vendor.id);
  vendor.reviewsCount = list.length;
  if (list.length === 0) {
    vendor.rating = 0;
    return;
  }
  const total = list.reduce((sum, r) => sum + Number(r.rating || 0), 0);
  vendor.rating = Number((total / list.length).toFixed(1));
}


// GET /api/marketplace?q=&category=
router.get("/", (req, res) => {
  const q = (req.query.q || "").trim().toLowerCase();
  const category = (req.query.category || "").trim().toLowerCase();

  let filtered = vendors;

  if (q) {
    filtered = filtered.filter((v) => {
      const inName = v.name.toLowerCase().includes(q);
      const inCat = v.category.toLowerCase().includes(q);
      const inListings = listings.filter((l) => l.vendorId == v.id).some((vl) => vl.name.toLowerCase().includes(q));
      return inName || inCat || inListings; // || inServices || inProducts;
    });
  }

  if (category) {
    filtered = filtered.filter((v) => v.category.toLowerCase().includes(category));
  }

  const vendorMap = new Map(vendors.map((v) => [String(v.id), v]));

  // Enrich and filter standalone listings by q and category
  const matchingListings = listings
    .map((item) => {
      const parentVendor = vendorMap.get(String(item.vendorId)) || {};
      return {
        ...item,
        category: item.category || parentVendor.category || "",
        vendorName: parentVendor.name || "Campus Vendor",
        vendorVerified: Boolean(parentVendor.verified)
      };
    })
    .filter((item) => {
      const matchesQ =
        !q ||
        (item.name || "").toLowerCase().includes(q) ||
        (item.description || "").toLowerCase().includes(q) ||
        (item.category || "").toLowerCase().includes(q) ||
        (item.vendorName || "").toLowerCase().includes(q);

      const matchesCategory =
        !category || (item.category || "").toLowerCase().includes(category);

      return matchesQ && matchesCategory;
    });



  const topRated = filtered.filter((v) => v.rating >= 4).sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 4);

  const recentMatches = filtered.filter(isRecentVendor);
  const recentlyAdded = (
  recentMatches.length > 0
    ? [...recentMatches].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
    : []
  ).slice(0, 4);

  res.json({
    success: true,
    categories: CATEGORIES,
    featured: filtered.filter((v) => v.featured),
    topRated: topRated,
    recentlyAdded: recentlyAdded,
    results: filtered,
    listings: matchingListings
  });
});

// POST /api/marketplace/listings
router.post("/listings", (req, res) => {
  const { businessName, type, category, itemName, price, phone, studentId, verified } = req.body || {};

  if (!businessName || !type || !category || !itemName || !price) {
    return res.status(400).json({
      success: false,
      message: "Please fill in all required listing fields."
    });
  }

  const numericPrice = Number(price);
  if (Number.isNaN(numericPrice) || numericPrice <= 0) {
    return res.status(400).json({
      success: false,
      message: "Please enter a valid price in Naira."
    });
  }

  const vendorSlug = businessName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

  

  let vendor = (vendors || []).find(
    (v) => v.id === vendorSlug || (studentId && v.studentId === studentId)
  );

  const cleanPhone = (phone || "08000000000").replace(/\D/g, "");
  const waPhone = cleanPhone.startsWith("0") ? `234${cleanPhone.slice(1)}` : cleanPhone;

  const nowIso = new Date().toISOString();

  if (!vendor) {
    vendor = {
      id: vendorSlug || `vendor-${Date.now()}`,
      studentId: studentId || null,
      name: businessName.trim(),
      initial: businessName.trim().slice(0, 2).toUpperCase(),
      category: category.trim(),
      rating: 0,
      reviewsCount: 0,
      completedTransactions: 0,
      verified: Boolean(verified),
      featured: true,
      recent: true,
      contact: {
        callUrl: `tel:${cleanPhone}`,
        whatsappUrl: `https://wa.me/${waPhone}`
      }
    };
    vendors.unshift(vendor);
  }

  vendor.createdAt = nowIso;

  const newItem = {
    id: `${type === "product" ? "prd" : "srv"}-${Date.now()}`,
    name: itemName.trim(),
    vendorId: vendor.id,
    price: numericPrice,
    kind: type,
    type: type
  };

  listings.push(newItem);

  // if (type === "product") {
  //   vendor.products.push(newItem);
  // } else {
  //   vendor.services.push(newItem);
  // }

  return res.status(201).json({
    success: true,
    message: "Listing published to Campus Ehizi Marketplace!",
    vendor,
    item: newItem
  });
});

// GET /api/marketplace/:vendorId/catalog/:itemId
router.get("/:vendorId/catalog/:itemId", (req, res) => {
  const { vendorId, itemId } = req.params;

  const vendor = (vendors || []).find((v) => v.id === vendorId);
  if (!vendor) {
    return res.status(404).json({
      success: false,
      message: "Vendor not found."
    });
  }

  // const allItems = [
  //   ...(listings.filter((l) => l.vendorId === vendor.id)
  //   .map((vl) => {
  //     if (!vl.type) {
  //       vl.type = vl.kind == "product" ? "product" : "service";
  //     }
  //     return vl;
  //   }))
  //   // ...(vendor.services || []).map((s) => ({ ...s, type: "service" })),
  //   // ...(vendor.products || []).map((p) => ({ ...p, type: "product" }))
  // ];

  const item = listings.find((entry) => entry.id === itemId);
  if (!item) {
    return res.status(404).json({
      success: false,
      message: "Service or product not found for this vendor."
    });
  }

  return res.json({
    success: true,
    vendor: {
      id: vendor.id,
      name: vendor.name,
      category: vendor.category,
      verified: vendor.verified,
      contact: vendor.contact
    },
    item
  });
});

// POST /api/marketplace/vendors (Create a new vendor storefront)
router.post("/vendors", (req, res) => {
  const { name, category, phone, whatsapp, studentId, verified } = req.body || {};

  if (!name || !category || !phone || !whatsapp) {
    return res.status(400).json({
      success: false,
      message: "Storefront name, category, and contact numbers are required."
    });
  }

  const vendorSlug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

  // Prevent duplicate vendor profile for the same student or brand slug
  const existingVendor = vendors.find(
    (v) => v.id === vendorSlug || (studentId && v.studentId === studentId) || (v.name.toLowerCase() === name.trim().toLowerCase())
  );

  if (existingVendor) {
    return res.status(409).json({
      success: false,
      message: `You already have a vendor storefront or an there is an existing storefront with name (${existingVendor.name}).`,
      vendor: existingVendor
    });
  }

  const existingIndex = Students.findIndex(
    (s) => s.id.toLowerCase() === studentId.trim().toLowerCase()
  );

  const cleanPhone = phone.replace(/\D/g, "");
  let cleanWhatsApp = whatsapp.replace(/\D/g, "");
  const waPhone = cleanWhatsApp.startsWith("0") ? `234${cleanWhatsApp.slice(1)}` : cleanWhatsApp;

  const newVendor = {
    id: vendorSlug || `vendor-${Date.now()}`,
    studentId: studentId || null,
    name: name.trim(),
    initial: name.trim().slice(0, 2).toUpperCase(),
    category: category.trim(),
    rating: 0,
    reviewsCount: 0,
    completedTransactions: 0,
    verified: Boolean(verified),
    featured: true,
    createdAt: new Date().toISOString(),
    contact: {
      call: cleanPhone,
      whatsapp: waPhone
    }
  };

  vendors.unshift(newVendor);

  Students[existingIndex].vendorId = newVendor.id;

  return res.status(201).json({
    success: true,
    message: "Vendor storefront created! Redirecting to add your first listing...",
    vendor: newVendor
  });
});

// Add a product or service directly to a vendor's catalog
router.post("/:vendorId/catalog", (req, res) => {
  const { vendorId } = req.params;
  const { type, name, price, inStock } = req.body || {};

  const vendor = vendors.find((v) => v.id === vendorId);
  if (!vendor) {
    return res.status(404).json({
      success: false,
      message: "Vendor storefront not found."
    });
  }

  const normalizedType = type === "product" ? "product" : "service";
  const numericPrice = Number(price);

  if (!name || !String(name).trim() || Number.isNaN(numericPrice) || numericPrice <= 0) {
    return res.status(400).json({
      success: false,
      message: "Please provide a valid item name and price."
    });
  }

  const newItem = {
    id: `${normalizedType === "product" ? "prd" : "srv"}-${Date.now()}`,
    vendorId: vendor.id,
    name: String(name).trim(),
    price: numericPrice,
    type: normalizedType,
    kind: normalizedType,
  };

  if (inStock > 0) newItem.inStock = inStock;

  listings.push(newItem);

  // if (normalizedType === "product") {
  //   vendor.products = vendor.products || [];
  //   vendor.products.push(newItem);
  // } else {
  //   vendor.services = vendor.services || [];
  //   vendor.services.push(newItem);
  // }

  // vendor.createdAt = new Date().toISOString();

  return res.status(201).json({
    success: true,
    message: "Item added to storefront.",
    item: newItem,
    vendor
  });
});

// Remove a product or service from a vendor's catalog
router.delete("/:vendorId/catalog/:type/:itemId", (req, res) => {
  const { vendorId, type, itemId } = req.params;

  const vendor = vendors.find((v) => v.id === vendorId);
  if (!vendor) {
    return res.status(404).json({
      success: false,
      message: "Vendor storefront not found."
    });
  }

  // const listKey = type === "product" ? "products" : "services";
  // const list = vendor[listKey] || [];
  // const nextList = list.filter((entry) => entry.id !== itemId);
  // nextList.length === list.length

  const index = listings.findIndex((l) => l.id === itemId);
;
  if (index === -1) { 
    return res.status(404).json({
      success: false,
      message: "Catalog item not found."
    });
  }

  // vendor[listKey] = nextList;
  listings.splice(index, 1);

  return res.json({
    success: true,
    message: "Item removed from storefront.",
    vendor
  });
});

// POST /api/marketplace/:vendorId/reviews (Submit a customer review)
router.post("/:vendorId/reviews", (req, res) => {
  const { vendorId } = req.params;
  const { reviewerName, studentId, rating, comment } = req.body || {};

  const vendor = vendors.find((v) => v.id === vendorId);
  if (!vendor) {
    return res.status(404).json({
      success: false,
      message: "Vendor storefront not found."
    });
  }

  const numericRating = Number(rating);
  if (Number.isNaN(numericRating) || numericRating < 1 || numericRating > 5) {
    return res.status(400).json({
      success: false,
      message: "Please select a rating between 1 and 5 stars."
    });
  }

  if (!comment || !String(comment).trim()) {
    return res.status(400).json({
      success: false,
      message: "Please enter a short review comment."
    });
  }

  // vendor.reviews = vendor.reviews || [];

  const newReview = {
    id: `rev-${Date.now()}`,
    reviewerName: (reviewerName || "").trim() || "Anonymous Student",
    studentId: studentId || null,
    vendorId: vendor.id,
    rating: numericRating,
    comment: String(comment).trim(),
    createdAt: new Date().toISOString()
  };

  reviews.unshift(newReview);
  const vendorReviews = reviews.filter((r) => r.vendorId === vendor.id);
  vendor.reviewsCount = vendorReviews.length;

  const totalScore = vendorReviews.reduce((sum, r) => sum + Number(r.rating || 0), 0);
  vendor.rating = Number((totalScore / vendorReviews.length).toFixed(1));

  return res.status(201).json({
    success: true,
    message: "Review submitted!",
    review: newReview,
    vendor
  });
});

// PUT /api/marketplace/:vendorId/reviews/:reviewId (Edit an existing review)
router.put("/:vendorId/reviews/:reviewId", (req, res) => {
  const { vendorId, reviewId } = req.params;
  const { studentId, rating, comment } = req.body || {};

  const vendor = vendors.find((v) => v.id === vendorId);
  if (!vendor) {
    return res.status(404).json({ success: false, message: "Vendor storefront not found." });
  }

  const review = reviews.find((r) => r.id === reviewId);
  if (!review) {
    return res.status(404).json({ success: false, message: "Review not found." });
  }

  if (review.studentId && studentId && review.studentId !== studentId) {
    return res.status(403).json({ success: false, message: "You can only edit your own review." });
  }

  const numericRating = Number(rating);
  if (Number.isNaN(numericRating) || numericRating < 1 || numericRating > 5) {
    return res.status(400).json({ success: false, message: "Rating must be between 1 and 5." });
  }

  if (!comment || !String(comment).trim()) {
    return res.status(400).json({ success: false, message: "Review comment cannot be empty." });
  }

  review.rating = numericRating;
  review.comment = String(comment).trim();
  review.updatedAt = new Date().toISOString();

  recalculateVendorRating(vendor);

  return res.json({
    success: true,
    message: "Review updated!",
    review,
    vendor
  });
});

// DELETE /api/marketplace/:vendorId/reviews/:reviewId (Delete a review)
router.delete("/:vendorId/reviews/:reviewId", (req, res) => {
  const { vendorId, reviewId } = req.params;
  const { studentId } = req.body || {};

  const vendor = vendors.find((v) => v.id === vendorId);
  if (!vendor) {
    return res.status(404).json({ success: false, message: "Vendor storefront not found." });
  }

  // const reviews = vendor.reviews || [];
  const index = reviews.findIndex((r) => r.id === reviewId);
  if (index === -1) {
    return res.status(404).json({ success: false, message: "Review not found." });
  }

  const target = reviews[index];

  if (target.studentId && studentId && target.studentId !== studentId) {
    return res.status(403).json({ success: false, message: "You can only delete your own review." });
  }

  reviews.splice(target, 1);
  recalculateVendorRating(vendor);

  return res.json({
    success: true,
    message: "Review deleted.",
    vendor
  });
});

// DELETE /api/marketplace/vendors/:id
router.delete("/vendors/:id", (req, res) => {
  const { id } = req.params;
  const { studentId, email } = req.body || {};

  const vendorIndex = vendors.findIndex((v) => String(v.id) === String(id));
  if (vendorIndex === -1) {
    return res.status(404).json({
      success: false,
      message: "Storefront not found."
    });
  }

  const vendor = vendors[vendorIndex];

  // Optional ownership check when studentId or email is supplied
  const matchesStudentId = studentId && vendor.studentId && String(vendor.studentId) === String(studentId);
  const matchesEmail = email && vendor.email && String(vendor.email).toLowerCase() === String(email).toLowerCase();

  if ((studentId || email) && !matchesStudentId && !matchesEmail) {
    return res.status(403).json({
      success: false,
      message: "You do not have permission to delete this storefront."
    });
  }

  vendors.splice(vendorIndex, 1);

  // Remove standalone listings belonging to this storefront
  let removedListingsCount = 0;
  if (typeof listings !== "undefined" && Array.isArray(listings)) {
    for (let i = listings.length - 1; i >= 0; i--) {
      if (String(listings[i].vendorId) === String(vendor.id)) {
        listings.splice(i, 1);
        removedListingsCount++;
      }
    }
  }

  // Clear vendorId reference on matching student record if present
  if (typeof Students !== "undefined" && Array.isArray(Students)) {
    Students.forEach((student) => {
      if (String(student.vendorId || "") === String(vendor.id)) {
        delete student.vendorId;
      }
    });
  }

  return res.json({
    success: true,
    message: `Storefront "${vendor.name || "Untitled"}" has been deleted.`,
    deletedVendorId: vendor.id,
    removedListingsCount
  });
});

// GET /api/marketplace/vendors/:id
router.get("/vendors/:id", (req, res) => {
  const vendor = vendors.find((v) => v.id === req.params.id);
  if (!vendor) {
    return res.status(404).json({ success: false, message: "Vendor not found." });
  }

  const vendorListings = listings.filter((listing) => listing.vendorId === vendor.id);
  vendor.reviews = reviews.filter((review) => review.vendorId === vendor.id);
  vendor.products = vendorListings.filter((l) => l.type === "product");
  vendor.services = vendorListings.filter((l) => l.type === "service");

  res.json({ success: true, vendor });
});



module.exports = router;