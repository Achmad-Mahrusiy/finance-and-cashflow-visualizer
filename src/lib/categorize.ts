import type { Category, ExpenseCategory, TransactionType } from "../types/finance";

// Urutan penting: kategori yang lebih spesifik dicek lebih dulu
// (mis. "grabfood" harus jadi makanan, bukan transportasi "grab").
const RULES: [ExpenseCategory, string[]][] = [
  [
    "Makanan & Minuman",
    [
      "gofood", "grabfood", "shopeefood", "kopi", "coffee", "cafe", "kafe", "resto", "restoran",
      "restaurant", "warung", "warteg", "bakso", "mie", "nasi", "ayam", "sate", "martabak",
      "mcd", "mcdonald", "kfc", "starbucks", "janji jiwa", "kenangan", "fore", "chatime",
      "hokben", "solaria", "pizza", "burger", "bakery", "roti", "makan", "food", "padang",
    ],
  ],
  [
    "Hiburan",
    [
      "netflix", "spotify", "youtube", "disney", "vidio", "viu", "bioskop", "cgv", "xxi",
      "cinepolis", "cinema", "steam", "playstation", "nintendo", "game", "konser", "karaoke",
    ],
  ],
  [
    "Tagihan & Utilitas",
    [
      "pln", "listrik", "token", "pdam", "telkom", "indihome", "biznet", "first media",
      "myrepublic", "internet", "wifi", "pulsa", "paket data", "telkomsel", "xl", "indosat",
      "bpjs", "asuransi", "cicilan", "angsuran", "kartu kredit", "tagihan", "iuran", "kos",
      "sewa", "pajak",
    ],
  ],
  [
    "Transportasi",
    [
      "gojek", "goride", "gocar", "grab", "grabcar", "maxim", "krl", "kai", "commuter",
      "mrt", "lrt", "transjakarta", "busway", "bensin", "pertamina", "shell", "spbu",
      "parkir", "tol", "e-toll", "flazz", "bluebird", "taxi", "taksi", "ojek",
    ],
  ],
  [
    "Belanja Harian",
    [
      "indomaret", "alfamart", "alfamidi", "superindo", "hypermart", "transmart", "lotte",
      "giant", "hero", "ranch market", "tokopedia", "shopee", "lazada", "blibli", "sayur",
      "pasar", "minimarket", "supermarket", "apotek", "guardian", "watsons",
    ],
  ],
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Batas kata manual karena \b tidak menganggap "-" atau "*" sebagai pemisah yang kita mau.
const COMPILED = RULES.map(
  ([cat, words]) =>
    [cat, new RegExp(`(^|[^a-z0-9])(${words.map(escape).join("|")})(?=$|[^a-z0-9])`, "i")] as const,
);

/** Tebak kategori dari keterangan transaksi. Pemasukan selalu "Pemasukan". */
export function categorize(description: string, tipe: TransactionType = "pengeluaran"): Category {
  if (tipe === "pemasukan") return "Pemasukan";
  const text = description.toLowerCase();
  for (const [cat, re] of COMPILED) if (re.test(text)) return cat;
  return "Lainnya";
}
