const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

const compact = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });

export const formatRupiah = (n: number) => rupiah.format(n);

/** "Rp1,3 jt", untuk sumbu grafik yang sempit. */
export const formatRupiahCompact = (n: number) => `Rp${compact.format(n)}`;

export const formatPercent = (ratio: number) =>
  `${(ratio * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const MONTHS_LONG = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

/** "2026-12-05" ke "5 Des 2026" */
export function formatTanggal(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS_SHORT[m - 1]} ${y}`;
}

/** "2026-12" ke "Desember 2026", atau "Des" jika short. */
export function formatBulan(key: string, short = false) {
  const [y, m] = key.split("-").map(Number);
  return short ? MONTHS_SHORT[m - 1] : `${MONTHS_LONG[m - 1]} ${y}`;
}

/** Tanggal lokal hari ini sebagai YYYY-MM-DD (bukan UTC, supaya tidak mundur sehari di WIB). */
export function todayISO(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
