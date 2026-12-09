# Arsitektur: Personal Finance & Cashflow Visualizer (OCR Struk)

Aplikasi Next.js (App Router) untuk mencatat transaksi dari tiga sumber: foto struk (OCR via Gemini Vision), file CSV mutasi rekening, dan data contoh. Semua data disimpan di LocalStorage browser, jadi aplikasi bisa langsung jalan tanpa database. Lapisan penyimpanan dibungkus satu modul (`src/lib/storage.ts`) supaya nanti bisa diganti ke database tanpa mengubah komponen.

## 1. Skema JSON transaksi (standar tunggal)

Setiap transaksi, dari sumber apa pun, disimpan dalam bentuk ini. Definisi TypeScript-nya ada di `src/types/finance.ts`.

```json
{
  "id": "7f3c1a2e-5b8d-4c11-9a0e-2d4f6b8c1e90",
  "tipe": "pengeluaran",
  "nama_merchant": "Indomaret Kalibata",
  "tanggal": "2026-12-05",
  "total_harga": 87500,
  "mata_uang": "IDR",
  "kategori": "Belanja Harian",
  "items": [
    { "nama": "Susu UHT 1L", "qty": 2, "harga": 19500 },
    { "nama": "Roti Tawar", "qty": 1, "harga": 16000 },
    { "nama": "Telur 10 butir", "qty": 1, "harga": 32500 }
  ],
  "sumber": "ocr",
  "catatan": null,
  "dibuat_pada": "2026-12-05T10:42:13.000Z"
}
```

| Field | Tipe | Aturan |
|---|---|---|
| `id` | string | UUID, dibuat di klien saat disimpan |
| `tipe` | `"pemasukan"` \| `"pengeluaran"` | Struk selalu `pengeluaran`. CSV: kredit = `pemasukan`, debit = `pengeluaran` |
| `nama_merchant` | string | Nama toko, atau keterangan mutasi untuk CSV |
| `tanggal` | string | Format `YYYY-MM-DD` |
| `total_harga` | number | Bilangan bulat positif dalam satuan terkecil mata uang (rupiah, tanpa desimal). Arah uang ditentukan oleh `tipe`, bukan tanda minus |
| `mata_uang` | string | Kode ISO 4217, default `IDR` |
| `kategori` | enum | Salah satu dari: `Makanan & Minuman`, `Transportasi`, `Belanja Harian`, `Tagihan & Utilitas`, `Hiburan`, `Lainnya`, `Pemasukan` |
| `items` | array | Daftar item struk. Kosong untuk transaksi dari CSV |
| `items[].nama` | string | Nama barang |
| `items[].qty` | number | Jumlah, minimal 1 |
| `items[].harga` | number | Harga satuan (bilangan bulat) |
| `sumber` | `"ocr"` \| `"csv"` \| `"manual"` \| `"contoh"` | Asal data. `contoh` ditandai di UI dan bisa dihapus sekaligus |
| `catatan` | string \| null | Opsional |
| `dibuat_pada` | string | ISO 8601 timestamp |

Kategori `Pemasukan` khusus untuk `tipe: "pemasukan"`. Enam kategori lainnya untuk pengeluaran.

### Respons OCR (`POST /api/parse-receipt`)

Endpoint mengembalikan hasil ekstraksi yang belum punya `id`, `tipe`, `sumber`, dan `dibuat_pada`. Field itu ditambahkan klien setelah pengguna mengonfirmasi angka di form.

```json
{
  "data": {
    "nama_merchant": "Kopi Kenangan Tebet",
    "tanggal": "2026-12-06",
    "total_harga": 46000,
    "mata_uang": "IDR",
    "kategori": "Makanan & Minuman",
    "items": [{ "nama": "Kopi Kenangan Mantan", "qty": 2, "harga": 23000 }]
  },
  "mode": "ai"
}
```

Error selalu berbentuk `{ "error": "pesan untuk pengguna", "code": "KODE" }`:

| Kode | HTTP | Arti |
|---|---|---|
| `INVALID_REQUEST` | 400 | Body request tidak bisa dibaca atau bentuknya salah |
| `INVALID_FILE` | 400 | Bukan JPG/PNG/WEBP atau lebih dari 5 MB |
| `MISSING_API_KEY` | 500 | `GEMINI_API_KEY` belum diisi dan `MOCK_OCR` tidak aktif |
| `UNREADABLE` | 422 | Model menyatakan struk buram atau bukan struk |
| `BAD_MODEL_OUTPUT` | 502 | Model mengembalikan JSON yang tidak lolos validasi |
| `RATE_LIMIT` | 429 | Kuota API habis |
| `AI_ERROR` | 502 | Error lain dari API |

### Ringkasan cashflow (`CashflowSummary`)

Dihitung di klien dari daftar transaksi, tidak disimpan:

