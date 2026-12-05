
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

type RouteContext = {
  params: Promise<{
    billId: string;
  }>;
};

type MarkPaidBody = {
  participantId?: string | null;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

    let body: MarkPaidBody;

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

    const participantId = body.participantId ?? null;

    if (
      participantId !== null &&
      (typeof participantId !== "string" ||
        !UUID_REGEX.test(participantId))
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

    const { data, error } = await supabase.rpc(
      "organizer_mark_participant_paid",
      {
        p_bill_id: billId,
        p_participant_id: participantId,
      }
    );

    if (error) {
      console.error("Failed to mark participant payment as paid.", {
        billId,
        participantId,
        code: error.code,
        message: error.message,
        details: error.details,
      });

      const message = error.message || "";

      const isNotFound =
        message.includes("Bill not found") ||
        message.includes("Participant payment not found");

      return NextResponse.json(
        {
          success: false,
          error: {
            code: isNotFound ? "RESOURCE_NOT_FOUND" : "PAYMENT_UPDATE_FAILED",
            message: isNotFound
              ? "Tagihan atau data pembayaran peserta tidak ditemukan."
              : message || "Gagal memperbarui status pembayaran.",
          },
        },
        { status: isNotFound ? 404 : 400 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          billId,
          participantId,
          updatedCount: data.updatedCount,
          completed: data.completed,
          unpaidCount: data.unpaidCount,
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
    console.error("Unexpected error while updating participant payment.", error);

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
