"use client";

import { useEffect, useRef, useState } from "react";
import { FileSpreadsheet, ImageUp, Loader2, Plus, X } from "lucide-react";
import {
  EXPENSE_CATEGORIES,
  type AiMode,
  type ApiError,
  type ExpenseCategory,
  type NewTransaction,
  type ParseReceiptResponse,
  type ReceiptExtraction,
} from "@/types/finance";
import { parseBankCsv, splitDuplicates } from "@/lib/csvParser";
import { addTransactions, getTransactions, StorageError } from "@/lib/storage";
import { formatRupiah, formatTanggal, todayISO } from "@/lib/format";
import { isValidDate } from "@/lib/validate";
import { Card, Notice, btn, inputClass, labelClass } from "./ui";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 5 * 1024 * 1024;

interface DraftItem {
  nama: string;
  qty: string;
  harga: string;
}
interface Draft {
  nama_merchant: string;
  tanggal: string;
  total: string;
  mata_uang: string;
  kategori: ExpenseCategory;
  items: DraftItem[];
}

type Stage =
  | { kind: "idle" }
  | { kind: "processing"; preview: string }
  | { kind: "review"; preview: string | null; draft: Draft; mode: AiMode | "manual" }
  | { kind: "csv"; fileName: string; fresh: NewTransaction[]; duplicates: number; skipped: number }
  | { kind: "error"; preview: string | null; message: string; retry: File | null };

const toDraft = (d: ReceiptExtraction): Draft => ({
  nama_merchant: d.nama_merchant,
  tanggal: d.tanggal,
  total: String(d.total_harga),
  mata_uang: d.mata_uang,
  kategori: d.kategori,
  items: d.items.map((i) => ({ nama: i.nama, qty: String(i.qty), harga: String(i.harga) })),
});

const emptyDraft = (): Draft => ({
  nama_merchant: "",
  tanggal: todayISO(),
  total: "",
  mata_uang: "IDR",
  kategori: "Makanan & Minuman",
  items: [],
});

const toInt = (s: string) => (s.trim() === "" ? NaN : Math.round(Number(s)));

const STEPS = [
  { after: 0, text: "Mengirim gambar ke server" },
  { after: 1500, text: "AI membaca teks pada struk" },
  { after: 5000, text: "Menyusun daftar item dan total" },
  { after: 12000, text: "Masih diproses, struk panjang butuh waktu lebih lama" },
];

