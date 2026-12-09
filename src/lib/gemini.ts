// Klien Gemini dan helper respons error. Hanya untuk kode server (route API).

import { GoogleGenAI } from "@google/genai";
import type { ApiError, ApiErrorCode } from "@/types/finance";

export const isMockMode = () => process.env.MOCK_OCR === "true";

export const geminiModel = () => process.env.GEMINI_MODEL || "gemini-3.8-flash";

/** null jika GEMINI_API_KEY belum diisi. */
export function getGemini(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  return apiKey ? new GoogleGenAI({ apiKey }) : null;
}

export function errorResponse(code: ApiErrorCode, error: string, status: number) {
  return Response.json({ error, code } satisfies ApiError, { status });
}

export function missingKeyResponse() {
  return errorResponse(
    "MISSING_API_KEY",
    "GEMINI_API_KEY belum diisi di .env.local. Isi key-nya, atau set MOCK_OCR=true untuk mode demo, lalu restart server.",
    500,
  );
}

/** Ubah error dari SDK Gemini ke respons yang jelas untuk pengguna. */
export function aiErrorResponse(e: unknown) {
  const status = (e as { status?: number })?.status;
  const message = e instanceof Error ? e.message : String(e);
  console.error("[gemini]", message);
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(message)) {
    return errorResponse("RATE_LIMIT", "Kuota API Gemini habis. Tunggu sebentar lalu coba lagi.", 429);
  }
  if (status === 400 && /API key/i.test(message)) {
    return errorResponse("MISSING_API_KEY", "GEMINI_API_KEY tidak valid. Periksa kembali key di .env.local.", 500);
  }
  if (status === 404) {
    return errorResponse(
      "AI_ERROR",
      `Model "${geminiModel()}" tidak ditemukan. Ganti GEMINI_MODEL di .env.local.`,
      502,
    );
  }
  return errorResponse("AI_ERROR", "Layanan AI sedang bermasalah. Coba lagi beberapa saat.", 502);
}
