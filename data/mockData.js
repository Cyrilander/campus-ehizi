const DAY_MS = 24 * 60 * 60 * 1000;

const listings = [
  { id: "srv-bridal", vendorId: "sarahs-beauty-hub", name: "Bridal Makeup", price: 15000, kind: "service", type: "service" },
  { id: "srv-event", vendorId: "sarahs-beauty-hub", name: "Event Makeup", price: 10000, kind: "service", type: "service" },
  { id: "srv-photoshoot", vendorId: "sarahs-beauty-hub", name: "Photoshoot Makeup", price: 8000, kind: "service", type: "service" },
  { id: "prd-gloss", vendorId: "sarahs-beauty-hub", name: "Lip Gloss", price: 2500, inStock: 10, kind: "product", type: "product" },
  { id: "prd-powder", vendorId: "sarahs-beauty-hub", name: "Face Powder", price: 4000, inStock: 5, kind: "product", type: "product" },
  { id: "prd-charger", vendorId: "techfix-unijos", name: "Fast Charger & Cable", price: 6500, inStock: 8, kind: "product", type: "product" },
  { id: "prd-snackbox", vendorId: "campus-bites", name: "Campus Snack Pack", price: 3000, inStock: 15, kind: "product", type: "product" },
  { id: "srv-calc", vendorId: "smart-tutors", name: "Calculus Tutorial Session", price: 5000, kind: "service", type: "service" },
  { id: "srv-custom", vendorId: "stitch-and-design", name: "Custom Outfit Tailoring", price: 12000, kind: "service", type: "service" },
  { id: "srv-flyer", vendorId: "digital-graphix", name: "Event Flyer & Brand Kit", price: 4500, kind: "service", type: "service" }
];

const vendors = [
  {
    id: "sarahs-beauty-hub",
    name: "Sarah's Beauty Hub",
    initial: "S",
    studentId: "stu-1042",
    category: "Makeup Artists",
    type: "SERVICES",
    rating: 0,
    reviewsCount: 0,
    completedTransactions: 0,
    verified: true,
    featured: true,
    topRated: false,
    recent: false,
    contact: {
      call: "08043210000",
      whatsapp: "2348043210000"
    },
    createdAt: new Date(Date.now() - 1 * DAY_MS).toISOString()
  },
  {
    id: "techfix-unijos",
    name: "TechFix UNIJOS",
    initial: "T",
    category: "Gadgets & Accessories",
    type: "PRODUCTS",
    rating: 0,
    reviewsCount: 0,
    completedTransactions: 0,
    verified: true,
    featured: true,
    topRated: false,
    recent: false,
    contact: {
      call: "08043210001",
      whatsapp: "2348043210001"
    },
    createdAt: new Date(Date.now() - 3 * DAY_MS).toISOString()
  },
  {
    id: "campus-bites",
    name: "Campus Bites",
    initial: "C",
    category: "Food & Snacks",
    type: "PRODUCTS",
    rating: 0,
    reviewsCount: 0,
    completedTransactions: 0,
    verified: true,
    featured: true,
    topRated: false,
    recent: false,
    contact: {
      call: "08043210002",
      whatsapp: "2348043210002"
    },
    createdAt: new Date(Date.now() - 5 * DAY_MS).toISOString()
  },
  {
    id: "smart-tutors",
    name: "Smart Tutors",
    initial: "SD",
    category: "Academic & Lessons",
    type: "SERVICES",
    rating: 0,
    reviewsCount: 0,
    completedTransactions: 0,
    verified: true,
    featured: false,
    topRated: true,
    recent: false,
    contact: {
      call: "08043210003",
      whatsapp: "2348043210003"
    },
    createdAt: new Date(Date.now() - 14 * DAY_MS).toISOString()
  },
  {
    id: "stitch-and-design",
    name: "Stitch & Design",
    initial: "S",
    category: "Fashion Designers",
    type: "SERVICES",
    rating: 0,
    reviewsCount: 0,
    completedTransactions: 0,
    verified: true,
    featured: false,
    topRated: true,
    recent: false,
    contact: {
      call: "08043210004",
      whatsapp: "2348043210004"
    },
    createdAt: new Date(Date.now() - 15 * DAY_MS).toISOString()
  },
  {
    id: "digital-graphix",
    name: "Digital Graphix",
    initial: "D",
    category: "Graphic Designers",
    type: "SERVICES",
    rating: 0,
    reviewsCount: 0,
    completedTransactions: 0,
    verified: true,
    featured: false,
    topRated: false,
    recent: true,
    contact: {
      call: "08043210005",
      whatsapp: "2348043210005"
    },
    createdAt: new Date(Date.now() - 5 * DAY_MS).toISOString()
  }
];

const Students = [
  {
    id: "stu-1042",
    fullName: "Amina Yusuf",
    matricNumber: "UJ/2023/CS/1042",
    faculty: "Natural Sciences",
    department: "Computer Science",
    vendorId: "sarahs-beauty-hub",
    // level: "300 Level",
    phone: "08043211042",
    email: "amina.yusuf@unijos.edu.ng",
    password: "amina123",
    verified: true,
    // verifiedAt: new Date().toISOString(),
    // verifiedBy: "verifier-001",
    walletBalance: 12450.0,
    opayConnected: true // Indicates if the student has connected their OPay wallet
  },
  {
    id: "stu-1053",
    fullName: "Cyril Musa ishaku",
    matricNumber: "UJ/2023/AC/1053",
    faculty: "Social Sciences",
    department: "Accounting",
    // level: "300 Level",
    phone: "08034507500",
    email: "cyrilander@unijos.edu.ng",
    password: "skynet123",
    verified: true,
    walletBalance: 15450.0,
    opayConnected: true
  }
];

const orders = [
  {
    orderId: "CC-ORD-1001",
    studentId: "stu-1042",
    vendorId: "sarahs-beauty-hub",
    vendorName: "Sarah's Beauty Hub",
    itemName: "Event Makeup",
    itemType: "service",
    quantity: 1,
    // date: "2026-08-15",
    // time: "10:00",
    location: "University of Jos",
    instructions: "Would like a natural look with soft tones",
    subtotal: 10000,
    serviceFee: 500,
    totalAmount: 10500,
    paymentMethod: "OPay Wallet",
    status: "Paid",
    createdAt: "2026-08-01T09:00:00.000Z"
  },
  {
    orderId: "CC-ORD-1002",
    studentId: "stu-1042",
    vendorId: "smart-tutors",
    vendorName: "Smart Tutors",
    itemName: "Calculus Tutorial Session",
    itemType: "service",
    quantity: 1,
    // date: "2026-08-18",
    // time: "14:00",
    location: "Naraguta Campus Library",
    instructions: "Focus on integration techniques",
    subtotal: 5000,
    serviceFee: 500,
    totalAmount: 5500,
    paymentMethod: "OPay Wallet",
    status: "Pending",
    createdAt: "2026-08-02T11:30:00.000Z"
  }
];

const reviews = [];

module.exports = { vendors, Students, orders, listings, reviews };