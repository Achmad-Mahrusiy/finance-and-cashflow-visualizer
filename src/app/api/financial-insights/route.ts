import { Type } from "@google/genai";
import type { Insight, InsightsResponse } from "@/types/finance";
import { aiErrorResponse, errorResponse, geminiModel, getGemini, isMockMode, missingKeyResponse } from "@/lib/gemini";
import { validateInsightInput, validateInsights } from "@/lib/validate";
import { ruleBasedInsights } from "@/lib/summary";

const INSIGHTS_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    insights: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          judul: { type: Type.STRING, description: "Maksimal 60 karakter" },
          detail: { type: Type.STRING, description: "1 sampai 2 kalimat dengan angka dan saran konkret" },
          potensi_hemat: { type: Type.NUMBER, nullable: true, description: "Perkiraan rupiah per bulan" },
        },
        required: ["judul", "detail"],
      },
    },
  },
  required: ["insights"],
};

const PROMPT = `Kamu penasihat keuangan pribadi untuk pengguna di Indonesia. Di bawah ini ringkasan pengeluaran bulan ini dan bulan lalu dalam rupiah (JSON).
Tulis tepat 3 poin analisis dan saran penghematan yang spesifik berdasarkan pola belanja pengguna.
Aturan:
- Jika sampai_tanggal terisi, bulan ini masih berjalan dan angka bulan lalu sudah dihitung hanya sampai tanggal yang sama. Sebut perbandingannya sebagai periode yang sama.
- Gunakan HANYA angka yang ada di data. Persentase perubahan sudah dihitung di field perubahan_persen; jangan menghitung atau mengarang persentase lain.
- Setiap detail menyebut angka rupiah dan satu tindakan konkret, contoh: "Kurangi GoFood 2 kali per minggu untuk menghemat sekitar Rp 260.000 per bulan."
- potensi_hemat adalah perkiraan rupiah per bulan dari saran itu, atau null.
- Bahasa Indonesia yang santai tapi jelas. Format rupiah seperti "Rp 1.250.000". Jangan gunakan tanda pisah panjang.

Data:
`;

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return errorResponse("INVALID_REQUEST", "Body harus JSON.", 400);
  }
  const input = validateInsightInput(body);
  if (!input) return errorResponse("INVALID_REQUEST", "Format ringkasan pengeluaran tidak valid.", 400);
  if (input.pengeluaran === 0) {
    return errorResponse("INVALID_REQUEST", "Belum ada pengeluaran di bulan ini untuk dianalisis.", 400);
  }

  if (isMockMode()) {
    await new Promise((r) => setTimeout(r, 800));
    return Response.json({ insights: ruleBasedInsights(input), mode: "mock" } satisfies InsightsResponse);
  }

  const ai = getGemini();
  if (!ai) return missingKeyResponse();

  let text: string | undefined;
  try {
    const res = await ai.models.generateContent({
      model: geminiModel(),
      contents: PROMPT + JSON.stringify(input),
      config: { responseMimeType: "application/json", responseSchema: INSIGHTS_SCHEMA, temperature: 0.4 },
    });
    text = res.text;
  } catch (e) {
    return aiErrorResponse(e);
  }

  let insights: Insight[];
  try {
    insights = validateInsights(JSON.parse(text ?? ""));
  } catch {
    insights = [];
  }
  if (insights.length === 0) {
    return errorResponse("BAD_MODEL_OUTPUT", "AI tidak mengembalikan analisis yang valid. Coba analisis ulang.", 502);
  }
  return Response.json({ insights, mode: "ai" } satisfies InsightsResponse);
}
