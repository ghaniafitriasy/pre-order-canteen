# KantinKita – Pre-Order Menu Kantin Kampus

## 1. Deskripsi Project

KantinKita merupakan aplikasi web pemesanan makanan dan minuman kantin kampus secara online. Pengguna dapat melihat menu, melakukan pemesanan sebelum jam istirahat, serta memantau perkembangan status pesanan.

Aplikasi dikembangkan menggunakan arsitektur berbasis container dengan Docker Compose, Nginx sebagai reverse proxy dan load balancer, backend REST API berbasis Python, serta SQLite untuk penyimpanan data persisten.

## 2. Identitas Kelompok D

| Nama | NIM | Pembagian Tugas | Username Github |
|---|---|---|---|
| Habib Abdurrahman | 101012580024 | Docker, Nginx, Backend REST API |HabibAbdr17|
| Renizar Wendari | 101012500073 | Frontend | renizar |
| Ghania Fitriasy Syifa | 101012580015 | Load Balancing, dan k6 | ghaniafitriasy |
| Bagus Bintang Fauzi | 101012580026 | Jenkins CI/CD | habibabdr |
Catatan: Laptop mahasiswa Bintang sedang di servis, jadi pengerjaan dilakukan pada laptop mahasiswa Habib

## 3. Arsitektur Sistem

Aplikasi menggunakan beberapa layanan yang berjalan secara terpisah dalam Docker Compose.

```mermaid
flowchart TD
    U[User / Browser]
    N[Nginx :8080]
    F[Frontend HTML CSS JS]
    B1[Backend Replica 1]
    B2[Backend Replica 2]
    B3[Backend Replica 3]
    V[(Named Volume<br/>SQLite Database)]

    U --> N
    N --> F
    N --> B1
    N --> B2
    N --> B3
    B1 --> V
    B2 --> V
    B3 --> V
```

**Komponen sistem:**
- **Frontend:** HTML, CSS, dan JavaScript.
- **Nginx:** Reverse proxy dan load balancer dengan algoritma Round Robin.
- **Backend:** REST API menggunakan Python dan Flask.
- **Database:** SQLite yang disimpan dalam Docker Named Volume.
- **Docker Compose:** Mengelola container dan custom bridge network.
- **Grafana k6:** Melakukan pengujian performa dan beban aplikasi.
- **Jenkins:** Mengotomatisasi proses CI/CD.

## 4. Fitur Aplikasi

- Menampilkan daftar menu makanan dan minuman.
- Membuat pesanan berdasarkan menu yang tersedia.
- Melihat daftar dan detail pesanan.
- Memperbarui status pesanan.
- Menghapus pesanan.
- Memantau distribusi request melalui Nginx Load Balancer.

Alur status pesanan:

`Diterima → Dimasak → Siap Diambil`

## 5. Daftar Endpoint API

| Method | Endpoint | Fungsi |
|---|---|---|
| GET | `/menu` | Menampilkan daftar menu |
| GET | `/orders` | Menampilkan daftar pesanan |
| POST | `/orders` | Membuat pesanan baru |
| PUT | `/orders/{id}/status` | Memperbarui status pesanan |
| DELETE | `/orders/{id}` | Menghapus pesanan |
| GET | `/health` | Memeriksa kesehatan backend |

Request dari browser menuju API menggunakan prefix `/api` melalui Nginx. Nginx meneruskan request tersebut ke endpoint backend yang sesuai.

## 6. Teknologi yang Digunakan

- Python dan Flask
- HTML, CSS, JavaScript
- SQLite
- Docker dan Docker Compose
- Nginx
- Grafana k6
- Jenkins
- Git dan GitHub

## 7. Instalasi dan Menjalankan Aplikasi

### Prasyarat
- Docker Desktop
- Git

### Clone Repository

```bash
git clone https://github.com/ghaniafitriasy/pre-order-canteen.git
cd pre-order-canteen
```

### Menjalankan Aplikasi

```bash
docker compose up -d --build
```

Akses aplikasi melalui:

`http://localhost:8080`

