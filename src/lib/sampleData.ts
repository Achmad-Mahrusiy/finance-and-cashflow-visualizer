// Data contoh untuk tombol "Muat Data Contoh". Semua bertanda sumber "contoh" dan bisa dihapus sekaligus.

import type { Category, NewTransaction, ReceiptItem } from "@/types/finance";
import { todayISO } from "./format";

interface Template {
  nama: string;
  kategori: Category;
  days: number[];
  base: number;
  jitter?: number;
  items?: ReceiptItem[];
}

const TEMPLATES: Template[] = [
  { nama: "Gaji Bulanan", kategori: "Pemasukan", days: [1], base: 8_500_000 },
  { nama: "Proyek Freelance", kategori: "Pemasukan", days: [18], base: 1_500_000, jitter: 0.3 },
  { nama: "Bayar Kos", kategori: "Tagihan & Utilitas", days: [3], base: 1_800_000 },
  { nama: "Token Listrik PLN", kategori: "Tagihan & Utilitas", days: [5], base: 200_000, jitter: 0.25 },
  { nama: "IndiHome", kategori: "Tagihan & Utilitas", days: [10], base: 345_000 },
  { nama: "Netflix", kategori: "Hiburan", days: [12], base: 120_000 },
  { nama: "Bioskop XXI", kategori: "Hiburan", days: [22], base: 100_000 },
  { nama: "Kopi Kenangan", kategori: "Makanan & Minuman", days: [2, 6, 9, 13, 16, 20, 23, 27], base: 28_000, jitter: 0.2 },
  { nama: "GoFood", kategori: "Makanan & Minuman", days: [4, 8, 14, 19, 25, 29], base: 65_000, jitter: 0.35 },
  { nama: "Warteg Bahari", kategori: "Makanan & Minuman", days: [3, 7, 11, 17, 21, 24, 28], base: 22_000, jitter: 0.2 },
  { nama: "KRL Commuter Line", kategori: "Transportasi", days: [2, 5, 9, 12, 16, 19, 23, 26], base: 12_000 },
  { nama: "Gojek GoRide", kategori: "Transportasi", days: [6, 13, 20, 27], base: 24_000, jitter: 0.3 },
  { nama: "Superindo", kategori: "Belanja Harian", days: [18], base: 320_000, jitter: 0.2 },
  {
    nama: "Indomaret",
    kategori: "Belanja Harian",
    days: [7, 14, 21, 28],
    base: 87_500,
    items: [
      { nama: "Susu UHT 1L", qty: 2, harga: 19_500 },
      { nama: "Roti Tawar", qty: 1, harga: 16_000 },
      { nama: "Telur 10 butir", qty: 1, harga: 32_500 },
    ],
  },
];

// RNG deterministik supaya data contoh sama setiap kali dimuat.
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Transaksi contoh untuk bulan ini (sampai hari ini) dan dua bulan sebelumnya. */
export function generateSampleData(today = new Date()): NewTransaction[] {
  const out: NewTransaction[] = [];
  const todayKey = todayISO(today);

  for (let back = 2; back >= 0; back--) {
    const first = new Date(today.getFullYear(), today.getMonth() - back, 1);
    const y = first.getFullYear();
    const m = first.getMonth() + 1;
    const daysInMonth = new Date(y, m, 0).getDate();
    const random = rng(y * 100 + m);
    // Bulan ini makan di luar sengaja lebih tinggi supaya analisis punya pola untuk dibaca.
    const foodBoost = back === 0 ? 1.35 : 1;

    TEMPLATES.forEach((tpl) => {
      for (const day of tpl.days) {
        if (day > daysInMonth) continue;
        const tanggal = `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        if (tanggal > todayKey) continue;
        const jitter = 1 + (random() * 2 - 1) * (tpl.jitter ?? 0);
        const boost = tpl.kategori === "Makanan & Minuman" ? foodBoost : 1;
        const amount = tpl.items ? tpl.base : Math.round((tpl.base * jitter * boost) / 500) * 500;
        const pemasukan = tpl.kategori === "Pemasukan";
        out.push({
          tipe: pemasukan ? "pemasukan" : "pengeluaran",
          nama_merchant: tpl.nama,
          tanggal,
          total_harga: amount,
          mata_uang: "IDR",
          kategori: tpl.kategori,
          items: tpl.items ?? [],
          sumber: "contoh",
          catatan: null,
        });
      }
    });
  }
  return out.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
}
