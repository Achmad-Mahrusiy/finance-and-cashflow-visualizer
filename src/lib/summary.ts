// Perhitungan ringkasan, data grafik, dan input analisis. Fungsi murni, dipakai klien dan server.

import {
  EXPENSE_CATEGORIES,
  type CashflowSummary,
  type ExpenseCategory,
  type Insight,
  type InsightInput,
  type Transaction,
} from "@/types/finance";
import { formatBulan, formatPercent, formatRupiah } from "./format";

export const monthOf = (t: Transaction) => t.tanggal.slice(0, 7);

export function shiftMonth(key: string, delta: number) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Bulan yang punya transaksi, terbaru dulu. */
export function availableMonths(txs: Transaction[]) {
  return [...new Set(txs.map(monthOf))].sort().reverse();
}

const asExpense = (k: Transaction["kategori"]): ExpenseCategory =>
  k === "Pemasukan" ? "Lainnya" : k;

/** Transaksi di bulan itu, opsional hanya sampai tanggal `uptoDay` (untuk membandingkan periode yang sama). */
const inPeriod = (t: Transaction, bulan: string, uptoDay?: number) =>
  monthOf(t) === bulan && (uptoDay === undefined || Number(t.tanggal.slice(8, 10)) <= uptoDay);

function categoryTotals(txs: Transaction[], bulan: string, uptoDay?: number) {
  const totals = new Map<ExpenseCategory, { total: number; count: number }>();
  for (const t of txs) {
    if (t.tipe !== "pengeluaran" || !inPeriod(t, bulan, uptoDay)) continue;
    const k = asExpense(t.kategori);
    const cur = totals.get(k) ?? { total: 0, count: 0 };
    totals.set(k, { total: cur.total + t.total_harga, count: cur.count + 1 });
  }
  return totals;
}

export function summarize(txs: Transaction[], bulan: string, uptoDay?: number): CashflowSummary {
  let pemasukan = 0;
  let pengeluaran = 0;
  for (const t of txs) {
    if (!inPeriod(t, bulan, uptoDay)) continue;
    if (t.tipe === "pemasukan") pemasukan += t.total_harga;
    else pengeluaran += t.total_harga;
  }
  const totals = categoryTotals(txs, bulan, uptoDay);
  const saldo_bersih = pemasukan - pengeluaran;
  return {
    bulan,
    pemasukan,
    pengeluaran,
    saldo_bersih,
    rasio_tabungan: pemasukan > 0 ? saldo_bersih / pemasukan : null,
    per_kategori: EXPENSE_CATEGORIES.map((kategori) => {
      const total = totals.get(kategori)?.total ?? 0;
      return { kategori, total, persen: pengeluaran > 0 ? total / pengeluaran : 0 };
    })
      .filter((c) => c.total > 0)
      .sort((a, b) => b.total - a.total),
  };
}

export interface SeriesPoint {
  label: string;
  pemasukan: number;
  pengeluaran: number;
}

/** Pemasukan vs pengeluaran per bulan, `count` bulan berakhir di `endMonth`. */
export function monthlySeries(txs: Transaction[], endMonth: string, count = 6): SeriesPoint[] {
  const keys = Array.from({ length: count }, (_, i) => shiftMonth(endMonth, i - count + 1));
  return keys.map((key) => {
    const s = summarize(txs, key);
    return { label: `${formatBulan(key, true)} ${key.slice(2, 4)}`, pemasukan: s.pemasukan, pengeluaran: s.pengeluaran };
  });
}

/** Pemasukan vs pengeluaran per hari dalam satu bulan. */
export function dailySeries(txs: Transaction[], bulan: string): SeriesPoint[] {
  const [y, m] = bulan.split("-").map(Number);
  const days = new Date(y, m, 0).getDate();
  const points: SeriesPoint[] = Array.from({ length: days }, (_, i) => ({
    label: String(i + 1),
    pemasukan: 0,
    pengeluaran: 0,
  }));
  for (const t of txs) {
    if (monthOf(t) !== bulan) continue;
    const p = points[Number(t.tanggal.slice(8, 10)) - 1];
    if (p) p[t.tipe] += t.total_harga;
  }
  return points;
}

/**
 * Angka untuk /api/financial-insights. Persentase dihitung di sini, bukan oleh AI.
 * `uptoDay` diisi saat bulan masih berjalan, supaya bulan lalu dihitung di rentang tanggal yang sama.
 */
