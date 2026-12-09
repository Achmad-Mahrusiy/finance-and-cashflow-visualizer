"use client";

import { useMemo, useState } from "react";
import { Database, Search, Trash2 } from "lucide-react";
import { CATEGORIES, type Transaction } from "@/types/finance";
import { addTransactions, deleteBySource, deleteTransaction, StorageError } from "@/lib/storage";
import { generateSampleData } from "@/lib/sampleData";
import { availableMonths, monthOf } from "@/lib/summary";
import { formatBulan, formatRupiah, formatTanggal } from "@/lib/format";
import { Card, Notice, btn, inputClass } from "./ui";

const PAGE = 30;

const SOURCE_LABEL: Record<Transaction["sumber"], string> = {
  ocr: "Struk",
  csv: "CSV",
  manual: "Manual",
  contoh: "Data contoh",
};

export default function TransactionList({ transactions, loading }: { transactions: Transaction[]; loading: boolean }) {
  const [query, setQuery] = useState("");
  const [kategori, setKategori] = useState("semua");
  const [bulan, setBulan] = useState("semua");
  const [limit, setLimit] = useState(PAGE);
  const [error, setError] = useState<string | null>(null);

  const months = useMemo(() => availableMonths(transactions), [transactions]);
  const hasSample = transactions.some((t) => t.sumber === "contoh");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions
      .filter(
        (t) =>
          (kategori === "semua" || t.kategori === kategori) &&
          (bulan === "semua" || monthOf(t) === bulan) &&
          (!q || t.nama_merchant.toLowerCase().includes(q) || t.items.some((i) => i.nama.toLowerCase().includes(q))),
      )
      .sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.dibuat_pada.localeCompare(a.dibuat_pada));
  }, [transactions, query, kategori, bulan]);

  const totals = filtered.reduce(
    (acc, t) => ({ ...acc, [t.tipe]: acc[t.tipe] + t.total_harga }),
    { pemasukan: 0, pengeluaran: 0 },
  );
  const filterActive = query !== "" || kategori !== "semua" || bulan !== "semua";

  const run = (fn: () => void) => {
    setError(null);
    try {
      fn();
    } catch (e) {
      setError(e instanceof StorageError ? e.message : "Terjadi kesalahan saat mengubah data.");
    }
  };

  const loadSample = () => run(() => addTransactions(generateSampleData()));
  const removeSample = () => {
    if (window.confirm("Hapus semua data contoh? Transaksi milikmu tidak ikut terhapus.")) run(() => deleteBySource("contoh"));
  };
  const remove = (t: Transaction) => {
    if (window.confirm(`Hapus "${t.nama_merchant}" (${formatRupiah(t.total_harga)})? Tindakan ini tidak bisa dibatalkan.`)) {
      run(() => deleteTransaction(t.id));
    }
  };
  const resetFilters = () => {
    setQuery("");
    setKategori("semua");
    setBulan("semua");
  };

  return (
    <Card
      id="riwayat"
      title="Riwayat transaksi"
      description={
        loading
          ? "Memuat data dari browser..."
          : `${filtered.length} transaksi${filterActive ? " sesuai filter" : ""}. Masuk ${formatRupiah(totals.pemasukan)}, keluar ${formatRupiah(totals.pengeluaran)}.`
      }
      action={
        hasSample ? (
          <button type="button" onClick={removeSample} className={btn.secondary}>
            <Trash2 className="size-4" aria-hidden="true" /> Hapus data contoh
          </button>
        ) : (
          <button type="button" onClick={loadSample} className={btn.secondary}>
            <Database className="size-4" aria-hidden="true" /> Muat Data Contoh
          </button>
        )
      }
    >
      {error && (
        <div className="mb-3">
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <label className="relative block">
          <span className="sr-only">Cari transaksi</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari merchant atau nama barang"
            className={`${inputClass} pl-9`}
          />
        </label>
        <label>
          <span className="sr-only">Filter kategori</span>
          <select value={kategori} onChange={(e) => setKategori(e.target.value)} className={inputClass}>
            <option value="semua">Semua kategori</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="sr-only">Filter bulan</span>
          <select value={bulan} onChange={(e) => setBulan(e.target.value)} className={inputClass}>
            <option value="semua">Semua bulan</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {formatBulan(m)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {loading ? (
        <ul className="flex flex-col gap-2" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <li key={i} className="h-14 animate-pulse rounded-lg bg-sunken" />
          ))}
        </ul>
      ) : transactions.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line px-6 py-10 text-center">
          <p className="font-semibold">Belum ada transaksi</p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            Foto struk atau impor CSV mutasi rekening di panel unggah. Mau lihat dulu cara kerjanya? Muat data contoh, nanti bisa dihapus sekaligus.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={loadSample} className={btn.primary}>
              <Database className="size-4" aria-hidden="true" /> Muat Data Contoh
            </button>
            <a href="#unggah" className={btn.secondary}>
              Ke panel unggah
            </a>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line px-6 py-10 text-center">
          <p className="font-semibold">Tidak ada transaksi yang cocok</p>
          <p className="mt-1 text-sm text-muted">Ubah kata kunci atau filter kategori dan bulan.</p>
          <button type="button" onClick={resetFilters} className={`${btn.secondary} mt-4`}>
            Reset filter
          </button>
        </div>
      ) : (
        <>
          <div className="hidden grid-cols-[6.5rem_1fr_8rem_9.5rem_2.75rem] gap-3 border-b border-line px-2 pb-2 text-xs font-medium text-muted md:grid">
            <span>Tanggal</span>
            <span>Keterangan</span>
            <span>Sumber</span>
            <span className="text-right">Jumlah</span>
            <span className="sr-only">Aksi</span>
          </div>
          <ul className="divide-y divide-line">
            {filtered.slice(0, limit).map((t) => (
              <li
                key={t.id}
                className="grid grid-cols-[1fr_auto_2.75rem] items-center gap-x-3 gap-y-0.5 px-2 py-3 md:grid-cols-[6.5rem_1fr_8rem_9.5rem_2.75rem]"
              >
                <span className="num order-2 col-start-1 text-xs text-muted md:order-none md:col-auto md:text-sm">
                  {formatTanggal(t.tanggal)}
                </span>
                <div className="order-1 col-start-1 min-w-0 md:order-none md:col-auto">
                  <p className="truncate text-sm font-medium">{t.nama_merchant}</p>
                  <p className="text-xs text-muted">
                    {t.kategori}
                    {t.items.length > 0 && ` · ${t.items.length} item`}
                  </p>
                </div>
                <span className="order-3 col-start-1 md:order-none md:col-auto">
                  <span
                    className={`inline-block rounded-md px-2 py-0.5 text-xs font-medium ${
                      t.sumber === "contoh" ? "bg-warn-soft text-warn" : "bg-sunken text-muted"
                    }`}
                  >
                    {SOURCE_LABEL[t.sumber]}
                  </span>
                </span>
                <span
                  className={`num col-start-2 row-span-3 row-start-1 text-right text-sm font-semibold md:col-auto md:row-auto ${
                    t.tipe === "pemasukan" ? "text-success" : ""
                  }`}
                >
                  {t.tipe === "pemasukan" ? "+" : "-"}
                  {formatRupiah(t.total_harga)}
                </span>
                <button
                  type="button"
                  onClick={() => remove(t)}
                  aria-label={`Hapus transaksi ${t.nama_merchant} tanggal ${formatTanggal(t.tanggal)}`}
                  className="col-start-3 row-span-3 row-start-1 inline-flex size-11 items-center justify-center rounded-lg text-muted transition-colors hover:bg-danger-soft hover:text-danger md:col-auto md:row-auto"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          {filtered.length > limit && (
            <button type="button" onClick={() => setLimit((l) => l + PAGE)} className={`${btn.ghost} mt-3 w-full`}>
              Tampilkan {Math.min(PAGE, filtered.length - limit)} transaksi lagi
            </button>
          )}
        </>
      )}
    </Card>
  );
}
