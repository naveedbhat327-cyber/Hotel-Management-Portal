(() => {
  "use strict";

  const state = {
    user: null,
    meta: {
      room_rates: { deluxe: 4000, standard: 2500, economical: 1500 },
      tax_rate: 0.12,
      id_types: ["Aadhaar", "Passport", "Driving License", "Voter ID", "PAN Card"],
      payment_modes: ["Cash", "UPI", "Credit Card", "Debit Card", "Net Banking"],
    },
    section: "dashboard",
    reportTab: "occupied",
    bookingStatus: "all",
    employees: [],
    customers: [],
    bookings: [],
    payments: [],
  };

  const SECTION_META = {
    dashboard: ["Dashboard", "Hotel overview, room occupancy, and quick actions"],
    employees: ["Employee Details", "Add, update, remove, and inspect staff records (Admin only)"],
    customers: ["Customer Details", "Manage guest profiles, contact info, and ID verification"],
    bookings: ["Booking Details", "Create, update, inspect, and cancel room reservations"],
    payments: ["Payment Details", "Generate bills with 12% GST, update charges, and print invoices"],
    reports: ["Reports", "Rooms occupied today, revenue summary, and customer booking history"],
  };

  const $ = (id) => document.getElementById(id);

  function esc(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatRs(amount) {
    const n = Number(amount || 0);
    return `Rs ${n.toLocaleString("en-IN")}`;
  }

  function todayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function showToast(message, type = "info") {
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    $("toast-container").appendChild(toast);
    setTimeout(() => toast.remove(), 3800);
  }

  async function api(url, options = {}) {
    const config = {
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options,
    };
    const res = await fetch(url, config);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && state.user) {
        state.user = null;
        renderAuthState();
      }
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }

  // ---------- Modal Helpers ----------
  function openModal(title, html) {
    $("modal-title").textContent = title;
    $("modal-body").innerHTML = html;
    $("modal-backdrop").classList.remove("hidden");
  }

  function closeModal() {
    $("modal-backdrop").classList.add("hidden");
    $("modal-body").innerHTML = "";
  }

  function openInvoiceModal(invoice) {
    const taxPct = Math.round((invoice.tax_rate ?? state.meta.tax_rate) * 100);
    $("invoice-sheet").innerHTML = `
      <div class="invoice-top">
        <h4>HOTEL INVOICE</h4>
        <p>Official Guest Folios &amp; Tax Receipt</p>
      </div>
      <div class="invoice-meta">
        <div class="invoice-line"><span>Booking ID</span><strong class="mono">#${esc(invoice.Bid)}</strong></div>
        <div class="invoice-line"><span>Guest</span><strong>${esc(invoice.Cname)} (CID: ${esc(invoice.Cid)})</strong></div>
        <div class="invoice-line"><span>Room</span><strong>${esc(invoice.Rno)} (${esc(titleCase(invoice.RoomType))})</strong></div>
        <div class="invoice-line"><span>Stay</span><span class="mono">${esc(invoice.Date_of_booking)} to ${esc(invoice.checkout_date)} (${esc(invoice.No_of_days)} night${invoice.No_of_days > 1 ? "s" : ""})</span></div>
      </div>
      <div class="invoice-divider"></div>
      <div class="invoice-line"><span>Room Charges</span><strong class="num">${formatRs(invoice.room_charges)}</strong></div>
      <div class="invoice-line"><span>Additional Services (${esc(invoice.Additional_Services || "None")})</span><strong class="num">${formatRs(invoice.Service_Charge)}</strong></div>
      <div class="invoice-line"><span>Subtotal (Total Bill)</span><strong class="num">${formatRs(invoice.Total_Bill)}</strong></div>
      <div class="invoice-line"><span>Tax (${taxPct}% GST)</span><strong class="num">${formatRs(invoice.Tax_applied)}</strong></div>
      <div class="invoice-line invoice-grand"><span>GRAND TOTAL</span><span class="num">${formatRs(invoice.grand_total)}</span></div>
      <div class="invoice-divider"></div>
      <div class="invoice-line"><span>Mode of Payment</span><strong>${esc(invoice.Mode_of_payment)}</strong></div>
    `;
    $("invoice-backdrop").classList.remove("hidden");
  }

  function closeInvoiceModal() {
    $("invoice-backdrop").classList.add("hidden");
  }

  function titleCase(str) {
    const s = String(str || "");
    return s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : "";
  }

  // ---------- Auth & Navigation ----------
  function renderAuthState() {
    const loggedIn = Boolean(state.user);
    $("login-view").classList.toggle("hidden", loggedIn);
    $("app-shell").classList.toggle("hidden", !loggedIn);

    if (!loggedIn) {
      $("login-password").value = "";
      return;
    }

    const isAdmin = state.user.role === "admin";
    $("current-username").textContent = state.user.username;
    $("current-role").textContent = state.user.role;
    $("user-avatar").textContent = state.user.username.charAt(0).toUpperCase();

    $("nav-employees").classList.toggle("locked", !isAdmin);
    $("nav-emp-badge").textContent = isAdmin ? "Admin" : "Locked";

    switchSection("dashboard");
  }

  async function switchSection(section) {
    state.section = section;
    $("sidebar").classList.remove("open");

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.section === section);
    });
    document.querySelectorAll(".panel-section").forEach((panel) => {
      panel.classList.toggle("hidden", panel.id !== `section-${section}`);
    });

    const [title, subtitle] = SECTION_META[section] || ["Hotel Portal", ""];
    $("page-title").textContent = title;
    $("page-subtitle").textContent = subtitle;

    await loadCurrentSection();
  }

  async function loadCurrentSection() {
    if (!state.user) return;
    if (state.section === "dashboard") {
      await loadDashboard();
    } else if (state.section === "employees") {
      await loadEmployees();
    } else if (state.section === "customers") {
      await loadCustomers();
    } else if (state.section === "bookings") {
      await loadBookings();
    } else if (state.section === "payments") {
      await loadPayments();
    } else if (state.section === "reports") {
      await loadActiveReport();
    }
  }

  // ---------- Dashboard ----------
  async function loadDashboard() {
    try {
      const data = await api("/api/dashboard");
      const kpis = [];
      if (state.user.role === "admin") {
        kpis.push({
          label: "Total Employees",
          value: data.employees_count ?? 0,
          note: "Registered staff members",
        });
      }
      kpis.push(
        { label: "Total Customers", value: data.customers_count, note: "Guest profiles on file" },
        { label: "Rooms Occupied Today", value: data.occupied_today_count, note: "Active check-ins today" },
        { label: "Total Bookings", value: data.bookings_count, note: `${data.unbilled_count} awaiting billing` },
        { label: "Total Revenue", value: formatRs(data.total_revenue), note: `${data.bills_count} bills (${formatRs(data.total_tax)} tax)` }
      );

      $("dashboard-kpis").innerHTML = kpis
        .map(
          (k) => `
          <div class="kpi-card">
            <div class="kpi-label">${esc(k.label)}</div>
            <div class="kpi-value">${esc(k.value)}</div>
            <div class="kpi-note">${esc(k.note)}</div>
          </div>`
        )
        .join("");

      if (!data.occupied_today.length) {
        $("dashboard-occupied-list").innerHTML = `<div class="empty-state">No rooms are occupied today.</div>`;
      } else {
        $("dashboard-occupied-list").innerHTML = `
          <div class="occupied-mini-list">
            ${data.occupied_today
              .map(
                (r) => `
              <div class="occupied-mini-item">
                <div>
                  <strong>Room ${esc(r.Rno)}</strong>
                  <span class="badge badge-${esc(r.RoomType)}">${esc(r.RoomType)}</span>
                  <div class="field-hint">${esc(r.Cname)} (CID: ${esc(r.Cid)})</div>
                </div>
                <div class="mono field-hint">Out: ${esc(r.checkout_date)}</div>
              </div>`
              )
              .join("")}
          </div>`;
      }

      $("dashboard-recent-bookings").innerHTML = renderBookingsTableMarkup(data.recent_bookings, { compact: true });
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  // ---------- Employees (Admin Only) ----------
  async function loadEmployees() {
    const isAdmin = state.user?.role === "admin";
    $("employee-access-denied").classList.toggle("hidden", isAdmin);
    $("employee-workspace").classList.toggle("hidden", !isAdmin);
    if (!isAdmin) return;

    const q = $("employee-search").value.trim();
    try {
      const url = q ? `/api/employees?q=${encodeURIComponent(q)}` : "/api/employees";
      state.employees = await api(url);
      $("employees-count-label").textContent = `${state.employees.length} employee record(s)`;
      if (!state.employees.length) {
        $("employees-table-wrap").innerHTML = `<div class="empty-state">No employee records found.</div>`;
        return;
      }
      $("employees-table-wrap").innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Eid</th>
              <th>Name</th>
              <th>Designation</th>
              <th>Salary</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${state.employees
              .map(
                (emp) => `
              <tr>
                <td class="mono">${esc(emp.Eid)}</td>
                <td><strong>${esc(emp.Ename)}</strong></td>
                <td>${esc(emp.Designation)}</td>
                <td class="num">${formatRs(emp.salary)}</td>
                <td>
                  <div class="row-actions">
                    <button type="button" class="btn btn-outline btn-xs" data-emp-action="view" data-eid="${esc(emp.Eid)}">View</button>
                    <button type="button" class="btn btn-outline btn-xs" data-emp-action="edit" data-eid="${esc(emp.Eid)}">Edit</button>
                    <button type="button" class="btn btn-danger btn-xs" data-emp-action="delete" data-eid="${esc(emp.Eid)}">Remove</button>
                  </div>
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`;
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function openEmployeeFormModal(emp = null) {
    const isEdit = Boolean(emp);
    openModal(
      isEdit ? `Update Employee #${emp.Eid}` : "Add Employee Details",
      `
      <form id="employee-form" class="stack-form">
        <div class="form-grid-2">
          <div class="field">
            <label for="emp-eid">Employee ID (Positive Integer)</label>
            <input id="emp-eid" type="number" min="1" value="${esc(emp ? emp.Eid : "")}" ${isEdit ? "readonly" : "required"} placeholder="e.g. 1" />
          </div>
          <div class="field">
            <label for="emp-salary">Salary (Rs)</label>
            <input id="emp-salary" type="number" min="1" value="${esc(emp ? emp.salary : "")}" required placeholder="e.g. 35000" />
          </div>
        </div>
        <div class="field">
          <label for="emp-name">Employee Name</label>
          <input id="emp-name" type="text" value="${esc(emp ? emp.Ename : "")}" required placeholder="Full name" />
        </div>
        <div class="field">
          <label for="emp-designation">Designation</label>
          <input id="emp-designation" type="text" value="${esc(emp ? emp.Designation : "")}" required placeholder="e.g. Front Desk Manager" />
        </div>
        <div id="emp-form-error" class="inline-alert error hidden"></div>
        <div class="modal-actions">
          <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? "Save Changes" : "Add Employee"}</button>
        </div>
      </form>`
    );

    $("modal-cancel-btn").onclick = closeModal;
    $("employee-form").onsubmit = async (e) => {
      e.preventDefault();
      const payload = {
        eid: $("emp-eid").value.trim(),
        ename: $("emp-name").value.trim(),
        designation: $("emp-designation").value.trim(),
        salary: $("emp-salary").value.trim(),
      };
      try {
        if (isEdit) {
          await api(`/api/employees/${encodeURIComponent(emp.Eid)}`, {
            method: "PUT",
            body: JSON.stringify(payload),
          });
          showToast(`Employee #${emp.Eid} updated.`, "success");
        } else {
          await api("/api/employees", { method: "POST", body: JSON.stringify(payload) });
          showToast(`Employee #${payload.eid} added.`, "success");
        }
        closeModal();
        await loadEmployees();
      } catch (err) {
        $("emp-form-error").textContent = err.message;
        $("emp-form-error").classList.remove("hidden");
      }
    };
  }

  async function viewEmployeeById(eid) {
    try {
      const emp = await api(`/api/employees/${encodeURIComponent(eid)}`);
      openModal(
        `Employee Details — #${emp.Eid}`,
        `
        <div class="detail-grid">
          <div class="detail-item"><div class="detail-label">Employee ID</div><div class="detail-val mono">${esc(emp.Eid)}</div></div>
          <div class="detail-item"><div class="detail-label">Name</div><div class="detail-val">${esc(emp.Ename)}</div></div>
          <div class="detail-item"><div class="detail-label">Designation</div><div class="detail-val">${esc(emp.Designation)}</div></div>
          <div class="detail-item"><div class="detail-label">Salary</div><div class="detail-val num">${formatRs(emp.salary)}</div></div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-outline" id="modal-close-view">Close</button>
          <button type="button" class="btn btn-primary" id="modal-edit-emp">Edit Employee</button>
        </div>`
      );
      $("modal-close-view").onclick = closeModal;
      $("modal-edit-emp").onclick = () => openEmployeeFormModal(emp);
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function confirmDeleteEmployee(eid) {
    openModal(
      `Remove Employee #${eid}`,
      `
      <p>Are you sure you want to remove employee <strong>#${esc(eid)}</strong>?</p>
      <div id="del-emp-error" class="inline-alert error hidden"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
        <button type="button" class="btn btn-danger" id="confirm-del-btn">Remove Employee</button>
      </div>`
    );
    $("modal-cancel-btn").onclick = closeModal;
    $("confirm-del-btn").onclick = async () => {
      try {
        await api(`/api/employees/${encodeURIComponent(eid)}`, { method: "DELETE" });
        showToast(`Employee #${eid} removed.`, "success");
        closeModal();
        await loadEmployees();
      } catch (err) {
        $("del-emp-error").textContent = err.message;
        $("del-emp-error").classList.remove("hidden");
      }
    };
  }

  // ---------- Customers ----------
  async function loadCustomers() {
    const q = $("customer-search").value.trim();
    try {
      const url = q ? `/api/customers?q=${encodeURIComponent(q)}` : "/api/customers";
      state.customers = await api(url);
      $("customers-count-label").textContent = `${state.customers.length} customer record(s)`;
      if (!state.customers.length) {
        $("customers-table-wrap").innerHTML = `<div class="empty-state">No customer records found.</div>`;
        return;
      }
      $("customers-table-wrap").innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Cid</th>
              <th>Name</th>
              <th>Mobile</th>
              <th>Address</th>
              <th>ID Type</th>
              <th>ID No</th>
              <th>Bookings</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${state.customers
              .map(
                (c) => `
              <tr>
                <td class="mono">${esc(c.Cid)}</td>
                <td><strong>${esc(c.Cname)}</strong></td>
                <td class="mono">${esc(c.Mobile)}</td>
                <td>${esc(c.Address)}</td>
                <td>${esc(c.Id_type)}</td>
                <td class="mono">${esc(c.IdNo)}</td>
                <td class="num">${esc(c.booking_count ?? 0)}</td>
                <td>
                  <div class="row-actions">
                    <button type="button" class="btn btn-outline btn-xs" data-cust-action="view" data-cid="${esc(c.Cid)}">View</button>
                    <button type="button" class="btn btn-outline btn-xs" data-cust-action="edit" data-cid="${esc(c.Cid)}">Edit</button>
                    <button type="button" class="btn btn-danger btn-xs" data-cust-action="delete" data-cid="${esc(c.Cid)}">Remove</button>
                  </div>
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`;
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function openCustomerFormModal(cust = null) {
    const isEdit = Boolean(cust);
    const idOptions = state.meta.id_types
      .map((t) => `<option value="${esc(t)}">${esc(t)}</option>`)
      .join("");

    openModal(
      isEdit ? `Update Customer #${cust.Cid}` : "Add Customer Details",
      `
      <form id="customer-form" class="stack-form">
        <div class="form-grid-2">
          <div class="field">
            <label for="cust-cid">Customer ID (Positive Integer)</label>
            <input id="cust-cid" type="number" min="1" value="${esc(cust ? cust.Cid : "")}" ${isEdit ? "readonly" : "required"} placeholder="e.g. 101" />
          </div>
          <div class="field">
            <label for="cust-mobile">Mobile Number (10 digits)</label>
            <input id="cust-mobile" type="tel" maxlength="10" pattern="\\d{10}" value="${esc(cust ? cust.Mobile : "")}" required placeholder="10-digit mobile" />
          </div>
        </div>
        <div class="field">
          <label for="cust-name">Customer Name</label>
          <input id="cust-name" type="text" value="${esc(cust ? cust.Cname : "")}" required placeholder="Full name" />
          ${isEdit ? `<span class="field-hint">Updating name automatically updates existing bookings for this customer.</span>` : ""}
        </div>
        <div class="field">
          <label for="cust-address">Address</label>
          <input id="cust-address" type="text" value="${esc(cust ? cust.Address : "")}" required placeholder="City / Street address" />
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label for="cust-id-type">ID Type</label>
            <input id="cust-id-type" list="id-type-suggestions" value="${esc(cust ? cust.Id_type : "Aadhaar")}" required placeholder="e.g. Aadhaar, Passport" />
            <datalist id="id-type-suggestions">${idOptions}</datalist>
          </div>
          <div class="field">
            <label for="cust-id-no">ID Number</label>
            <input id="cust-id-no" type="text" value="${esc(cust ? cust.IdNo : "")}" required placeholder="Document ID number" />
          </div>
        </div>
        <div id="cust-form-error" class="inline-alert error hidden"></div>
        <div class="modal-actions">
          <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? "Save Changes" : "Add Customer"}</button>
        </div>
      </form>`
    );

    $("modal-cancel-btn").onclick = closeModal;
    $("customer-form").onsubmit = async (e) => {
      e.preventDefault();
      const payload = {
        cid: $("cust-cid").value.trim(),
        cname: $("cust-name").value.trim(),
        address: $("cust-address").value.trim(),
        mobile: $("cust-mobile").value.trim(),
        id_type: $("cust-id-type").value.trim(),
        id_no: $("cust-id-no").value.trim(),
      };
      try {
        if (isEdit) {
          await api(`/api/customers/${encodeURIComponent(cust.Cid)}`, {
            method: "PUT",
            body: JSON.stringify(payload),
          });
          showToast(`Customer #${cust.Cid} updated.`, "success");
        } else {
          await api("/api/customers", { method: "POST", body: JSON.stringify(payload) });
          showToast(`Customer #${payload.cid} added.`, "success");
        }
        closeModal();
        await loadCustomers();
      } catch (err) {
        $("cust-form-error").textContent = err.message;
        $("cust-form-error").classList.remove("hidden");
      }
    };
  }

  async function viewCustomerById(cid) {
    try {
      const c = await api(`/api/customers/${encodeURIComponent(cid)}`);
      const bookingsHtml = c.bookings.length
        ? `<table class="data-table">
            <thead><tr><th>Bid</th><th>Room</th><th>Type</th><th>Dates</th><th>Days</th><th>Status</th></tr></thead>
            <tbody>
              ${c.bookings
                .map(
                  (b) => `
                <tr>
                  <td class="mono">#${esc(b.Bid)}</td>
                  <td class="mono">${esc(b.Rno)}</td>
                  <td><span class="badge badge-${esc(b.RoomType)}">${esc(b.RoomType)}</span></td>
                  <td class="mono">${esc(b.Date_of_booking)} → ${esc(b.checkout_date)}</td>
                  <td class="num">${esc(b.No_of_days)}</td>
                  <td><span class="badge ${b.has_payment ? "badge-billed" : "badge-unbilled"}">${b.has_payment ? "Billed" : "Unbilled"}</span></td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>`
        : `<p class="field-hint">No bookings found for this customer.</p>`;

      openModal(
        `Customer Details — #${c.Cid}`,
        `
        <div class="detail-grid">
          <div class="detail-item"><div class="detail-label">Customer ID</div><div class="detail-val mono">${esc(c.Cid)}</div></div>
          <div class="detail-item"><div class="detail-label">Name</div><div class="detail-val">${esc(c.Cname)}</div></div>
          <div class="detail-item"><div class="detail-label">Mobile</div><div class="detail-val mono">${esc(c.Mobile)}</div></div>
          <div class="detail-item"><div class="detail-label">Address</div><div class="detail-val">${esc(c.Address)}</div></div>
          <div class="detail-item"><div class="detail-label">ID Type</div><div class="detail-val">${esc(c.Id_type)}</div></div>
          <div class="detail-item"><div class="detail-label">ID Number</div><div class="detail-val mono">${esc(c.IdNo)}</div></div>
        </div>
        <h4>Customer Bookings (${c.bookings.length})</h4>
        <div class="table-wrap">${bookingsHtml}</div>
        <div class="modal-actions">
          <button type="button" class="btn btn-outline" id="modal-close-view">Close</button>
          <button type="button" class="btn btn-primary" id="modal-edit-cust">Edit Customer</button>
        </div>`
      );
      $("modal-close-view").onclick = closeModal;
      $("modal-edit-cust").onclick = () => openCustomerFormModal(c);
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function confirmDeleteCustomer(cid) {
    openModal(
      `Remove Customer #${cid}`,
      `
      <p>Are you sure you want to remove customer <strong>#${esc(cid)}</strong>? Customers with existing bookings cannot be removed until their bookings are deleted.</p>
      <div id="del-cust-error" class="inline-alert error hidden"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
        <button type="button" class="btn btn-danger" id="confirm-del-btn">Remove Customer</button>
      </div>`
    );
    $("modal-cancel-btn").onclick = closeModal;
    $("confirm-del-btn").onclick = async () => {
      try {
        await api(`/api/customers/${encodeURIComponent(cid)}`, { method: "DELETE" });
        showToast(`Customer #${cid} removed.`, "success");
        closeModal();
        await loadCustomers();
      } catch (err) {
        $("del-cust-error").textContent = err.message;
        $("del-cust-error").classList.remove("hidden");
      }
    };
  }

  // ---------- Bookings ----------
  function renderBookingsTableMarkup(rows, { compact = false } = {}) {
    if (!rows.length) {
      return `<div class="empty-state">No booking records found.</div>`;
    }
    return `
      <table class="data-table">
        <thead>
          <tr>
            <th>Bid</th>
            <th>Room</th>
            <th>Guest</th>
            <th>Type</th>
            <th>Check-in</th>
            <th>Check-out</th>
            <th>Days</th>
            <th>Room Charges</th>
            <th>Billing</th>
            ${compact ? "" : "<th>Actions</th>"}
          </tr>
        </thead>
        <tbody>
          ${rows
            .map(
              (b) => `
            <tr>
              <td class="mono">#${esc(b.Bid)}</td>
              <td class="mono"><strong>${esc(b.Rno)}</strong></td>
              <td>${esc(b.Cname)} <span class="field-hint mono">(CID ${esc(b.Cid)})</span></td>
              <td><span class="badge badge-${esc(b.RoomType)}">${esc(b.RoomType)}</span></td>
              <td class="mono">${esc(b.Date_of_booking)}</td>
              <td class="mono">${esc(b.checkout_date)}</td>
              <td class="num">${esc(b.No_of_days)}</td>
              <td class="num">${formatRs(b.room_charges)}</td>
              <td>
                ${
                  b.has_payment
                    ? `<span class="badge badge-billed">Billed (${formatRs(b.paid_grand_total)})</span>`
                    : `<span class="badge badge-unbilled">Unbilled</span>`
                }
              </td>
              ${
                compact
                  ? ""
                  : `<td>
                      <div class="row-actions">
                        <button type="button" class="btn btn-outline btn-xs" data-book-action="view" data-bid="${esc(b.Bid)}">View</button>
                        <button type="button" class="btn btn-outline btn-xs" data-book-action="edit" data-bid="${esc(b.Bid)}" ${b.has_payment ? 'disabled title="Remove payment before updating booking"' : ""}>Edit</button>
                        ${
                          b.has_payment
                            ? `<button type="button" class="btn btn-outline btn-xs" data-book-action="invoice" data-bid="${esc(b.Bid)}">Invoice</button>`
                            : `<button type="button" class="btn btn-primary btn-xs" data-book-action="bill" data-bid="${esc(b.Bid)}">Generate Bill</button>`
                        }
                        <button type="button" class="btn btn-danger btn-xs" data-book-action="delete" data-bid="${esc(b.Bid)}" ${b.has_payment ? 'disabled title="Remove payment before cancelling booking"' : ""}>Cancel</button>
                      </div>
                    </td>`
              }
            </tr>`
            )
            .join("")}
        </tbody>
      </table>`;
  }

  async function loadBookings() {
    const q = $("booking-search").value.trim();
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (state.bookingStatus !== "all") params.set("status", state.bookingStatus);
    try {
      const suffix = params.toString() ? `?${params.toString()}` : "";
      state.bookings = await api(`/api/bookings${suffix}`);
      $("bookings-count-label").textContent = `${state.bookings.length} booking record(s)`;
      $("bookings-table-wrap").innerHTML = renderBookingsTableMarkup(state.bookings);
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  async function openBookingFormModal(booking = null) {
    const isEdit = Boolean(booking);
    let customers = state.customers;
    if (!customers.length && !isEdit) {
      try {
        customers = await api("/api/customers");
        state.customers = customers;
      } catch (_) {
        customers = [];
      }
    }

    const customerOptions = customers
      .map((c) => `<option value="${esc(c.Cid)}">${esc(c.Cid)} — ${esc(c.Cname)} (${esc(c.Mobile)})</option>`)
      .join("");

    const rates = state.meta.room_rates;
    openModal(
      isEdit ? `Update Booking #${booking.Bid}` : "Add Booking Details",
      `
      <form id="booking-form" class="stack-form">
        ${
          isEdit
            ? `<div class="inline-alert info">Guest: <strong>${esc(booking.Cname)}</strong> (CID: ${esc(booking.Cid)})</div>`
            : `<div class="form-grid-2">
                <div class="field">
                  <label for="book-cid-select">Select Registered Customer</label>
                  <select id="book-cid-select">
                    <option value="">-- Choose customer --</option>
                    ${customerOptions}
                  </select>
                </div>
                <div class="field">
                  <label for="book-cid">Customer ID</label>
                  <input id="book-cid" type="text" required placeholder="Enter Customer ID" />
                </div>
              </div>`
        }
        <div class="form-grid-2">
          <div class="field">
            <label for="book-room-no">Room Number</label>
            <input id="book-room-no" type="text" value="${esc(booking ? booking.Rno : "")}" required placeholder="e.g. 101" />
          </div>
          <div class="field">
            <label for="book-room-type">Room Type</label>
            <select id="book-room-type" required>
              <option value="deluxe" ${booking?.RoomType === "deluxe" ? "selected" : ""}>Deluxe (${formatRs(rates.deluxe)}/night)</option>
              <option value="standard" ${booking?.RoomType === "standard" ? "selected" : ""}>Standard (${formatRs(rates.standard)}/night)</option>
              <option value="economical" ${booking?.RoomType === "economical" ? "selected" : ""}>Economical (${formatRs(rates.economical)}/night)</option>
            </select>
          </div>
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label for="book-date">Date of Booking</label>
            <input id="book-date" type="date" value="${esc(booking ? booking.Date_of_booking : todayISO())}" required />
          </div>
          <div class="field">
            <label for="book-days">Number of Days</label>
            <input id="book-days" type="number" min="1" value="${esc(booking ? booking.No_of_days : 1)}" required />
          </div>
        </div>

        <div class="bill-preview" id="book-preview-box">
          <div class="bill-preview-row"><span>Estimated Room Charges</span><strong id="book-charge-preview">${formatRs(rates.deluxe)}</strong></div>
          <div class="bill-preview-row">
            <span>Room Availability</span>
            <span id="book-avail-status" class="field-hint">Enter room, date &amp; days to check</span>
          </div>
        </div>

        <div id="book-form-error" class="inline-alert error hidden"></div>
        <div class="modal-actions">
          <button type="button" class="btn btn-outline" id="book-check-btn">Check Availability</button>
          <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? "Save Changes" : "Confirm Booking"}</button>
        </div>
      </form>`
    );

    if (!isEdit && $("book-cid-select")) {
      $("book-cid-select").onchange = () => {
        if ($("book-cid-select").value) {
          $("book-cid").value = $("book-cid-select").value;
        }
      };
    }

    function updateBookingEstimate() {
      const rt = $("book-room-type").value;
      const days = Math.max(0, parseInt($("book-days").value || "0", 10));
      const rate = rates[rt] || 0;
      $("book-charge-preview").textContent = formatRs(days * rate);
    }

    async function checkAvailability() {
      const roomNo = $("book-room-no").value.trim();
      const bDate = $("book-date").value.trim();
      const days = $("book-days").value.trim();
      if (!roomNo || !bDate || !days) return;
      const statusEl = $("book-avail-status");
      statusEl.textContent = "Checking...";
      try {
        const params = new URLSearchParams({
          room_no: roomNo,
          booking_date: bDate,
          no_of_days: days,
          ignore_bid: isEdit ? String(booking.Bid) : "0",
        });
        const res = await api(`/api/bookings/check-availability?${params.toString()}`);
        statusEl.innerHTML = res.available
          ? `<span class="badge badge-billed">Available</span>`
          : `<span class="badge badge-unbilled">Already Booked</span>`;
      } catch (err) {
        statusEl.textContent = err.message;
      }
    }

    ["book-room-type", "book-days"].forEach((id) => $(id).addEventListener("input", updateBookingEstimate));
    ["book-room-no", "book-date", "book-days"].forEach((id) => $(id).addEventListener("change", checkAvailability));
    $("book-check-btn").onclick = checkAvailability;
    updateBookingEstimate();
    if (isEdit) checkAvailability();

    $("modal-cancel-btn").onclick = closeModal;
    $("booking-form").onsubmit = async (e) => {
      e.preventDefault();
      const payload = {
        room_no: $("book-room-no").value.trim(),
        room_type: $("book-room-type").value,
        no_of_days: $("book-days").value.trim(),
        booking_date: $("book-date").value.trim(),
      };
      if (!isEdit) {
        payload.cid = $("book-cid").value.trim();
      }
      try {
        if (isEdit) {
          await api(`/api/bookings/${booking.Bid}`, { method: "PUT", body: JSON.stringify(payload) });
          showToast(`Booking #${booking.Bid} updated.`, "success");
        } else {
          const created = await api("/api/bookings", { method: "POST", body: JSON.stringify(payload) });
          showToast(`Booking #${created.Bid} created (Room charges: ${formatRs(created.room_charges)}).`, "success");
        }
        closeModal();
        await loadBookings();
      } catch (err) {
        $("book-form-error").textContent = err.message;
        $("book-form-error").classList.remove("hidden");
      }
    };
  }

  async function viewBookingById(bid) {
    try {
      const b = await api(`/api/bookings/${encodeURIComponent(bid)}`);
      openModal(
        `Booking Details — #${b.Bid}`,
        `
        <div class="detail-grid">
          <div class="detail-item"><div class="detail-label">Booking ID</div><div class="detail-val mono">#${esc(b.Bid)}</div></div>
          <div class="detail-item"><div class="detail-label">Room Number</div><div class="detail-val mono">${esc(b.Rno)}</div></div>
          <div class="detail-item"><div class="detail-label">Guest</div><div class="detail-val">${esc(b.Cname)} (CID: ${esc(b.Cid)})</div></div>
          <div class="detail-item"><div class="detail-label">Room Type</div><div class="detail-val">${esc(titleCase(b.RoomType))}</div></div>
          <div class="detail-item"><div class="detail-label">Check-in Date</div><div class="detail-val mono">${esc(b.Date_of_booking)}</div></div>
          <div class="detail-item"><div class="detail-label">Check-out Date</div><div class="detail-val mono">${esc(b.checkout_date)}</div></div>
          <div class="detail-item"><div class="detail-label">Duration</div><div class="detail-val num">${esc(b.No_of_days)} night(s)</div></div>
          <div class="detail-item"><div class="detail-label">Room Charges</div><div class="detail-val num">${formatRs(b.room_charges)}</div></div>
        </div>
        <div class="modal-actions">
          <button type="button" class="btn btn-outline" id="modal-close-view">Close</button>
          ${
            b.has_payment
              ? `<button type="button" class="btn btn-primary" id="modal-view-inv">View Invoice</button>`
              : `<button type="button" class="btn btn-outline" id="modal-edit-book">Edit Booking</button>
                 <button type="button" class="btn btn-primary" id="modal-bill-book">Generate Bill</button>`
          }
        </div>`
      );
      $("modal-close-view").onclick = closeModal;
      if ($("modal-view-inv")) {
        $("modal-view-inv").onclick = () => {
          closeModal();
          openInvoiceByBid(b.Bid);
        };
      }
      if ($("modal-edit-book")) {
        $("modal-edit-book").onclick = () => openBookingFormModal(b);
      }
      if ($("modal-bill-book")) {
        $("modal-bill-book").onclick = () => openPaymentFormModal(null, b.Bid);
      }
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function confirmDeleteBooking(bid) {
    openModal(
      `Cancel Booking #${bid}`,
      `
      <p>Are you sure you want to remove booking <strong>#${esc(bid)}</strong>? Bookings with an existing bill cannot be cancelled until the payment is removed.</p>
      <div id="del-book-error" class="inline-alert error hidden"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" id="modal-cancel-btn">Keep Booking</button>
        <button type="button" class="btn btn-danger" id="confirm-del-btn">Cancel Booking</button>
      </div>`
    );
    $("modal-cancel-btn").onclick = closeModal;
    $("confirm-del-btn").onclick = async () => {
      try {
        await api(`/api/bookings/${encodeURIComponent(bid)}`, { method: "DELETE" });
        showToast(`Booking #${bid} removed.`, "success");
        closeModal();
        await loadBookings();
      } catch (err) {
        $("del-book-error").textContent = err.message;
        $("del-book-error").classList.remove("hidden");
      }
    };
  }

  // ---------- Payments & Invoices ----------
  async function loadPayments() {
    const q = $("payment-search").value.trim();
    try {
      const url = q ? `/api/payments?q=${encodeURIComponent(q)}` : "/api/payments";
      state.payments = await api(url);
      $("payments-count-label").textContent = `${state.payments.length} payment record(s)`;
      if (!state.payments.length) {
        $("payments-table-wrap").innerHTML = `<div class="empty-state">No payment records found.</div>`;
        return;
      }
      $("payments-table-wrap").innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Bid</th>
              <th>Guest &amp; Room</th>
              <th>Services</th>
              <th>Service Charge</th>
              <th>Mode</th>
              <th>Total Bill</th>
              <th>Tax (12%)</th>
              <th>Grand Total</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${state.payments
              .map(
                (p) => `
              <tr>
                <td class="mono">#${esc(p.Bid)}</td>
                <td><strong>${esc(p.Cname)}</strong><div class="field-hint mono">Room ${esc(p.Rno)} · ${esc(titleCase(p.RoomType))}</div></td>
                <td>${esc(p.Additional_Services || "None")}</td>
                <td class="num">${formatRs(p.Service_Charge)}</td>
                <td>${esc(p.Mode_of_payment)}</td>
                <td class="num">${formatRs(p.Total_Bill)}</td>
                <td class="num">${formatRs(p.Tax_applied)}</td>
                <td class="num"><strong>${formatRs(p.grand_total)}</strong></td>
                <td>
                  <div class="row-actions">
                    <button type="button" class="btn btn-outline btn-xs" data-pay-action="invoice" data-bid="${esc(p.Bid)}">Invoice</button>
                    <button type="button" class="btn btn-outline btn-xs" data-pay-action="edit" data-bid="${esc(p.Bid)}">Edit</button>
                    <button type="button" class="btn btn-danger btn-xs" data-pay-action="delete" data-bid="${esc(p.Bid)}">Remove</button>
                  </div>
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`;
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  async function openPaymentFormModal(payment = null, prefillBid = null) {
    const isEdit = Boolean(payment);
    let bookingsList = [];
    try {
      bookingsList = await api("/api/bookings");
      state.bookings = bookingsList;
    } catch (_) {
      bookingsList = state.bookings;
    }

    const unbilledBookings = bookingsList.filter((b) => !b.has_payment);
    const modeOptions = state.meta.payment_modes
      .map((m) => `<option value="${esc(m)}">${esc(m)}</option>`)
      .join("");

    const bookingOptions = unbilledBookings
      .map(
        (b) =>
          `<option value="${esc(b.Bid)}" ${String(prefillBid) === String(b.Bid) ? "selected" : ""}>#${esc(b.Bid)} — Room ${esc(b.Rno)} · ${esc(b.Cname)} (${formatRs(b.room_charges)})</option>`
      )
      .join("");

    openModal(
      isEdit ? `Update Payment — Booking #${payment.Bid}` : "Generate Bill for Booking",
      `
      <form id="payment-form" class="stack-form">
        ${
          isEdit
            ? `<div class="inline-alert info">Booking <strong>#${esc(payment.Bid)}</strong> · Guest: <strong>${esc(payment.Cname)}</strong> (Room ${esc(payment.Rno)})</div>`
            : `<div class="form-grid-2">
                <div class="field">
                  <label for="pay-bid-select">Select Unbilled Booking</label>
                  <select id="pay-bid-select">
                    <option value="">-- Choose unbilled booking --</option>
                    ${bookingOptions}
                  </select>
                </div>
                <div class="field">
                  <label for="pay-bid">Booking ID</label>
                  <input id="pay-bid" type="number" min="1" value="${esc(prefillBid || "")}" required placeholder="e.g. 1" />
                </div>
              </div>`
        }
        <div class="field">
          <label for="pay-services">Additional Services</label>
          <input id="pay-services" type="text" value="${esc(payment ? payment.Additional_Services : "None")}" required placeholder="e.g. Room Service, Spa, Laundry, or None" />
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label for="pay-service-charge">Service Charge (Rs)</label>
            <input id="pay-service-charge" type="number" min="0" value="${esc(payment ? payment.Service_Charge : 0)}" required />
          </div>
          <div class="field">
            <label for="pay-mode">Mode of Payment</label>
            <input id="pay-mode" list="payment-mode-suggestions" value="${esc(payment ? payment.Mode_of_payment : "Cash")}" required />
            <datalist id="payment-mode-suggestions">${modeOptions}</datalist>
          </div>
        </div>

        <div class="bill-preview" id="pay-preview-box">
          <div class="bill-preview-row"><span>Room Charges</span><strong id="pay-prev-room">Rs 0</strong></div>
          <div class="bill-preview-row"><span>Service Charge</span><strong id="pay-prev-service">Rs 0</strong></div>
          <div class="bill-preview-row"><span>Total Bill (Subtotal)</span><strong id="pay-prev-sub">Rs 0</strong></div>
          <div class="bill-preview-row"><span>Tax (12% GST)</span><strong id="pay-prev-tax">Rs 0</strong></div>
          <div class="bill-preview-row total"><span>Grand Total</span><strong id="pay-prev-grand">Rs 0</strong></div>
        </div>

        <div id="pay-form-error" class="inline-alert error hidden"></div>
        <div class="modal-actions">
          <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? "Update & Recalculate" : "Generate Bill"}</button>
        </div>
      </form>`
    );

    function findRoomChargesForBid(bidVal) {
      if (isEdit) return Number(payment.room_charges ?? payment.Total_Bill - payment.Service_Charge);
      const found = bookingsList.find((b) => String(b.Bid) === String(bidVal));
      return found ? Number(found.room_charges || 0) : 0;
    }

    function updateBillPreview() {
      const bidVal = isEdit ? payment.Bid : $("pay-bid").value.trim();
      const roomCharges = findRoomChargesForBid(bidVal);
      const serviceCharge = Math.max(0, parseInt($("pay-service-charge").value || "0", 10) || 0);
      const subtotal = roomCharges + serviceCharge;
      const tax = Math.round(subtotal * state.meta.tax_rate);
      const grand = subtotal + tax;

      $("pay-prev-room").textContent = formatRs(roomCharges);
      $("pay-prev-service").textContent = formatRs(serviceCharge);
      $("pay-prev-sub").textContent = formatRs(subtotal);
      $("pay-prev-tax").textContent = formatRs(tax);
      $("pay-prev-grand").textContent = formatRs(grand);
    }

    if (!isEdit && $("pay-bid-select")) {
      $("pay-bid-select").onchange = () => {
        if ($("pay-bid-select").value) {
          $("pay-bid").value = $("pay-bid-select").value;
          updateBillPreview();
        }
      };
      $("pay-bid").addEventListener("input", updateBillPreview);
    }
    $("pay-service-charge").addEventListener("input", updateBillPreview);
    updateBillPreview();

    $("modal-cancel-btn").onclick = closeModal;
    $("payment-form").onsubmit = async (e) => {
      e.preventDefault();
      const payload = {
        additional_services: $("pay-services").value.trim() || "None",
        service_charge: $("pay-service-charge").value.trim(),
        mode_of_payment: $("pay-mode").value.trim(),
      };
      try {
        if (isEdit) {
          await api(`/api/payments/${payment.Bid}`, { method: "PUT", body: JSON.stringify(payload) });
          showToast(`Payment #${payment.Bid} updated & recalculated.`, "success");
          closeModal();
        } else {
          payload.bid = $("pay-bid").value.trim();
          const invoice = await api("/api/payments", { method: "POST", body: JSON.stringify(payload) });
          showToast(`Bill generated for Booking #${invoice.Bid}.`, "success");
          closeModal();
          openInvoiceModal(invoice);
        }
        await loadCurrentSection();
      } catch (err) {
        $("pay-form-error").textContent = err.message;
        $("pay-form-error").classList.remove("hidden");
      }
    };
  }

  async function openInvoiceByBid(bid) {
    try {
      const invoice = await api(`/api/payments/${encodeURIComponent(bid)}/invoice`);
      openInvoiceModal(invoice);
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function confirmDeletePayment(bid) {
    openModal(
      `Remove Payment #${bid}`,
      `
      <p>Are you sure you want to remove the payment record for Booking <strong>#${esc(bid)}</strong>?</p>
      <div id="del-pay-error" class="inline-alert error hidden"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-outline" id="modal-cancel-btn">Cancel</button>
        <button type="button" class="btn btn-danger" id="confirm-del-btn">Remove Payment</button>
      </div>`
    );
    $("modal-cancel-btn").onclick = closeModal;
    $("confirm-del-btn").onclick = async () => {
      try {
        await api(`/api/payments/${encodeURIComponent(bid)}`, { method: "DELETE" });
        showToast(`Payment #${bid} removed.`, "success");
        closeModal();
        await loadPayments();
      } catch (err) {
        $("del-pay-error").textContent = err.message;
        $("del-pay-error").classList.remove("hidden");
      }
    };
  }

  // ---------- Reports ----------
  function switchReportTab(tab) {
    state.reportTab = tab;
    document.querySelectorAll("#report-tabs .seg-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.report === tab);
    });
    $("report-panel-occupied").classList.toggle("hidden", tab !== "occupied");
    $("report-panel-revenue").classList.toggle("hidden", tab !== "revenue");
    $("report-panel-customer").classList.toggle("hidden", tab !== "customer");
    loadActiveReport();
  }

  async function loadActiveReport() {
    if (state.reportTab === "occupied") {
      await loadOccupiedReport();
    } else if (state.reportTab === "revenue") {
      await loadRevenueReport();
    } else if (state.reportTab === "customer") {
      await populateCustomerReportSelect();
    }
  }

  async function loadOccupiedReport() {
    try {
      const data = await api("/api/reports/occupied-today");
      $("report-occupied-date").textContent = `Local date: ${data.date} · ${data.rooms.length} room(s) occupied`;
      if (!data.rooms.length) {
        $("report-occupied-table").innerHTML = `<div class="empty-state">No rooms are currently occupied today.</div>`;
        return;
      }
      $("report-occupied-table").innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Room No</th>
              <th>Room Type</th>
              <th>Guest</th>
              <th>Booking ID</th>
              <th>Check-in</th>
              <th>Check-out</th>
            </tr>
          </thead>
          <tbody>
            ${data.rooms
              .map(
                (r) => `
              <tr>
                <td class="mono"><strong>${esc(r.Rno)}</strong></td>
                <td><span class="badge badge-${esc(r.RoomType)}">${esc(r.RoomType)}</span></td>
                <td>${esc(r.Cname)} <span class="field-hint mono">(CID ${esc(r.Cid)})</span></td>
                <td class="mono">#${esc(r.Bid)}</td>
                <td class="mono">${esc(r.Date_of_booking)}</td>
                <td class="mono">${esc(r.checkout_date)}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`;
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  async function loadRevenueReport() {
    try {
      const data = await api("/api/reports/revenue");
      $("report-revenue-kpis").innerHTML = `
        <div class="kpi-card"><div class="kpi-label">Bills Generated</div><div class="kpi-value">${esc(data.bills_count)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Subtotal (Excl. Tax)</div><div class="kpi-value">${formatRs(data.total_subtotal)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Total Tax (12% GST)</div><div class="kpi-value">${formatRs(data.total_tax)}</div></div>
        <div class="kpi-card"><div class="kpi-label">Total Revenue</div><div class="kpi-value">${formatRs(data.total_revenue)}</div></div>
      `;
      if (!data.by_room_type.length) {
        $("report-revenue-table").innerHTML = `<div class="empty-state">No payments have been recorded yet.</div>`;
        return;
      }
      $("report-revenue-table").innerHTML = `
        <table class="data-table">
          <thead>
            <tr>
              <th>Room Type</th>
              <th>Bills</th>
              <th>Subtotal</th>
              <th>Tax (12%)</th>
              <th>Grand Total Revenue</th>
            </tr>
          </thead>
          <tbody>
            ${data.by_room_type
              .map(
                (row) => `
              <tr>
                <td><span class="badge badge-${esc(row.RoomType)}">${esc(row.RoomType)}</span></td>
                <td class="num">${esc(row.bills)}</td>
                <td class="num">${formatRs(row.subtotal)}</td>
                <td class="num">${formatRs(row.tax)}</td>
                <td class="num"><strong>${formatRs(row.revenue)}</strong></td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>`;
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  async function populateCustomerReportSelect() {
    try {
      const customers = await api("/api/customers");
      state.customers = customers;
      const current = $("report-customer-select").value;
      $("report-customer-select").innerHTML =
        `<option value="">-- Select a customer --</option>` +
        customers.map((c) => `<option value="${esc(c.Cid)}">${esc(c.Cid)} — ${esc(c.Cname)} (${esc(c.Mobile)})</option>`).join("");
      if (current) $("report-customer-select").value = current;
    } catch (_) {
      // ignore if empty
    }
  }

  async function loadCustomerBookingsReport(cid) {
    if (!cid) {
      $("report-customer-result").innerHTML = `<div class="inline-alert error">Please select or enter a Customer ID.</div>`;
      return;
    }
    try {
      const data = await api(`/api/reports/customer-bookings?cid=${encodeURIComponent(cid)}`);
      const c = data.customer;
      $("report-customer-result").innerHTML = `
        <div class="customer-summary-banner">
          <div><strong>${esc(c.Cname)}</strong> <span class="mono field-hint">(CID: ${esc(c.Cid)})</span></div>
          <div class="field-hint">Mobile: <strong class="mono">${esc(c.Mobile)}</strong> · ${esc(c.Id_type)}: <span class="mono">${esc(c.IdNo)}</span></div>
          <div class="field-hint">Address: ${esc(c.Address)}</div>
        </div>
        <div class="table-wrap">${renderBookingsTableMarkup(data.bookings, { compact: true })}</div>`;
    } catch (err) {
      $("report-customer-result").innerHTML = `<div class="inline-alert error">${esc(err.message)}</div>`;
    }
  }

  // ---------- Event Wiring ----------
  function wireEvents() {
    // Demo credential buttons
    document.querySelectorAll("[data-demo-user]").forEach((btn) => {
      btn.onclick = () => {
        $("login-username").value = btn.dataset.demoUser;
        $("login-password").value = btn.dataset.demoPass;
        $("login-error").classList.add("hidden");
      };
    });

    // Login form
    $("login-form").onsubmit = async (e) => {
      e.preventDefault();
      $("login-error").classList.add("hidden");
      const username = $("login-username").value.trim();
      const password = $("login-password").value;
      try {
        const res = await api("/api/login", {
          method: "POST",
          body: JSON.stringify({ username, password }),
        });
        state.user = { username: res.username, role: res.role };
        renderAuthState();
        showToast(`Welcome, ${res.username} (${res.role}).`, "success");
      } catch (err) {
        $("login-error").textContent = err.message;
        $("login-error").classList.remove("hidden");
      }
    };

    // Logout
    $("logout-btn").onclick = async () => {
      await api("/api/logout", { method: "POST" }).catch(() => {});
      state.user = null;
      renderAuthState();
      showToast("Signed out.");
    };

    // Sidebar nav & mobile menu
    $("mobile-menu-btn").onclick = () => $("sidebar").classList.toggle("open");
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.onclick = () => switchSection(btn.dataset.section);
    });
    $("refresh-btn").onclick = loadCurrentSection;

    // Dashboard quick tiles
    document.querySelectorAll("[data-action]").forEach((btn) => {
      btn.onclick = async () => {
        const act = btn.dataset.action;
        if (act === "quick-customer") {
          await switchSection("customers");
          openCustomerFormModal();
        } else if (act === "quick-booking") {
          await switchSection("bookings");
          await openBookingFormModal();
        } else if (act === "quick-payment") {
          await switchSection("payments");
          await openPaymentFormModal();
        } else if (act === "quick-reports") {
          await switchSection("reports");
        }
      };
    });

    document.querySelectorAll("[data-goto-section]").forEach((btn) => {
      btn.onclick = () => switchSection(btn.dataset.gotoSection);
    });
    document.querySelectorAll("[data-goto-report]").forEach((btn) => {
      btn.onclick = async () => {
        await switchSection("reports");
        switchReportTab(btn.dataset.gotoReport);
      };
    });

    // Employee toolbar & table delegation
    $("add-employee-btn").onclick = () => openEmployeeFormModal();
    $("view-all-employees-btn").onclick = () => {
      $("employee-search").value = "";
      $("find-employee-id").value = "";
      loadEmployees();
    };
    $("employee-search").addEventListener("input", loadEmployees);
    $("find-employee-form").onsubmit = (e) => {
      e.preventDefault();
      const eid = $("find-employee-id").value.trim();
      if (!eid) return showToast("Enter an Employee ID to view.", "error");
      viewEmployeeById(eid);
    };
    $("employees-table-wrap").onclick = (e) => {
      const btn = e.target.closest("[data-emp-action]");
      if (!btn) return;
      const eid = btn.dataset.eid;
      const emp = state.employees.find((x) => x.Eid === eid);
      if (btn.dataset.empAction === "view") viewEmployeeById(eid);
      else if (btn.dataset.empAction === "edit" && emp) openEmployeeFormModal(emp);
      else if (btn.dataset.empAction === "delete") confirmDeleteEmployee(eid);
    };

    // Customer toolbar & table delegation
    $("add-customer-btn").onclick = () => openCustomerFormModal();
    $("view-all-customers-btn").onclick = () => {
      $("customer-search").value = "";
      $("find-customer-id").value = "";
      loadCustomers();
    };
    $("customer-search").addEventListener("input", loadCustomers);
    $("find-customer-form").onsubmit = (e) => {
      e.preventDefault();
      const cid = $("find-customer-id").value.trim();
      if (!cid) return showToast("Enter a Customer ID to view.", "error");
      viewCustomerById(cid);
    };
    $("customers-table-wrap").onclick = (e) => {
      const btn = e.target.closest("[data-cust-action]");
      if (!btn) return;
      const cid = btn.dataset.cid;
      const cust = state.customers.find((x) => x.Cid === cid);
      if (btn.dataset.custAction === "view") viewCustomerById(cid);
      else if (btn.dataset.custAction === "edit" && cust) openCustomerFormModal(cust);
      else if (btn.dataset.custAction === "delete") confirmDeleteCustomer(cid);
    };

    // Booking toolbar & table delegation
    $("add-booking-btn").onclick = () => openBookingFormModal();
    $("booking-search").addEventListener("input", loadBookings);
    document.querySelectorAll("#booking-status-filter .seg-btn").forEach((btn) => {
      btn.onclick = () => {
        state.bookingStatus = btn.dataset.status;
        document.querySelectorAll("#booking-status-filter .seg-btn").forEach((b) =>
          b.classList.toggle("active", b === btn)
        );
        loadBookings();
      };
    });
    $("find-booking-form").onsubmit = (e) => {
      e.preventDefault();
      const bid = $("find-booking-id").value.trim();
      if (!bid) return showToast("Enter a Booking ID to view.", "error");
      viewBookingById(bid);
    };
    $("bookings-table-wrap").onclick = (e) => {
      const btn = e.target.closest("[data-book-action]");
      if (!btn) return;
      const bid = Number(btn.dataset.bid);
      const book = state.bookings.find((x) => Number(x.Bid) === bid);
      if (btn.dataset.bookAction === "view") viewBookingById(bid);
      else if (btn.dataset.bookAction === "edit" && book) openBookingFormModal(book);
      else if (btn.dataset.bookAction === "bill") openPaymentFormModal(null, bid);
      else if (btn.dataset.bookAction === "invoice") openInvoiceByBid(bid);
      else if (btn.dataset.bookAction === "delete") confirmDeleteBooking(bid);
    };

    // Payment toolbar & table delegation
    $("add-payment-btn").onclick = () => openPaymentFormModal();
    $("view-all-payments-btn").onclick = () => {
      $("payment-search").value = "";
      $("find-invoice-bid").value = "";
      loadPayments();
    };
    $("payment-search").addEventListener("input", loadPayments);
    $("find-invoice-form").onsubmit = (e) => {
      e.preventDefault();
      const bid = $("find-invoice-bid").value.trim();
      if (!bid) return showToast("Enter a Booking ID to print invoice.", "error");
      openInvoiceByBid(bid);
    };
    $("payments-table-wrap").onclick = (e) => {
      const btn = e.target.closest("[data-pay-action]");
      if (!btn) return;
      const bid = Number(btn.dataset.bid);
      const pay = state.payments.find((x) => Number(x.Bid) === bid);
      if (btn.dataset.payAction === "invoice") openInvoiceByBid(bid);
      else if (btn.dataset.payAction === "edit" && pay) openPaymentFormModal(pay);
      else if (btn.dataset.payAction === "delete") confirmDeletePayment(bid);
    };

    // Reports
    document.querySelectorAll("#report-tabs .seg-btn").forEach((btn) => {
      btn.onclick = () => switchReportTab(btn.dataset.report);
    });
    $("reload-occupied-report").onclick = loadOccupiedReport;
    $("reload-revenue-report").onclick = loadRevenueReport;
    $("report-customer-select").onchange = () => {
      const cid = $("report-customer-select").value;
      if (cid) {
        $("report-customer-cid").value = cid;
        loadCustomerBookingsReport(cid);
      }
    };
    $("report-customer-form").onsubmit = (e) => {
      e.preventDefault();
      const cid = ($("report-customer-cid").value || $("report-customer-select").value).trim();
      loadCustomerBookingsReport(cid);
    };

    // Modal & Invoice controls
    $("modal-close-btn").onclick = closeModal;
    $("modal-backdrop").onclick = (e) => {
      if (e.target === $("modal-backdrop")) closeModal();
    };
    $("invoice-close-btn").onclick = closeInvoiceModal;
    $("invoice-done-btn").onclick = closeInvoiceModal;
    $("invoice-print-btn").onclick = () => window.print();
    $("invoice-backdrop").onclick = (e) => {
      if (e.target === $("invoice-backdrop")) closeInvoiceModal();
    };
  }

  async function init() {
    wireEvents();
    try {
      state.meta = await api("/api/meta");
    } catch (_) {
      // keep defaults
    }
    try {
      const sess = await api("/api/session");
      if (sess.authenticated) {
        state.user = { username: sess.username, role: sess.role };
      }
    } catch (_) {
      state.user = null;
    }
    renderAuthState();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
