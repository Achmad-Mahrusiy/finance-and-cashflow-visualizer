"use client";

import { useMemo, useState } from "react";
import { ChartColumn, LayoutDashboard, Lightbulb, ReceiptText, Upload } from "lucide-react";
import { useHydrated, useTransactions } from "@/lib/storage";
import { availableMonths, shiftMonth, summarize } from "@/lib/summary";
import { formatBulan, todayISO } from "@/lib/format";
import SummaryCards from "@/components/SummaryCards";
import CashflowCharts from "@/components/CashflowCharts";
import AiAdvisorCard from "@/components/AiAdvisorCard";
import ReceiptUploader from "@/components/ReceiptUploader";
import TransactionList from "@/components/TransactionList";
import ThemeToggle from "@/components/ThemeToggle";
import { btn, inputClass } from "@/components/ui";

const NAV = [
  { href: "#ringkasan", label: "Ringkasan", icon: LayoutDashboard },
  { href: "#grafik", label: "Grafik arus kas", icon: ChartColumn },
  { href: "#saran", label: "Saran penghematan", icon: Lightbulb },
  { href: "#unggah", label: "Tambah transaksi", icon: Upload },
  { href: "#riwayat", label: "Riwayat", icon: ReceiptText },
];

function Skeleton({ className }: { className: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-xl border border-line bg-surface ${className}`} />;
}

export default function Home() {
  const transactions = useTransactions();
  const hydrated = useHydrated();
  const [picked, setPicked] = useState<string | null>(null);

  const months = useMemo(() => availableMonths(transactions), [transactions]);
  // Tanggal hari ini hanya dibaca di browser: saat prerender, halaman tampil sebagai skeleton.
  const currentMonth = hydrated ? todayISO().slice(0, 7) : null;
  const options = useMemo(
    () => [...new Set([...(currentMonth ? [currentMonth] : []), ...months])].sort().reverse(),
    [currentMonth, months],
  );
  // Default: bulan terbaru yang punya data, supaya dashboard tidak kosong saat data lama diimpor.
  const bulan = picked && options.includes(picked) ? picked : (months[0] ?? currentMonth);

  const summary = useMemo(() => (bulan ? summarize(transactions, bulan) : null), [transactions, bulan]);
  // Bulan berjalan dibandingkan dengan rentang tanggal yang sama di bulan lalu, bukan bulan lalu penuh.
  const uptoDay = bulan && bulan === currentMonth ? Number(todayISO().slice(8, 10)) : undefined;
  const prev = useMemo(
    () => (bulan ? summarize(transactions, shiftMonth(bulan, -1), uptoDay) : null),
    [transactions, bulan, uptoDay],
  );
  const hasSample = transactions.some((t) => t.sumber === "contoh");

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-surface px-4 py-6 lg:flex">
        <p className="px-3 text-lg font-bold tracking-tight">
          Arus<span className="text-brand-ink">Kas</span>
        </p>
        <nav aria-label="Bagian halaman" className="mt-8">
          <ul className="flex flex-col gap-1">
            {NAV.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <a
                  href={href}
                  className="flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted transition-colors hover:bg-sunken hover:text-fg"
                >
                  <Icon className="size-4" aria-hidden="true" />
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <p className="mt-auto px-3 text-xs leading-relaxed text-muted">
          Data tersimpan di browser ini saja. Menghapus data situs di browser juga menghapus transaksimu.
        </p>
      </aside>

      <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6">
        <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-brand-ink lg:hidden">ArusKas</p>
            <h1 className="text-2xl font-bold tracking-tight">Keuangan {bulan ? formatBulan(bulan) : "bulanan"}</h1>
            <p className="mt-0.5 text-sm text-muted">Foto struk atau impor mutasi, angka di bawah ikut berubah.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-muted">
              Bulan
              <select
                value={bulan ?? ""}
                onChange={(e) => setPicked(e.target.value)}
                disabled={!bulan}
                className={`${inputClass} w-auto font-medium`}
              >
                {options.map((m) => (
                  <option key={m} value={m}>
                    {formatBulan(m)}
                  </option>
                ))}
              </select>
            </label>
            <ThemeToggle />
            <a href="#unggah" className={btn.primary}>
              <Upload className="size-4" aria-hidden="true" /> Tambah transaksi
            </a>
          </div>
        </header>

        {hasSample && (
          <div role="status" className="mb-4 rounded-lg bg-warn-soft px-4 py-2.5 text-sm text-warn">
            Kamu sedang melihat data contoh, bukan transaksi asli.{" "}
            <a href="#riwayat" className="font-semibold underline underline-offset-2">
              Hapus di Riwayat transaksi
            </a>
          </div>
        )}

        <div className="flex flex-col gap-4">
          <section id="ringkasan" aria-label="Ringkasan bulan terpilih" className="scroll-mt-6">
            {bulan && summary && prev ? (
              <SummaryCards summary={summary} prev={prev} uptoDay={uptoDay} />
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-[7.5rem]" />
                ))}
              </div>
            )}
          </section>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
            {bulan && summary ? (
              <>
                <CashflowCharts transactions={transactions} bulan={bulan} summary={summary} />
                <div>
                  <div className="xl:sticky xl:top-6">
                    <AiAdvisorCard transactions={transactions} bulan={bulan} uptoDay={uptoDay} />
                  </div>
                </div>
              </>
            ) : (
              <>
                <Skeleton className="h-[38rem]" />
                <Skeleton className="h-80" />
              </>
            )}
          </div>

          <div className="grid items-start gap-4 xl:grid-cols-[420px_minmax(0,1fr)]">
            <ReceiptUploader />
            <TransactionList transactions={transactions} loading={!hydrated} />
          </div>
        </div>
      </main>
    </div>
  );
}
