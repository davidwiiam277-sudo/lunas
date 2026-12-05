
import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import { decryptShareToken } from "@/server/security/share-token";

type RouteContext = {
  params: Promise<{
    billId: string;
  }>;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

export async function PATCH(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const { billId } = await context.params;

    if (!UUID_REGEX.test(billId)) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "INVALID_BILL_ID",
            message: "ID tagihan tidak valid.",
          },
        },
        { status: 400 }
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "INVALID_REQUEST_BODY",
            message: "Format request tidak valid.",
          },
        },
        { status: 400 }
      );
    }

    if (
      !isRecord(body) ||
      typeof body.participantId !== "string" ||
      !UUID_REGEX.test(body.participantId)
    ) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "INVALID_PARTICIPANT_ID",
            message: "ID peserta tidak valid.",
          },
        },
        { status: 400 }
      );
    }

    const participantId = body.participantId;
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        {
          success: false,
          error: {
            code: "UNAUTHORIZED",
            message: "Silakan login terlebih dahulu.",
          },
        },
        { status: 401 }
      );
    }

    // Retrieve the organizer-owned share token.
    const {
      data: ciphertext,
      error: tokenError,
    } = await supabase.rpc(
      "get_owned_bill_share_token_ciphertext",
      {
        p_bill_id: billId,
      }
    );

    if (
      tokenError ||
      typeof ciphertext !== "string" ||
      !ciphertext
    ) {
      console.error(
        "[LUNAS] Failed to retrieve share token ciphertext.",
        {
          billId,
          message: tokenError?.message,
        }
      );

      return NextResponse.json(
        {
          success: false,
          error: {
            code: "SHARE_TOKEN_UNAVAILABLE",
            message: "Share link tagihan tidak dapat dipulihkan.",
          },
        },
        { status: 409 }
      );
    }

    const rawToken = await decryptShareToken(ciphertext);

    const shareTokenHash = createHash("sha256")
      .update(rawToken)
      .digest("hex");

    // Correct only the selected participant.
    const {
      data,
      error,
    } = await supabase.rpc(
      "organizer_correct_participant_payment",
      {
        p_bill_id: billId,
        p_participant_id: participantId,
        p_share_token_hash: shareTokenHash,
      }
    );

    if (error) {
      console.error(
        "[LUNAS] Failed to correct participant payment.",
        {
          billId,
          participantId,
          code: error.code,
          message: error.message,
        }
      );

      const message = error.message || "";

      const isNotFound =
        message.includes("Bill not found") ||
        message.includes("Paid participant payment not found") ||
        message.includes("Participant not found");

      return NextResponse.json(
        {
          success: false,
          error: {
            code: isNotFound
              ? "RESOURCE_NOT_FOUND"
              : "PAYMENT_CORRECTION_FAILED",
            message: isNotFound
              ? "Tagihan atau pembayaran peserta tidak ditemukan."
              : "Status pembayaran tidak dapat dikoreksi. Periksa kembali status tagihan dan peserta.",
          },
        },
        { status: isNotFound ? 404 : 409 }
      );
    }

    if (
      !isRecord(data) ||
      data.success !== true ||
      data.billId !== billId.toLowerCase() ||
      data.participantId !== participantId.toLowerCase() ||
      data.paymentStatus !== "Unpaid" ||
      data.billStatus !== "active" ||
      typeof data.shareLinkReactivated !== "boolean" ||
      typeof data.storageCleanupQueued !== "boolean"
    ) {
      console.error(
        "[LUNAS] Unexpected payment correction response.",
        data
      );

      return NextResponse.json(
        {
          success: false,
          error: {
            code: "INVALID_CORRECTION_RESPONSE",
            message: "Respons koreksi pembayaran tidak valid.",
          },
        },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          billId,
          participantId,
          billStatus: "active",
          paymentStatus: "Unpaid",
          shareLinkReactivated: data.shareLinkReactivated,
          storageCleanupQueued: data.storageCleanupQueued,
        },
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );

  } catch (error) {
    console.error(
      "[LUNAS] Unexpected payment correction error.",
      error
    );

    return NextResponse.json(
      {
        success: false,
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Terjadi kesalahan pada server.",
        },
      },
      { status: 500 }
    );
  }
}
