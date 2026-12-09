"use client";

import { useMemo, useRef, useState } from "react";
import { Lightbulb, Loader2, RefreshCw } from "lucide-react";
import type { AiMode, ApiError, Insight, InsightsResponse, Transaction } from "@/types/finance";
import { buildInsightInput } from "@/lib/summary";
import { formatBulan, formatRupiah } from "@/lib/format";
import { Card, Notice, btn } from "./ui";

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "done"; insights: Insight[]; mode: AiMode; key: string }
  | { kind: "error"; message: string };

export default function AiAdvisorCard({
  transactions,
  bulan,
  uptoDay,
}: {
  transactions: Transaction[];
  bulan: string;
  uptoDay?: number;
}) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const abortRef = useRef<AbortController | null>(null);

  const input = useMemo(() => buildInsightInput(transactions, bulan, uptoDay), [transactions, bulan, uptoDay]);
  const inputKey = JSON.stringify(input);
  const hasExpense = input.pengeluaran > 0;
  // Hasil analisis bulan lain tidak ditampilkan; hasil yang datanya sudah berubah diberi tanda.
  const done = state.kind === "done" && state.insights.length > 0 ? state : null;
  const shown = done && JSON.parse(done.key).bulan === bulan ? done : null;
  const stale = shown !== null && shown.key !== inputKey;

  async function analyze() {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState({ kind: "loading" });
    try {
      const res = await fetch("/api/financial-insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: inputKey,
        signal: controller.signal,
      });
      const body = (await res.json().catch(() => null)) as InsightsResponse | ApiError | null;
      if (!res.ok || !body || !("insights" in body)) {
        setState({ kind: "error", message: body && "error" in body ? body.error : `Server mengembalikan status ${res.status}.` });
        return;
      }
      setState({ kind: "done", insights: body.insights, mode: body.mode, key: inputKey });
    } catch {
      if (!controller.signal.aborted) setState({ kind: "error", message: "Gagal terhubung ke server. Coba lagi." });
    }
  }

  const totalHemat = shown?.insights.reduce((s, i) => s + (i.potensi_hemat ?? 0), 0) ?? 0;
  const loading = state.kind === "loading";

  return (
    <Card
      id="saran"
      title="Saran penghematan"
      description={
        uptoDay
          ? `Tanggal 1-${uptoDay} ${formatBulan(bulan)} dibanding periode yang sama di ${formatBulan(input.bulan_sebelumnya)}.`
          : `Dari pola belanja ${formatBulan(bulan)} dibanding ${formatBulan(input.bulan_sebelumnya)}.`
      }
      className="h-full"
    >
      {!hasExpense ? (
        <div className="rounded-lg border border-dashed border-line px-4 py-8 text-center text-sm text-muted">
          Belum ada pengeluaran di {formatBulan(bulan)}. Saran muncul setelah ada transaksi untuk dibaca.
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {shown && totalHemat > 0 && (
            <div className="rounded-lg bg-brand-soft px-4 py-3">
              <p className="text-sm text-brand-ink">Potensi hemat jika semua saran dijalankan</p>
              <p className="num text-2xl font-bold text-brand-ink">{formatRupiah(totalHemat)}/bulan</p>
            </div>
          )}

          {shown && (
            <ol className="flex flex-col gap-3">
              {shown.insights.map((ins, i) => (
                <li key={i} className="flex gap-3">
                  <span className="num flex size-7 shrink-0 items-center justify-center rounded-full bg-sunken text-sm font-semibold text-muted">
                    {i + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold">{ins.judul}</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-muted">{ins.detail}</p>
                    {ins.potensi_hemat !== null && (
                      <p className="num mt-1 text-sm font-medium text-success">Hemat sekitar {formatRupiah(ins.potensi_hemat)}/bulan</p>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}

          {shown?.mode === "mock" && (
            <Notice tone="warn">Mode demo (MOCK_OCR=true): saran disusun dari aturan sederhana atas angkamu, bukan oleh AI.</Notice>
          )}
          {stale && <Notice tone="info">Data berubah sejak analisis terakhir. Analisis ulang untuk saran terbaru.</Notice>}
          {state.kind === "error" && <Notice tone="error">{state.message}</Notice>}

          {!shown && state.kind !== "error" && !loading && (
            <p className="flex items-start gap-2 text-sm text-muted">
              <Lightbulb className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              AI membaca total per kategori dan merchant yang paling sering, lalu memberi 3 saran dengan angka rupiah.
            </p>
          )}

          <div role="status" aria-live="polite" className="sr-only">
            {loading ? "Menganalisis pengeluaran" : shown ? "Analisis selesai" : ""}
          </div>

          <button type="button" onClick={analyze} disabled={loading} className={shown ? btn.secondary : btn.primary}>
            {loading ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Menganalisis...
              </>
            ) : shown || state.kind === "error" ? (
              <>
                <RefreshCw className="size-4" aria-hidden="true" /> Analisis Ulang
              </>
            ) : (
              `Analisis pengeluaran ${formatBulan(bulan, true)}`
            )}
          </button>
        </div>
      )}
    </Card>
  );
}
