"use client";

// Satu-satunya modul yang menyentuh LocalStorage. Untuk migrasi ke database,
// ganti isi fungsi di bawah dengan panggilan API; komponen tidak perlu berubah.

import { useSyncExternalStore } from "react";
import { CATEGORIES, type NewTransaction, type Transaction } from "@/types/finance";

const KEY = "cashflow.transactions.v1";
const EMPTY: Transaction[] = [];

let cache: Transaction[] | null = null;
const listeners = new Set<() => void>();

function isTransaction(v: unknown): v is Transaction {
  if (!v || typeof v !== "object") return false;
  const t = v as Record<string, unknown>;
  return (
    typeof t.id === "string" &&
    (t.tipe === "pemasukan" || t.tipe === "pengeluaran") &&
    typeof t.nama_merchant === "string" &&
    typeof t.tanggal === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(t.tanggal) &&
    typeof t.total_harga === "number" &&
    Number.isFinite(t.total_harga) &&
    (CATEGORIES as readonly string[]).includes(t.kategori as string) &&
    Array.isArray(t.items)
  );
}

function read(): Transaction[] {
  if (cache) return cache;
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    // Data rusak atau dari versi lama dibuang per baris, bukan seluruhnya.
    cache = Array.isArray(parsed) ? parsed.filter(isTransaction) : [];
  } catch {
    cache = [];
  }
  return cache;
}

export class StorageError extends Error {}

function write(next: Transaction[]) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch (e) {
    // Biasanya QuotaExceededError. Data lama tetap utuh karena cache belum diganti.
    throw new StorageError(
      e instanceof DOMException && e.name === "QuotaExceededError"
        ? "Penyimpanan browser penuh. Hapus beberapa transaksi lalu coba lagi."
        : "Gagal menyimpan ke penyimpanan browser.",
    );
  }
  cache = next;
  listeners.forEach((l) => l());
}

export function getTransactions(): Transaction[] {
  return read();
}

export function addTransactions(items: NewTransaction[]): Transaction[] {
  const now = new Date().toISOString();
  const created = items.map((t) => ({ ...t, id: crypto.randomUUID(), dibuat_pada: now }));
  write([...created, ...read()]);
  return created;
}

export function deleteTransaction(id: string) {
  write(read().filter((t) => t.id !== id));
}

export function deleteBySource(sumber: Transaction["sumber"]) {
  write(read().filter((t) => t.sumber !== sumber));
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null; // tab lain mengubah data
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Daftar transaksi yang ikut berubah saat data disimpan atau dihapus. Kosong saat render server. */
export function useTransactions(): Transaction[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

/** true setelah hydration, untuk membedakan "belum dimuat" dari "kosong". */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}
