import { requireOrganizer } from "@/server/auth/require-organizer";
import { apiErrorResponse } from "@/server/errors/api-error";

type RouteContext = {
  params: Promise<{
    billId: string;
    participantId: string;
  }>;
};

type Decision = "accept" | "reject";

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
  request: Request,
  { params }: RouteContext
) {
  const auth = await requireOrganizer();

  if (!auth.ok) {
    return auth.response;
  }

  try {
    const { billId, participantId } = await params;

    if (!UUID_REGEX.test(billId)) {
      return apiErrorResponse({
        status: 400,
        code: "INVALID_BILL_ID",
        message: "ID tagihan tidak valid.",
      });
    }

    if (!UUID_REGEX.test(participantId)) {
      return apiErrorResponse({
        status: 400,
        code: "INVALID_PARTICIPANT_ID",
        message: "ID peserta tidak valid.",
      });
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return apiErrorResponse({
        status: 400,
        code: "INVALID_REQUEST_BODY",
        message: "Format permintaan tidak valid.",
      });
    }

    if (
      !isRecord(body) ||
      (body.decision !== "accept" && body.decision !== "reject")
    ) {
      return apiErrorResponse({
        status: 400,
        code: "INVALID_DECISION",
        message: "Keputusan harus accept atau reject.",
      });
    }

    const decision = body.decision as Decision;

    const { data, error } = await auth.context.supabase.rpc(
      "review_participant_payment_confirmation",
      {
        p_bill_id: billId,
        p_participant_id: participantId,
        p_decision: decision,
      }
    );

    if (error) {
      const message = error.message ?? "";

      const status =
        message.includes("BILL_NOT_FOUND_OR_FORBIDDEN")
          ? 404
          : message.includes("PAYMENT_NOT_FOUND")
            ? 404
            : message.includes("AUTHENTICATION_REQUIRED")
              ? 401
              : message.includes("BILL_NOT_ACTIVE") ||
                  message.includes("PAYMENT_NOT_WAITING")
                ? 409
                : 500;

      console.error("[Review Participant Confirmation]", {
        billId,
        participantId,
        decision,
        error,
      });

      return apiErrorResponse({
        status,
        code: "PAYMENT_REVIEW_FAILED",
        message:
          status === 409
            ? "Konfirmasi tidak dapat diproses karena status tagihan atau pembayaran sudah berubah."
            : status === 404
              ? "Tagihan atau data pembayaran peserta tidak ditemukan."
              : "Konfirmasi pembayaran gagal diproses.",
      });
    }

    if (
      !isRecord(data) ||
      data.success !== true ||
      data.decision !== decision ||
      data.participantId !== participantId ||
      data.paymentStatus !==
        (decision === "accept" ? "Paid" : "Unpaid")
    ) {
      console.error("[Review Participant Confirmation] Invalid RPC result", {
        billId,
        participantId,
        decision,
        data,
      });

      return apiErrorResponse({
        status: 500,
        code: "INVALID_REVIEW_RESPONSE",
        message: "Respons review pembayaran tidak valid.",
      });
    }

    return Response.json(
      {
        success: true,
        data,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    console.error("[Review Participant Confirmation] Unexpected error", error);

    return apiErrorResponse({
      status: 500,
      code: "PAYMENT_REVIEW_INTERNAL_ERROR",
      message: "Terjadi kesalahan saat memproses konfirmasi pembayaran.",
    });
  }
}