export function buildInsightInput(txs: Transaction[], bulan: string, uptoDay?: number): InsightInput {
  const prev = shiftMonth(bulan, -1);
  const now = categoryTotals(txs, bulan);
  const before = categoryTotals(txs, prev, uptoDay);

  const kategori = EXPENSE_CATEGORIES.map((k) => {
    const total = now.get(k)?.total ?? 0;
    const total_sebelumnya = before.get(k)?.total ?? 0;
    return {
      kategori: k,
      total,
      total_sebelumnya,
      perubahan_persen:
        total_sebelumnya > 0 ? Math.round(((total - total_sebelumnya) / total_sebelumnya) * 100) : null,
      jumlah_transaksi: now.get(k)?.count ?? 0,
    };
  }).filter((k) => k.total > 0 || k.total_sebelumnya > 0);

  const merchants = new Map<string, { nama: string; total: number; jumlah_transaksi: number }>();
  for (const t of txs) {
    if (t.tipe !== "pengeluaran" || monthOf(t) !== bulan) continue;
    const key = t.nama_merchant.trim().toLowerCase();
    const cur = merchants.get(key) ?? { nama: t.nama_merchant.trim(), total: 0, jumlah_transaksi: 0 };
    merchants.set(key, { ...cur, total: cur.total + t.total_harga, jumlah_transaksi: cur.jumlah_transaksi + 1 });
  }

  const s = summarize(txs, bulan);
  return {
    bulan,
    bulan_sebelumnya: prev,
    sampai_tanggal: uptoDay ?? null,
    pemasukan: s.pemasukan,
    pengeluaran: s.pengeluaran,
    pengeluaran_sebelumnya: summarize(txs, prev, uptoDay).pengeluaran,
    kategori,
    merchant_teratas: [...merchants.values()].sort((a, b) => b.total - a.total).slice(0, 5),
  };
}

const roundK = (n: number) => Math.max(1000, Math.round(n / 1000) * 1000);

/** Saran berbasis aturan dari angka asli pengguna. Dipakai di mode demo (MOCK_OCR=true). */
export function ruleBasedInsights(input: InsightInput): Insight[] {
  const out: Insight[] = [];
  const prevLabel = input.sampai_tanggal
    ? `tanggal 1-${input.sampai_tanggal} ${formatBulan(input.bulan_sebelumnya)}`
    : formatBulan(input.bulan_sebelumnya);

  const rising = input.kategori
    .filter((k) => k.perubahan_persen !== null && k.perubahan_persen >= 10 && k.total > 0)
    .sort((a, b) => b.total - b.total_sebelumnya - (a.total - a.total_sebelumnya))[0];
  if (rising) {
    const hemat = roundK(rising.total * 0.2);
    out.push({
      judul: `${rising.kategori} naik ${rising.perubahan_persen}%`,
      detail: `Bulan ini ${formatRupiah(rising.total)}, ${prevLabel} ${formatRupiah(rising.total_sebelumnya)}. Memangkas 20% dari kategori ini menghemat sekitar ${formatRupiah(hemat)} per bulan.`,
      potensi_hemat: hemat,
    });
  }

  const ranked = input.kategori
    .filter((k) => k.total > 0 && k.kategori !== rising?.kategori)
    .sort((a, b) => b.total - a.total);
  const biggest = ranked[0];
  if (biggest && input.pengeluaran > 0) {
    const hemat = roundK(biggest.total * 0.1);
    out.push({
      judul: `Porsi terbesar: ${biggest.kategori}`,
      detail: `${formatRupiah(biggest.total)} atau ${formatPercent(biggest.total / input.pengeluaran)} dari total pengeluaran, dari ${biggest.jumlah_transaksi} transaksi. Batas ${formatRupiah(biggest.total - hemat)} untuk bulan depan menghemat ${formatRupiah(hemat)}.`,
      potensi_hemat: hemat,
    });
  }

  const frequent = [...input.merchant_teratas].sort((a, b) => b.jumlah_transaksi - a.jumlah_transaksi)[0];
  if (frequent && frequent.jumlah_transaksi >= 3) {
    const avg = frequent.total / frequent.jumlah_transaksi;
    const hemat = roundK(avg * 2);
    out.push({
      judul: `${frequent.jumlah_transaksi} kali di ${frequent.nama}`,
      detail: `Total ${formatRupiah(frequent.total)}, rata-rata ${formatRupiah(Math.round(avg))} per transaksi. Kurangi 2 kali per bulan untuk menghemat sekitar ${formatRupiah(hemat)}.`,
      potensi_hemat: hemat,
    });
  }

  const second = ranked[1];
  if (out.length < 2 && second) {
    const hemat = roundK(second.total * 0.1);
    out.push({
      judul: `Pantau ${second.kategori}`,
      detail: `${formatRupiah(second.total)} dari ${second.jumlah_transaksi} transaksi bulan ini. Batas ${formatRupiah(second.total - hemat)} untuk bulan depan menghemat ${formatRupiah(hemat)}.`,
      potensi_hemat: hemat,
    });
  }

  if (out.length < 3) {
    const sisa = input.pemasukan - input.pengeluaran;
    out.push(
      sisa < 0
        ? {
            judul: "Pengeluaran melebihi pemasukan",
            detail: `Selisih ${formatRupiah(-sisa)} bulan ini. Tunda belanja yang tidak mendesak sampai pemasukan berikutnya masuk.`,
            potensi_hemat: null,
          }
        : {
            judul: input.pemasukan > 0 ? `Sisa ${formatPercent(sisa / input.pemasukan)} dari pemasukan` : "Belum ada pemasukan tercatat",
            detail:
              input.pemasukan > 0
                ? `Sisa ${formatRupiah(sisa)}. Pindahkan sebagian ke rekening tabungan di awal bulan supaya tidak terpakai.`
                : "Tambahkan pemasukan (misalnya lewat impor CSV mutasi) supaya rasio tabungan bisa dihitung.",
            potensi_hemat: null,
          },
    );
  }

  return out.slice(0, 3);
}
