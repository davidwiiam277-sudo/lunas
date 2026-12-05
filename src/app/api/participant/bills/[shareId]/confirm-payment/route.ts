
import { createClient } from "@/lib/supabase/server";
import { hashShareToken } from "@/server/security/share-token";
import { notifyOrganizerOfParticipantPayment } from "@/server/notifications/notify-organizer";

type RouteContext = {
  params: Promise<{ shareId: string }>;
};

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function errorResponse(
  code: string,
  message: string,
  status: number
) {
  return Response.json(
    {
      success: false,
      error: { code, message },
    },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

export async function POST(
  request: Request,
  { params }: RouteContext
) {
  try {
    const { shareId } = await params;

    if (!TOKEN_PATTERN.test(shareId)) {
      return errorResponse(
        "BILL_NOT_FOUND",
        "Tagihan tidak ditemukan.",
        404
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return errorResponse(
        "INVALID_REQUEST",
        "Data konfirmasi tidak valid.",
        400
      );
    }

    if (
      !isRecord(body) ||
      typeof body.participantId !== "string" ||
      !UUID_PATTERN.test(body.participantId)
    ) {
      return errorResponse(
        "INVALID_PARTICIPANT",
        "Peserta belum dipilih atau identitas tidak valid.",
        400
      );
    }

    const tokenHash = hashShareToken(shareId);
    const supabase = await createClient();

    const { data, error } = await supabase.rpc(
      "submit_participant_payment_confirmation",
      {
        p_share_token_hash: tokenHash,
        p_participant_id: body.participantId,
      }
    );

    if (error) {
      const message = error.message ?? "";

      if (message.includes("PROOF_REQUIRED")) {
        return errorResponse(
          "PROOF_REQUIRED",
          "Tagihan ini mewajibkan upload bukti pembayaran.",
          409
        );
      }

      if (message.includes("BILL_NOT_ACTIVE")) {
        return errorResponse(
          "BILL_NOT_ACTIVE",
          "Tagihan ini tidak menerima konfirmasi pembayaran.",
          409
        );
      }

      if (
        message.includes("PARTICIPANT_NOT_FOUND") ||
        message.includes("PAYMENT_NOT_FOUND")
      ) {
        return errorResponse(
          "PARTICIPANT_NOT_FOUND",
          "Data peserta tidak ditemukan.",
          404
        );
      }

      if (message.includes("PAYMENT_NOT_UNPAID")) {
        return errorResponse(
          "PAYMENT_ALREADY_SUBMITTED",
          "Konfirmasi pembayaran sudah pernah dikirim atau status pembayaran telah berubah.",
          409
        );
      }

      if (message.includes("INVALID_SHARE_TOKEN")) {
        return errorResponse(
          "BILL_NOT_FOUND",
          "Tagihan tidak ditemukan atau link tidak valid.",
          404
        );
      }

      console.error(
        "[Participant Payment Confirmation RPC]",
        error
      );

      return errorResponse(
        "PAYMENT_CONFIRMATION_FAILED",
        "Konfirmasi pembayaran gagal dikirim. Silakan coba kembali.",
        409
      );
    }

    if (!isRecord(data) || data.success !== true) {
      return errorResponse(
        "PAYMENT_CONFIRMATION_FAILED",
        "Konfirmasi pembayaran gagal dikirim.",
        409
      );
    }

    await notifyOrganizerOfParticipantPayment({
        shareTokenHash: tokenHash,
        participantId: body.participantId,
        event: "payment_confirmation",
    });

    return Response.json(
      {
        success: true,
        data: {
          participantId: data.participantId,
          status: "Waiting Confirmation",
          confirmedAt: data.confirmedAt,
        },
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error(
      "[Participant Payment Confirmation]",
      error
    );

    return errorResponse(
      "INTERNAL_SERVER_ERROR",
      "Terjadi kesalahan saat mengirim konfirmasi pembayaran.",
      500
    );
  }
}
