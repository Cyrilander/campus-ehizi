const crypto = require("crypto");
const { TOP_RATING_THRESHOLD, RECENT_WINDOW_MS } = require("./config");

function formatVendorRow(v) {
  return {
    id: v.id,
    studentId: v.student_id,
    category: v.category || "",
    name: v.name,
    rating: Number(v.rating || 0),
    reviewsCount: Number(v.reviews_count || 0),
    completedTransactions: Number(v.completed_transactions || 0),
    verified: Boolean(v.verified),
    featured: Boolean(v.featured),
    topRated: v.rating >= TOP_RATING_THRESHOLD,
    callContact: v.call_contact,
    whatsappContact: v.whatsapp_contact,
    createdAt: v.created_at
  };
}

function formatListingRow(l) {
  const stockNum = Number(l.stock || 0);
  return {
    id: l.id,
    vendorId: l.vendor_id,
    name: l.name,
    type: l.type,
    kind: l.type,
    price: Number(l.price || 0),
    stock: stockNum,
    inStock: stockNum,
    category: l.vendor_category || "",
    vendorName: l.vendor_name || "Campus Vendor",
    vendorVerified: Boolean(l.vendor_verified),
    createdAt: l.created_at
  };
}

/**
 * Evaluates whether a vendor storefront meets the algorithmic bar for `featured`.
 * Purely rule-based and deterministic—no external calls or side effects.
 */
function shouldFeatureVendor(vendor = {}, listings = []) {
  const name = String(vendor.name || "").trim();
  const category = String(vendor.category || "").trim();
  const callContact = String(vendor.callContact ?? vendor.call_contact ?? "").replace(/\D/g, "");
  const whatsappContact = String(vendor.whatsappContact ?? vendor.whatsapp_contact ?? "").replace(/\D/g, "");

  // 1. Profile & contact completeness
  const hasCompleteProfile = Boolean(
    name.length >= 2 &&
    category.length > 0 &&
    (callContact.length >= 10 || whatsappContact.length >= 10)
  );
  if (!hasCompleteProfile) return false;

  // 2. Active catalog presence (at least one valid priced listing)
  const validListings = (Array.isArray(listings) ? listings : []).filter((item) => {
    const price = Number(item.price || 0);
    const stock = Number(item.stock ?? item.inStock ?? 0);
    return Boolean(String(item.name || "").trim()) && price > 0 && stock >= 0;
  });
  if (validListings.length === 0) return false;

  // 3. Trust & quality gate:
  //    - Verified student/vendor account gets immediate eligibility once profile + listing pass
  //    - Unverified accounts need demonstrated traction (completed transactions or strong rating)
  const isVerified = Boolean(vendor.verified);
  const completedTx = Number(vendor.completedTransactions ?? vendor.completed_transactions ?? 0);
  const reviewsCount = Number(vendor.reviewsCount ?? vendor.reviews_count ?? 0);
  const rating = Number(vendor.rating || 0);

  const hasDemonstratedQuality = completedTx >= 1 || (reviewsCount >= 2 && rating >= 4.2);
  return isVerified && hasDemonstratedQuality;
}

function isRecentVendor(vendor) {
  if (!vendor.createdAt) return false;
  const createdTime = new Date(vendor.createdAt).getTime();
  if (Number.isNaN(createdTime)) return false;
  return Date.now() - createdTime <= RECENT_WINDOW_MS;
}

function formatOrderRow(row, buyerName = undefined) {
  const formatted = {
    id: row.id,
    orderId: row.id,
    studentId: row.student_id,
    vendorId: row.vendor_id,
    listingId: row.listing_id,
    vendorName: row.vendor_name,
    itemName: row.item_name,
    itemType: row.item_type,
    quantity: Number(row.quantity),
    location: row.location,
    instructions: row.instructions,
    subtotal: Number(row.subtotal),
    serviceFee: Number(row.service_fee),
    totalAmount: Number(row.total_amount),
    paymentMethod: row.payment_method,
    status: row.status,
    createdAt: row.created_at
  };

  if (buyerName !== undefined) {
    formatted.buyerName = buyerName;
  }

  return formatted;
}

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

function hashToken(rawToken) {
  return crypto.createHash("sha256").update(String(rawToken)).digest("hex");
}

function sanitizePhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "").trim();
  if (!digits) return "";
  if (digits.startsWith("0") && digits.length === 11) {
    return `234${digits.slice(1)}`;
  }
  return digits;
}

module.exports = { 
    formatVendorRow, 
    formatListingRow, 
    shouldFeatureVendor, 
    isRecentVendor, 
    formatOrderRow, 
    hashPassword, 
    verifyPassword,
    hashToken,
    sanitizePhone
};