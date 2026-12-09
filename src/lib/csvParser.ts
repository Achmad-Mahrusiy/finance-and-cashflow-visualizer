import Papa from "papaparse";
import { categorize } from "./categorize.ts";
import type { NewTransaction } from "../types/finance";

export interface CsvParseResult {
  transactions: NewTransaction[];
  /** Baris data yang dilewati karena tanggal atau nominal tidak terbaca. */
  skipped: number;
  error: string | null;
}

// Peran kolom dicek berurutan; satu header hanya mendapat satu peran.
const ROLES = [
  ["date", /^(tanggal|tgl|date|transaction date|posting date|waktu)/i],
  ["debit", /(debit|debet|keluar|withdrawal)/i],
  ["credit", /(kredit|credit|masuk|deposit|setoran)/i],
  ["amount", /(jumlah|nominal|amount|mutasi)/i],
  ["dbcr", /^(db\/cr|cr\/db|d\/k|dk|jenis|type|tipe)$/i],
  ["desc", /(keterangan|deskripsi|description|uraian|detail|remark|berita|destination|catatan|notes?)/i],
] as const;

type Role = (typeof ROLES)[number][0];

interface Columns {
  date: number;
  desc: number[];
  debit: number;
  credit: number;
  amount: number;
  dbcr: number;
}

function detectColumns(row: string[]): Columns | null {
  const cols: Columns = { date: -1, desc: [], debit: -1, credit: -1, amount: -1, dbcr: -1 };
  row.forEach((cell, i) => {
    const h = cell.trim();
    if (!h) return;
    const role = ROLES.find(([, re]) => re.test(h))?.[0] as Role | undefined;
    if (!role) return;
    if (role === "desc") cols.desc.push(i);
    else if (cols[role] === -1) cols[role] = i;
  });
  const hasMoney = (cols.debit >= 0 && cols.credit >= 0) || cols.amount >= 0;
  if (cols.date < 0 || !hasMoney) return null;
  // BCA: kolom penanda DB/CR tidak punya header, letaknya tepat setelah "Jumlah".
  if (cols.dbcr < 0 && cols.amount >= 0 && row[cols.amount + 1]?.trim() === "") cols.dbcr = cols.amount + 1;
  return cols;
}

/**
 * Ubah teks nominal ke angka bertanda. Mendukung "1.250.000,00", "1,250,000.00",
 * "150000.00", "-25.000", "(25.000)", "Rp 25.000". Hasil dibulatkan ke rupiah. NaN jika kosong.
 */
export function parseAmount(raw: string): number {
  let s = raw.trim();
  if (!s) return NaN;
  const negative = /^\(.*\)$/.test(s) || /^-|-$/.test(s.replace(/[^\d.,-]/g, ""));
  s = s.replace(/[^\d.,]/g, "");
  if (!/\d/.test(s)) return NaN;

  const lastDot = s.lastIndexOf(".");
  const lastComma = s.lastIndexOf(",");
  let decimal: "." | "," | null;
  if (lastDot >= 0 && lastComma >= 0) decimal = lastDot > lastComma ? "." : ",";
  else if (lastComma >= 0) decimal = /^\d{1,3}(,\d{3})+$/.test(s) ? null : ",";
  else if (lastDot >= 0) decimal = /^\d{1,3}(\.\d{3})+$/.test(s) ? null : ".";
  else decimal = null;

  const thousands = decimal === "," ? "." : decimal === "." ? "," : /[.,]/;
  let normalized = s.split(thousands).join("");
  if (decimal === ",") normalized = normalized.replace(",", ".");
  const value = Math.round(parseFloat(normalized));
  return negative ? -value : value;
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7, agu: 8, agt: 8, aug: 8,
  sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12,
};

