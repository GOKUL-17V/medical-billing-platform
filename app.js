// Gokul Medical Billing - Frontend Logic

const API_MEDICINES = "/api/medicines";
const API_BILL = "/api/bill";

const state = {
  searchTimeout: null,
  searchQuery: "",
  billItems: [] // { medicine, quantity_strips, quantity_tablets }
};

// Utilities
function formatCurrency(value) {
  return `₹${value.toFixed(2)}`;
}

function showToast(message, type = "info") {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = message;
  toast.classList.remove("toast-error");
  if (type === "error") {
    toast.classList.add("toast-error");
  }
  toast.classList.add("show");
  setTimeout(() => {
    toast.classList.remove("show");
  }, 2500);
}

// Search handling
async function searchMedicines(query) {
  const resultsContainer = document.getElementById("searchResults");
  if (!resultsContainer) return;

  const trimmed = query.trim();
  if (!trimmed) {
    resultsContainer.innerHTML = "";
    return;
  }

  resultsContainer.innerHTML =
    '<div class="search-empty">Searching...</div>';

  try {
    const url = new URL(API_MEDICINES, window.location.origin);
    url.searchParams.set("q", trimmed);
    url.searchParams.set("limit", "20");
    const resp = await fetch(url.toString());
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const results = data.results || [];

    if (!results.length) {
      resultsContainer.innerHTML =
        '<div class="search-empty">No medicines found. Try another name.</div>';
      return;
    }

    resultsContainer.innerHTML = results
      .map(
        (m) => {
          const stock = m.stock_strips ?? 0;
          const stockText = stock <= 0 ? "Out of stock" : `Stock: ${stock} strips`;
          const disabledClass = stock <= 0 ? " search-result-disabled" : "";
          return `
        <div class="search-result-item${disabledClass}" data-id="${m.id}">
          <div class="search-result-main">
            <div class="search-result-name">${m.name}</div>
            <div class="search-result-meta">
              ${m.brand || "Generic"} • ${m.form} • ${m.strength} • ${stockText}
            </div>
          </div>
          <div class="search-result-price">${formatCurrency(
            m.price_per_strip
          )}</div>
        </div>
      `;
        }
      )
      .join("");

    // Attach click handlers
    resultsContainer
      .querySelectorAll(".search-result-item")
      .forEach((el) => {
        el.addEventListener("click", () => {
          const id = el.getAttribute("data-id");
          const med = results.find((r) => String(r.id) === String(id));
          if (!med) return;
          const stock = med.stock_strips ?? 0;
          if (stock <= 0) {
            showToast("Stock not there for this medicine.", "error");
            return;
          }
          addMedicineToBill(med);
        });
      });
  } catch (err) {
    console.error(err);
    resultsContainer.innerHTML =
      '<div class="search-empty">Error while searching. Please try again.</div>';
    showToast("Error while searching medicines.", "error");
  }
}

// Bill handling
function addMedicineToBill(med) {
  const existing = state.billItems.find(
    (item) => String(item.medicine.id) === String(med.id)
  );
  if (existing) {
    existing.quantity_strips += 1;
  } else {
    state.billItems.push({
      medicine: med,
      quantity_strips: 1,
      quantity_tablets: 0
    });
  }
  renderBillItems();
  calculateBillOnServer();
  showToast("Medicine added to bill.");
}

function removeBillItem(id) {
  state.billItems = state.billItems.filter(
    (item) => String(item.medicine.id) !== String(id)
  );
  renderBillItems();
  calculateBillOnServer();
}

function updateQuantity(id, field, value) {
  const item = state.billItems.find(
    (it) => String(it.medicine.id) === String(id)
  );
  if (!item) return;
  const num = Number(value);
  if (Number.isNaN(num) || num < 0) return;
  if (field === "strips") {
    item.quantity_strips = num;
  } else {
    item.quantity_tablets = num;
  }
  renderBillItems();
  calculateBillOnServer();
}