```json
{
  "bulan": "2026-12",
  "pemasukan": 8500000,
  "pengeluaran": 5230000,
  "saldo_bersih": 3270000,
  "rasio_tabungan": 0.3847,
  "per_kategori": [{ "kategori": "Makanan & Minuman", "total": 1830000, "persen": 0.35 }]
}
```

`rasio_tabungan = saldo_bersih / pemasukan`, bernilai `null` jika pemasukan nol.

## 2. Alur data

```
           ┌──────────────── Browser (Client Components) ────────────────┐
 Foto      │ ReceiptUploader ── FormData ──► POST /api/parse-receipt ─┐  │
 struk ───►│      ▲                                                   │  │
           │      └── hasil JSON ◄── validasi server ◄── Gemini Vision ┘  │
           │      │                                                      │
           │  Form konfirmasi (pengguna koreksi angka)                    │
           │      │                                                      │
 File  ───►│ csvParser.ts (PapaParse, di browser) + categorize.ts         │
 CSV       │      │                                                      │
           │      ▼                                                      │
           │ storage.ts ── LocalStorage ("cashflow.transactions.v1")      │
           │      │  (subscribe / getSnapshot untuk useSyncExternalStore) │
           │      ▼                                                      │
           │ page.tsx ── summary.ts ──► SummaryCards, CashflowCharts,     │
           │      │                     TransactionList                  │
           │      └── buildInsightInput ──► POST /api/financial-insights │
           │                                  └─► Gemini (teks) ─► AiAdvisorCard
           └─────────────────────────────────────────────────────────────┘
```

1. **Struk (OCR)**: gambar dikirim sebagai `FormData` ke `/api/parse-receipt`. Server memeriksa tipe dan ukuran file, memanggil Gemini dengan `responseSchema` agar keluarannya JSON, lalu memvalidasi ulang hasilnya (kategori harus dari enum, tanggal `YYYY-MM-DD`, angka bulat positif). Klien menampilkan form konfirmasi, pengguna bisa mengoreksi, baru disimpan.
2. **CSV mutasi**: diproses seluruhnya di browser. `csvParser.ts` mencari baris header (melewati baris pembuka seperti nomor rekening), mengenali kolom tanggal, keterangan, debit/kredit atau nominal dengan penanda DB/CR, dan mengurai format angka Indonesia (`1.250.000,00`) maupun internasional (`1,250,000.00`). Kategori ditebak oleh `categorize.ts` berbasis kata kunci.
3. **Penyimpanan**: `storage.ts` adalah satu-satunya modul yang menyentuh LocalStorage. Komponen membaca lewat `useSyncExternalStore`, jadi tidak ada hydration mismatch dan semua bagian dashboard ikut berubah saat data berubah.
4. **Analisis AI**: angka (total, perubahan persen dibanding bulan lalu, merchant teratas) dihitung di kode, bukan oleh AI. AI hanya menerima angka itu dan menulis 3 poin saran. Ini mencegah AI mengarang persentase. Jika bulan yang dipilih masih berjalan, `sampai_tanggal` diisi dan bulan lalu dihitung hanya sampai tanggal yang sama (1-8 Des dibanding 1-8 Nov), begitu juga perbandingan di kartu ringkasan.
5. **Mode demo**: `MOCK_OCR=true` membuat kedua endpoint AI mengembalikan respons tanpa memanggil API. Untuk insights, mode demo memakai aturan sederhana atas angka asli pengguna.

## 3. Struktur folder

```
src/
  app/
    api/
      parse-receipt/route.ts       # OCR struk
      financial-insights/route.ts  # saran penghematan
    layout.tsx, page.tsx, globals.css
  components/
    ReceiptUploader.tsx  CashflowCharts.tsx  TransactionList.tsx
    AiAdvisorCard.tsx    SummaryCards.tsx    ThemeToggle.tsx
    ui.tsx               # Card, Notice, kelas tombol dan input
  lib/
    storage.ts      # LocalStorage, siap diganti DB
    csvParser.ts    # CSV mutasi ke skema transaksi
    csvParser.check.ts  # self-check (npm run check)
    categorize.ts   # kategori berbasis kata kunci
    validate.ts     # validasi JSON hasil AI (dipakai server)
    summary.ts      # ringkasan cashflow, data grafik, input insights
    gemini.ts       # klien Gemini + flag mode demo
    format.ts       # format Rupiah dan tanggal
    sampleData.ts   # data contoh
  types/
    finance.ts
```

## 4. Rencana migrasi ke database

Ganti isi fungsi di `storage.ts` (`getTransactions`, `addTransactions`, `deleteTransaction`, `deleteBySource`) dengan pemanggilan API, lalu buat tabel `transactions` dengan kolom yang sama seperti skema di atas, plus tabel `transaction_items` (`transaction_id`, `nama`, `qty`, `harga`). Komponen tidak perlu diubah karena hanya bergantung pada fungsi-fungsi tersebut.
