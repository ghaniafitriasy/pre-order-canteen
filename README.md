# Pre-Order Menu Kantin Kampus

**UAS Cloud Computing & Containerization | Topik 6: Pre-Order Menu Kantin Kampus**

Aplikasi web fullstack berbasis kontainer: Nginx sebagai Load Balancer + penyaji frontend, Backend REST API (Python Flask) yang bisa di-scale horizontal, penyimpanan SQLite di Docker Named Volume, pengujian performa Grafana k6, dan otomatisasi CI/CD Jenkins. 1234567

---

## 1. Identitas Kelompok

| No | Nama | NIM | Peran |
| :-- | :--- | :-- | :--- |
| 1 | Ghania Fitriasy | 101012580015 | Backend Developer (Logika & Database) |
| 2 | Renizar Wendari| 101012500073 | Frontend Developer (Antarmuka Web) |
| 3 | Habib Abdurrahman| 101012580024| Infra, Nginx Load Balancer & k6 Engineer |
| 4 | Bagus Bintang Fauzi | 101012580026 | DevOps CI/CD & Dokumentasi Engineer |

**Topik studi kasus:** Topik 6, Pre-Order Menu Kantin Kampus
**Alur status:** `Diterima` -> `Dimasak` -> `Siap Diambil`

---

## 2. Diagram Arsitektur

> Diisi oleh Anggota 3 / Anggota 4 (diagram jaringan `app-net`, Nginx, replika backend, dan named volume).






---

## 3. Standar Penamaan

| Komponen | Nama Standar |
| :--- | :--- |
| Docker network | `app-net` (bridge) |
| Named volume | `canteen-orders-data` |
| Path volume di kontainer | `/var/lib/backend_data` |
| File database | `canteen.db` (`/var/lib/backend_data/canteen.db`) |
| Service backend | `backend` (port internal `5000`, hanya `expose`) |
| Service Nginx | `nginx` (port publik `8080:80`) |
| Header pelacak load balancer | `X-Handled-By` |
| Status alur kerja | `Diterima`, `Dimasak`, `Siap Diambil` |

---

## 4. Backend REST API

**Teknologi:** Python 3.11, Flask 3.0.3, gunicorn 22.0.0, SQLite (mode WAL).
**File:** `backend/app.py`, `backend/requirements.txt`

### 4.1 Skema Database (2 entitas berelasi)

**Tabel `menu`**

| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | INTEGER PK AUTOINCREMENT | ID menu |
| `name` | TEXT NOT NULL | Nama menu |
| `price` | INTEGER NOT NULL | Harga satuan |
| `category` | TEXT DEFAULT `'Makanan'` | `Makanan` / `Minuman` |

Terisi otomatis dengan 6 menu awal saat tabel masih kosong.

**Tabel `orders`**

| Kolom | Tipe | Keterangan |
| :--- | :--- | :--- |
| `id` | INTEGER PK AUTOINCREMENT | ID pesanan |
| `customer_name` | TEXT NOT NULL | Nama pemesan |
| `menu_id` | INTEGER NOT NULL | FOREIGN KEY ke `menu.id` |
| `quantity` | INTEGER NOT NULL | Jumlah porsi |
| `notes` | TEXT DEFAULT `''` | Catatan tambahan |
| `status` | TEXT DEFAULT `'Diterima'` | `Diterima` / `Dimasak` / `Siap Diambil` |
| `created_at` | TEXT NOT NULL | Timestamp UTC (ISO 8601) |

### 4.2 Daftar Endpoint

Semua respons berupa JSON, memuat field `container_id`, dan header `X-Handled-By`.

| Method | Path | Fungsi | Kode sukses |
| :--- | :--- | :--- | :--- |
| GET | `/api/health` (alias `/health`) | Cek layanan hidup | 200 |
| GET | `/api/menu` | Daftar menu | 200 |
| GET | `/api/orders?limit=N` | Daftar pesanan (JOIN menu), terbaru dulu. Default 200, maks 1000 | 200 |
| POST | `/api/orders` | Buat pesanan | 201 |
| PUT | `/api/orders/{id}/status` | Ubah status pesanan | 200 |
| DELETE | `/api/orders/{id}` | Hapus / batalkan pesanan | 200 |

**POST /api/orders**

Body:
```json
{"customer_name": "Budi", "menu_id": 1, "quantity": 2, "notes": "Pedas sedang"}
```

