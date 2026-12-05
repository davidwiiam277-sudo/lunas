
import { requireOrganizer } from "@/server/auth/require-organizer";
import { apiErrorResponse } from "@/server/errors/api-error";

type RouteContext = {
  params: Promise<{
    billId: string;
  }>;
};

type RequestBody = {
  participantId?: string | null;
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

function noStoreHeaders() {
  return {
    "Cache-Control": "no-store",
  };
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
    const { billId } = await params;

    if (!UUID_REGEX.test(billId)) {
      return apiErrorResponse({
        status: 400,
        code: "INVALID_BILL_ID",
        message: "ID tagihan tidak valid.",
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

    if (!isRecord(body)) {
      return apiErrorResponse({
        status: 400,
        code: "INVALID_REQUEST_BODY",
        message: "Format permintaan tidak valid.",
      });
    }

    const participantId = body.participantId;

    if (
      participantId !== undefined &&
      participantId !== null &&
      (
        typeof participantId !== "string" ||
        !UUID_REGEX.test(participantId)
      )
    ) {
      return apiErrorResponse({
        status: 400,
        code: "INVALID_PARTICIPANT_ID",
        message: "ID peserta tidak valid.",
      });
    }

    const { data, error } = await auth.context.supabase.rpc(
      "organizer_mark_participant_paid",
      {
        p_bill_id: billId,
        p_participant_id: participantId ?? null,
      }
    );

    if (error) {
      console.error(
        "[LUNAS] Failed to mark participant as paid.",
        {
          billId,
          participantId: participantId ?? null,
          error,
        }
      );

      return apiErrorResponse({
        status: 409,
        code: "MARK_PAYMENT_FAILED",
        message:
          "Status pembayaran tidak dapat diperbarui. Periksa status tagihan dan peserta.",
      });
    }

    if (!isRecord(data)) {
      console.error(
        "[LUNAS] Unexpected mark-paid RPC response.",
        data
      );

      return apiErrorResponse({
        status: 500,
        code: "INVALID_PAYMENT_RESPONSE",
        message: "Respons pembaruan pembayaran tidak valid.",
      });
    }

    return Response.json(
      {
        success: true,
        data: {
          billId:
            typeof data.billId === "string"
              ? data.billId
              : billId,
          participantId:
            typeof data.participantId === "string"
              ? data.participantId
              : participantId ?? null,
          updatedCount:
            typeof data.updatedCount === "number"
              ? data.updatedCount
              : 0,
          completed: data.completed === true,
          unpaidCount:
            typeof data.unpaidCount === "number"
              ? data.unpaidCount
              : 0,
        },
      },
      {
        status: 200,
        headers: noStoreHeaders(),
      }
    );
  } catch (error) {
    console.error(
      "[LUNAS] Unexpected error while marking payment as paid.",
      error
    );

    return apiErrorResponse({
      status: 500,
      code: "MARK_PAYMENT_INTERNAL_ERROR",
      message:
        "Terjadi kesalahan saat memperbarui status pembayaran.",
    });
  }
}
