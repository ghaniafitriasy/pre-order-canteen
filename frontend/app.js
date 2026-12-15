
const API_URL = "http://127.0.0.1:5001";
const BUYER_NAME_KEY = "kantinkita_buyer_name";

let currentRole = null;

// Elemen halaman
const roleSelection = document.getElementById("role-selection");
const dashboard = document.getElementById("dashboard");
const buyerView = document.getElementById("buyer-view");
const sellerView = document.getElementById("seller-view");

const menuList = document.getElementById("menu-list");
const orderFormContainer = document.getElementById("order-form");
const ordersList = document.getElementById("orders-list");
const sellerOrdersList = document.getElementById("seller-orders-list");

// Notifikasi
const message = document.createElement("p");
message.id = "app-message";
message.setAttribute("role", "status");

function showMessage(text, isError = false) {
    message.textContent = text;
    message.style.color = isError ? "#dc2626" : "#71885d";
    message.style.margin = "15px 0";
    message.style.fontWeight = "700";

    const activeDashboard = currentRole === "buyer"
        ? buyerView
        : sellerView;

    if (activeDashboard && !activeDashboard.contains(message)) {
        activeDashboard.prepend(message);
    }
}

// Format rupiah
function formatRupiah(value) {
    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        maximumFractionDigits: 0
    }).format(value);
}

// Mencegah HTML injection
function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;"
    })[char]);
}

// Komunikasi dengan backend
async function apiRequest(path, options = {}) {
    const response = await fetch(`${API_URL}${path}`, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...options.headers
        }
    });

    const handledBy = response.headers.get("X-Handled-By");

    if (handledBy) {
        console.info("Request dilayani oleh:", handledBy);
    }

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.error || "Terjadi kesalahan");
    }

    return data;
}


// ===== NAVIGASI ROLE =====

function openDashboard(role) {
    currentRole = role;

    roleSelection.hidden = true;
    dashboard.hidden = false;

    buyerView.hidden = role !== "buyer";
    sellerView.hidden = role !== "seller";

    message.textContent = "";

    if (role === "buyer") {
        loadMenu();
        loadOrders(false);
    } else {
        loadOrders(true);
    }
}

function backToRoleSelection() {
    currentRole = null;

    roleSelection.hidden = false;
    dashboard.hidden = true;

    message.textContent = "";
}

document.getElementById("buyer-role").addEventListener("click", () => {
    openDashboard("buyer");
});

document.getElementById("seller-role").addEventListener("click", () => {
    openDashboard("seller");
});

document.getElementById("back-to-role").addEventListener("click", backToRoleSelection);

// ===== MENU PEMBELI =====

async function loadMenu() {
    try {
        const data = await apiRequest("/menu");

        menuList.innerHTML = "";

        if (!data.menu || data.menu.length === 0) {
            menuList.textContent = "Belum ada menu tersedia.";
            return;
        }

        data.menu.forEach(item => {
            const card = document.createElement("article");
            card.className = "menu-card";

            card.innerHTML = `
                <h3>${escapeHTML(item.name)}</h3>
                <p>${escapeHTML(item.category)}</p>
                <strong>${formatRupiah(item.price)}</strong>
            `;

            menuList.appendChild(card);
        });

        renderOrderForm(data.menu);

    } catch (error) {
        menuList.textContent = "Gagal memuat menu.";
        showMessage(error.message, true);
    }
}

// ===== FORM PEMESANAN =====

function renderOrderForm(menu) {
    const savedName = localStorage.getItem(BUYER_NAME_KEY) || "";

    orderFormContainer.innerHTML = `
        <form id="create-order-form">
            <label for="customer-name">Nama Pemesan</label>
            <input
                type="text"
                id="customer-name"
                maxlength="100"
                required
                placeholder="Masukkan nama"
                value="${escapeHTML(savedName)}"
            >

            <label for="menu-id">Pilih Menu</label>
            <select id="menu-id" required>
                <option value="">-- Pilih Menu --</option>
                ${menu.map(item => `
                    <option value="${item.id}">
                        ${escapeHTML(item.name)} - ${formatRupiah(item.price)}
                    </option>
                `).join("")}
            </select>

            <label for="quantity">Jumlah</label>
            <input
                type="number"
                id="quantity"
                min="1"
                max="100"
                value="1"
                required
            >

            <label for="notes">Catatan</label>
            <textarea
                id="notes"
                maxlength="200"
                placeholder="Catatan tambahan (opsional)"
            ></textarea>

            <button type="submit">Buat Pesanan 💜</button>
        </form>
    `;

    document.getElementById("create-order-form")
        .addEventListener("submit", createOrder);
}

