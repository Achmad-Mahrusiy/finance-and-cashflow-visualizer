import { ArrowDownLeft, ArrowUpRight, PiggyBank, Wallet } from "lucide-react";
import type { CashflowSummary } from "@/types/finance";
import { formatBulan, formatPercent, formatRupiah } from "@/lib/format";

/** Perubahan dibanding bulan lalu, hanya jika bulan lalu punya angka. */
function Delta({ now, before, prevLabel, upIsGood }: { now: number; before: number; prevLabel: string; upIsGood: boolean }) {
  if (before <= 0) return <p className="mt-1 text-xs text-muted">Belum ada data {prevLabel}</p>;
  const change = (now - before) / before;
  if (Math.abs(change) < 0.0005) return <p className="mt-1 text-xs text-muted">Sama dengan {prevLabel}</p>;
  const good = change === 0 || change > 0 === upIsGood;
  return (
    <p className={`num mt-1 text-xs font-medium ${good ? "text-success" : "text-danger"}`}>
      {change >= 0 ? "Naik" : "Turun"} {formatPercent(Math.abs(change))} dari {prevLabel}
    </p>
  );
}

export default function SummaryCards({
  summary,
  prev,
  uptoDay,
}: {
  summary: CashflowSummary;
  prev: CashflowSummary;
  /** Bulan berjalan: `prev` sudah dihitung hanya sampai tanggal ini. */
  uptoDay?: number;
}) {
  const prevLabel = `${uptoDay ? `1-${uptoDay} ` : ""}${formatBulan(prev.bulan, true)}`;
  const ratio = summary.rasio_tabungan;
  const ratioWidth = ratio === null ? 0 : Math.min(100, Math.max(0, ratio * 100));

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="rounded-xl border border-line bg-surface p-4">
        <p className="flex items-center gap-2 text-sm text-muted">
          <ArrowDownLeft className="size-4 text-success" aria-hidden="true" /> Total pemasukan
        </p>
        <p className="num mt-2 text-2xl font-bold tracking-tight">{formatRupiah(summary.pemasukan)}</p>
        <Delta now={summary.pemasukan} before={prev.pemasukan} prevLabel={prevLabel} upIsGood />
      </div>

      <div className="rounded-xl border border-line bg-surface p-4">
        <p className="flex items-center gap-2 text-sm text-muted">
          <ArrowUpRight className="size-4 text-danger" aria-hidden="true" /> Total pengeluaran
        </p>
        <p className="num mt-2 text-2xl font-bold tracking-tight">{formatRupiah(summary.pengeluaran)}</p>
        <Delta now={summary.pengeluaran} before={prev.pengeluaran} prevLabel={prevLabel} upIsGood={false} />
      </div>

      {/* Fokus utama layar: satu-satunya kartu berwarna merek. */}
      <div className="rounded-xl bg-brand p-4 text-on-brand">
        <p className="flex items-center gap-2 text-sm text-white/85">
          <Wallet className="size-4" aria-hidden="true" /> Sisa saldo (cashflow bersih)
        </p>
        <p className="num mt-2 text-2xl font-bold tracking-tight">{formatRupiah(summary.saldo_bersih)}</p>
        <p className="mt-1 text-xs text-white/85">
          {summary.saldo_bersih < 0 ? "Pengeluaran lebih besar dari pemasukan" : "Pemasukan dikurangi pengeluaran"}
        </p>
      </div>

      <div className="rounded-xl border border-line bg-surface p-4">
        <p className="flex items-center gap-2 text-sm text-muted">
          <PiggyBank className="size-4 text-brand-ink" aria-hidden="true" /> Rasio tabungan
        </p>
        <p className="num mt-2 text-2xl font-bold tracking-tight">{ratio === null ? "Belum ada" : formatPercent(ratio)}</p>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-sunken"
          role="progressbar"
          aria-label="Rasio tabungan"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(ratioWidth)}
        >
          <div className="h-full rounded-full bg-brand" style={{ width: `${ratioWidth}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-muted">
          {ratio === null ? "Catat pemasukan untuk menghitung rasio" : "Bagian pemasukan yang tidak terpakai"}
        </p>
      </div>
    </div>
  );
}
