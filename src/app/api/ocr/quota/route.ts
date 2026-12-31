import { NextResponse } from "next/server";

import { requireOrganizer } from "@/server/auth/require-organizer";

const OCR_QUOTA_LIMIT = 10;

export async function GET() {
  const auth = await requireOrganizer();

  if (!auth.ok) {
    return auth.response;
  }

  if (auth.context.identityType === "anonymous") {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "GOOGLE_ACCOUNT_REQUIRED",
          message: "Login diperlukan untuk menggunakan Scan Receipt.",
        },
      },
      {
        status: 403,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const { data, error } = await auth.context.supabase.rpc("get_ocr_quota");

  if (error) {
    console.error("[OCR QUOTA] Failed to get quota:", error);

    return NextResponse.json(
      {
        success: false,
        error: {
          code: "OCR_QUOTA_UNAVAILABLE",
          message:
            error.code === "42501"
              ? "Kuota belum bisa diakses akun ini. Coba masuk lewat tombol Google."
              : "Kuota sementara belum tersedia. Coba lagi sebentar.",
        },
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  const quota = Array.isArray(data) ? data[0] : data;

  if (
    !quota ||
    typeof quota !== "object" ||
    typeof quota.limit !== "number" ||
    typeof quota.used !== "number" ||
    typeof quota.remaining !== "number" ||
    quota.limit !== OCR_QUOTA_LIMIT ||
    quota.used < 0 ||
    quota.remaining < 0 ||
    quota.remaining > quota.limit ||
    quota.used + quota.remaining !== quota.limit
  ) {
    console.error("[OCR QUOTA] Invalid RPC response:", data);

    return NextResponse.json(
      {
        success: false,
        error: {
          code: "OCR_QUOTA_INVALID_RESPONSE",
          message: "Data kuota OCR tidak valid. Silakan coba kembali.",
        },
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  return NextResponse.json(
    {
      success: true,
      data: {
        remaining: quota.remaining,
        limit: quota.limit,
      },
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    },
  );
}