### Memeriksa Container

```bash
docker compose ps
```

### Menghentikan Aplikasi

```bash
docker compose down
```

## 8. Horizontal Scaling dan Load Balancing

Aplikasi mendukung horizontal scaling untuk menambah jumlah replika backend sesuai kebutuhan.

Menjalankan satu replika:

```bash
docker compose up -d --scale backend=1
```

Menjalankan tiga replika:

```bash
docker compose up -d --scale backend=3
```

Nginx mendistribusikan request ke replika backend menggunakan algoritma Round Robin.

Distribusi request dapat diperiksa melalui response header:

`X-Handled-By`

Header tersebut menunjukkan ID container backend yang menangani request.

## 9. Pengujian Performa dengan Grafana k6

Pengujian dilakukan menggunakan skrip `tests/stress_test.js` untuk membandingkan performa aplikasi pada jumlah replika backend yang berbeda.

Skenario pengujian:
- 1 replika backend.
- 3 replika backend.
- Virtual Users (VU) meningkat secara bertahap melalui ramp-up.

Metrik yang diamati:
- **Throughput (RPS):** Jumlah request yang diproses per detik (request per second/RPS).
- **p(95) Latency:** Waktu respons yang mencakup 95% request.
- **Error Rate:** Persentase request yang mengalami kegagalan.

### Hasil Benchmark

| Metrik | 1 Replika | 3 Replika |
|---|---:|---:|
| Throughput (RPS) | 42,07 | 42,10 |
| p(95) Latency (ms) | 11,75 | 8,44 |
| Error Rate (%) | 0% | 0% |
| Checks Succeeded (%) | 100 | 100 |

Target pengujian berdasarkan panduan:
- p(95) latency di bawah 300 ms.
- Error rate di bawah 1%.

Analisis: Berdasarkan hasil pengujian, konfigurasi tiga replika menghasilkan throughput yang relatif sama dengan satu replika, yaitu 42.10 RPS dibandingkan 42.07 RPS. Namun, p(95) latency mengalami penurunan dari 11.75 ms menjadi 8.44 ms. Kedua konfigurasi memiliki error rate 0% dan berhasil memenuhi seluruh threshold pengujian.

## 10. Persistensi Data

Data aplikasi disimpan menggunakan Docker Named Volume `canteen-orders-data` yang di-mount ke direktori `/var/lib/backend_data` pada container backend.

Pengujian persistensi dilakukan dengan:
1. Membuat pesanan baru dan mencatat data pesanan.
2. Menghapus paksa salah satu container backend menggunakan `docker rm -f`.
3. Memeriksa kembali data pesanan melalui aplikasi.
4. Membuat ulang replika backend menggunakan `docker compose up -d --scale backend=3`.
5. Memeriksa kembali data pesanan setelah container baru berjalan.

Hasil pengujian menunjukkan bahwa data pesanan tetap tersedia setelah container backend dihapus dan dibuat ulang. Hal ini membuktikan bahwa penyimpanan data menggunakan Docker Named Volume berhasil menjaga persistensi data.

## 11. CI/CD dengan Jenkins

Jenkins digunakan untuk mengotomatisasi proses integrasi dan deployment aplikasi melalui empat tahapan utama:

1. **Checkout SCM:** Mengambil kode terbaru dari GitHub.
2. **Syntax & Integrity Test:** Memvalidasi sintaks kode dan konfigurasi.
3. **Build & Scale Deploy:** Membangun image dan menjalankan layanan dengan minimal dua replika backend.
4. **Health Check Verification:** Memeriksa ketersediaan aplikasi melalui endpoint Nginx.

## 12. Struktur Repository

```text
pre-order-canteen/
├── backend/
│   ├── app.py
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── app.js
│   ├── index.html
│   └── style.css
├── nginx/
│   ├── Dockerfile
│   └── nginx.conf
├── tests/
│   ├── stress_test.js
│   ├── R1.json
│   └── R3.json
├── docker-compose.yml
├── Jenkinsfile
├── .gitignore
└── README.md
```
