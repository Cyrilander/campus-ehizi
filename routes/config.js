const SERVICE_FEE = 500;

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

const TOP_RATING_THRESHOLD = 4;
const RECENT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000; // 7 days


module.exports = { SERVICE_FEE, CATEGORIES, TOP_RATING_THRESHOLD, RECENT_WINDOW_MS };