"""Backend REST API - Topik 6: Pre-Order Menu Kantin Kampus.

Standar penamaan (jangan diubah, dipakai peran lain):
  - Database  : /var/lib/backend_data/canteen.db  (bisa di-override via env DB_PATH untuk tes lokal)
  - Port      : 5000 (internal container, di-expose oleh docker-compose)
  - Header LB : X-Handled-By  (isi = socket.gethostname() = ID container)
  - Status    : "Diterima", "Dimasak", "Siap Diambil"
"""
import os
import socket
import sqlite3
import sys
import time
from datetime import datetime, timezone

from flask import Flask, g, jsonify, request
from flask_cors import CORS
from werkzeug.exceptions import HTTPException

# --------------------------------------------------------------------------
# Konfigurasi
# --------------------------------------------------------------------------
DB_PATH = os.environ.get("DB_PATH", "/var/lib/backend_data/canteen.db")
PORT = int(os.environ.get("PORT", "5000"))
CONTAINER_ID = socket.gethostname()

STATUS_DITERIMA = "Diterima"
STATUS_DIMASAK = "Dimasak"
STATUS_SIAP = "Siap Diambil"
STATUS_FLOW = [STATUS_DITERIMA, STATUS_DIMASAK, STATUS_SIAP]
# Nilai yang boleh dikirim lewat PUT /api/orders/<id>/status
UPDATABLE_STATUSES = (STATUS_DIMASAK, STATUS_SIAP)

SEED_MENU = [
    ("Nasi Goreng Kampus", 15000, "Makanan"),
    ("Ayam Geprek", 18000, "Makanan"),
    ("Mie Ayam Bakso", 14000, "Makanan"),
    ("Soto Ayam", 13000, "Makanan"),
    ("Es Teh Manis", 5000, "Minuman"),
    ("Jus Jeruk", 8000, "Minuman"),
]

MAX_NAME_LEN = 100
MAX_NOTES_LEN = 200
MAX_QUANTITY = 100
DEFAULT_ORDER_LIMIT = 200
MAX_ORDER_LIMIT = 1000

app = Flask(__name__)
CORS(app)
app.json.ensure_ascii = False
app.json.sort_keys = False
app.url_map.strict_slashes = False