| Field | Aturan |
| :--- | :--- |
| `customer_name` | Wajib, teks, maks 100 karakter |
| `menu_id` | Wajib, angka, harus ada di tabel `menu` |
| `quantity` | Wajib, angka 1 sampai 100 |
| `notes` | Opsional, teks, maks 200 karakter |

Respons 201:
```json
{"message": "Pesanan berhasil dibuat",
 "order": {"id": 1, "customer_name": "Budi", "menu_id": 1, "menu_name": "Nasi Goreng Kampus",
           "category": "Makanan", "price": 15000, "quantity": 2, "total_price": 30000,
           "notes": "Pedas sedang", "status": "Diterima", "created_at": "2026-12-15T07:00:00+00:00"},
 "container_id": "abc123"}
```

**PUT /api/orders/{id}/status**

Body: `{"status": "Dimasak"}` atau `{"status": "Siap Diambil"}`.
Status tidak boleh mundur (ditolak 400). Mengirim status yang sama dua kali aman (tetap 200).

**Kode error**

| Kode | Penyebab |
| :--- | :--- |
| 400 | Body bukan JSON, field kosong atau tidak valid, status tidak valid atau mundur |
| 404 | `menu_id` tidak ada (POST), ID pesanan tidak ada (PUT / DELETE), atau path tidak dikenal |
| 405 | Method HTTP tidak diizinkan |
| 503 | Database sedang sibuk |

Format error: `{"error": "pesan kesalahan", "container_id": "abc123"}`

### 4.3 Catatan Teknis Backend

- **Aman untuk multi-replika:** koneksi SQLite dibuat per request, mode WAL aktif, `timeout=10.0`, dan inisialisasi tabel memakai `BEGIN IMMEDIATE` agar seed menu tidak duplikat saat beberapa replika start bersamaan.
- **Pelacak load balancer:** setiap respons membawa header `X-Handled-By` (hasil `socket.gethostname()`, yaitu ID kontainer) dan field `container_id` di body JSON.
- **Data persisten:** database berada di named volume, jadi data tetap ada walau kontainer backend dihapus (`docker rm -f`). Jangan menjalankan `docker compose down -v`.
- **Wajib named volume**, bukan bind mount folder Windows, karena mode WAL tidak bekerja di sana.

### 4.4 Menjalankan Backend Secara Lokal (tanpa Docker)

Contoh untuk Windows PowerShell (gunicorn tidak berjalan di Windows, lokal memakai `python app.py`):

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
$env:DB_PATH="$PWD\canteen_dev.db"
python app.py
```

API aktif di `http://127.0.0.1:5000`. Tes cepat: `curl.exe -i http://127.0.0.1:5000/api/health`

| Environment variable | Default | Keterangan |
| :--- | :--- | :--- |
| `DB_PATH` | `/var/lib/backend_data/canteen.db` | Lokasi file database (ubah hanya untuk tes lokal) |
| `PORT` | `5000` | Port saat dijalankan dengan `python app.py` |

---

## 5. Frontend (UI)

> Diisi oleh Anggota 2 (fitur halaman, cara akses, tangkapan layar).






---

## 6. Nginx Load Balancer, Docker Compose & Network

> Diisi oleh Anggota 3 (konfigurasi `nginx.conf`, `docker-compose.yml`, isolasi jaringan `app-net`, named volume).






---

## 7. Panduan Instalasi & Menjalankan (Docker)

> Diisi oleh Anggota 3 / Anggota 4 (prasyarat, perintah `docker compose up -d --build --scale backend=N`, alamat akses).






---

## 8. Hasil Benchmark Grafana k6 (1 Replika vs N Replika)

> Diisi oleh Anggota 3.

| Skenario | Throughput (RPS) | Average Latency | p(95) Latency | Error Rate |
| :--- | :--- | :--- | :--- | :--- |
| 1 replika | | | | |
| 2 replika | | | | |
| 3 replika | | | | |

**Analisis perbandingan:**






---

## 9. Pembuktian Load Balancing (X-Handled-By)

> Diisi oleh Anggota 3 (bukti header `X-Handled-By` berganti antar replika).






---

## 10. Uji Data Immunity (Persistensi Named Volume)

> Diisi oleh Anggota 3 (langkah `docker rm -f`, bukti data tetap utuh).






---

## 11. CI/CD Jenkins & GitHub Webhook

> Diisi oleh Anggota 4 (konfigurasi Jenkins, PAT, webhook, 4 stage pada `Jenkinsfile`).






---

## 12. Video Demo

> Diisi oleh Anggota 4 (tautan video demo 6 sampai 8 menit).

Tautan: