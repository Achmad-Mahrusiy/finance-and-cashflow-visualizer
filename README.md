# Arus Kas: Personal Finance & Cashflow Visualizer

Catat pengeluaran dari foto struk (OCR dengan Gemini Vision) atau file CSV mutasi rekening, lalu lihat arus kas bulanan, porsi tiap kategori, dan saran penghematan. Data disimpan di LocalStorage browser, jadi tidak perlu database.

Skema data dan alur lengkap ada di [ARCHITECTURE.md](ARCHITECTURE.md).

## Menjalankan

```bash
npm install
cp .env.example .env.local   # Windows PowerShell: Copy-Item .env.example .env.local
npm run dev
```

Buka http://localhost:3000, lalu klik **Muat Data Contoh** untuk melihat dashboard terisi.

## Environment variable

| Variabel | Keterangan |
|---|---|
| `GEMINI_API_KEY` | API key dari https://aistudio.google.com/apikey |
| `GEMINI_MODEL` | Default `gemini-3.8-flash`. Ganti jika model tidak tersedia |
| `MOCK_OCR` | `true` = kedua endpoint AI mengembalikan respons demo tanpa memanggil API |

Restart `npm run dev` setelah mengubah `.env.local`.

## Script

| Perintah | Fungsi |
|---|---|
| `npm run dev` | Server development |
| `npm run build` | Build produksi (termasuk cek TypeScript) |
| `npm run lint` | ESLint |
| `npm run check` | Self-check parser CSV dan kategori otomatis |

## Fitur

- **OCR struk**: `POST /api/parse-receipt` (FormData field `file`, atau JSON `{ image: dataURL }`). Hasil dicek dulu di form sebelum disimpan.
- **Impor CSV mutasi**: format BCA, Mandiri, Jago, dan CSV lain dengan kolom tanggal, keterangan, dan debit/kredit atau jumlah. Diproses di browser.
- **Dashboard**: ringkasan bulanan, grafik pemasukan vs pengeluaran (bulanan/harian), donat kategori, riwayat dengan filter.
- **Saran penghematan**: `POST /api/financial-insights`. Persentase dihitung di kode, AI hanya menulis saran dari angka itu.
- Mode terang dan gelap.
