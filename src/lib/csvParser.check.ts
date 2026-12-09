// Self-check parser CSV dan kategori. Jalankan: node src/lib/csvParser.check.ts
import assert from "node:assert/strict";
import { parseAmount, parseBankCsv, parseDate, splitDuplicates } from "./csvParser.ts";
import { categorize } from "./categorize.ts";

// Nominal
assert.equal(parseAmount("1.250.000,00"), 1250000);
assert.equal(parseAmount("1,250,000.00"), 1250000);
assert.equal(parseAmount("150000.00"), 150000);
assert.equal(parseAmount("1.500"), 1500);
assert.equal(parseAmount("-25.000"), -25000);
assert.equal(parseAmount("(25.000)"), -25000);
assert.equal(parseAmount("Rp 46.000"), 46000);
assert.ok(Number.isNaN(parseAmount("")));

// Tanggal
assert.equal(parseDate("05/12/2026", 2026), "2026-12-05");
assert.equal(parseDate("'01/12", 2026), "2026-12-01");
assert.equal(parseDate("2026-12-05 10:00:00", 2000), "2026-12-05");
assert.equal(parseDate("05 Des 2026", 2000), "2026-12-05");
assert.equal(parseDate("31/02/2026", 2026), null);
assert.equal(parseDate("PEND", 2026), null);

// Format BCA: baris pembuka, Jumlah + kolom DB/CR tanpa header, footer saldo
const bca = `No. rekening : 1234567890
Nama : CONTOH
Tanggal Transaksi,Keterangan,Cabang,Jumlah,,Saldo
'01/12,TRSF E-BANKING DB GOFOOD JAKARTA,0000,"45,000.00",DB,"955,000.00"
'02/12,TRSF E-BANKING CR GAJI DESEMBER,0000,"8,500,000.00",CR,"9,455,000.00"
PEND,KARTU DEBIT INDOMARET,0000,"87,500.00",DB,"9,367,500.00"
Saldo Awal,,,"1,000,000.00"
`;
const r1 = parseBankCsv(bca, { defaultYear: 2026 });
assert.equal(r1.error, null);
assert.equal(r1.transactions.length, 2);
assert.equal(r1.skipped, 2);
assert.deepEqual(
  r1.transactions.map((t) => [t.tanggal, t.tipe, t.total_harga, t.kategori]),
  [
    ["2026-12-01", "pengeluaran", 45000, "Makanan & Minuman"],
    ["2026-12-02", "pemasukan", 8500000, "Pemasukan"],
  ],
);

// Format Mandiri: kolom Debit dan Credit terpisah, angka gaya Indonesia, pemisah ;
const mandiri = `Tanggal;Keterangan;Debit;Kredit;Saldo
03/12/2026;PEMBAYARAN PLN PREPAID;250.000,00;0,00;1.000.000,00
04/12/2026;KRL COMMUTER LINE;5.000,00;;995.000,00
`;
const r2 = parseBankCsv(mandiri);
assert.deepEqual(
  r2.transactions.map((t) => [t.tanggal, t.total_harga, t.kategori]),
  [
    ["2026-12-03", 250000, "Tagihan & Utilitas"],
    ["2026-12-04", 5000, "Transportasi"],
  ],
);

// Format Jago: satu kolom Amount bertanda
const jago = `Date & Time,Source/Destination,Transaction Details,Amount,Balance
2026-12-06 19:20,NETFLIX.COM,Card payment,-186000,500000
2026-12-07 08:00,Budi,Transfer in,250000,750000
`;
const r3 = parseBankCsv(jago);
assert.deepEqual(
  r3.transactions.map((t) => [t.tipe, t.total_harga, t.kategori]),
  [
    ["pengeluaran", 186000, "Hiburan"],
    ["pemasukan", 250000, "Pemasukan"],
  ],
);

// Duplikat: impor ulang file yang sama tidak menambah apa pun
assert.deepEqual(splitDuplicates(r1.transactions, r1.transactions), { fresh: [], duplicates: 2 });
// Dua transaksi identik di file baru, satu sudah tersimpan: hanya satu yang masuk
const krl = r2.transactions[1];
const twice = splitDuplicates([krl, { ...krl }], [{ ...krl, nama_merchant: "  krl commuter   line " }]);
assert.equal(twice.fresh.length, 1);
assert.equal(twice.duplicates, 1);
// Nominal beda bukan duplikat
assert.equal(splitDuplicates([{ ...krl, total_harga: 6000 }], [krl]).fresh.length, 1);

// Tanpa header yang dikenali
assert.ok(parseBankCsv("a,b,c\n1,2,3").error);

// Kategori
assert.equal(categorize("GRABFOOD*KOPI"), "Makanan & Minuman");
assert.equal(categorize("GRAB* A-12345"), "Transportasi");
assert.equal(categorize("ALFAMART CILANDAK"), "Belanja Harian");
assert.equal(categorize("TRANSFER KE TEMAN"), "Lainnya");
assert.equal(categorize("GAJI", "pemasukan"), "Pemasukan");

console.log("csvParser.check: semua lolos");
