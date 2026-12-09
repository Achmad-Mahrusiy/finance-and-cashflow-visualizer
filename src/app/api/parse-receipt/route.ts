import { Type } from "@google/genai";
import { EXPENSE_CATEGORIES, type ParseReceiptResponse, type ReceiptExtraction } from "@/types/finance";
import { aiErrorResponse, errorResponse, geminiModel, getGemini, isMockMode, missingKeyResponse } from "@/lib/gemini";
import { validateExtraction } from "@/lib/validate";
import { todayISO } from "@/lib/format";

const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

const RECEIPT_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    terbaca: { type: Type.BOOLEAN, description: "false jika gambar bukan struk, terlalu buram, atau total tidak terlihat" },
    alasan: { type: Type.STRING, nullable: true, description: "Alasan singkat jika terbaca=false" },
    nama_merchant: { type: Type.STRING },
    tanggal: { type: Type.STRING, description: "Format YYYY-MM-DD" },
    total_harga: { type: Type.NUMBER, description: "Total akhir yang dibayar, tanpa pemisah ribuan" },
    mata_uang: { type: Type.STRING, description: "Kode ISO 4217, default IDR" },
    kategori: { type: Type.STRING, enum: [...EXPENSE_CATEGORIES] },
    items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          nama: { type: Type.STRING },
          qty: { type: Type.NUMBER },
          harga: { type: Type.NUMBER, description: "Harga satuan" },
        },
        required: ["nama", "qty", "harga"],
      },
    },
  },
  required: ["terbaca"],
};

function prompt(today: string) {
  return `Kamu adalah sistem OCR untuk struk belanja di Indonesia. Baca gambar struk dan isi JSON sesuai schema.
Aturan:
- Isi terbaca=false dan alasan singkat (Bahasa Indonesia) jika gambar bukan struk, terlalu buram, atau total pembayaran tidak terlihat. Jangan menebak angka yang tidak terlihat.
- tanggal dalam format YYYY-MM-DD. Jika tahun tidak tertulis, gunakan tahun dari tanggal hari ini (${today}).
- total_harga adalah total akhir yang dibayar setelah diskon dan pajak. Pada struk Indonesia titik adalah pemisah ribuan: "Rp 25.000" berarti 25000.
- items berisi nama barang, qty, dan harga satuan. Abaikan baris subtotal, pajak, diskon, tunai, dan kembalian.
- kategori pilih satu: ${EXPENSE_CATEGORIES.join(", ")}.
- mata_uang kode ISO 4217, gunakan IDR jika tidak tertulis.`;
}

function mockReceipt(): ReceiptExtraction {
  return {
    nama_merchant: "Warung Kopi (hasil demo)",
    tanggal: todayISO(),
    total_harga: 62_000,
    mata_uang: "IDR",
    kategori: "Makanan & Minuman",
    items: [
      { nama: "Es Kopi Susu", qty: 2, harga: 22_000 },
      { nama: "Roti Bakar Cokelat", qty: 1, harga: 18_000 },
    ],
  };
}

/** Ambil gambar dari FormData (field "file") atau JSON { image: dataURL atau base64, mimeType }. */
async function readImage(req: Request): Promise<{ data: string; mimeType: string; size: number } | null> {
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const file = (await req.formData()).get("file");
    if (!(file instanceof File)) return null;
    const data = Buffer.from(await file.arrayBuffer()).toString("base64");
    return { data, mimeType: file.type, size: file.size };
  }
  const body = (await req.json()) as { image?: unknown; mimeType?: unknown };
  if (typeof body.image !== "string") return null;
  const match = body.image.match(/^data:([^;]+);base64,(.*)$/);
  const data = match ? match[2] : body.image;
  const mimeType = match ? match[1] : typeof body.mimeType === "string" ? body.mimeType : "";
  return { data, mimeType, size: Math.floor((data.length * 3) / 4) };
}

export async function POST(req: Request) {
  let image: Awaited<ReturnType<typeof readImage>>;
  try {
    image = await readImage(req);
  } catch {
    return errorResponse("INVALID_REQUEST", "Request tidak bisa dibaca. Kirim FormData dengan field 'file'.", 400);
  }
  if (!image) return errorResponse("INVALID_FILE", "Tidak ada gambar struk yang dikirim.", 400);
  if (!ALLOWED_TYPES.includes(image.mimeType)) {
    return errorResponse("INVALID_FILE", "Format gambar harus JPG, PNG, atau WEBP.", 400);
  }
  if (image.size > MAX_BYTES) {
    return errorResponse("INVALID_FILE", "Ukuran gambar maksimal 5 MB.", 400);
  }

  if (isMockMode()) {
    await new Promise((r) => setTimeout(r, 1200)); // supaya indikator loading bisa diuji
    return Response.json({ data: mockReceipt(), mode: "mock" } satisfies ParseReceiptResponse);
  }

  const ai = getGemini();
  if (!ai) return missingKeyResponse();

  const today = todayISO();
  let text: string | undefined;
  try {
    const res = await ai.models.generateContent({
      model: geminiModel(),
      contents: [
        {
          role: "user",
          parts: [{ inlineData: { mimeType: image.mimeType, data: image.data } }, { text: prompt(today) }],
        },
      ],
      config: { responseMimeType: "application/json", responseSchema: RECEIPT_SCHEMA, temperature: 0 },
    });
    text = res.text;
  } catch (e) {
    return aiErrorResponse(e);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text ?? "");
  } catch {
    return errorResponse("BAD_MODEL_OUTPUT", "AI mengembalikan format yang tidak valid. Coba unggah ulang.", 502);
  }

  const raw = parsed as { terbaca?: unknown; alasan?: unknown };
  if (raw.terbaca === false) {
    const alasan = typeof raw.alasan === "string" && raw.alasan ? raw.alasan : "Struk tidak terbaca.";
    return errorResponse("UNREADABLE", `${alasan} Coba foto ulang dengan cahaya cukup dan struk terlihat utuh.`, 422);
  }

  const data = validateExtraction(parsed, today);
  if (!data) {
    return errorResponse(
      "BAD_MODEL_OUTPUT",
      "Total harga tidak terbaca dari struk. Foto ulang bagian total, atau isi manual.",
      502,
    );
  }
  return Response.json({ data, mode: "ai" } satisfies ParseReceiptResponse);
}
