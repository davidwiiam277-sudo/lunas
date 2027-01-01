import { createAdminClient } from "@/lib/supabase/admin";
import { requireOrganizer } from "@/server/auth/require-organizer";
import { apiErrorResponse } from "@/server/errors/api-error";
import {
  extractRawTextWithOcrSpace,
  OcrSpaceError,
} from "@/server/ocr/ocr-space";
import { parseReceiptWithGemini } from "@/server/ai/gemini-receipt-parser";
import type { SupabaseClient } from "@supabase/supabase-js";

const MAX_FILE_SIZE = 1_000_000;
const OCR_QUOTA_LIMIT = 10;

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
]);

type OcrQuotaResponse = {
  success?: boolean;
  limit: number;
  used: number;
  remaining: number;
  monthStart: string;
};

type OcrQuotaRpcResult =
  | OcrQuotaResponse
  | OcrQuotaResponse[]
  | null;

function isValidImageSignature(
  bytes: Uint8Array,
  mimeType: string,
): boolean {
  if (mimeType === "image/jpeg") {
    return (
      bytes.length >= 3 &&
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff
    );
  }

  if (mimeType === "image/png") {
    const signature = [
      0x89, 0x50, 0x4e, 0x47,
      0x0d, 0x0a, 0x1a, 0x0a,
    ];

    return (
      bytes.length >= signature.length &&
      signature.every(
        (byte, index) => bytes[index] === byte,
      )
    );
  }

  return false;
}

function getSafeFileName(fileName: string): string {
  const normalized = fileName
    .replace(/\\/g, "/")
    .split("/")
    .pop()
    ?.replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();

  return (normalized || "receipt").slice(0, 120);
}

function errorResponse(
  code: string,
  message: string,
  status: number,
) {
  return apiErrorResponse({
    status,
    code,
    message,
  });
}

function getQuotaRow(
  data: OcrQuotaRpcResult,
): OcrQuotaResponse | null {
  const row = Array.isArray(data) ? data[0] : data;

  if (!row || typeof row !== "object") {
    return null;
  }

  if (
    typeof row.limit !== "number" ||
    typeof row.used !== "number" ||
    typeof row.remaining !== "number" ||
    typeof row.monthStart !== "string"
  ) {
    return null;
  }

  if (
    row.limit !== OCR_QUOTA_LIMIT ||
    row.used < 0 ||
    row.remaining < 0 ||
    row.remaining > row.limit ||
    row.used + row.remaining !== row.limit
  ) {
    return null;
  }

  return row;
}