function renderBillItems() {
  const container = document.getElementById("billItems");
  if (!container) return;

  if (!state.billItems.length) {
    container.innerHTML =
      '<p class="bill-empty">No items added yet. Search and click a medicine to add.</p>';
    return;
  }

  container.innerHTML = state.billItems
    .map((item) => {
      const m = item.medicine;
      const key = m.id;
      return `
      <div class="bill-item-row" data-id="${key}">
        <div class="bill-item-main">
          <div class="bill-item-name">${m.name}</div>
          <div class="bill-item-meta">
            ${m.brand || "Generic"} • ${m.form} • ${m.strength}<br />
            ₹${m.price_per_strip.toFixed(2)} / strip • ${m.tablets_per_strip} tablets/strip • GST ${m.gst_percent}%<br />
            Stock: ${m.stock_strips ?? "-"} strips
          </div>
        </div>
        <div class="bill-item-qty">
          <div class="qty-field">
            <label class="qty-label">Strips</label>
            <input
              type="number"
              min="0"
              class="qty-input"
              value="${item.quantity_strips}"
              data-field="strips"
              data-id="${key}"
            />
          </div>
          <div class="qty-field">
            <label class="qty-label">Tablets</label>
            <input
              type="number"
              min="0"
              class="qty-input"
              value="${item.quantity_tablets}"
              data-field="tablets"
              data-id="${key}"
            />
          </div>
        </div>
        <div class="bill-item-total">
          <div class="bill-item-total-amount" data-line-total="${key}">
            <!-- filled after /api/bill -->
          </div>
          <button class="bill-item-remove" data-remove="${key}">Remove</button>
        </div>
      </div>
    `;
    })
    .join("");

  // Bind quantity inputs
  container.querySelectorAll(".qty-input").forEach((input) => {
    input.addEventListener("input", (e) => {
      const id = input.getAttribute("data-id");
      const field = input.getAttribute("data-field");
      updateQuantity(id, field, e.target.value);
    });
  });

  // Bind remove buttons
  container.querySelectorAll(".bill-item-remove").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-remove");
      removeBillItem(id);
    });
  });
}

async function calculateBillOnServer(showErrors = false) {
  if (!state.billItems.length) {
    updateBillSummary({
      items: [],
      subtotal: 0,
      total_tax: 0,
      grand_total: 0
    });
    return;
  }

  try {
    const payload = {
      items: state.billItems.map((it) => ({
        medicine_id: it.medicine.id,
        quantity_strips: it.quantity_strips,
        quantity_tablets: it.quantity_tablets
      }))
    };

    const resp = await fetch(API_BILL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    updateBillSummary(data);
  } catch (err) {
    console.error(err);
    if (showErrors) {
      showToast("Error while calculating bill.", "error");
    }
  }
}

function updateBillSummary(billData) {
  const subtotalEl = document.getElementById("subtotalValue");
  const taxEl = document.getElementById("taxValue");
  const grandEl = document.getElementById("grandTotalValue");

  if (subtotalEl) subtotalEl.textContent = formatCurrency(billData.subtotal || 0);
  if (taxEl) taxEl.textContent = formatCurrency(billData.total_tax || 0);
  if (grandEl) grandEl.textContent = formatCurrency(billData.grand_total || 0);

  // update per-line totals
  if (billData.items && billData.items.length) {
    billData.items.forEach((line) => {
      const key = line.medicine.id;
      const el = document.querySelector(`[data-line-total="${key}"]`);
      if (el) {
        el.textContent = formatCurrency(line.line_total || 0);
      }
    });
  }
}

// Event wiring
document.addEventListener("DOMContentLoaded", () => {
  const searchInput = document.getElementById("searchInput");
  const generateBillBtn = document.getElementById("generateBillBtn");
  const printBillBtn = document.getElementById("printBillBtn");

  if (searchInput) {
    searchInput.addEventListener("input", (e) => {
      const value = e.target.value;
      state.searchQuery = value;
      clearTimeout(state.searchTimeout);
      state.searchTimeout = setTimeout(() => {
        searchMedicines(state.searchQuery);
      }, 300);
    });

    searchInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        clearTimeout(state.searchTimeout);
        searchMedicines(searchInput.value);
      }
    });
  }

  if (generateBillBtn) {
    generateBillBtn.addEventListener("click", async () => {
      await calculateBillOnServer(true);
      showToast("Bill calculated successfully.");
    });
  }

  if (printBillBtn) {
    printBillBtn.addEventListener("click", () => {
      window.print();
    });
  }
});


