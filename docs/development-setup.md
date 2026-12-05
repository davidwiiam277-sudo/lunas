# LUNAS Development Setup

Dokumen ini menjelaskan cara menyiapkan dan menjalankan LUNAS di lingkungan development lokal.

## 1. Prerequisites

Pastikan perangkat sudah memiliki:
- Node.js 24 atau versi kompatibel dengan Next.js 16.
- npm.
- Git.

## 2. Install Dependencies

Jalankan:

```bash
npm install
```

## 3. Environment Configuration

Salin template environment:

```powershell
Copy-Item .env.example .env.local
```

Variabel yang tersedia:

| Variable | Required | Default | Description |
|---|---|---|---|
| LOG_LEVEL | No | info | Mengatur level logging server: debug, info, warn, atau error. |

NODE_ENV dikelola otomatis oleh Next.js.
Jangan commit .env.local atau membagikan nilai konfigurasi rahasia.


## 4. Run Development Server

Jalankan development server:

```bash
npm run dev
```

Untuk PowerShell Windows, jika npm terhalang execution policy, gunakan:

```powershell
npm.cmd run dev
```

Buka http://localhost:3000 untuk mengakses aplikasi.

## 5. Available Scripts

| Command | Description |
|---|---|
| npm run dev | Menjalankan development server. |
| npm run build | Membuat production build. |
| npm run start | Menjalankan production server setelah build. |
| npm run lint | Menjalankan ESLint. |

## 6. Health Check

Saat server berjalan, buka:

http://localhost:3000/api/health

Endpoint ini memeriksa apakah API server dapat merespons request.
Status ok hanya menunjukkan endpoint aplikasi merespons dengan baik. Status tersebut tidak berarti database atau layanan eksternal sudah terhubung.

## 7. Current Backend Limitations

Pada tahap pengembangan saat ini:
- Integrasi database belum tersedia.
- Authentication dan authorization backend belum tersedia.
- Integrasi object storage belum tersedia.
- Health endpoint belum melakukan pemeriksaan koneksi database.

Fitur-fitur tersebut akan diimplementasikan pada tahap pengembangan berikutnya.
