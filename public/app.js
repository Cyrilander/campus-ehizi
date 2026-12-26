const SERVICE_FEE = 500;
const STUDENT_STORAGE_KEY = "campusEhiziStudent";
const VENDOR_STORAGE_KEY = "campusEhiziVendor";


function formatNaira(amount) {
  return `₦${Number(amount || 0).toLocaleString("en-NG")}`;
}

function getQueryParam(key) {
  const params = new URLSearchParams(window.location.search);
  return params.get(key);
}

function extractDate(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleDateString("en-NG", { dateStyle: "medium" });
}

function extractTime(isoString) {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleTimeString("en-NG", { timeStyle: "short" });
}

function getStoredStudent() {
  try {
    const raw = localStorage.getItem(STUDENT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    return null;
  }
}

function saveStoredStudent(student) {
  try {
    localStorage.setItem(STUDENT_STORAGE_KEY, JSON.stringify(student));
    console.log(student);
  } catch (err) {
    console.warn("Unable to persist student session:", err);
  }
}

function getStoredVendor() {
  try {
    const raw = localStorage.getItem(VENDOR_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    return null;
  }
}

function saveStoredVendor(vendor) {
  try {
    localStorage.setItem(VENDOR_STORAGE_KEY, JSON.stringify(vendor));
  } catch (err) {
    console.warn("Unable to persist vendor session:", err);
  }
}

function setText(selector, value) {
  const el = document.querySelector(selector);
  if (el && value !== undefined && value !== null) {
    el.textContent = value;
  }
}

function highlightActiveNav() {
  const currentPage = window.location.pathname.split("/").pop() || "index.html";
  document.querySelectorAll(".nav-link, .bottom-nav-item").forEach((link) => {
    const href = link.getAttribute("href");
    if (!href) return;
    const cleanHref = href.split("?")[0];
    link.classList.toggle("active", cleanHref === currentPage);
  });
}

function updateNavbarAuthLink() {
  const signInLink = document.querySelector(".sign-in-link");
  if (!signInLink) return;

  try {
    const savedStudent = getStoredStudent();

    if (savedStudent && (savedStudent.id || savedStudent.email)) {
      signInLink.textContent = "Dashboard";
      signInLink.href = "dashboard.html";
    } else {
      signInLink.textContent = "Sign In";
      signInLink.href = "signin.html";
    }
  } catch (err) {
    signInLink.textContent = "Sign In";
    signInLink.href = "signin.html";
  }
  signInLink.hidden = false;
}

function updateNavbarCreateStudentLink() {
  const createLink = document.querySelector("[data-create-student-from-market]");
  if (!createLink) return;

  try {
    const savedStudent = getStoredStudent();

    if (savedStudent && (savedStudent.id || savedStudent.email)) {
      createLink.textContent = "Dashboard";
      createLink.href = "dashboard.html";
    } else {
      createLink.textContent = "Create Student";
      createLink.href = "signup.html";
    }
  } catch (err) {
    createLink.textContent = "Create Student";
    createLink.href = "signup.html";
  }
  createLink.hidden = false;
}

async function hashText(text) {
  const input = String(text ?? "");

  if (window.isSecureContext && window.crypto && window.crypto.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(input);
    const hashBuffer = await window.crypto.subtle.digest("SHA-256", data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  // Fallback for non-HTTPS LAN/mobile testing so submit still completes
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

function setButtonLoading(button, isLoading, loadingText = "") {
  if (!button) return;

  if (isLoading) {
    if (!button.dataset.originalHtml) {
      button.dataset.originalHtml = button.innerHTML;
    }
    button.disabled = true;
    button.classList.add("is-btn-loading");
    button.setAttribute("aria-busy", "true");

    const label = loadingText ? `<span class="btn-loading-label">${loadingText}</span>` : "";
    button.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span>${label}`;
  } else {
    button.disabled = false;
    button.classList.remove("is-btn-loading");
    button.removeAttribute("aria-busy");

    if (button.dataset.originalHtml) {
      button.innerHTML = button.dataset.originalHtml;
      delete button.dataset.originalHtml;
    }
  }
}

async function runWithButtonLoading(button, asyncFn, loadingText = "") {
  setButtonLoading(button, true, loadingText);
  try {
    return await asyncFn();
  } finally {
    // setTimeout(() => {
    //   setButtonLoading(button, false);
    // }, 5000);
    setButtonLoading(button, false);
  }
}

function setButtonEventListener(btn, event, asyncFn, loadingText = "") {
  btn.addEventListener(event, async () => {
    await runWithButtonLoading(btn, asyncFn, loadingText);
  });
}

function setSubmitButtonEventListener(form, asyncFn, loadingText = "") {
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    await runWithButtonLoading(form.querySelector("button[type='submit']"), asyncFn, loadingText);
  });
}

async function handleDeleteStorefront(button, vendor, currentStudent, onDeleted) {
  if (!vendor || !vendor.id) return;

  const storeName = vendor.name || "this storefront";
  const confirmed = window.confirm(
    `Delete "${storeName}"? This will also remove its active listings.`
  );
  if (!confirmed) return;

  await runWithButtonLoading(
    button,
    async () => {
      try {
        const res = await fetch(`/api/marketplace/vendors/${encodeURIComponent(vendor.id)}`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            studentId: currentStudent?.id || "",
            email: currentStudent?.email || ""
          })
        });
        const data = await res.json();

        if (!res.ok || !data.success) {
          window.alert(data.message || "Could not delete storefront.");
          return;
        }

        if (typeof onDeleted === "function") {
          onDeleted(data);
        }
      } catch (err) {
        window.alert("Network error deleting storefront.");
      }
    },
    "Deleting..."
  );
}

// 1. Student Registration Page (signup.html)
function initSignUpPage() {
  const form = document.querySelector("[data-verification-form]");
  if (!form) return;

  const statusBox = document.querySelector("[data-verification-status]");
  const existing = getStoredStudent();

  if (existing) {
    if (form.elements.fullName) form.elements.fullName.value = existing.fullName || "";
    if (form.elements.matricNumber) form.elements.matricNumber.value = existing.matricNumber || "";
    if (form.elements.faculty) form.elements.faculty.value = existing.faculty || "";
    if (form.elements.department) form.elements.department.value = existing.department || "";
    if (form.elements.phone) form.elements.phone.value = existing.phone || "";
    if (form.elements.email) form.elements.email.value = existing.email || "";
    if (form.elements.password) form.elements.password.value = existing.password || "";
  }

  setSubmitButtonEventListener(form, async () => {
    // e.preventDefault();
    statusBox.textContent = "";

    const formData = new FormData(form);

    const password = formData.get("password").trim();
    const confirmPass = formData.get("confirmPassword").trim();
    if (password !== confirmPass) {
      statusBox.textContent = "Passwords do not match!";
      statusBox.dataset.statusType = "error";
      setStatusBoxState(statusBox);
      return;
    }

    const payload = {
      fullName: (formData.get("fullName") || "").trim(),
      matricNumber: (formData.get("matricNumber") || "").trim(),
      faculty: (formData.get("faculty") || "").trim(),
      department: (formData.get("department") || "").trim(),
      phone: (formData.get("phone") || "").trim(),
      email: (formData.get("email") || "").trim(),
      password: (formData.get("password") || "").trim()
    };

    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        if (statusBox) {
          statusBox.textContent = data.message || "Registration failed. Check your details.";
          statusBox.dataset.statusType = "error";
          setStatusBoxState(statusBox);
        } else {
          alert(data.message || "Registration failed. Check your details.");
        }
        return;
      }

      // New email verification flow: do NOT save session or redirect to dashboard yet
      if (data.requiresVerification) {
        const email = payload.email || data.student?.email || "your university email";
        const msg = data.message || `Account created! We sent a verification link to ${email}. Please verify your email before signing in.`;

        if (statusBox) {
          statusBox.textContent = msg;
          statusBox.dataset.statusType = data.emailSent === false ? "error" : "success";
          setStatusBoxState(statusBox);
        } else {
          alert(msg);
        }

        // Optional: clear the form and disable submit briefly so they don't double-register
        if (typeof form !== "undefined" && form) {
          form.reset();
        }
        return;
      }

      // Fallback if verification is ever disabled on the backend

      saveStoredStudent(data.student);

      if (statusBox) {
        statusBox.textContent = `Registered: ${data.student.fullName} (${data.student.matricNumber}). Redirecting to dashboard...`;
        statusBox.dataset.statusType = 'success';
        setStatusBoxState(statusBox);
      }

      setTimeout(() => {
        window.location.href = `dashboard.html?studentId=${encodeURIComponent(data.student.id)}`;
        statusBox.dataset.statusType = "success";
        setStatusBoxState(statusBox);
      }, 600);
    } catch (err) {
      if (statusBox) {
        statusBox.textContent = "Network error while verifying student account.";
        statusBox.dataset.statusType = "error";
        setStatusBoxState(statusBox);
      } else {
        alert("Network error while verifying student account.");
      }
    }
  });
}

const AVATAR_COLORS = [
  "avatar-purple",
  "avatar-blue",
  "avatar-orange",
  "avatar-green",
  "avatar-pink",
  "avatar-yellow",
  "avatar-teal"
];

function renderVendorCard(vendor, index = 0) {
  const colorClass = vendor.avatarColor || AVATAR_COLORS[index % AVATAR_COLORS.length];
  const initial = (vendor.initial || vendor.name.charAt(0)).toUpperCase();
  const verifiedBadge = vendor.verified
    ? `<span class="badge-verified">Verified</span>`
    : "";

  return `
    <a href="vendor-profile.html?vendorId=${encodeURIComponent(vendor.id)}" class="vendor-card-link">
      <div class="vendor-card">
        <div class="vendor-avatar ${colorClass}">${initial}</div>
        <div class="vendor-info">
          <h3>${vendor.name}</h3>
          <span class="vendor-category">${vendor.category}</span>
          <div class="vendor-meta">
            <span class="rating">★ ${vendor.rating}</span>
            ${verifiedBadge}
          </div>
        </div>
      </div>
    </a>
  `;
}

function renderVendorMiniItem(vendor, index = 0, options = {}) {
  const colorClass = vendor.avatarColor || AVATAR_COLORS[(index + 3) % AVATAR_COLORS.length];
  const initial = (vendor.initial || vendor.name.charAt(0)).toUpperCase();
  const suffix = options.isRecent ? "New" : `${vendor.rating}★`;

  return `
    <a href="vendor-profile.html?vendorId=${encodeURIComponent(vendor.id)}" class="vendor-card-link">
      <div class="vendor-mini-item">
        <div class="mini-avatar ${colorClass}">${initial}</div>
        <div class="mini-details">
          <h4>${vendor.name}</h4>
          <p>${vendor.category} • ${suffix}</p>
        </div>
      </div>
    </a>
  `;
}

// function renderListingCard(item) {
//   const isService = item.type === "service";
//   const badgeClass = isService ? "service-tag" : "product-tag";
//   const badgeLabel = isService ? "SERVICE" : "PRODUCT";
//   const actionLabel = isService ? "Book Service" : "Buy Product";

//   return `
//     <div class="vendor-card listing-card">
//       <div class="vendor-header">
//         <div>
//           <span class="category-badge ${badgeClass}">${badgeLabel}</span>
//           <h3>${item.name || "Campus Item"}</h3>
//         </div>
//         <span class="item-price">${formatNaira(item.price)}</span>
//       </div>
//       ${item.description ? `<p class="vendor-desc">${item.description}</p>` : ""}
//       <p class="vendor-meta">
//         By <a href="vendor-profile.html?vendorId=${encodeURIComponent(item.vendorId)}">${item.vendorName || "Campus Vendor"}</a>
//         ${item.vendorVerified ? `<span class="verified-badge">✓ Verified</span>` : ""}
//       </p>
//       <div class="vendor-actions">
//         <a href="order-details.html?vendorId=${encodeURIComponent(item.vendorId)}&itemId=${encodeURIComponent(item.id)}" class="btn btn-primary btn-sm">
//           ${actionLabel}
//         </a>
//         <a href="vendor-profile.html?vendorId=${encodeURIComponent(item.vendorId)}" class="btn btn-secondary btn-sm">
//           Storefront
//         </a>
//       </div>
//     </div>
//   `;
// }

function renderListingCard(item) {
  const isService = item.type === "service";
  const badgeClass = isService ? "service-tag" : "product-tag";
  const badgeLabel = isService ? "SERVICE" : "PRODUCT";
  const actionLabel = isService ? "Book Service" : "Buy Product";

  return `
    <article class="listing-card">
      <div class="listing-top-row">
        <span class="category-badge ${badgeClass}">${badgeLabel}</span>
        <span class="listing-price">${formatNaira(item.price)}</span>
      </div>

      <h3 class="listing-title">${item.name || "Campus Item"}</h3>
      ${item.description ? `<p class="listing-desc">${item.description}</p>` : ""}

      <p class="listing-vendor">
        <span>By</span>
        <a href="vendor-profile.html?vendorId=${encodeURIComponent(item.vendorId)}">${item.vendorName || "Campus Vendor"}</a>
        ${item.vendorVerified ? `<span class="verified-pill">✓ Verified</span>` : ""}
      </p>

      <div class="listing-actions">
        <a
          href="order-details.html?vendorId=${encodeURIComponent(item.vendorId)}&itemId=${encodeURIComponent(item.id)}"
          class="btn btn-primary btn-sm listing-btn"
        >
          ${actionLabel}
        </a>
        <a
          href="vendor-profile.html?vendorId=${encodeURIComponent(item.vendorId)}"
          class="btn btn-secondary btn-sm listing-btn"
        >
          Storefront
        </a>
      </div>
    </article>
  `;
}

// 2. Marketplace Page (marketplace.html)
function initMarketplacePage() {
  const marketContainer = document.querySelector("[data-marketplace-page]");
  if (!marketContainer) return;

  const searchInput = document.querySelector("[data-marketplace-search]");
  const searchSpinner = document.querySelector("[data-search-spinner]");
  const categorySelect = document.querySelector("[data-marketplace-category]");
  // const categoryChips = document.querySelectorAll(".category-chips .chip");
  const featuredGrid = document.querySelector("[data-featured-vendors]");
  const topRatedGrid = document.querySelector("[data-top-rated-vendors]");
  const recentGrid = document.querySelector("[data-recent-vendors]");
  const searchSection = document.querySelector("[data-search-section]");
  const resultsGrid = document.querySelector("[data-search-results]");
  const searchCount = document.querySelector("[data-search-count]");
  const listingSearchGrid = document.querySelector("[data-listing-search-results]");
  const vendorBottomLink = document.querySelector("[data-vendor-bottom-link]");
  const vendorBottomLinkText = document.querySelector("[data-vendor-bottom-link-text]");
  const dashboardBottomLink = document.querySelector("[data-dashboard-bottom-link]");
  const dataCategoriesEl = document.querySelector("[data-categories]");
  const quickServiceChips = document.querySelector("[data-service-chips]");
  const quickProductChips = document.querySelector("[data-product-chips]");
  // const allListingsGrid = document.querySelector("[data-listings-grid]");
  // const listingsCount = document.querySelector("[data-listings-count]");

  function setupChips() {
    const categoryChips = document.querySelectorAll(".category-chips .chip");
    const categorySelect = document.querySelector("[data-marketplace-category]");

    let debounceTimer;
    if (searchInput) {
      searchInput.addEventListener("input", () => {
        // Clear chip highlight when typing a custom search
        categoryChips.forEach((c) => c.classList.remove("active-chip"));
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          loadMarketplace(searchInput.value, categorySelect ? categorySelect.value : "");
        }, 200);
      });
    }

    if (categorySelect) {
      categorySelect.addEventListener("change", () => {
        loadMarketplace(searchInput ? searchInput.value : "", categorySelect.value);
      });
    }

    // Filter when a Quick Category chip is clicked
    categoryChips.forEach((chip) => {
      chip.style.cursor = "pointer";
      chip.addEventListener("click", () => {
        const chipText = chip.textContent.trim();
        const isAlreadyActive = chip.classList.contains("active-chip");

        categoryChips.forEach((c) => c.classList.remove("active-chip"));

        if (isAlreadyActive) {
          // Clicking the active chip again clears the filter
          if (searchInput) searchInput.value = "";
          loadMarketplace("", categorySelect ? categorySelect.value : "");
        } else {
          chip.classList.add("active-chip");
          if (searchInput) searchInput.value = chipText;
          loadMarketplace(chipText, categorySelect ? categorySelect.value : "");
          if (searchSection) {
            searchSection.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }
        }
      });
    });
  }

  async function loadMarketplace(query = "", category = "") {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (category) params.set("category", category);

    const qs = params.toString();
    const url = qs ? `/api/marketplace?${qs}` : "/api/marketplace";

    let spinnerDelay = setTimeout(() => {
      if (searchSpinner) searchSpinner.hidden = false;
      // allListingsGrid?.classList.add("is-loading");
      listingSearchGrid?.classList.add("is-loading");
      resultsGrid?.classList.add("is-loading");
      featuredGrid?.classList.add("is-loading");
      topRatedGrid?.classList.add("is-loading");
      recentGrid?.classList.add("is-loading");

    }, 120);

    try {
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok || !data.success) return;

      const matchingListings = data.listings || [];
      const matchingVendors = data.results || [];

      if (!dataCategoriesEl.dataset.bound) {
        const { services, products } = data.categories;
        if (quickServiceChips) quickServiceChips.innerHTML = services.map((s) => `<span class="chip">${s}</span>`).join("");
        if (quickProductChips) quickProductChips.innerHTML = products.map((p) => `<span class="chip">${p}</span>`).join("");
        setupChips();
        dataCategoriesEl.dataset.bound = true;
      }
      
      if (featuredGrid) {
        featuredGrid.innerHTML = (data.featured || []).map((v, idx) => renderVendorCard(v, idx)).join("") || "<p>No featured vendors.</p>";
      }
      if (topRatedGrid) {
        topRatedGrid.innerHTML = (data.topRated || []).map((v, idx) => renderVendorMiniItem(v, idx)).join("") || "<p>No top-rated vendors.</p>";
      }
      if (recentGrid) {
        recentGrid.innerHTML = (data.recentlyAdded || []).map((v, idx) => renderVendorMiniItem(v, idx, { isRecent: true })).join("") || "<p>No recent vendors.</p>";
      }

      // Always populate the Campus Listings section
      // if (allListingsGrid) {
      //   allListingsGrid.innerHTML =
      //     matchingListings.map((item) => renderListingCard(item)).join("") ||
      //     "<p>No listings available yet.</p>";
      // }
      // if (listingsCount) {
      //   listingsCount.textContent = `${matchingListings.length} available product${matchingListings.length === 1 ? "" : "s"} & services`;
      // }

      const isFiltering = Boolean(query.trim() || category.trim());
      if (searchSection) {
        searchSection.hidden = !isFiltering;
      }
      
      if (isFiltering) {
        if (searchCount) {
          const label = query.trim() || category.trim();
          searchCount.textContent = `${matchingListings.length} listing${matchingListings.length === 1 ? "" : "s"} & ${matchingVendors.length} vendor${matchingVendors.length === 1 ? "" : "s"} for "${label}"`;
        }
        if (listingSearchGrid) {
          listingSearchGrid.innerHTML =
            matchingListings.map((item) => renderListingCard(item)).join("") ||
            "<p>No matching listings found.</p>";
        }
        if (resultsGrid) {
          resultsGrid.innerHTML =
            matchingVendors.map((v, idx) => renderVendorCard(v, idx)).join("") ||
            "<p>No matching vendors found.</p>";
        }
      }
    } catch (err) {
      console.error("Failed to load marketplace:", err);
    } finally {
      clearTimeout(spinnerDelay);
      if (searchSpinner) searchSpinner.hidden = true;
      // allListingsGrid?.classList.remove("is-loading");
      listingSearchGrid?.classList.remove("is-loading");
      resultsGrid?.classList.remove("is-loading");
      featuredGrid?.classList.remove("is-loading");
      topRatedGrid?.classList.remove("is-loading");
      recentGrid?.classList.remove("is-loading");
    }
  }


  const savedStudent = getStoredStudent();
  const savedVendor = getStoredVendor();

  if (dashboardBottomLink) {
    dashboardBottomLink.hidden = !savedStudent;
  }

  if (vendorBottomLink && vendorBottomLinkText) {
    if (savedStudent && savedVendor?.id) {
      vendorBottomLink.hidden = false;
      vendorBottomLink.href = "vendor-profile.html?vendorId=" + encodeURIComponent(savedVendor.id);
      vendorBottomLinkText.textContent = "Manage Store";

    } else if (savedStudent && !savedVendor?.id) {
      vendorBottomLink.hidden = false;
      vendorBottomLink.href = "create-vendor.html";
      vendorBottomLinkText.textContent = "Create Store";
    } else {
      vendorBottomLink.hidden = false;
      vendorBottomLink.href = "signin.html";
      vendorBottomLinkText.textContent = "Sign In to Create Store";
    }
  }

  const initialQuery = getQueryParam("q") || "";
  const initialCategory = getQueryParam("category") || "";
  if (searchInput && initialQuery) searchInput.value = initialQuery;
  if (categorySelect && initialCategory) categorySelect.value = initialCategory;

  loadMarketplace(initialQuery, initialCategory);
}

function isStorefrontOwner(vendor) {
  const savedStudent = JSON.parse(localStorage.getItem(STUDENT_STORAGE_KEY) || "null");

  if (savedStudent?.id && vendor.studentId && savedStudent.id === vendor.studentId) {
    return true;
  }
  
  return false;
}

function renderCatalogRow(vendor, item, type, isOwner) {
  const actionControl = isOwner
    ? `<button type="button" class="btn-remove-item" data-remove-item data-item-type="${type}" data-item-id="${item.id}">Remove</button>`
    : `<a href="order-details.html?vendorId=${encodeURIComponent(vendor.id)}&itemId=${encodeURIComponent(item.id)}" class="btn btn-primary btn-sm">Order</a>`;

  return `
    <div class="catalog-item">
      <div>
        <strong>${item.name}</strong>
        <span>₦${Number(item.price).toLocaleString()}</span>
      </div>
      ${actionControl}
    </div>
  `;
}

function bindStorefrontManager(vendor, reloadVendor) {
  const contactActions = document.querySelector("[data-vendor-contact-actions]");
  const ownerPanel = document.querySelector("[data-owner-management]");
  const ownerForm = document.querySelector("[data-owner-add-form]");
  const statusEl = document.querySelector("[data-owner-status]");
  const isOwner = isStorefrontOwner(vendor);

  if (contactActions) {
    contactActions.hidden = isOwner;
  }
  if (ownerPanel) {
    ownerPanel.hidden = !isOwner;
  }
  if (!isOwner) return;

  const listingTypeSelect = document.querySelector('select[name="type"]');
  const stockInput = document.querySelector('input[name="inStock"]');

  function syncListingTypeFields() {
    if (!listingTypeSelect) return;

    const isProduct = listingTypeSelect.value === "product";

    if (stockInput) {
      stockInput.hidden = !isProduct;
      stockInput.required = isProduct;
      if (!isProduct) {
        stockInput.value = "";
      } else if (!stockInput.value) {
        stockInput.value = "1";
      }
    }
  }

  if (listingTypeSelect) {
    listingTypeSelect.addEventListener("change", syncListingTypeFields);
    // Sync initial state on page load to match the default <option>
    syncListingTypeFields();
  }

  // Handle item removal
  document.querySelectorAll("[data-remove-item]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const itemType = btn.getAttribute("data-item-type");
      const itemId = btn.getAttribute("data-item-id");
      btn.disabled = true;
      btn.textContent = "Removing...";

      try {
        const res = await fetch(
          `/api/marketplace/${encodeURIComponent(vendor.id)}/catalog/${encodeURIComponent(itemType)}/${encodeURIComponent(itemId)}`,
          { method: "DELETE" }
        );
        const data = await res.json();
        if (res.ok && data.success) {
          if (statusEl) statusEl.textContent = data.message;
          await reloadVendor();
        }
      } catch (err) {
        console.error("Failed to remove item:", err);
      } finally {
        btn.disabled = false;
        btn.textContent = "Remove";
      }
    });
  });

  // Handle adding a new product or service inline
  if (ownerForm && !ownerForm.dataset.bound) {
    ownerForm.dataset.bound = "true";
    setSubmitButtonEventListener(ownerForm, async () => {
      // e.preventDefault();
      const formData = new FormData(ownerForm);
      const payload = {
        type: formData.get("type"),
        name: (formData.get("name") || "").trim(),
        price: Number(formData.get("price")),
        inStock: Number(formData.get("inStock") || 0)
      };

      try {
        const res = await fetch(`/api/marketplace/${encodeURIComponent(vendor.id)}/catalog`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          if (statusEl) statusEl.textContent = data.message || "Could not add item.";
          return;
        }
        ownerForm.reset();
        if (statusEl) statusEl.textContent = data.message;
        await reloadVendor();
      } catch (err) {
        console.error("Failed to add item:", err);
      }
    }, "Adding...");
  }
}

function setVendorProfileLoading(isLoading) {
  const skeleton = document.querySelector("[data-vendor-profile-skeleton]");
  const content = document.querySelector("[data-vendor-profile-content]");

  if (skeleton) {
    skeleton.hidden = !isLoading;
    skeleton.setAttribute("aria-busy", String(isLoading));
  }
  if (content) {
    content.hidden = isLoading;
  }
}

// 3. Vendor Profile Page (vendor-profile.html)
async function initVendorProfilePage() {
  const profileContainer = document.querySelector("[data-vendor-profile]");
  if (!profileContainer) return;

  const vendorId = getQueryParam("vendorId");

  async function loadVendorProfile() {
    try {
      const res = await fetch(`/api/marketplace/vendors/${encodeURIComponent(vendorId)}`);
      const data = await res.json();

      if (!res.ok || !data.success) {
        profileContainer.innerHTML = `<p>${data.message || "Unable to load vendor profile."}</p>`;
        return;
      }

      const { vendor } = data;
      document.title = `Campus Ehizi - ${vendor.name}`;

      // 1. Check if the currently signed-in student owns this storefront
      const savedStudent = getStoredStudent();
      const signInBottomLink = document.querySelector("[data-student-bottom-link]");
      const signInBottomLinkText = document.querySelector("[data-student-bottom-link-text]");
      const dashboardLink = document.querySelector("[data-dashboard-link]");
      if (savedStudent) {
        dashboardLink.href = "dashboard.html";
        dashboardLink.hidden = false;
        signInBottomLink.href = "dashboard.html";
        signInBottomLinkText.textContent = "Dashboard";
      } else {
        dashboardLink.hidden = true;
        signInBottomLink.href = "signin.html";
        signInBottomLinkText.textContent = "Sign In";
        document.querySelector("[data-create-student-link]").hidden = false;
      }
      const isOwner = Boolean(savedStudent?.id && vendor.studentId && savedStudent.id === vendor.studentId);

      const avatarEl = document.querySelector("[data-vendor-avatar]");
      if (avatarEl) {
        avatarEl.textContent = (vendor.initial || vendor.name.charAt(0)).toUpperCase();
      }

      const badgeEl = document.querySelector("[data-vendor-badge]");
      if (badgeEl) {
        console.log(vendor.verified);
        badgeEl.hidden = !vendor.verified;
        // badgeEl.style.display = vendor.verified ? "inline-flex" : "none";
      }

      setText("[data-vendor-name]", vendor.name);
      setText("[data-vendor-category]", vendor.category);
      setText("[data-vendor-rating]", `★ ${vendor.rating} (${vendor.reviewsCount} reviews)`);
      setText("[data-vendor-transactions]", `${vendor.completedTransactions}`);

      // 2. Toggle buyer contact buttons vs. owner management panel
      const contactActions = document.querySelector("[data-vendor-contact-actions]");
      const ownerPanel = document.querySelector("[data-owner-management]");
      if (contactActions) contactActions.hidden = isOwner;
      if (ownerPanel) ownerPanel.hidden = !isOwner;

      // 3. Show Delete Storefront button for owner
      const deleteStorefrontBtn = document.querySelector("[data-delete-storefront]");
      deleteStorefrontBtn.hidden = !isOwner;
      if (deleteStorefrontBtn && isOwner) {
        deleteStorefrontBtn.addEventListener("click", async () => {
          const savedStudent = getStoredStudent();
          if (!savedStudent) {
            window.alert("You must be signed in to delete a storefront.");
            return;
          }
          await handleDeleteStorefront(deleteStorefrontBtn, vendor, savedStudent, () => {
            window.location.href = "dashboard.html";
          });
        });
      }

      if (!isOwner) {
        const callLink = document.querySelector("[data-vendor-call]");
        const whatsappLink = document.querySelector("[data-vendor-whatsapp]");
        if (callLink && vendor.callContact) callLink.href = `tel:${vendor.callContact}`;
        if (whatsappLink && vendor.whatsappContact) whatsappLink.href = `https://wa.me/${vendor.whatsappContact}`;
      }

      // 4. Render services with Remove button for owner or Book Service for buyers
      const servicesList = document.querySelector("[data-vendor-services]");
      if (servicesList) {
        servicesList.innerHTML =
          (vendor.services || [])
            .map(
              (srv) => 
                `
                  <div class="catalog-item">
                    <div class="item-details">
                      <h3>${srv.name}</h3>
                      <span class="item-price">${formatNaira(srv.price)}</span>
                    </div>
                    ${
                      isOwner
                        ? `<button type="button" class="btn-remove-item" data-remove-item data-item-type="service" data-item-id="${srv.id}">Remove</button>`
                        : savedStudent ? `<a class="btn btn-primary btn-sm no-wrap" href="order-details.html?vendorId=${encodeURIComponent(vendor.id)}&itemId=${encodeURIComponent(srv.id)}">Book Service</a>` 
                        : `<a class="btn btn-primary btn-sm no-wrap" href="signin.html">Book Service</a>`
                    }
                  </div>
                `
            ).join("") || "<p>No services listed.</p>";
      }

      // 5. Render products with Remove button for owner or Buy Product for buyers
      const productsList = document.querySelector("[data-vendor-products]");
      if (productsList) {
        productsList.innerHTML =
          (vendor.products || [])
            .map(
              (prd) => {
                const stockCount = Number(prd.inStock || 0);
                const isOutOfStock = stockCount <= 0;
                const stockLabel = isOutOfStock
                  ? "Out of stock"
                  : stockCount <= 3
                    ? `Only ${stockCount} left`
                    : `In stock (${stockCount})`;
                const stockClass = isOutOfStock
                  ? "item-stock is-out"
                  : stockCount <= 3
                    ? "item-stock is-low"
                    : "item-stock is-in";
                
                
                return `<div class="catalog-item">
                  <div class="item-details">
                    <h3>${prd.name}</h3>
                    <span class="item-price">${formatNaira(prd.price)}</span>
                    <span class="${stockClass}">${escapeHtml(stockLabel)}</span>
                  </div>
                    ${
                      isOwner
                        ? `<button type="button" class="btn-remove-item" data-remove-item data-item-type="product" data-item-id="${prd.id}">Remove</button>`
                        : savedStudent ? `<a class="btn btn-secondary btn-sm" href="order-details.html?vendorId=${encodeURIComponent(vendor.id)}&itemId=${encodeURIComponent(prd.id)}">Buy Product</a>`
                        : `<a class="btn btn-secondary btn-sm" href="signin.html?">Buy Product</a>`
                        
                    }
                  </div>
                `}).join("") || "<p>No products listed.</p>";
      }

      // 6. Bind inline Add & Remove handlers when viewed by the owner
      if (isOwner) {
        bindStorefrontManager(vendor, loadVendorProfile);
      }

      // Reviews
      const reviewForm = document.querySelector("[data-vendor-review-form]");
      const reviewStatus = document.querySelector("[data-review-status]");

      if (reviewForm) {
        reviewForm.hidden = isOwner || !savedStudent;

        const nameInput = reviewForm.querySelector('input[name="reviewerName"]');
        if (savedStudent?.fullName && nameInput && !nameInput.value) {
          nameInput.value = savedStudent.fullName;
        }

        if (!reviewForm.dataset.bound) {
          reviewForm.dataset.bound = "true";
          reviewForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const formData = new FormData(reviewForm);
            const payload = {
              reviewerName: (formData.get("reviewerName") || "").trim(),
              studentId: savedStudent?.id || null,
              rating: Number(formData.get("rating")),
              comment: (formData.get("comment") || "").trim()
            };

            try {
              const res = await fetch(`/api/marketplace/${encodeURIComponent(vendor.id)}/reviews`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
              });
              const data = await res.json();

              if (!res.ok || !data.success) {
                if (reviewStatus) {
                  reviewStatus.textContent = data.message || "Could not submit review.";
                  reviewStatus.style.color = "#991b1b";
                }
                return;
              }

              reviewForm.reset();
              if (savedStudent?.fullName && nameInput) {
                nameInput.value = savedStudent.fullName;
              }
              if (reviewStatus) {
                reviewStatus.textContent = data.message;
                reviewStatus.style.color = "#059669";
              }
              await loadVendorProfile();
            } catch (err) {
              if (reviewStatus) {
                reviewStatus.textContent = "Network error submitting review.";
                reviewStatus.style.color = "#991b1b";
              }
            }
          });
        }
      }
      const reviewsList = document.querySelector("[data-vendor-reviews-list]");
      if (reviewsList) {
        const reviews = vendor.reviews || [];
        reviewsList.innerHTML =
          reviews
            .map((rev) => {
              const stars =
                "★".repeat(Math.round(rev.rating || 5)) +
                "☆".repeat(5 - Math.round(rev.rating || 5));
              const dateLabel = rev.updatedAt
                ? `Edited ${new Date(rev.updatedAt).toLocaleDateString()}`
                : rev.createdAt
                ? new Date(rev.createdAt).toLocaleDateString()
                : "";

              const isReviewOwner = Boolean(
                savedStudent &&
                  ((rev.studentId && savedStudent.id === rev.studentId) ||
                    (!rev.studentId &&
                      savedStudent.fullName &&
                      rev.reviewerName?.toLowerCase() === savedStudent.fullName.toLowerCase()))
              );

              return `
                <div class="review-card" data-review-card="${rev.id}">
                  <div class="review-top">
                    <strong>${rev.reviewerName || "UNIJOS Student"}</strong>
                    <span class="review-stars">${stars}</span>
                  </div>
                  <p class="review-comment" data-review-text>${rev.comment}</p>
                  <div class="review-footer">
                    <span class="review-date">${dateLabel}</span>
                    ${
                      isReviewOwner
                        ? `
                      <div class="review-owner-actions">
                        <button type="button" class="btn-edit-review" data-edit-review="${rev.id}" data-rating="${rev.rating}">Edit</button>
                        <button type="button" class="btn-remove-item" data-delete-review="${rev.id}">Delete</button>
                      </div>
                    `
                        : ""
                    }
                  </div>
                </div>
              `;
            })
            .join("") || `<p class="empty-state">No reviews yet. Be the first to leave feedback. Make sure you are signed in.</p>`;

        // Bind Delete buttons
        reviewsList.querySelectorAll("[data-delete-review]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const reviewId = btn.getAttribute("data-delete-review");
            btn.disabled = true;

            try {
              const res = await fetch(
                `/api/marketplace/${encodeURIComponent(vendor.id)}/reviews/${encodeURIComponent(reviewId)}`,
                {
                  method: "DELETE",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ studentId: savedStudent?.id || null })
                }
              );
              const data = await res.json();
              if (res.ok && data.success) {
                if (reviewStatus) {
                  reviewStatus.textContent = data.message;
                  reviewStatus.style.color = "#059669";
                }
                await loadVendorProfile();
              }
            } catch (err) {
              console.error("Failed to delete review:", err);
            } finally {
              btn.disabled = false;
            }
          });
        });

        // Bind Inline Edit buttons
        reviewsList.querySelectorAll("[data-edit-review]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const reviewId = btn.getAttribute("data-edit-review");
            const currentRating = btn.getAttribute("data-rating") || "5";
            const card = reviewsList.querySelector(`[data-review-card="${reviewId}"]`);
            if (!card || card.querySelector("[data-inline-edit-form]")) return;

            const currentComment = card.querySelector("[data-review-text]")?.textContent || "";

            const editForm = document.createElement("form");
            editForm.className = "inline-review-edit";
            editForm.setAttribute("data-inline-edit-form", "true");
            editForm.innerHTML = `
              <select name="rating" aria-label="Updated Rating">
                ${[5, 4, 3, 2, 1]
                  .map(
                    (n) =>
                      `<option value="${n}" ${Number(currentRating) === n ? "selected" : ""}>${"★".repeat(n)} (${n}.0)</option>`
                  )
                  .join("")}
              </select>
              <textarea name="comment" rows="2" required>${currentComment}</textarea>
              <div class="inline-edit-buttons">
                <button type="submit" class="btn btn-primary btn-sm">Save</button>
                <button type="button" class="btn btn-secondary btn-sm" data-cancel-edit>Cancel</button>
              </div>
            `;

            card.appendChild(editForm);

            editForm.querySelector("[data-cancel-edit]").addEventListener("click", () => {
              editForm.remove();
            });

            editForm.addEventListener("submit", async (e) => {
              e.preventDefault();
              const fd = new FormData(editForm);
              try {
                const res = await fetch(
                  `/api/marketplace/${encodeURIComponent(vendor.id)}/reviews/${encodeURIComponent(reviewId)}`,
                  {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      studentId: savedStudent?.id || null,
                      rating: Number(fd.get("rating")),
                      comment: (fd.get("comment") || "").trim()
                    })
                  }
                );
                const data = await res.json();
                if (res.ok && data.success) {
                  if (reviewStatus) {
                    reviewStatus.textContent = data.message;
                    reviewStatus.style.color = "#059669";
                  }
                  await loadVendorProfile();
                }
              } catch (err) {
                console.error("Failed to update review:", err);
              }
            });
          });
        });

        reviewsList.hidden = false
      }
    } catch (err) {
      profileContainer.innerHTML = "<p>Network error loading vendor profile.</p>";
    } finally {
      setVendorProfileLoading(false);
    }
  }

  await loadVendorProfile();
}

