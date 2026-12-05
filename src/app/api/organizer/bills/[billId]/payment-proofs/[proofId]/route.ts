
import { createClient } from "@/lib/supabase/server";

type RouteContext = {
  params: Promise<{
    billId: string;
    proofId: string;
  }>;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type Decision = "accept" | "reject";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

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

export async function PATCH(
  request: Request,
  { params }: RouteContext
) {
  try {
    const { billId, proofId } = await params;

    if (!UUID_REGEX.test(billId)) {
      return errorResponse(
        "INVALID_BILL_ID",
        "ID tagihan tidak valid.",
        400
      );
    }

    if (!UUID_REGEX.test(proofId)) {
      return errorResponse(
        "INVALID_PROOF_ID",
        "ID bukti pembayaran tidak valid.",
        400
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return errorResponse(
        "INVALID_JSON",
        "Format permintaan tidak valid.",
        400
      );
    }

    if (!isRecord(body)) {
      return errorResponse(
        "INVALID_REQUEST",
        "Data permintaan tidak valid.",
        400
      );
    }

    const decision = body.decision;

    if (decision !== "accept" && decision !== "reject") {
      return errorResponse(
        "INVALID_DECISION",
        "Keputusan harus accept atau reject.",
        400
      );
    }

    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return errorResponse(
        "UNAUTHORIZED",
        "Silakan login terlebih dahulu.",
        401
      );
    }

    const { data, error } = await supabase.rpc(
      "review_participant_payment_proof",
      {
        p_bill_id: billId,
        p_proof_id: proofId,
        p_decision: decision as Decision,
      }
    );

    if (error) {
      console.error("[Review Payment Proof] RPC failed", {
        billId,
        proofId,
        decision,
        userId: user.id,
        code: error.code,
        message: error.message,
      });

      const message =
        error.message || "Bukti pembayaran gagal diproses.";

      const status =
        error.code === "42501"
          ? 403
          : error.code === "P0002"
            ? 404
            : error.code === "P0001"
              ? 409
              : 500;

      return errorResponse(
        "PAYMENT_PROOF_REVIEW_FAILED",
        message,
        status
      );
    }

    if (!isRecord(data) || data.success !== true) {
      console.error("[Review Payment Proof] Unexpected RPC response", {
        billId,
        proofId,
        decision,
        data,
      });

      return errorResponse(
        "INVALID_RPC_RESPONSE",
        "Respons pemrosesan bukti pembayaran tidak valid.",
        500
      );
    }

    const expectedPaymentStatus =
      decision === "accept" ? "Paid" : "Unpaid";

    if (
      data.decision !== decision ||
      data.paymentStatus !== expectedPaymentStatus ||
      data.completed !== false
    ) {
      console.error("[Review Payment Proof] Unexpected RPC result", {
        billId,
        proofId,
        decision,
        data,
      });

      return errorResponse(
        "UNEXPECTED_REVIEW_RESULT",
        "Hasil pemrosesan bukti pembayaran tidak sesuai.",
        500
      );
    }

    if (
      decision === "reject" &&
      data.storageCleanupQueued !== true
    ) {
      console.error("[Review Payment Proof] Cleanup was not queued", {
        billId,
        proofId,
        data,
      });

      return errorResponse(
        "STORAGE_CLEANUP_NOT_QUEUED",
        "Bukti ditolak, tetapi antrean penghapusan file belum terkonfirmasi.",
        500
      );
    }

    return Response.json(
      {
        success: true,
        data,
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error("[Review Payment Proof] PATCH failed", error);

    return errorResponse(
      "INTERNAL_SERVER_ERROR",
      "Terjadi kesalahan saat memproses bukti pembayaran.",
      500
    );
  }
}