export default function ReceiptUploader() {
  const [stage, setStage] = useState<Stage>({ kind: "idle" });
  const [dragging, setDragging] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<"nama_merchant" | "tanggal" | "total" | "save", string>>>({});
  const [elapsed, setElapsed] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Lepas URL pratinjau lama supaya memori tidak bocor.
  const setPreview = (url: string | null) => {
    if (previewRef.current && previewRef.current !== url) URL.revokeObjectURL(previewRef.current);
    previewRef.current = url;
  };
  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  const processing = stage.kind === "processing";
  useEffect(() => {
    if (!processing) return;
    const start = Date.now();
    const id = setInterval(() => setElapsed(Date.now() - start), 500);
    return () => {
      clearInterval(id);
      setElapsed(0);
    };
  }, [processing]);

  const reset = () => {
    abortRef.current?.abort();
    setPreview(null);
    setErrors({});
    setStage({ kind: "idle" });
  };

  async function processImage(file: File) {
    const preview = URL.createObjectURL(file);
    setPreview(preview);
    setStage({ kind: "processing", preview });

    const controller = new AbortController();
    abortRef.current = controller;
    const form = new FormData();
    form.append("file", file);

    try {
      const res = await fetch("/api/parse-receipt", { method: "POST", body: form, signal: controller.signal });
      const body = (await res.json().catch(() => null)) as ParseReceiptResponse | ApiError | null;
      if (!res.ok || !body || !("data" in body)) {
        const message = body && "error" in body ? body.error : `Server mengembalikan status ${res.status}.`;
        setStage({ kind: "error", preview, message, retry: file });
        return;
      }
      setStage({ kind: "review", preview, draft: toDraft(body.data), mode: body.mode });
    } catch (e) {
      if (controller.signal.aborted) return;
      setStage({
        kind: "error",
        preview,
        message: e instanceof Error && e.message ? `Gagal terhubung ke server: ${e.message}` : "Gagal terhubung ke server.",
        retry: file,
      });
    }
  }

  async function handleFile(file: File) {
    setSaved(null);
    setErrors({});
    const isCsv = file.name.toLowerCase().endsWith(".csv") || file.type === "text/csv";

    if (isCsv) {
      setPreview(null);
      const result = parseBankCsv(await file.text());
      if (result.error) return setStage({ kind: "error", preview: null, message: result.error, retry: null });
      if (result.transactions.length === 0) {
        return setStage({
          kind: "error",
          preview: null,
          message: `Tidak ada transaksi yang terbaca dari ${file.name} (${result.skipped} baris dilewati karena tanggal atau nominal kosong).`,
          retry: null,
        });
      }
      const { fresh, duplicates } = splitDuplicates(result.transactions, getTransactions());
      if (fresh.length === 0) {
        return setStage({
          kind: "error",
          preview: null,
          message: `Semua ${duplicates} transaksi di ${file.name} sudah pernah diimpor. Tidak ada yang ditambahkan.`,
          retry: null,
        });
      }
      return setStage({ kind: "csv", fileName: file.name, fresh, duplicates, skipped: result.skipped });
    }

    if (!IMAGE_TYPES.includes(file.type)) {
      return setStage({
        kind: "error",
        preview: null,
        message: "Format tidak didukung. Gunakan foto JPG, PNG, atau WEBP, atau file CSV mutasi.",
        retry: null,
      });
    }
    if (file.size > MAX_BYTES) {
      return setStage({ kind: "error", preview: null, message: "Ukuran foto maksimal 5 MB. Kecilkan atau potong fotonya dulu.", retry: null });
    }
    await processImage(file);
  }

  const onInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // supaya file yang sama bisa dipilih lagi
    if (file) void handleFile(file);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const updateDraft = (patch: Partial<Draft>) => {
    setStage((s) => (s.kind === "review" ? { ...s, draft: { ...s.draft, ...patch } } : s));
    // Pesan error field hilang begitu field itu diubah.
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !(k in patch))));
  };

  const updateItem = (index: number, patch: Partial<DraftItem>) =>
    setStage((s) =>
      s.kind === "review"
        ? { ...s, draft: { ...s.draft, items: s.draft.items.map((it, i) => (i === index ? { ...it, ...patch } : it)) } }
        : s,
    );

  function saveReceipt() {
    if (stage.kind !== "review") return;
    const d = stage.draft;
    const total = toInt(d.total);
    const next: typeof errors = {};
    if (!d.nama_merchant.trim()) next.nama_merchant = "Isi nama merchant.";
    if (!isValidDate(d.tanggal)) next.tanggal = "Tanggal tidak valid.";
    if (!Number.isFinite(total) || total <= 0) next.total = "Total harus angka lebih dari 0.";
    setErrors(next);
    if (Object.keys(next).length) return;

    const items = d.items
      .map((i) => ({ nama: i.nama.trim(), qty: Math.max(1, toInt(i.qty) || 1), harga: toInt(i.harga) }))
      .filter((i) => i.nama && Number.isFinite(i.harga) && i.harga >= 0);
    try {
      addTransactions([
        {
          tipe: "pengeluaran",
          nama_merchant: d.nama_merchant.trim(),
          tanggal: d.tanggal,
          total_harga: total,
          mata_uang: d.mata_uang,
          kategori: d.kategori,
          items,
          sumber: stage.mode === "manual" ? "manual" : "ocr",
          catatan: null,
        },
      ]);
    } catch (e) {
      setErrors({ save: e instanceof StorageError ? e.message : "Gagal menyimpan transaksi." });
      return;
    }
    setSaved(`Tersimpan: ${d.nama_merchant.trim()}, ${formatRupiah(total)}.`);
    reset();
  }

  function importCsv() {
    if (stage.kind !== "csv") return;
    // Cek ulang terhadap data terbaru, misalnya jika tab lain mengimpor file yang sama sementara ini.
    const { fresh } = splitDuplicates(stage.fresh, getTransactions());
    try {
      addTransactions(fresh);
    } catch (e) {
      setErrors({ save: e instanceof StorageError ? e.message : "Gagal menyimpan transaksi." });
      return;
    }
    setSaved(`${fresh.length} transaksi dari ${stage.fileName} berhasil diimpor.`);
    reset();
  }

  const step = [...STEPS].reverse().find((s) => elapsed >= s.after) ?? STEPS[0];

  return (
    <Card
      id="unggah"
      title="Tambah transaksi"
      description="Foto struk (JPG, PNG, WEBP, maks 5 MB) atau CSV mutasi rekening BCA, Mandiri, Jago, dan bank lain."
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,.csv,text/csv"
        onChange={onInputChange}
        hidden
      />

      {saved && (
        <div className="mb-3">
          <Notice tone="success">{saved}</Notice>
        </div>
      )}

      {stage.kind === "idle" && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          className={`flex flex-col items-center gap-3 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
            dragging ? "border-brand bg-brand-soft" : "border-line bg-sunken"
          }`}
        >
          <div className="flex gap-2 text-muted" aria-hidden="true">
            <ImageUp className="size-7" />
            <FileSpreadsheet className="size-7" />
          </div>
          <p className="text-sm">
            <span className="font-semibold">Tarik foto struk atau file CSV ke sini</span>
            <br />
            <span className="text-muted">atau pilih dari perangkat</span>
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => inputRef.current?.click()} className={btn.primary}>
              Pilih file
            </button>
            <button
              type="button"
              onClick={() => setStage({ kind: "review", preview: null, draft: emptyDraft(), mode: "manual" })}
              className={btn.secondary}
            >
              Isi manual
            </button>
          </div>
        </div>
      )}

      {stage.kind === "processing" && (
        <div className="flex flex-col items-center gap-4 py-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- blob URL lokal, next/image tidak berguna di sini */}
          <img src={stage.preview} alt="Pratinjau struk yang sedang dibaca" width={240} height={320} className="h-56 w-auto rounded-lg border border-line object-contain opacity-70" />
          <div role="status" aria-live="polite" className="flex items-center gap-2 text-sm">
            <Loader2 className="size-4 animate-spin text-brand-ink" aria-hidden="true" />
            <span>{step.text}...</span>
          </div>
          <button type="button" onClick={reset} className={btn.ghost}>
            Batalkan
          </button>
        </div>
      )}

      {stage.kind === "error" && (
        <div className="flex flex-col gap-3">
          {stage.preview && (
            // eslint-disable-next-line @next/next/no-img-element -- blob URL lokal
            <img src={stage.preview} alt="Pratinjau struk yang gagal dibaca" width={240} height={320} className="mx-auto h-40 w-auto rounded-lg border border-line object-contain" />
          )}
          <Notice tone="error">{stage.message}</Notice>
          <div className="flex flex-wrap gap-2">
            {stage.retry && (
              <button type="button" onClick={() => stage.retry && processImage(stage.retry)} className={btn.primary}>
                Coba lagi
              </button>
            )}
            <button
              type="button"
              onClick={() => setStage({ kind: "review", preview: stage.preview, draft: emptyDraft(), mode: "manual" })}
              className={btn.secondary}
            >
              Isi manual
            </button>
            <button type="button" onClick={reset} className={btn.ghost}>
              Pilih file lain
            </button>
          </div>
        </div>
      )}

      {stage.kind === "review" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveReceipt();
          }}
          className="flex flex-col gap-4"
          noValidate
        >
          {stage.mode === "mock" && (
            <Notice tone="warn">
              Hasil demo karena MOCK_OCR=true. Angka di bawah bukan dari fotomu, ubah sebelum menyimpan.
            </Notice>
          )}
          {stage.mode === "ai" && <Notice tone="info">Periksa hasil baca AI. Koreksi angka yang meleset sebelum disimpan.</Notice>}

          {stage.preview && (
            // eslint-disable-next-line @next/next/no-img-element -- blob URL lokal
            <img src={stage.preview} alt="Foto struk yang diunggah" width={240} height={320} className="mx-auto h-48 w-auto rounded-lg border border-line object-contain" />
          )}

          <div>
            <label htmlFor="r-merchant" className={labelClass}>
              Merchant
            </label>
            <input
              id="r-merchant"
              value={stage.draft.nama_merchant}
              onChange={(e) => updateDraft({ nama_merchant: e.target.value })}
              placeholder="Nama toko"
              aria-invalid={!!errors.nama_merchant}
              aria-describedby={errors.nama_merchant ? "r-merchant-err" : undefined}
              className={inputClass}
            />
            {errors.nama_merchant && <p id="r-merchant-err" className="mt-1 text-sm text-danger">{errors.nama_merchant}</p>}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="r-tanggal" className={labelClass}>
                Tanggal
              </label>
              <input
                id="r-tanggal"
                type="date"
                value={stage.draft.tanggal}
                onChange={(e) => updateDraft({ tanggal: e.target.value })}
                aria-invalid={!!errors.tanggal}
                aria-describedby={errors.tanggal ? "r-tanggal-err" : undefined}
                className={inputClass}
              />
              {errors.tanggal && <p id="r-tanggal-err" className="mt-1 text-sm text-danger">{errors.tanggal}</p>}
            </div>
            <div>
              <label htmlFor="r-total" className={labelClass}>
                Total ({stage.draft.mata_uang === "IDR" ? "Rp" : stage.draft.mata_uang})
              </label>
              <input
                id="r-total"
                type="number"
                inputMode="numeric"
                min={0}
                step={1}
                value={stage.draft.total}
                onChange={(e) => updateDraft({ total: e.target.value })}
                placeholder="0"
                aria-invalid={!!errors.total}
                aria-describedby="r-total-help"
                className={`${inputClass} num`}
              />
              <p id="r-total-help" className={`mt-1 text-sm ${errors.total ? "text-danger" : "text-muted"}`}>
                {errors.total ??
                  (stage.draft.mata_uang !== "IDR"
                    ? `Struk dalam ${stage.draft.mata_uang}. Dashboard menjumlahkan tanpa konversi kurs.`
                    : Number.isFinite(toInt(stage.draft.total))
                      ? formatRupiah(toInt(stage.draft.total))
                      : "Tanpa titik atau koma")}
              </p>
            </div>
          </div>

          <div>
            <label htmlFor="r-kategori" className={labelClass}>
              Kategori
            </label>
            <select
              id="r-kategori"
              value={stage.draft.kategori}
              onChange={(e) => updateDraft({ kategori: e.target.value as ExpenseCategory })}
              className={inputClass}
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>

          <fieldset>
            <legend className={labelClass}>Item ({stage.draft.items.length})</legend>
            {stage.draft.items.length > 0 && (
              <div className="flex flex-col gap-2">
                {stage.draft.items.map((it, i) => (
                  <div key={i} className="grid grid-cols-[1fr_3.5rem_6.5rem_2.75rem] items-center gap-2">
                    <input
                      aria-label={`Nama item ${i + 1}`}
                      value={it.nama}
                      onChange={(e) => updateItem(i, { nama: e.target.value })}
                      placeholder="Nama barang"
                      className={inputClass}
                    />
                    <input
                      aria-label={`Jumlah item ${i + 1}`}
                      type="number"
                      min={1}
                      value={it.qty}
                      onChange={(e) => updateItem(i, { qty: e.target.value })}
                      className={`${inputClass} num px-2`}
                    />
                    <input
                      aria-label={`Harga satuan item ${i + 1}`}
                      type="number"
                      min={0}
                      value={it.harga}
                      onChange={(e) => updateItem(i, { harga: e.target.value })}
                      className={`${inputClass} num px-2`}
                    />
                    <button
                      type="button"
                      aria-label={`Hapus item ${i + 1}`}
                      onClick={() => updateDraft({ items: stage.draft.items.filter((_, j) => j !== i) })}
                      className="inline-flex size-11 items-center justify-center rounded-lg text-muted hover:bg-danger-soft hover:text-danger"
                    >
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => updateDraft({ items: [...stage.draft.items, { nama: "", qty: "1", harga: "" }] })}
              className={`${btn.ghost} mt-2 px-2`}
            >
              <Plus className="size-4" aria-hidden="true" /> Tambah item
            </button>
            {(() => {
              const sum = stage.draft.items.reduce((s, i) => s + (toInt(i.qty) || 0) * (toInt(i.harga) || 0), 0);
              const total = toInt(stage.draft.total);
              return stage.draft.items.length > 0 && Number.isFinite(total) && sum !== total ? (
                <p className="num mt-1 text-sm text-warn">
                  Jumlah item {formatRupiah(sum)}, beda {formatRupiah(Math.abs(total - sum))} dari total. Wajar jika ada pajak atau diskon.
                </p>
              ) : null;
            })()}
          </fieldset>

          {errors.save && <Notice tone="error">{errors.save}</Notice>}

          <div className="flex flex-wrap gap-2">
            <button type="submit" className={btn.primary}>
              Simpan transaksi
            </button>
            <button type="button" onClick={reset} className={btn.ghost}>
              Batal
            </button>
          </div>
        </form>
      )}

      {stage.kind === "csv" && (
        <div className="flex flex-col gap-3">
          <Notice tone="info">
            {stage.fresh.length} transaksi baru dari {stage.fileName}
            {stage.duplicates > 0 && `, ${stage.duplicates} dilewati karena sudah pernah diimpor`}
            {stage.skipped > 0 && `, ${stage.skipped} baris dilewati (saldo, pending, atau tanpa nominal)`}. Kategori ditebak dari
            keterangan, bisa dicek di riwayat.
          </Notice>
          <ul className="divide-y divide-line rounded-lg border border-line">
            {stage.fresh.slice(0, 5).map((t, i) => (
              <li key={i} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{t.nama_merchant}</span>
                  <span className="text-xs text-muted">
                    {formatTanggal(t.tanggal)} · {t.kategori}
                  </span>
                </span>
                <span className={`num font-semibold ${t.tipe === "pemasukan" ? "text-success" : ""}`}>
                  {t.tipe === "pemasukan" ? "+" : "-"}
                  {formatRupiah(t.total_harga)}
                </span>
              </li>
            ))}
          </ul>
          {stage.fresh.length > 5 && <p className="text-sm text-muted">dan {stage.fresh.length - 5} transaksi lainnya.</p>}
          {errors.save && <Notice tone="error">{errors.save}</Notice>}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={importCsv} className={btn.primary}>
              Impor {stage.fresh.length} transaksi
            </button>
            <button type="button" onClick={reset} className={btn.ghost}>
              Batal
            </button>
          </div>
        </div>
      )}
    </Card>
  );
}