// 4. Order Details Page (order-details.html)
async function initOrderDetailsPage() {
  const orderForm = document.querySelector("[data-order-form]");
  if (!orderForm) return;

  const dashboardLink = document.querySelector("[data-dashboard-bottom-link]");
  const dashboardNavLink = document.querySelector("[data-dashboard-link]");
  if (dashboardLink) {
    const savedStudent = getStoredStudent();
    if (savedStudent) {
      dashboardLink.hidden = false;
      dashboardNavLink.hidden = false;
    }
    
  }

  const vendorId = getQueryParam("vendorId");
  const itemId = getQueryParam("itemId");

  let selectedItem = null;

  try {
    const res = await fetch(`/api/marketplace/${encodeURIComponent(vendorId)}/catalog/${encodeURIComponent(itemId)}`);
    const data = await res.json();

    const inStockRow = document.querySelector("[data-in-stock-row]");

    const quantityInput = document.getElementById("orderQuantity");

    if (res.ok && data.success) {
      selectedItem = data.item;
      setText("[data-selected-item]", data.item.name);
      setText("[data-selected-vendor]", data.vendor.name);
      setText("[data-base-price]", formatNaira(data.item.price));

      document.querySelector("[data-item-loading-spinner]").hidden = true;
      document.querySelector("[data-selected-item-row]").hidden = false;
      document.querySelector("[data-selected-vendor-row]").hidden = false;
      document.querySelector("[data-base-price-row]").hidden = false;

      if (selectedItem.inStock !== undefined && selectedItem.inStock > 0) {
        setText("[data-in-stock]", selectedItem.inStock);
        quantityInput.max = selectedItem.inStock;
        inStockRow.hidden = false;
      }
      
      setText("[data-base-price-checkout]", formatNaira(data.item.price));
      setText("[data-service-fee]", formatNaira(SERVICE_FEE));
      setText("[data-total-amount]", formatNaira(data.item.price + SERVICE_FEE));
    }


    function syncOrderTotal() {
      if (!quantityInput) return;

      const rawQty = Number(quantityInput.value);
      const qty = Number.isFinite(rawQty) && rawQty >= 1 ? Math.floor(rawQty) : 1;
      const unitPrice = Number(selectedItem.price || 0); 
      const total = unitPrice * qty;

      setText("[data-base-price-checkout]", formatNaira(total));
      setText("[data-total-amount]", formatNaira(total + SERVICE_FEE));
    }

    if (quantityInput) {
      quantityInput.addEventListener("input", syncOrderTotal);
      quantityInput.addEventListener("change", () => {
        if (!quantityInput.value || Number(quantityInput.value) < 1) {
          quantityInput.value = "1";
        }
        syncOrderTotal();
      });
    }

  } catch (err) {
    console.error("Failed to load catalog item:", err);
  }

  setSubmitButtonEventListener(orderForm, async () => {
    // e.preventDefault();

    const student = getStoredStudent();
    const formData = new FormData(orderForm);
    const payload = {
      vendorId,
      itemId: selectedItem ? selectedItem.id : itemId,
      studentId: student?.id,
      quantity: Number(formData.get("quantity")) || 1,
      // date: formData.get("date"),
      // time: formData.get("time"),
      location: formData.get("location"),
      instructions: formData.get("instructions") || "",
      paymentMethod: formData.get("paymentMethod")
    };

    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      const result = await res.json();
      if (result.success) {
        window.location.href = `confirmation.html?orderId=${encodeURIComponent(result.order.orderId)}`;
      } else {
        alert(result.message || "Could not complete booking.");
      }
    } catch (err) {
      alert("Network error while submitting order.");
    }
  });
}

