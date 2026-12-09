// Skema data transaksi. Lihat ARCHITECTURE.md untuk penjelasan tiap field.

export const EXPENSE_CATEGORIES = [
  "Makanan & Minuman",
  "Transportasi",
  "Belanja Harian",
  "Tagihan & Utilitas",
  "Hiburan",
  "Lainnya",
] as const;

export const INCOME_CATEGORY = "Pemasukan" as const;

export const CATEGORIES = [...EXPENSE_CATEGORIES, INCOME_CATEGORY] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export type Category = (typeof CATEGORIES)[number];

export type TransactionType = "pemasukan" | "pengeluaran";
export type TransactionSource = "ocr" | "csv" | "manual" | "contoh";

export interface ReceiptItem {
  nama: string;
  qty: number;
  /** Harga satuan, bilangan bulat dalam satuan terkecil mata uang. */
  harga: number;
}

export interface Transaction {
  id: string;
  tipe: TransactionType;
  nama_merchant: string;
  /** YYYY-MM-DD */
  tanggal: string;
  /** Bilangan bulat positif. Arah uang ditentukan oleh `tipe`. */
  total_harga: number;
  mata_uang: string;
  kategori: Category;
  items: ReceiptItem[];
  sumber: TransactionSource;
  catatan: string | null;
  /** ISO 8601 */
  dibuat_pada: string;
}

/** Transaksi sebelum diberi id dan timestamp oleh storage. */
export type NewTransaction = Omit<Transaction, "id" | "dibuat_pada">;

/** Hasil ekstraksi struk dari /api/parse-receipt. */
export interface ReceiptExtraction {
  nama_merchant: string;
  tanggal: string;
  total_harga: number;
  mata_uang: string;
  kategori: ExpenseCategory;
  items: ReceiptItem[];
}

export type ApiErrorCode =
  | "INVALID_FILE"
  | "INVALID_REQUEST"
  | "MISSING_API_KEY"
  | "UNREADABLE"
  | "BAD_MODEL_OUTPUT"
  | "RATE_LIMIT"
  | "AI_ERROR";

export interface ApiError {
  error: string;
  code: ApiErrorCode;
}

export type AiMode = "ai" | "mock";

export interface ParseReceiptResponse {
  data: ReceiptExtraction;
  mode: AiMode;
}

export interface CategoryTotal {
  kategori: ExpenseCategory;
  total: number;
  /** 0..1 dari total pengeluaran */
  persen: number;
}

export interface CashflowSummary {
  /** YYYY-MM */
  bulan: string;
  pemasukan: number;
  pengeluaran: number;
  saldo_bersih: number;
  /** saldo_bersih / pemasukan, null jika pemasukan nol */
  rasio_tabungan: number | null;
  per_kategori: CategoryTotal[];
}

/** Angka yang dikirim ke /api/financial-insights. Semua dihitung di kode, bukan oleh AI. */
export interface InsightInput {
  bulan: string;
  bulan_sebelumnya: string;
  /** Diisi jika bulan masih berjalan: angka bulan lalu hanya dihitung sampai tanggal ini. */
  sampai_tanggal: number | null;
  pemasukan: number;
  pengeluaran: number;
  pengeluaran_sebelumnya: number;
  kategori: {
    kategori: ExpenseCategory;
    total: number;
    total_sebelumnya: number;
    /** null jika bulan lalu nol */
    perubahan_persen: number | null;
    jumlah_transaksi: number;
  }[];
  merchant_teratas: { nama: string; total: number; jumlah_transaksi: number }[];
}

export interface Insight {
  judul: string;
  detail: string;
  /** Perkiraan rupiah yang bisa dihemat per bulan, null jika tidak relevan. */
  potensi_hemat: number | null;
}

export interface InsightsResponse {
  insights: Insight[];
  mode: AiMode;
}