# --------------------------------------------------------------------------
# Database
# --------------------------------------------------------------------------
def connect():
    """Koneksi baru per request (aman untuk multi-worker & multi-replika)."""
    conn = sqlite3.connect(DB_PATH, timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA busy_timeout=10000")
    conn.execute("PRAGMA synchronous=NORMAL")  # aman di mode WAL, lebih cepat
    return conn


def get_db():
    if "db" not in g:
        g.db = connect()
    return g.db


@app.teardown_appcontext
def close_db(_exc):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db(retries=15):
    """Buat tabel + seed menu. Aman dipanggil bersamaan oleh banyak replika.

    BEGIN IMMEDIATE membuat pembuatan tabel & pengecekan 'menu kosong'
    berjalan serial, jadi seed tidak akan terduplikasi walau 3 replika
    start di detik yang sama.
    """
    os.makedirs(os.path.dirname(DB_PATH) or ".", exist_ok=True)
    last_error = None
    for attempt in range(1, retries + 1):
        conn = None
        try:
            conn = sqlite3.connect(DB_PATH, timeout=10.0, isolation_level=None)
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA foreign_keys=ON")
            conn.execute("BEGIN IMMEDIATE")
            conn.execute(
                """CREATE TABLE IF NOT EXISTS menu (
                       id INTEGER PRIMARY KEY AUTOINCREMENT,
                       name TEXT NOT NULL,
                       price INTEGER NOT NULL,
                       category TEXT DEFAULT 'Makanan'
                   )"""
            )
            conn.execute(
                """CREATE TABLE IF NOT EXISTS orders (
                       id INTEGER PRIMARY KEY AUTOINCREMENT,
                       customer_name TEXT NOT NULL,
                       menu_id INTEGER NOT NULL,
                       quantity INTEGER NOT NULL,
                       notes TEXT DEFAULT '',
                       status TEXT DEFAULT 'Diterima',
                       created_at TEXT NOT NULL,
                       FOREIGN KEY (menu_id) REFERENCES menu(id)
                   )"""
            )
            if conn.execute("SELECT COUNT(*) FROM menu").fetchone()[0] == 0:
                conn.executemany(
                    "INSERT INTO menu (name, price, category) VALUES (?, ?, ?)",
                    SEED_MENU,
                )
            conn.execute("COMMIT")
            conn.close()
            return
        except sqlite3.Error as exc:
            last_error = exc
            if conn is not None:
                try:
                    if conn.in_transaction:
                        conn.execute("ROLLBACK")
                    conn.close()
                except sqlite3.Error:
                    pass
            print(f"[init_db] percobaan {attempt}/{retries} gagal: {exc}", file=sys.stderr)
            time.sleep(1)
    raise RuntimeError(f"Gagal inisialisasi database di {DB_PATH}: {last_error}")


# --------------------------------------------------------------------------
# Helper respons & validasi
# --------------------------------------------------------------------------
def reply(payload, status=200):
    payload["container_id"] = CONTAINER_ID
    return jsonify(payload), status


def error(message, status):
    return reply({"error": message}, status)


@app.after_request
def add_headers(response):
    # Dibaca frontend & k6 untuk membuktikan Round Robin.
    response.headers["X-Handled-By"] = CONTAINER_ID
    # Biar GET tidak di-cache browser (indikator kontainer harus selalu segar).
    response.headers["Cache-Control"] = "no-store"
    return response


def parse_int(value):
    """Terima int atau string angka ('3'). Tolak bool, float, teks lain."""
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, str):
        text = value.strip()
        if text.lstrip("-").isdigit():
            return int(text)
    return None


ORDER_SELECT = """
    SELECT o.id, o.customer_name, o.menu_id,
           m.name AS menu_name, m.category, m.price,
           o.quantity, (m.price * o.quantity) AS total_price,
           o.notes, o.status, o.created_at
    FROM orders o
    JOIN menu m ON m.id = o.menu_id
"""


def fetch_order(db, order_id):
    row = db.execute(ORDER_SELECT + " WHERE o.id = ?", (order_id,)).fetchone()
    return dict(row) if row else None


# --------------------------------------------------------------------------
# Endpoint
# --------------------------------------------------------------------------
@app.get("/health")
@app.get("/health")  # alias: HEALTHCHECK Dockerfile boleh pakai /health atau /api/health
def health():
    try:
        get_db().execute("SELECT 1").fetchone()
    except sqlite3.Error:
        return reply({"status": "unhealthy"}, 503)
    return reply({"status": "healthy"})


@app.get("/menu")
def list_menu():
    rows = get_db().execute(
        "SELECT id, name, price, category FROM menu ORDER BY id"
    ).fetchall()
    return reply({"menu": [dict(r) for r in rows]})


@app.get("/orders")
def list_orders():
    db = get_db()
    limit = parse_int(request.args.get("limit"))
    if limit is None or limit < 1:
        limit = DEFAULT_ORDER_LIMIT
    limit = min(limit, MAX_ORDER_LIMIT)

    total = db.execute("SELECT COUNT(*) FROM orders").fetchone()[0]
    rows = db.execute(ORDER_SELECT + " ORDER BY o.id DESC LIMIT ?", (limit,)).fetchall()
    return reply({"orders": [dict(r) for r in rows], "total": total})


