
import { createClient } from "@/lib/supabase/server";

type RouteContext = {
  params: Promise<{ billId: string }>;
};

export async function GET(
  _request: Request,
  { params }: RouteContext
) {
  try {
    const { billId } = await params;
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return Response.json(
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

    const { data: bill, error: billError } = await supabase
      .from("bills")
      .select("id, owner_id, status")
      .eq("id", billId)
      .eq("owner_id", user.id)
      .maybeSingle();

    if (billError || !bill) {
      return Response.json(
        {
          success: false,
          error: {
            code: "BILL_NOT_FOUND",
            message: "Tagihan tidak ditemukan.",
          },
        },
        { status: 404 }
      );
    }

    const { data: proofs, error: proofError } = await supabase
      .from("payment_proofs")
      .select(
        "id, participant_id, original_file_name, mime_type, file_size, status"
      )
      .eq("bill_id", billId)
      .order("id", { ascending: false });

    if (proofError) {
      throw proofError;
    }

    const participantIds = [
      ...new Set(
        (proofs ?? []).map((proof) => proof.participant_id)
      ),
    ];

    const { data: participants, error: participantError } =
      participantIds.length > 0
        ? await supabase
            .from("participants")
            .select("id, name")
            .eq("bill_id", billId)
            .in("id", participantIds)
        : { data: [], error: null };

    if (participantError) {
      throw participantError;
    }

    const participantMap = new Map(
      (participants ?? []).map((participant) => [
        participant.id,
        participant.name,
      ])
    );

    return Response.json(
      {
        success: true,
        data: {
          billId,
          billStatus: bill.status,
          proofs: (proofs ?? []).map((proof) => ({
            id: proof.id,
            participantId: proof.participant_id,
            participantName:
              participantMap.get(proof.participant_id) ?? null,
            fileName: proof.original_file_name,
            mimeType: proof.mime_type,
            fileSize: proof.file_size,
            status: proof.status,
            fileUrl:
              `/api/organizer/bills/${billId}/payment-proofs/${proof.id}/file`,
          })),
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
    console.error("[Organizer Payment Proof List]", error);

    return Response.json(
      {
        success: false,
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Gagal memuat bukti pembayaran.",
        },
      },
      { status: 500 }
    );
  }
}