function setConfirmationLoading(isLoading) {
  const skeleton = document.querySelector("[data-confirmation-skeleton]");
  const content = document.querySelector("[data-confirmation-content]");

  if (skeleton) {
    skeleton.hidden = !isLoading;
    skeleton.setAttribute("aria-busy", String(isLoading));
  }
  if (content) {
    content.hidden = isLoading;
  }
}

// 5. Confirmation Page (confirmation.html)
async function initConfirmationPage() {
  const confirmContainer = document.querySelector("[data-order-confirmation]");
  if (!confirmContainer) return;

  const orderId = getQueryParam("orderId");
  if (!orderId) return;

  const dashboardLink = document.querySelector("[data-dashboard-bottom-link]");
  const dashboardNavLink = document.querySelector("[data-dashboard-link]");
  const savedStudent = getStoredStudent();
  if (savedStudent) {
    dashboardLink.hidden = false;
    dashboardNavLink.hidden = false;
  }

  try {
    const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`);
    const data = await res.json();

    if (res.ok && data.success) {
      const { order } = data;
      setText("[data-confirm-id]", order.orderId);
      setText("[data-confirm-item]", order.itemName);
      setText("[data-confirm-vendor]", order.vendorName);
      setText("[data-confirm-vendor-speak]", order.vendorName);
      setText("[data-confirm-quantity]", order.quantity);
      setText("[data-item-type]", order.itemType?.toLowerCase() === "service" ? "Service" : "Product");
      setText("[data-confirm-location]", order.location);
      // setText("[data-confirm-in-stock]", order.inStock ? order.inStock : 0);
      setText("[data-confirm-subtotal]", formatNaira(order.subtotal));
      setText("[data-confirm-fee]", formatNaira(order.serviceFee));
      setText("[data-confirm-total]", formatNaira(order.totalAmount));
      setText("[data-confirm-status]", `${order.status} ${order.status === "Paid" ? "✔" : ""}`);

      const vendorRes = await fetch(`/api/marketplace/vendors/${encodeURIComponent(order.vendorId)}`);
      const vendorData = await vendorRes.json();
      if (vendorRes.ok && vendorData.success) {
        const { vendor } = vendorData;
        document.querySelector("[data-contact-call]").href = `tel:${vendor.callContact}`;
        document.querySelector("[data-contact-whatsapp]").href = `https://wa.me/${vendor.whatsappContact}`;
      }
    }
  } catch (err) {
    console.error("Error loading order confirmation:", err);
  } finally {
    setConfirmationLoading(false);
  }
}