function quotaExhaustedResponse(
  quota?: OcrQuotaResponse,
) {
  return Response.json(
    {
      success: false,
      error: {
        code: "OCR_QUOTA_EXHAUSTED",
        message:
          "Kuota OCR bulan ini sudah habis. Kamu bisa menggunakan Input Manual.",
      },
      data: {
        remaining: 0,
        limit: quota?.limit ?? OCR_QUOTA_LIMIT,
        used: quota?.used ?? OCR_QUOTA_LIMIT,
      },
    },
    {
      status: 429,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}

function getGeminiError(error: unknown): {
  code: string;
  message: string;
  status: number;
} {
  const code =
    error instanceof Error ? error.message : "";

  switch (code) {
    case "GEMINI_NOT_CONFIGURED":
      return {
        code,
        message: "Layanan AI Parsing belum dikonfigurasi.",
        status: 503,
      };

    case "GEMINI_RATE_LIMIT":
      return {
        code,
        message:
          "Layanan AI sedang mencapai batas penggunaan. Silakan coba kembali beberapa saat lagi.",
        status: 429,
      };

    case "GEMINI_SERVICE_UNAVAILABLE":
    case "GEMINI_NETWORK_ERROR":
      return {
        code,
        message:
          "Layanan AI sedang mengalami gangguan. Silakan coba kembali beberapa saat lagi.",
        status: 503,
      };

    case "GEMINI_AUTH_ERROR":
      return {
        code,
        message: "Konfigurasi autentikasi AI tidak valid.",
        status: 503,
      };

    case "GEMINI_TIMEOUT":
      return {
        code,
        message:
          "Proses AI Parsing terlalu lama. Silakan coba kembali.",
        status: 504,
      };

    case "OCR_EMPTY_TEXT":
      return {
        code,
        message:
          "Teks struk tidak berhasil dibaca. Coba gunakan foto yang lebih jelas.",
        status: 422,
      };

    default:
      return {
        code: code.startsWith("GEMINI_")
          ? code
          : "GEMINI_PARSING_FAILED",
        message:
          "Teks struk berhasil dibaca, tetapi belum berhasil diubah menjadi data tagihan. Silakan coba kembali atau input manual.",
        status: 502,
      };
  }
}

async function getMonthlyOcrQuota(
  supabase: SupabaseClient,
): Promise<OcrQuotaResponse> {
  const { data, error } = await supabase.rpc(
    "get_ocr_quota",
  );

  if (error) {
    console.error("[OCR Quota] Get quota failed:", error);
    throw new Error("OCR_QUOTA_SERVICE_UNAVAILABLE");
  }

  const quota = getQuotaRow(
    data as OcrQuotaRpcResult,
  );

  if (!quota) {
    console.error(
      "[OCR Quota] Invalid response:",
      data,
    );

    throw new Error("OCR_QUOTA_INVALID_RESPONSE");
  }

  return quota;
}

export async function POST(request: Request) {
  const auth = await requireOrganizer();

  if (!auth.ok) {
    return auth.response;
  }

  if (auth.context.identityType === "anonymous") {
    return errorResponse(
      "GOOGLE_ACCOUNT_REQUIRED",
      "Masuk ke akunmu untuk menggunakan Scan Receipt.",
      403,
    );
  }

  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return errorResponse("FORBIDDEN", "Permintaan tidak valid.", 403);
  }
  const account = auth.context.user.id;
  const lease = crypto.randomUUID();
  let reserved = false;
  try {
    // 1. CEK KUOTA SEBELUM PROSES OCR

    const quota = await getMonthlyOcrQuota(
      auth.context.supabase,
    );

    if (quota.remaining <= 0) {
      return quotaExhaustedResponse(quota);
    }

    // 2. VALIDASI FILE

    const contentType =
      request.headers.get("content-type") ?? "";

    if (!contentType.includes("multipart/form-data")) {
      return errorResponse(
        "INVALID_CONTENT_TYPE",
        "Format permintaan tidak valid.",
        400,
      );
    }

    const formData = await request.formData();
    const fileEntries = formData.getAll("file");

    if (
      fileEntries.length !== 1 ||
      !(fileEntries[0] instanceof File)
    ) {
      return errorResponse(
        "INVALID_FILE",
        "Unggah tepat satu gambar struk.",
        400,
      );
    }

    const file = fileEntries[0];

    if (
      file.size <= 0 ||
      file.size > MAX_FILE_SIZE
    ) {
      return errorResponse(
        "INVALID_FILE_SIZE",
        "Ukuran gambar maksimal 1 MB.",
        400,
      );
    }

    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return errorResponse(
        "INVALID_FILE_TYPE",
        "Format gambar harus JPEG atau PNG.",
        400,
      );
    }

    const fileBytes = new Uint8Array(
      await file.arrayBuffer(),
    );

    if (
      fileBytes.byteLength !== file.size ||
      !isValidImageSignature(fileBytes, file.type)
    ) {
      return errorResponse(
        "INVALID_FILE_CONTENT",
        "Isi file tidak sesuai dengan format gambar.",
        400,
      );
    }

    // Serialize calls across instances and recheck quota inside the slot.
    const slot = await createAdminClient().rpc("reserve_ocr_slot", { account, lease });
    if (slot.error) throw new Error("OCR_QUOTA_SERVICE_UNAVAILABLE");
    if (slot.data !== true) {
      return errorResponse("OCR_BUSY", "Tunggu sebentar sebelum mencoba lagi.", 429);
    }
    reserved = true;
    const current = await getMonthlyOcrQuota(auth.context.supabase);
    if (current.remaining <= 0) return quotaExhaustedResponse(current);

    // 3. OCR SPACE

    const ocrResult = await extractRawTextWithOcrSpace({
      file: fileBytes,
      mimeType: file.type as "image/jpeg" | "image/png",
      fileName: getSafeFileName(file.name),
    });

    if (!ocrResult.rawText.trim()) {
      return errorResponse(
        "OCR_NO_TEXT",
        "Teks struk tidak berhasil dibaca. Coba gunakan foto yang lebih jelas.",
        422,
      );
    }

    // 4. GEMINI RECEIPT PARSING

    let parsedReceipt;

    console.info("[OCR Layout]", {
      hasOverlay: ocrResult.hasOverlay,
      lineCount: ocrResult.lines.length,
      wordCount: ocrResult.lines.reduce(
        (total, line) => total + line.words.length,
        0,
      ),
    });

    try {
      parsedReceipt = await parseReceiptWithGemini({
        rawText: ocrResult.rawText,
        lines: ocrResult.lines,
        image: {
          mimeType: file.type as "image/jpeg" | "image/png",
          bytes: fileBytes,
        },
      });
    } catch (error) {
      console.error("[AI Parsing]", {
        message:
          error instanceof Error
            ? error.message
            : "Unknown Gemini error",
        stack:
          error instanceof Error
            ? error.stack
            : undefined,
      });

      const failure = getGeminiError(error);

      return Response.json(
        {
          success: false,
          error: {
            code: failure.code,
            message: failure.message,
          },
          data: {
            rawText: ocrResult.rawText,
            engine: ocrResult.engine,
            parsed: false,
          },
        },
        {
          status: failure.status,
          headers: {
            "Cache-Control": "no-store",
          },
        },
      );
    }

    // 5. POTONG KUOTA SETELAH PARSING BERHASIL

    const { data: consumeData, error: consumeError } =
      await auth.context.supabase.rpc(
        "consume_ocr_quota",
      );

    if (consumeError) {
      console.error(
        "[OCR Quota] Consume quota failed:",
        consumeError,
      );

      return errorResponse(
        "OCR_QUOTA_SERVICE_UNAVAILABLE",
        "Kuota Scan Receipt gagal diperbarui. Silakan coba kembali.",
        503,
      );
    }

    const consumedQuota = getQuotaRow(
      consumeData as OcrQuotaRpcResult,
    );

    if (!consumedQuota) {
      console.error(
        "[OCR Quota] Invalid consume response:",
        consumeData,
      );

      return errorResponse(
        "OCR_QUOTA_INVALID_RESPONSE",
        "Kuota Scan Receipt gagal diperbarui. Silakan coba kembali.",
        503,
      );
    }

    if (consumedQuota.success !== true) {
      return quotaExhaustedResponse(consumedQuota);
    }

    // 6. KEMBALIKAN HASIL OCR

    return Response.json(
      {
        success: true,
        data: {
          rawText: ocrResult.rawText,
          engine: ocrResult.engine,
          processingTimeMs: ocrResult.processingTimeMs,
          parsed: true,
          parsedReceipt,
          quota: {
            remaining: consumedQuota.remaining,
            limit: consumedQuota.limit,
          },
        },
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    if (
      error instanceof Error &&
      (
        error.message === "OCR_QUOTA_SERVICE_UNAVAILABLE" ||
        error.message === "OCR_QUOTA_INVALID_RESPONSE"
      )
    ) {
      console.error("[OCR Quota]", error.message);

      return errorResponse(
        error.message,
        "Kuota Scan Receipt sedang tidak dapat diperiksa. Silakan coba kembali.",
        503,
      );
    }

    if (error instanceof OcrSpaceError) {
      const status =
        error.code === "OCR_NOT_CONFIGURED"
          ? 503
          : error.code === "OCR_TIMEOUT"
            ? 504
            : error.code === "OCR_PROVIDER_UNAVAILABLE"
              ? 503
              : error.code === "OCR_FILE_TOO_LARGE" ||
                  error.code === "OCR_UNSUPPORTED_FILE_TYPE" ||
                  error.code === "OCR_INVALID_FILE" ||
                  error.code === "OCR_EMPTY_FILE"
                ? 400
                : 502;

      console.error("[OCR API]", {
        code: error.code,
        message: error.message,
      });

      return errorResponse(
        error.code,
        error.code === "OCR_NOT_CONFIGURED"
          ? "Layanan Scan Receipt belum dikonfigurasi."
          : error.code === "OCR_TIMEOUT"
            ? "Proses pembacaan struk terlalu lama. Silakan coba kembali."
            : error.code === "OCR_NO_TEXT"
              ? "Teks struk tidak berhasil dibaca. Coba gunakan foto yang lebih jelas."
              : "Gagal membaca struk. Silakan coba kembali.",
        status,
      );
    }

    console.error("[OCR API] Unexpected error", error);

    return errorResponse(
      "OCR_INTERNAL_ERROR",
      "Terjadi kesalahan saat memproses gambar struk.",
      500,
    );
  } finally {
    if (reserved) {
      try {
        const { error } = await createAdminClient().from("ocr_scan_slots")
          .update({ busy_until: new Date(0).toISOString() })
          .eq("account_id", account).eq("lease_id", lease);
        if (error) console.warn("[OCR] Slot release deferred");
      } catch {
        console.warn("[OCR] Slot will expire automatically");
      }
    }
  }
}
