
const API_URL = "http://127.0.0.1:5001";

// Elemen halaman
const menuList = document.getElementById("menu-list");
const orderFormContainer = document.getElementById("order-form");
const ordersList = document.getElementById("orders-list");

// Membuat area notifikasi
const message = document.createElement("p");
message.id = "app-message";
message.setAttribute("role", "status");
document.querySelector("main").prepend(message);

function showMessage(text, isError = false) {
    message.textContent = text;
    message.style.color = isError ? "#dc2626" : "#15803d";
    message.style.marginBottom = "15px";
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

// Fungsi komunikasi dengan backend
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

// Menampilkan daftar menu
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

// Membuat form pemesanan
function renderOrderForm(menu) {
    orderFormContainer.innerHTML = `
        <form id="create-order-form">
            <label for="customer-name">Nama Pemesan</label>
            <input
                type="text"
                id="customer-name"
                maxlength="100"
                required
                placeholder="Masukkan nama"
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

            <button type="submit">Buat Pesanan</button>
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

        showMessage("Pesanan berhasil dibuat!");
        event.target.reset();

        await loadOrders();

    } catch (error) {
        showMessage(error.message, true);
    }
}

// Menampilkan daftar pesanan
async function loadOrders() {
    try {
        const data = await apiRequest("/orders?limit=200");

        ordersList.innerHTML = "";

        if (!data.orders || data.orders.length === 0) {
            ordersList.textContent = "Belum ada pesanan.";
            return;
        }

        data.orders.forEach(order => {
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
            `;

            ordersList.appendChild(card);
        });

    } catch (error) {
        ordersList.textContent = "Gagal memuat pesanan.";
        showMessage(error.message, true);
    }
}

// Mengubah status pesanan
async function updateOrderStatus(id, status) {
    try {
        await apiRequest(`/orders/${id}/status`, {
            method: "PUT",
            body: JSON.stringify({ status })
        });

        showMessage("Status pesanan berhasil diperbarui!");
        await loadOrders();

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
        await loadOrders();

    } catch (error) {
        showMessage(error.message, true);
    }
}

// Event tombol pesanan
ordersList.addEventListener("click", event => {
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

// Inisialisasi halaman
async function initApp() {
    await loadMenu();
    await loadOrders();
}

document.addEventListener("DOMContentLoaded", initApp);