let showAllOrders = false;
let cachedOrders = [];

function renderRecentOrders() {
  const orders = showAllOrders ? cachedOrders : cachedOrders.slice(0, 3);
  const orderListEl = document.querySelector("[data-dashboard-orders]");
  const viewAllBtn = document.querySelector("[data-view-all-orders]");

  if (orderListEl) {
    orderListEl.innerHTML =
      (orders || [])
        .map(
          (ord) => 
          `
            <div class="order-item">
              <div class="order-details">
                <h4>${ord.itemName}</h4>
                <p>Vendor: ${ord.vendorName}</p>
                <span class="order-date">Date: ${ord.createdAt ? extractDate(ord.createdAt) : "Just now"} • ${ord.createdAt ? extractTime(ord.createdAt) : "Just now"}</span>
              </div>
              <div class="order-status-group">
                <span class="status-badge">${ord.status}${ord.status === "Paid" ? " ✔" : ""}</span>
                <a href="confirmation.html?orderId=${encodeURIComponent(ord.id)}" class="btn btn-secondary btn-sm">
                  Details
                </a>
              </div>
            </div>
          `
        ).join("") || "<p>No orders yet.</p>";
  }

  if (viewAllBtn) {
    viewAllBtn.style.display = cachedOrders.length > 3 ? "inline-flex" : "none";
    viewAllBtn.textContent = showAllOrders ? "Show less" : `View all (${cachedOrders.length})`;
    viewAllBtn.setAttribute("aria-expanded", String(showAllOrders));
  }
}

