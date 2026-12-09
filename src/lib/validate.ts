// Validasi data dari luar (keluaran model AI dan body request). Dipakai di route API.

import {
  EXPENSE_CATEGORIES,
  type ExpenseCategory,
  type Insight,
  type InsightInput,
  type ReceiptExtraction,
  type ReceiptItem,
} from "@/types/finance";

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isCategory = (v: unknown): v is ExpenseCategory =>
  (EXPENSE_CATEGORIES as readonly unknown[]).includes(v);

export function isValidDate(s: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/**
 * Bersihkan hasil OCR. Total yang tidak valid membuat hasil ditolak (null).
 * Field lain diberi nilai aman karena pengguna masih bisa mengoreksinya di form.
 */
export function validateExtraction(raw: unknown, fallbackDate: string): ReceiptExtraction | null {
  if (!isObj(raw)) return null;
  const total = Math.round(num(raw.total_harga));
  if (!Number.isFinite(total) || total <= 0) return null;

  const items: ReceiptItem[] = (Array.isArray(raw.items) ? raw.items : [])
    .filter(isObj)
    .map((it) => ({
      nama: str(it.nama, 80),
      qty: Math.max(1, Math.round(num(it.qty)) || 1),
      harga: Math.round(num(it.harga)),
    }))
    .filter((it) => it.nama && Number.isFinite(it.harga) && it.harga >= 0)
    .slice(0, 100);

  const tanggal = str(raw.tanggal, 10);
  const mataUang = str(raw.mata_uang, 3).toUpperCase();

  return {
    nama_merchant: str(raw.nama_merchant, 120) || "Merchant tidak terbaca",
    tanggal: isValidDate(tanggal) ? tanggal : fallbackDate,
    total_harga: total,
    mata_uang: /^[A-Z]{3}$/.test(mataUang) ? mataUang : "IDR",
    kategori: isCategory(raw.kategori) ? raw.kategori : "Lainnya",
    items,
  };
}

const finiteNonNeg = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** Validasi body /api/financial-insights. null jika bentuknya salah. */
export function validateInsightInput(raw: unknown): InsightInput | null {
  if (!isObj(raw)) return null;
  const { bulan, bulan_sebelumnya, pemasukan, pengeluaran, pengeluaran_sebelumnya } = raw;
  if (typeof bulan !== "string" || !/^\d{4}-\d{2}$/.test(bulan)) return null;
  if (typeof bulan_sebelumnya !== "string" || !/^\d{4}-\d{2}$/.test(bulan_sebelumnya)) return null;
  if (![pemasukan, pengeluaran, pengeluaran_sebelumnya].every(finiteNonNeg)) return null;
  const sampai = raw.sampai_tanggal;
  if (sampai !== null && !(Number.isInteger(sampai) && (sampai as number) >= 1 && (sampai as number) <= 31)) return null;
  if (!Array.isArray(raw.kategori) || raw.kategori.length > EXPENSE_CATEGORIES.length) return null;
  if (!Array.isArray(raw.merchant_teratas) || raw.merchant_teratas.length > 10) return null;

  const kategori: InsightInput["kategori"] = [];
  for (const k of raw.kategori) {
    if (!isObj(k) || !isCategory(k.kategori)) return null;
    if (![k.total, k.total_sebelumnya, k.jumlah_transaksi].every(finiteNonNeg)) return null;
    const p = k.perubahan_persen;
    if (p !== null && !(typeof p === "number" && Number.isFinite(p))) return null;
    kategori.push({
      kategori: k.kategori,
      total: k.total as number,
      total_sebelumnya: k.total_sebelumnya as number,
      perubahan_persen: p as number | null,
      jumlah_transaksi: k.jumlah_transaksi as number,
    });
  }

  const merchant_teratas: InsightInput["merchant_teratas"] = [];
  for (const m of raw.merchant_teratas) {
    if (!isObj(m) || !finiteNonNeg(m.total) || !finiteNonNeg(m.jumlah_transaksi)) return null;
    merchant_teratas.push({
      nama: str(m.nama, 120),
      total: m.total as number,
      jumlah_transaksi: m.jumlah_transaksi as number,
    });
  }

  return {
    bulan,
    bulan_sebelumnya,
    sampai_tanggal: sampai as number | null,
    pemasukan: pemasukan as number,
    pengeluaran: pengeluaran as number,
    pengeluaran_sebelumnya: pengeluaran_sebelumnya as number,
    kategori,
    merchant_teratas,
  };
}

/** Ambil maksimal 3 insight valid dari keluaran model. Em dash diganti koma. */
export function validateInsights(raw: unknown): Insight[] {
  const list = isObj(raw) && Array.isArray(raw.insights) ? raw.insights : Array.isArray(raw) ? raw : [];
  const clean = (s: string) => s.replace(/\s*\u2014\s*/g, ", ");
  return list
    .filter(isObj)
    .map((i) => {
      const hemat = Math.round(num(i.potensi_hemat));
      return {
        judul: clean(str(i.judul, 80)),
        detail: clean(str(i.detail, 400)),
        potensi_hemat: Number.isFinite(hemat) && hemat > 0 ? hemat : null,
      };
    })
    .filter((i) => i.judul && i.detail)
    .slice(0, 3);
}