// Mengirim pesanan
async function createOrder(event) {
    event.preventDefault();

    const payload = {
        customer_name: document.getElementById("customer-name").value.trim(),
        menu_id: Number(document.getElementById("menu-id").value),
        quantity: Number(document.getElementById("quantity").value),
        notes: document.getElementById("notes").value.trim()
    };

    try {
        await apiRequest("/orders", {
            method: "POST",
            body: JSON.stringify(payload)
        });

        // Simpan nama pembeli di browser
        localStorage.setItem(BUYER_NAME_KEY, payload.customer_name);

        showMessage("Yay! Pesanan berhasil dibuat 💜");

        event.target.reset();

        document.getElementById("customer-name").value =
            payload.customer_name;

        await loadOrders(false);

    } catch (error) {
        showMessage(error.message, true);
    }
}

// ===== DAFTAR PESANAN =====

async function loadOrders(isSeller = false) {
    const targetList = isSeller ? sellerOrdersList : ordersList;

    try {
        const data = await apiRequest("/orders?limit=200");

        targetList.innerHTML = "";

        let displayedOrders = data.orders || [];

        // Pembeli hanya melihat pesanan dengan nama tersimpan
        if (!isSeller) {
            const buyerName = (
                localStorage.getItem(BUYER_NAME_KEY) || ""
            ).trim().toLowerCase();

            if (!buyerName) {
                targetList.textContent =
                    "Buat pesanan terlebih dahulu untuk melihat pesananmu 💜";
                return;
            }

            displayedOrders = displayedOrders.filter(order =>
                String(order.customer_name).trim().toLowerCase() === buyerName
            );
        }

        if (displayedOrders.length === 0) {
            targetList.textContent = isSeller
                ? "Belum ada pesanan masuk."
                : "Belum ada pesanan dengan nama tersebut.";
            return;
        }

        displayedOrders.forEach(order => {
            const card = document.createElement("article");
            card.className = "order-card";

            const nextStatus = {
                "Diterima": "Dimasak",
                "Dimasak": "Siap Diambil"
            }[order.status];

            card.innerHTML = `
                <h3>Pesanan #${order.id}</h3>
                <p>Nama: ${escapeHTML(order.customer_name)}</p>
                <p>Menu: ${escapeHTML(order.menu_name)}</p>
                <p>Jumlah: ${order.quantity}</p>
                <p>Total: <strong>${formatRupiah(order.total_price)}</strong></p>
                <p>Catatan: ${escapeHTML(order.notes || "-")}</p>
                <p>Status: <strong>${escapeHTML(order.status)}</strong></p>

                ${isSeller ? `
                    <div class="order-actions">
                        ${nextStatus ? `
                            <button
                                class="status-button"
                                data-id="${order.id}"
                                data-status="${nextStatus}"
                            >
                                ${nextStatus}
                            </button>
                        ` : ""}

                        <button
                            class="delete-button"
                            data-id="${order.id}"
                        >
                            Hapus
                        </button>
                    </div>
                ` : ""}
            `;

            targetList.appendChild(card);
        });

    } catch (error) {
        targetList.textContent = "Gagal memuat pesanan.";
        showMessage(error.message, true);
    }
}

// ===== KELOLA PESANAN PENJUAL =====

// Mengubah status
async function updateOrderStatus(id, status) {
    try {
        await apiRequest(`/orders/${id}/status`, {
            method: "PUT",
            body: JSON.stringify({ status })
        });

        showMessage("Status pesanan berhasil diperbarui!");
        await loadOrders(true);

    } catch (error) {
        showMessage(error.message, true);
    }
}

// Menghapus pesanan
async function deleteOrder(id) {
    if (!confirm(`Yakin ingin menghapus pesanan #${id}?`)) {
        return;
    }

    try {
        await apiRequest(`/orders/${id}`, {
            method: "DELETE"
        });

        showMessage("Pesanan berhasil dihapus!");
        await loadOrders(true);

    } catch (error) {
        showMessage(error.message, true);
    }
}

// Event tombol khusus dashboard penjual
sellerOrdersList.addEventListener("click", event => {
    const statusButton = event.target.closest(".status-button");
    const deleteButton = event.target.closest(".delete-button");

    if (statusButton) {
        updateOrderStatus(
            statusButton.dataset.id,
            statusButton.dataset.status
        );
    }

    if (deleteButton) {
        deleteOrder(deleteButton.dataset.id);
    }
});