function formatOrderDate(isoString) {
  if (!isoString) return "Just now";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString("en-NG", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderVendorOrders(listEl, orderItems = []) {
  if (!listEl) return;

  if (!orderItems.length) {
    listEl.innerHTML = `
      <div class="empty-state">
        <p>No orders found for this storefront yet.</p>
      </div>
    `;
    return;
  }

  listEl.innerHTML = orderItems
    .map((order) => {
      const status = String(order.status || "pending").toLowerCase();
      const buyerName = order.buyerName || order.studentName || order.buyerEmail || "Student Buyer";
      const itemTitle = order.listingTitle || order.itemName || order.title || "Marketplace Item";
      const qty = Number(order.quantity || 1);
      const total = order.subtotal; // ?? order.totalAmount ?? order.totalPrice ?? (Number(order.price || 0) * qty);
      const instructions = typeof order.instructions === "string" ? order.instructions.trim() : "";

      return `
        <article class="order-card" data-order-id="${order.id || ""}">
          <div class="order-card-top">
            <div>
              <h3 class="order-title">${itemTitle}</h3>
              <p class="order-meta">
                <span><strong>Buyer:</strong> ${buyerName}</span>
                <span><strong>Qty:</strong> ${qty}</span>
                <span><strong>Total:</strong> ${formatNaira(total)}</span>
              </p>
              ${
                instructions
                  ? `<p class="order-instructions"><strong>Instructions:</strong> ${escapeHtml(instructions)}</p>`
                  : ""
              }
            </div>
            <span class="order-status-badge status-${status}">${status}</span>
          </div>

          <div class="order-card-footer">
            <span class="order-date">${formatOrderDate(order.createdAt)}</span>
            ${order.note || order.deliveryNote ? `<span class="order-note">Note: ${order.note || order.deliveryNote}</span>` : ""}
          </div>
        </article>
      `;
    })
    .join("");
}

async function loadVendorOrders(vendorId, { status = "all", button = null } = {}) {
  const section = document.querySelector("[data-vendor-orders-section]");
  const listEl = document.querySelector("[data-vendor-orders-list]");
  if (!section || !listEl || !vendorId) return;

  section.hidden = false;

  const fetchOrders = async () => {
    const query = status && status !== "all" ? `?status=${encodeURIComponent(status)}` : "";
    const res = await fetch(`/api/orders/vendor/${encodeURIComponent(vendorId)}${query}`);
    const data = await res.json();

    if (!res.ok || !data.success) {
      listEl.innerHTML = `
        <div class="empty-state">
          <p>${data.message || "Could not load orders."}</p>
        </div>
      `;
      return;
    }

    renderVendorOrders(listEl, data.orders || []);
  };

  if (button) {
    await runWithButtonLoading(button, fetchOrders, "Loading...");
  } else {
    await fetchOrders();
  }
}

function initVendorOrdersView(vendor) {
  const filterSelect = document.querySelector("[data-order-status-filter]");
  const refreshBtn = document.querySelector("[data-refresh-orders]");
  if (!vendor || !vendor.id) return;

  loadVendorOrders(vendor.id, { status: filterSelect?.value || "all" });

  if (filterSelect) {
    filterSelect.addEventListener("change", () => {
      loadVendorOrders(vendor.id, { status: filterSelect.value });
    });
  }

  if (refreshBtn) {
    refreshBtn.addEventListener("click", () => {
      loadVendorOrders(vendor.id, {
        status: filterSelect?.value || "all",
        button: refreshBtn
      });
    });
  }
}

function setDashboardLoading(isLoading) {
  const skeleton = document.querySelector("[data-dashboard-skeleton]");
  const content = document.querySelector("[data-dashboard-content]");

  if (skeleton) {
    skeleton.hidden = !isLoading;
    skeleton.setAttribute("aria-busy", String(isLoading));
  }
  if (content) {
    content.hidden = isLoading;
  }
}

// 6. Student Dashboard Page (dashboard.html)
async function initDashboardPage() {
  const dashboardContainer = document.querySelector("[data-dashboard-page]");
  if (!dashboardContainer) return;

  const signOutBtn = document.querySelector("[data-signout-btn]");
  if (signOutBtn) {
    signOutBtn.addEventListener("click", () => {
      localStorage.removeItem(STUDENT_STORAGE_KEY);
      localStorage.removeItem(VENDOR_STORAGE_KEY);
      window.location.href = "signin.html";
    });
  }

  const stored = getStoredStudent();
  const studentId = getQueryParam("studentId") || stored?.id;

  try {
    const res = await fetch(`/api/dashboard?studentId=${encodeURIComponent(studentId)}`);
    const data = await res.json();
    if (!res.ok || !data.success) {
      signOutBtn.click();
      return;
    }

    const { student, stats, orders, vendorData } = data;

    cachedOrders = orders;

    const avatarEl = document.querySelector("[data-student-avatar]");
    avatarEl.textContent = student.fullName.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase();

    const firstName = (student.fullName || "Student").split(" ")[0];

    setText("[data-student-greeting]", `Welcome back, ${firstName}!`);
    setText("[data-student-meta]", `${student.department}`);
    const verifiedBadge = document.querySelector("[data-student-verified]");
    if (verifiedBadge) {
      if (student.verified) {
        verifiedBadge.style.display = "inline-block";
        verifiedBadge.textContent = "✔ Verified Student";
        verifiedBadge.style.backgroundColor = "";
        verifiedBadge.style.color = "";
      } else {
        verifiedBadge.style.display = "inline-block";
        verifiedBadge.textContent = "⏳ Pending Verification";
        verifiedBadge.style.color = "#92400e";
      }
    }
    const createVendorBtn = document.querySelector("[data-create-vendor-btn]");
    const opayConnectedEl = document.querySelector("[data-opay-connected-status]");

    if (createVendorBtn && data.vendorData) {
      createVendorBtn.textContent = `🏪 ${data.vendorData.name}`;
      createVendorBtn.href = `vendor-profile.html?vendorId=${encodeURIComponent(data.vendorData.id)}`;
    }
    setText("[data-student-matric]", student.matricNumber);
    setText("[data-student-email]", student.email);
    setText("[data-wallet-balance]", `${formatNaira(student.walletBalance)}.00`);

    if (student.opayConnected) {
      opayConnectedEl.classList.add("price-green");
      opayConnectedEl.textContent = "Connected";
    } else {
      opayConnectedEl.classList.add("price-red");
      opayConnectedEl.textContent = "Not Connected";
    }

    setText("[data-stat-active]", String(stats.activeOrders));
    setText("[data-stat-completed]", String(stats.completedTransactions));
    setText("[data-stat-spent]", formatNaira(stats.totalSpent));
    setText("[data-stat-earnings]", formatNaira(stats.totalEarnings || 0));

    const viewAllBtn = document.querySelector("[data-view-all-orders]");
    if (viewAllBtn && !viewAllBtn.dataset.bound) {
      viewAllBtn.dataset.bound = "true";

      const toggleOrdersView = (e) => {
        e.preventDefault();
        showAllOrders = !showAllOrders;
        renderRecentOrders();
      };

      viewAllBtn.addEventListener("click", toggleOrdersView);
      viewAllBtn.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          toggleOrdersView(e);
        }
      });
    }

    renderRecentOrders();

    initVendorOrdersView(vendorData);
    if (vendorData) saveStoredVendor(vendorData);

  } catch (err) {
    console.error("Failed to load student dashboard:", err);
  } finally {
    setDashboardLoading(false);
  }
}

