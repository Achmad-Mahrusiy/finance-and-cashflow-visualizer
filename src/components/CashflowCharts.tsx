"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EXPENSE_CATEGORIES, type CashflowSummary, type ExpenseCategory, type Transaction } from "@/types/finance";
import { formatBulan, formatPercent, formatRupiah, formatRupiahCompact } from "@/lib/format";
import { dailySeries, monthlySeries } from "@/lib/summary";
import { useIsDark } from "./ThemeToggle";
import { Card } from "./ui";

// Warna data. Pemasukan memakai biru merek, pengeluaran oranye supaya dua seri tidak tertukar.
// Semua warna punya kontras minimal 3:1 terhadap latar kartu di tema masing-masing.
const PALETTE = {
  light: {
    income: "#1d4ed8",
    expense: "#c2410c",
    grid: "#e1e5ec",
    axis: "#566070",
    surface: "#ffffff",
    fg: "#111827",
    categories: ["#c2410c", "#0f766e", "#1d4ed8", "#a21caf", "#7c5800", "#566070"],
  },
  dark: {
    income: "#7aa2ff",
    expense: "#fb923c",
    grid: "#24304a",
    axis: "#9aa5ba",
    surface: "#121a2b",
    fg: "#e8edf6",
    categories: ["#fb923c", "#2dd4bf", "#7aa2ff", "#e879f9", "#facc15", "#9aa5ba"],
  },
};

const colorFor = (k: ExpenseCategory, cats: string[]) => cats[EXPENSE_CATEGORIES.indexOf(k)];

function EmptyChart({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-line px-6 text-center text-sm text-muted">
      {children}
    </div>
  );
}

export default function CashflowCharts({
  transactions,
  bulan,
  summary,
}: {
  transactions: Transaction[];
  bulan: string;
  summary: CashflowSummary;
}) {
  const [range, setRange] = useState<"bulanan" | "harian">("bulanan");
  const colors = useIsDark() ? PALETTE.dark : PALETTE.light;
  const series = range === "bulanan" ? monthlySeries(transactions, bulan, 6) : dailySeries(transactions, bulan);
  const hasSeries = series.some((p) => p.pemasukan > 0 || p.pengeluaran > 0);

  const tooltipProps = {
    formatter: (value: unknown) => formatRupiah(Number(value)),
    contentStyle: {
      background: colors.surface,
      border: `1px solid ${colors.grid}`,
      borderRadius: 8,
      color: colors.fg,
      fontSize: 13,
    },
    labelStyle: { color: colors.fg, fontWeight: 600 },
    itemStyle: { color: colors.fg },
  };

  return (
    <div id="grafik" className="flex scroll-mt-6 flex-col gap-4">
      <Card
        title={range === "bulanan" ? "Uang masuk vs keluar, 6 bulan terakhir" : `Uang masuk vs keluar per hari, ${formatBulan(bulan)}`}
        description="Bandingkan tinggi batang biru dan oranye untuk melihat bulan atau hari yang defisit."
        action={
          <div role="group" aria-label="Rentang grafik" className="inline-flex rounded-lg border border-line p-0.5">
            {(["bulanan", "harian"] as const).map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={range === r}
                onClick={() => setRange(r)}
                className={`min-h-11 rounded-md px-3 text-sm font-medium capitalize transition-colors ${
                  range === r ? "bg-brand-soft text-brand-ink" : "text-muted hover:text-fg"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        }
      >
        {hasSeries ? (
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={series} margin={{ top: 8, right: 4, left: 4, bottom: 0 }} barGap={2}>
                <CartesianGrid vertical={false} stroke={colors.grid} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: colors.axis, fontSize: 12 }}
                  tickLine={false}
                  axisLine={{ stroke: colors.grid }}
                  interval={range === "harian" ? 2 : 0}
                />
                <YAxis
                  tickFormatter={(v: number) => formatRupiahCompact(v)}
                  tick={{ fill: colors.axis, fontSize: 12 }}
                  tickLine={false}
                  axisLine={false}
                  width={68}
                />
                <Tooltip {...tooltipProps} cursor={{ fill: colors.grid, opacity: 0.5 }} />
                <Legend
                  verticalAlign="top"
                  align="right"
                  height={28}
                  iconType="circle"
                  formatter={(v: string) => <span style={{ color: colors.axis, fontSize: 13 }}>{v}</span>}
                />
                <Bar dataKey="pemasukan" name="Pemasukan" fill={colors.income} radius={[4, 4, 0, 0]} maxBarSize={28} />
                <Bar dataKey="pengeluaran" name="Pengeluaran" fill={colors.expense} radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <EmptyChart>Belum ada transaksi di rentang ini. Unggah struk atau impor CSV untuk mengisi grafik.</EmptyChart>
        )}
      </Card>

      <Card
        title={`Ke mana uang keluar, ${formatBulan(bulan)}`}
        description="Porsi tiap kategori dari total pengeluaran bulan ini."
      >
        {summary.per_kategori.length > 0 ? (
          <div className="grid items-center gap-4 sm:grid-cols-[minmax(0,220px)_1fr]">
            <div className="relative mx-auto aspect-square w-full max-w-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={summary.per_kategori}
                    dataKey="total"
                    nameKey="kategori"
                    innerRadius="64%"
                    outerRadius="100%"
                    paddingAngle={2}
                    stroke={colors.surface}
                    strokeWidth={2}
                  >
                    {summary.per_kategori.map((c) => (
                      <Cell key={c.kategori} fill={colorFor(c.kategori, colors.categories)} />
                    ))}
                  </Pie>
                  <Tooltip {...tooltipProps} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xs text-muted">Total keluar</span>
                <span className="num text-sm font-bold">{formatRupiah(summary.pengeluaran)}</span>
              </div>
            </div>
            <ul className="flex flex-col gap-2.5">
              {summary.per_kategori.map((c) => (
                <li key={c.kategori} className="flex items-center gap-3 text-sm">
                  <span
                    className="size-3 shrink-0 rounded-full"
                    style={{ background: colorFor(c.kategori, colors.categories) }}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">{c.kategori}</span>
                  <span className="num font-semibold">{formatRupiah(c.total)}</span>
                  <span className="num w-14 text-right text-muted">{formatPercent(c.persen)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <EmptyChart>Belum ada pengeluaran di {formatBulan(bulan)}.</EmptyChart>
        )}
      </Card>
    </div>
  );
}