/** Ubah tanggal bank ke YYYY-MM-DD. Urutan hari/bulan Indonesia (DD/MM). null jika tidak valid. */
export function parseDate(raw: string, defaultYear: number): string | null {
  const s = raw.trim().replace(/^'/, "");
  let y: number, m: number, d: number;
  let match: RegExpMatchArray | null;

  if ((match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) {
    [y, m, d] = [+match[1], +match[2], +match[3]];
  } else if ((match = s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?(?!\d)/))) {
    [d, m] = [+match[1], +match[2]];
    y = match[3] ? +match[3] : defaultYear;
  } else if ((match = s.match(/^(\d{1,2})[\s-]+([a-z]{3})[a-z]*[\s,-]+(\d{2,4})/i))) {
    d = +match[1];
    m = MONTHS[match[2].toLowerCase()] ?? 0;
    y = +match[3];
  } else return null;

  if (y < 100) y += 2000;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

type DupFields = Pick<NewTransaction, "tanggal" | "tipe" | "total_harga" | "nama_merchant">;

const dupKey = (t: DupFields) =>
  `${t.tanggal}|${t.tipe}|${t.total_harga}|${t.nama_merchant.trim().toLowerCase().replace(/\s+/g, " ")}`;

/**
 * Pisahkan transaksi yang sudah ada di penyimpanan (tanggal, tipe, nominal, dan keterangan sama).
 * Dihitung per jumlah kemunculan, jadi dua naik KRL dengan nominal sama di hari yang sama tetap
 * dianggap dua transaksi; hanya kelebihan dari yang sudah tersimpan yang diimpor.
 */
export function splitDuplicates<T extends DupFields>(incoming: T[], existing: DupFields[]) {
  const remaining = new Map<string, number>();
  for (const t of existing) remaining.set(dupKey(t), (remaining.get(dupKey(t)) ?? 0) + 1);

  const fresh: T[] = [];
  let duplicates = 0;
  for (const t of incoming) {
    const key = dupKey(t);
    const left = remaining.get(key) ?? 0;
    if (left > 0) {
      remaining.set(key, left - 1);
      duplicates++;
    } else fresh.push(t);
  }
  return { fresh, duplicates };
}

/** Baca CSV mutasi rekening (format BCA, Mandiri, Jago, atau serupa) ke skema transaksi. */
export function parseBankCsv(
  text: string,
  { defaultYear = new Date().getFullYear() }: { defaultYear?: number } = {},
): CsvParseResult {
  const { data } = Papa.parse<string[]>(text.replace(/^﻿/, ""), { skipEmptyLines: "greedy" });

  const headerIndex = data.findIndex((row) => detectColumns(row) !== null);
  if (headerIndex < 0) {
    return {
      transactions: [],
      skipped: 0,
      error:
        "Kolom tanggal dan nominal tidak ditemukan. Pastikan CSV punya header seperti Tanggal, Keterangan, dan Debit/Kredit atau Jumlah.",
    };
  }
  const cols = detectColumns(data[headerIndex])!;

  const transactions: NewTransaction[] = [];
  let skipped = 0;

  for (const row of data.slice(headerIndex + 1)) {
    const tanggal = parseDate(row[cols.date] ?? "", defaultYear);

    let signed = NaN;
    if (cols.debit >= 0 && cols.credit >= 0) {
      const debit = Math.abs(parseAmount(row[cols.debit] ?? ""));
      const credit = Math.abs(parseAmount(row[cols.credit] ?? ""));
      if (debit > 0) signed = -debit;
      else if (credit > 0) signed = credit;
    } else {
      const raw = row[cols.amount] ?? "";
      const value = parseAmount(raw);
      const marker = `${cols.dbcr >= 0 ? row[cols.dbcr] ?? "" : ""} ${raw}`.toUpperCase();
      if (/\b(DB|D|DEBIT|DEBET)\b/.test(marker)) signed = -Math.abs(value);
      else if (/\b(CR|K|KREDIT|CREDIT)\b/.test(marker)) signed = Math.abs(value);
      else signed = value; // tanpa penanda: tanda minus berarti uang keluar (format Jago)
    }

    if (!tanggal || !Number.isFinite(signed) || signed === 0) {
      skipped++;
      continue;
    }

    const keterangan =
      cols.desc
        .map((i) => row[i]?.trim())
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .slice(0, 120) || "Transaksi bank";
    const tipe = signed < 0 ? "pengeluaran" : "pemasukan";

    transactions.push({
      tipe,
      nama_merchant: keterangan,
      tanggal,
      total_harga: Math.abs(signed),
      mata_uang: "IDR",
      kategori: categorize(keterangan, tipe),
      items: [],
      sumber: "csv",
      catatan: null,
    });
  }

  return { transactions, skipped, error: null };
}