function setStatusBoxState(statusBox) {
  if (statusBox.dataset.statusType === 'success') {
    statusBox.style.color = "#065f46";
    statusBox.style.backgroundColor = "#ecfdf5";
    statusBox.style.borderColor = "#a7f3d0";
  } else {
    statusBox.style.color = "#991b1b";
    statusBox.style.backgroundColor = "#fef2f2";
    statusBox.style.borderColor = "#fecaca";
  }
}

async function resendVerificationEmailInline(email, statusBox, triggerBtn) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  if (!cleanEmail) {
    if (statusBox) {
      statusBox.textContent = "Enter your university email above to resend the link.";
      statusBox.dataset.statusType = "error";
      setStatusBoxState(statusBox);
    }
    return;
  }

  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.textContent = "Sending...";
  }

  try {
    const res = await fetch("/api/auth/resend-verification", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: cleanEmail })
    });
    const data = await res.json();

    if (statusBox) {
      statusBox.textContent = data.message || "If an unverified account exists for that email, a new verification link has been sent.";
      statusBox.dataset.statusType = res.ok ? "success" : "error";
      setStatusBoxState(statusBox);
    }
  } catch (_) {
    if (statusBox) {
      statusBox.textContent = "Network error while resending verification link.";
      statusBox.dataset.statusType = "error";
      setStatusBoxState(statusBox);
    }
  }
}

function renderUnverifiedPrompt(statusBox, message, email) {
  if (!statusBox) {
    alert(message || "Please verify your email address before signing in.");
    return;
  }

  statusBox.innerHTML = "";
  statusBox.dataset.statusType = "error";
  setStatusBoxState(statusBox);

  const text = document.createElement("span");
  text.textContent = message || "Please verify your email address before signing in.";

  const resendBtn = document.createElement("button");
  resendBtn.type = "button";
  resendBtn.className = "inline-resend-btn";
  resendBtn.textContent = "Resend verification email";
  resendBtn.addEventListener("click", () => {
    resendVerificationEmailInline(email, statusBox, resendBtn);
  });

  statusBox.appendChild(text);
  statusBox.appendChild(document.createTextNode(" "));
  statusBox.appendChild(resendBtn);
}