@app.post("/orders")
def create_order():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error("Body harus berupa JSON object", 400)

    customer_name = data.get("customer_name")
    if not isinstance(customer_name, str) or not customer_name.strip():
        return error("customer_name wajib diisi", 400)
    customer_name = customer_name.strip()
    if len(customer_name) > MAX_NAME_LEN:
        return error(f"customer_name maksimal {MAX_NAME_LEN} karakter", 400)

    menu_id = parse_int(data.get("menu_id"))
    if menu_id is None:
        return error("menu_id wajib diisi berupa angka", 400)

    quantity = parse_int(data.get("quantity"))
    if quantity is None or quantity < 1:
        return error("quantity wajib berupa angka minimal 1", 400)
    if quantity > MAX_QUANTITY:
        return error(f"quantity maksimal {MAX_QUANTITY}", 400)

    notes = data.get("notes", "")
    if notes is None:
        notes = ""
    if not isinstance(notes, str):
        return error("notes harus berupa teks", 400)
    notes = notes.strip()
    if len(notes) > MAX_NOTES_LEN:
        return error(f"notes maksimal {MAX_NOTES_LEN} karakter", 400)

    db = get_db()
    if db.execute("SELECT 1 FROM menu WHERE id = ?", (menu_id,)).fetchone() is None:
        return error(f"Menu dengan id {menu_id} tidak ditemukan", 404)

    created_at = datetime.now(timezone.utc).isoformat()
    cur = db.execute(
        "INSERT INTO orders (customer_name, menu_id, quantity, notes, status, created_at) "
        "VALUES (?, ?, ?, ?, ?, ?)",
        (customer_name, menu_id, quantity, notes, STATUS_DITERIMA, created_at),
    )
    db.commit()
    return reply(
        {"message": "Pesanan berhasil dibuat", "order": fetch_order(db, cur.lastrowid)},
        201,
    )



@app.put("/orders/<int:order_id>/status")
def update_order_status(order_id):
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error("Body harus berupa JSON object", 400)

    new_status = data.get("status")
    if not isinstance(new_status, str) or new_status not in UPDATABLE_STATUSES:
        return error(
            "status tidak valid, gunakan salah satu: " + ", ".join(UPDATABLE_STATUSES), 400
        )

    db = get_db()
    order = fetch_order(db, order_id)
    if order is None:
        return error(f"Pesanan dengan id {order_id} tidak ditemukan", 404)

    current = order["status"]
    if STATUS_FLOW.index(new_status) < STATUS_FLOW.index(current):
        return error(f"Status tidak boleh mundur dari '{current}' ke '{new_status}'", 400)

    if new_status != current:  # kirim status sama = idempotent (klik ganda aman)
        db.execute("UPDATE orders SET status = ? WHERE id = ?", (new_status, order_id))
        db.commit()
        order = fetch_order(db, order_id)

    return reply({"message": "Status pesanan diperbarui", "order": order})


@app.delete("/orders/<int:order_id>")
def delete_order(order_id):
    db = get_db()
    cur = db.execute("DELETE FROM orders WHERE id = ?", (order_id,))
    db.commit()
    if cur.rowcount == 0:
        return error(f"Pesanan dengan id {order_id} tidak ditemukan", 404)
    return reply({"message": "Pesanan dihapus", "id": order_id})


# --------------------------------------------------------------------------
# Error handler (selalu JSON + header X-Handled-By)
# --------------------------------------------------------------------------
@app.errorhandler(HTTPException)
def handle_http_error(exc):
    messages = {404: "Endpoint tidak ditemukan", 405: "Method tidak diizinkan"}
    return error(messages.get(exc.code, exc.description), exc.code)


@app.errorhandler(sqlite3.Error)
def handle_db_error(exc):
    print(f"[db-error] {exc}", file=sys.stderr)
    return error("Database sedang sibuk, coba lagi", 503)


@app.errorhandler(Exception)
def handle_unexpected(exc):
    print(f"[error] {exc!r}", file=sys.stderr)
    return error("Terjadi kesalahan pada server", 500)


# Dijalankan saat modul di-import (gunicorn) maupun `python app.py`.
init_db()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=PORT)