// 7. Student Sign-In Page (signin.html)
function initSignInPage() {
  const form = document.querySelector("[data-signin-form]");
  if (!form) return;

  const statusBox = document.querySelector("[data-signin-status]");
  const submitBtn = form.querySelector('button[type="submit"]');

  setSubmitButtonEventListener(form, async () => {
    // e.preventDefault();

    const formData = new FormData(form);

    const payload = {
      email: (formData.get("email") || "").trim(),
      password: (formData.get("password") || "").trim()
    };

    if (statusBox) {
      statusBox.textContent = "Signing in...";
      statusBox.style.color = "#065f46";
      statusBox.style.backgroundColor = "#ecfdf5";
      statusBox.style.borderColor = "#a7f3d0";
    }
    if (submitBtn) submitBtn.disabled = true;

    try {
      const res = await fetch("/api/auth/signin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        if (data.code === "EMAIL_NOT_VERIFIED") {
          renderUnverifiedPrompt(statusBox, data.message, payload.email);
          return;
        }
        if (statusBox) {
          statusBox.textContent = data.message || "Invalid email or password.";
          statusBox.style.color = "#991b1b";
          statusBox.style.backgroundColor = "#fef2f2";
          statusBox.style.borderColor = "#fecaca";
        }
        return;
      }

      // Persist signed-in student session for dashboard & checkout
      saveStoredStudent(data.student);

      if (statusBox) {
        statusBox.textContent = data.message || "Sign in successful! Redirecting...";
        statusBox.style.color = "#065f46";
        statusBox.style.backgroundColor = "#ecfdf5";
        statusBox.style.borderColor = "#a7f3d0";
      }

      setTimeout(() => {
        window.location.href = "dashboard.html";
      }, 700);
    } catch (err) {
      if (statusBox) {
        statusBox.textContent = "Network error. Please check your connection and try again.";
        statusBox.style.color = "#991b1b";
        statusBox.style.backgroundColor = "#fef2f2";
        statusBox.style.borderColor = "#fecaca";
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}

function populateVendorCategories(selectEl, categories = [], selectedValue = "") {
  if (!selectEl) return;

  // Preserve the placeholder option if present, or clear existing dynamic options
  const placeholder = selectEl.querySelector('option[value=""]');
  selectEl.innerHTML = "";
  if (placeholder) {
    selectEl.appendChild(placeholder);
  }

  const fragment = document.createDocumentFragment();

  for (const category of categories) {
    const label = typeof category === "string" ? category : category.label;
    const value = typeof category === "string" ? category : (category.value ?? category.label);

    const option = document.createElement("option");
    option.value = value;
    option.textContent = label;

    if (selectedValue && String(selectedValue) === String(value)) {
      option.selected = true;
    }

    fragment.appendChild(option);
  }

  selectEl.appendChild(fragment);
}

// 9. Create Vendor Storefront Page (create-vendor.html)
async function initCreateVendorPage() {
  const form = document.querySelector("[data-create-vendor-form]");
  if (!form) return;

  const statusBox = document.querySelector("[data-vendor-status]");
  const submitBtn = form.querySelector('button[type="submit"]');
  const savedStudent = getStoredStudent();

  const dashboardLink = document.querySelector("[data-dashboard-bottom-link]");
  if (savedStudent && dashboardLink) {
    dashboardLink.hidden = false;
  }

  const phoneInput = form.querySelector('input[name="phone"]');
  const whatsapp = form.querySelector('input[name="whatsapp"]');
  if (savedStudent?.phone && phoneInput && !phoneInput.value) {
    phoneInput.value = savedStudent.phone;
    whatsapp.value = savedStudent.phone;
  }

  setSubmitButtonEventListener(form, async () => {
    // e.preventDefault();

    const formData = new FormData(form);
    const payload = {
      name: (formData.get("name") || "").trim(),
      category: formData.get("category"),
      phone: (formData.get("phone") || "").trim(),
      whatsapp: (formData.get("whatsapp") || "").trim(),
      studentId: savedStudent?.id || null,
      verified: Boolean(savedStudent?.verified)
    };

    if (statusBox) {
      statusBox.textContent = "Creating vendor storefront...";
      statusBox.style.color = "#065f46";
    }
    if (submitBtn) submitBtn.disabled = true;

    try {
      const res = await fetch("/api/marketplace/vendors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        if (data.vendor) {
          saveStoredVendor(data.vendor);
        }
        if (statusBox) {
          statusBox.textContent = data.message || "Could not create storefront.";
          statusBox.style.color = "#991b1b";
        }
        return;
      }

      saveStoredVendor(data.vendor);

      if (statusBox) {
        statusBox.textContent = data.message;
        statusBox.style.color = "#065f46";
      }

      setTimeout(() => {
        window.location.href = `vendor-profile.html?vendorId=${encodeURIComponent(data.vendor.id)}`;
      }, 700);
    } catch (err) {
      if (statusBox) {
        statusBox.textContent = "Network error. Please try again.";
        statusBox.style.color = "#991b1b";
      }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  const res = await fetch("/api/marketplace/categories");
  const data = await res.json();
  const categorySelect = document.getElementById("vendorCategory");
  populateVendorCategories(categorySelect, data.all);
}

// 10. Student Verification Page (signup.html)
function initVerifierPage() {
  const verifierPage = document.querySelector("[data-verifier-page]");
  if (!verifierPage) return;

  const form = document.querySelector("[data-verifier-form]");
  const lookupBtn = document.querySelector("[data-lookup-student]");
  const statusEl = document.querySelector("[data-verifier-status]");
  const previewEl = document.querySelector("[data-verifier-preview]");
  if (!form) return;

  function renderStudentPreview(student, linkedVendors = []) {
    if (!previewEl || !student) return;
    previewEl.hidden = false;

    const vendorSummary = linkedVendors.length
      ? linkedVendors
          .map(
            (v) =>
              `${v.name || "Storefront"} (${v.verified ? "Verified ✓" : "Unverified"})`
          )
          .join(", ")
      : "None";

    previewEl.innerHTML = `
      <div class="preview-card">
        <h3>${student.fullName || "Student Record"}</h3>
        <p><strong>ID / Matric:</strong> ${student.matricNumber || student.id || "N/A"}</p>
        <p><strong>Email:</strong> ${student.email || "N/A"}</p>
        <p>
          <strong>Student Status:</strong>
          <span class="status-badge ${student.verified ? "is-verified" : "is-pending"}">
            ${student.verified ? "Verified ✓" : "Pending Verification"}
          </span>
        </p>
        <p><strong>Linked Vendor Storefront(s):</strong> ${vendorSummary}</p>
        ${student.verifiedBy ? `<p><strong>Verified By:</strong> ${student.verifiedBy}</p>` : ""}
      </div>
    `;

    setTimeout(() => {
      verifierPage.scrollIntoView({ behavior: "smooth", block: "end" });
    }, 100); // Allow time for rendering before scrolling
  }

  function syncLocalStudentIfMatching(updatedStudent) {
    try {
      const saved = getStoredStudent();
      if (
        saved &&
        (saved.id === updatedStudent.id ||
          (saved.email && saved.email.toLowerCase() === String(updatedStudent.email || "").toLowerCase()))
      ) {
        localStorage.setItem("campusEhiziStudent", JSON.stringify({ ...saved, ...updatedStudent }));
      }
    } catch (e) {}
  }

  if (lookupBtn) {
    setButtonEventListener(lookupBtn, 'click', async () => {
      const q = (form.querySelector('input[name="query"]')?.value || "").trim();
      if (!q) {
        if (statusEl) {
          statusEl.textContent = "Enter a student ID, matric number, or email first.";
          statusEl.style.color = "#dc2626";
        }
        return;
      }

      try {
        const res = await fetch(`/api/verification/lookup?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (!res.ok || !data.success || !data.student) {
          if (previewEl) previewEl.hidden = true;
          if (statusEl) {
            statusEl.textContent = data.message || "Student not found.";
            statusEl.style.color = "#dc2626";
          }
          return;
        }

        renderStudentPreview(data.student, data.vendors || []);
        if (statusEl) {
          statusEl.textContent = "Student record loaded.";
          statusEl.style.color = "#059669";
        }
      } catch (err) {
        if (statusEl) {
          statusEl.textContent = "Network error looking up student.";
          statusEl.style.color = "#dc2626";
        }
      }
    }, "Looking up...");
  }

  setSubmitButtonEventListener(form, async () => {
    const fd = new FormData(form);
    const payload = {
      passkey: (fd.get("passkey") || "").trim(),
      verifierName: (fd.get("verifierName") || "").trim(),
      query: (fd.get("query") || "").trim(),
      notes: (fd.get("notes") || "").trim()
    };

    try {
      const res = await fetch("/api/verification/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        if (statusEl) {
          statusEl.textContent = data.message || "Could not verify student.";
          statusEl.style.color = "#dc2626";
        }
        return;
      }

      if (statusEl) {
        statusEl.textContent = data.message;
        statusEl.style.color = "#059669";
      }
      if (data.student) {
        renderStudentPreview(data.student, data.vendors || []);
        syncLocalStudentIfMatching(data.student);
      }
    } catch (err) {
      if (statusEl) {
        statusEl.textContent = "Network error approving verification.";
        statusEl.style.color = "#dc2626";
      }
    }
  });

  // form.addEventListener("submit", async (e) => {
  //   e.preventDefault();
  //   const submitBtn = form.querySelector('button[type="submit"]');
  //   await runWithButtonLoading(submitBtn, async () => {
  //     // e.preventDefault();
  //     const fd = new FormData(form);
  //     const payload = {
  //       passkey: (fd.get("passkey") || "").trim(),
  //       verifierName: (fd.get("verifierName") || "").trim(),
  //       query: (fd.get("query") || "").trim(),
  //       notes: (fd.get("notes") || "").trim()
  //     };

  //     try {
  //       const res = await fetch("/api/verification/approve", {
  //         method: "POST",
  //         headers: { "Content-Type": "application/json" },
  //         body: JSON.stringify(payload)
  //       });
  //       const data = await res.json();

  //       if (!res.ok || !data.success) {
  //         if (statusEl) {
  //           statusEl.textContent = data.message || "Could not verify student.";
  //           statusEl.style.color = "#dc2626";
  //         }
  //         return;
  //       }

  //       if (statusEl) {
  //         statusEl.textContent = data.message;
  //         statusEl.style.color = "#059669";
  //       }
  //       if (data.student) {
  //         renderStudentPreview(data.student, data.vendors || []);
  //         syncLocalStudentIfMatching(data.student);
  //       }
  //     } catch (err) {
  //       if (statusEl) {
  //         statusEl.textContent = "Network error approving verification.";
  //         statusEl.style.color = "#dc2626";
  //       }
  //     }
  //   });
  // });
}

function normalizePhoneInput(raw) {
  return String(raw || "").replace(/\D/g, "").trim();
}

function setVendorSettingsStatus(message, type = "") {
  const statusEl = document.querySelector("[data-vendor-settings-status]");
  if (!statusEl) return;
  statusEl.textContent = message;
  statusEl.dataset.statusType = type;
}

// 11. Student Profile Page (student-profile.html)
async function initStudentProfilePage() {
  const page = document.querySelector("[data-student-profile-page]");
  if (!page) return;

  const form = document.querySelector("[data-student-profile-form]");
  const notice = document.querySelector("[data-signed-out-notice]");
  const metaEl = document.querySelector("[data-student-meta]");
  const statusEl = document.querySelector("[data-student-profile-status]");

  const vendorSection = document.querySelector("[data-vendor-settings-section]");
  const vendorForm = document.querySelector("[data-vendor-settings-form]");
  const viewLink = document.querySelector("[data-view-storefront-link]");

  const selfDeleteZone = document.querySelector("[data-danger-zone]");
  if (!form) return;

  const currentStudent = getStoredStudent();
  const currentVendor = getStoredVendor();

  if (!currentStudent || (!currentStudent.id && !currentStudent.email)) {
    if (notice) notice.hidden = false;
    form.hidden = true;
    selfDeleteZone.hidden = true;
    return;
  }

  form.hidden = false;
  selfDeleteZone.hidden = false;
  if (notice) notice.hidden = true;

  if (metaEl) {
    metaEl.innerHTML = `
      <span><strong>Email:</strong> ${currentStudent.email || "N/A"}</span>
      <span><strong>Matric:</strong> ${currentStudent.matricNumber || "N/A"}</span>
      <span class="status-badge ${currentStudent.verified ? "is-verified" : "is-pending"}" style="padding: 0;">
        ${currentStudent.verified ? "Verified ✓" : "Pending Verification"}
      </span>
    `;
  }

  form.querySelector('[name="fullName"]').value = currentStudent.fullName || "";
  form.querySelector('[name="phone"]').value = currentStudent.phone || "";
  form.querySelector('[name="department"]').value = currentStudent.department || "";
  // form.querySelector('[name="level"]').value = currentStudent.level || "";
  // form.querySelector('[name="bio"]').value = currentStudent.bio || "";

  if (currentVendor) {
    vendorSection.hidden = false;
    vendorForm.querySelector('[name="vendorId"]').value = currentVendor.id;
    vendorForm.querySelector('[name="vendorName"]').value = currentVendor.name || "";
    vendorForm.querySelector('[name="callContact"]').value = currentVendor.callContact || "";
    vendorForm.querySelector('[name="whatsappContact"]').value = currentVendor.whatsappContact || "";

    if (viewLink) {
      viewLink.href = `vendor-profile.html?vendorId=${encodeURIComponent(currentVendor.id)}`;
      viewLink.hidden = false;
    }

    const res = await fetch("/api/marketplace/categories");
    const data = await res.json();
    const categorySelect = document.getElementById("vendorCategory");
    populateVendorCategories(categorySelect, data.all, currentVendor.category);
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = form.querySelector('button[type="submit"]');
    const fd = new FormData(form);

    const payload = {
      fullName: (fd.get("fullName") || "").trim(),
      phone: (fd.get("phone") || "").trim(),
      department: (fd.get("department") || "").trim()
    };

    const studentKey = encodeURIComponent(currentStudent.id || currentStudent.email);

    await runWithButtonLoading(
      submitBtn,
      async () => {
        try {
          const res = await fetch(`/api/verification/students/${studentKey}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload)
          });
          const data = await res.json();

          if (!res.ok || !data.success) {
            if (statusEl) {
              statusEl.textContent = data.message || "Could not update profile.";
              statusEl.style.color = "#dc2626";
            }
            return;
          }

          currentStudent = { ...currentStudent, ...(data.student || payload) };
          saveStoredStudent(currentStudent);

          if (statusEl) {
            statusEl.textContent = data.message || "Profile saved!";
            statusEl.style.color = "#059669";
          }
        } catch (err) {
          if (statusEl) {
            statusEl.textContent = "Network error saving profile.";
            statusEl.style.color = "#dc2626";
          }
        }
      },
      "Saving..."
    );
  });

  setSubmitButtonEventListener(vendorForm, async () => {
    // event.preventDefault();

    // const submitBtn = form.querySelector("[data-save-vendor-btn]");

    const vendorId = String(vendorForm.querySelector('[name="vendorId"]')?.value || "").trim();
    const name = String(vendorForm.querySelector('[name="vendorName"]')?.value || "").trim();
    const category = String(vendorForm.querySelector('[name="category"]')?.value || "").trim();
    const callContact = normalizePhoneInput(vendorForm.querySelector('[name="callContact"]')?.value);
    const whatsappContact = normalizePhoneInput(vendorForm.querySelector('[name="whatsappContact"]')?.value);

    if (!vendorId) {
      setVendorSettingsStatus("Storefront ID is missing.", "error");
      return;
    }

    if (name.length < 2 || !category) {
      setVendorSettingsStatus("Please enter a storefront name and select a category.", "error");
      return;
    }

    setVendorSettingsStatus("");

    try {
      const res = await fetch(
        `/api/marketplace/vendors/${encodeURIComponent(vendorId)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            studentId: currentStudent?.id || null,
            email: currentStudent?.email || null,
            name,
            category,
            callContact,
            whatsappContact
          })
        }
      );

      const data = await res.json();
      if (!res.ok || !data.success) {
        setVendorSettingsStatus(data.message || "Could not update vendor details.", "error");
        return;
      }

      if (data.vendor) {
        vendorForm.querySelector('[name="vendorName"]').value = data.vendor.name || "";
        vendorForm.querySelector('[name="callContact"]').value = data.vendor.callContact || "";
        vendorForm.querySelector('[name="whatsappContact"]').value = data.vendor.whatsappContact || "";
      }

      saveStoredVendor(data.vendor);

      setVendorSettingsStatus("Storefront details updated.", "success");
    } catch (err) {
      console.error("Error updating vendor details:", err);
      setVendorSettingsStatus("Network error while saving storefront details.", "error");
    }
  }, "Saving...");

  const deleteForm = document.querySelector("[data-delete-account-form]");

  setSubmitButtonEventListener(deleteForm, async () => {
    // e.preventDefault();

    const statusBox = deleteForm.querySelector("[data-delete-status]");
    // const submitBtn = deleteForm.querySelector("[data-delete-account-btn]");
    const ackCheckbox = deleteForm.querySelector("[data-delete-ack]");
    const password = String(deleteForm.password.value || "");
    const student = getStoredStudent(); 

    if (!student?.id) {
      if (statusBox) {
        statusBox.textContent = "Please sign in again before deleting your account.";
        statusBox.dataset.statusType = "error";
        setStatusBoxState(statusBox);
      }
      return;
    }

    if (!ackCheckbox?.checked || !password) {
      if (statusBox) {
        statusBox.textContent = "Enter your password and confirm permanent deletion.";
        statusBox.dataset.statusType = "error";
        setStatusBoxState(statusBox);
      }
      return;
    }

    const confirmed = window.confirm(
      "Delete your Campus Ehizi account permanently? This cannot be undone."
    );
    if (!confirmed) return;

    // const originalText = submitBtn.textContent;
    // submitBtn.disabled = true;
    // submitBtn.textContent = "Deleting...";
    if (statusBox) statusBox.textContent = "";

    try {
      const res = await fetch(`/api/auth/account/${encodeURIComponent(student.id)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password })
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        if (statusBox) {
          statusBox.textContent = data.message || "Could not delete account.";
          statusBox.dataset.statusType = "error";
          setStatusBoxState(statusBox);
        }
        return;
      }

      localStorage.removeItem(STUDENT_STORAGE_KEY);
      localStorage.removeItem(VENDOR_STORAGE_KEY);
      delete document.documentElement.dataset.signedIn;

      if (statusBox) {
        statusBox.textContent = data.message || "Account deleted. Redirecting...";
        statusBox.dataset.statusType = "success";
        setStatusBoxState(statusBox);
      }

      setTimeout(() => {
        window.location.href = "index.html";
      }, 800);
    } catch (_) {
      if (statusBox) {
        statusBox.textContent = "Network error while deleting account.";
        statusBox.dataset.statusType = "error";
        setStatusBoxState(statusBox);
      }
    } 

  }, "Deleting...");
}

document.addEventListener("DOMContentLoaded", () => {
  highlightActiveNav();
  initSignUpPage();
  initMarketplacePage();
  initVendorProfilePage();
  initOrderDetailsPage();
  initConfirmationPage();
  initDashboardPage();
  initStudentProfilePage();
  initSignInPage();
  initCreateVendorPage();
  initVerifierPage();
  updateNavbarAuthLink();
  updateNavbarCreateStudentLink();
});