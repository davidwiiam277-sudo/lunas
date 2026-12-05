
  import { requireOrganizer } from "@/server/auth/require-organizer";
  import { apiErrorResponse } from "@/server/errors/api-error";

  type BillRow = {
    id: string;
    name: string;
    status: string;
    created_at: string;
  };

  type PaymentRow = {
    bill_id: string;
    participant_id: string;
    status: "Unpaid" | "Waiting Confirmation";
    confirmed_at: string | null;
  };

  type ParticipantRow = {
    id: string;
    name: string;
  };

  type ProofRow = {
    id: string;
    bill_id: string;
    participant_id: string;
    original_file_name: string;
    mime_type: string;
    file_size: number;
    status: string;
  };

  export async function GET() {
    const auth = await requireOrganizer();

    if (!auth.ok) return auth.response;

    const { supabase, user } = auth.context;

    try {
      const { data: bills, error: billsError } = await supabase
        .from("bills")
        .select("id, name, status, created_at")
        .eq("owner_id", user.id)
        .eq("status", "active");

      if (billsError) throw billsError;

      const billRows = (bills ?? []) as BillRow[];
      const billIds = billRows.map((bill) => bill.id);

      if (billIds.length === 0) {
        return Response.json(
          { success: true, data: { activities: [], total: 0 } },
          { headers: { "Cache-Control": "no-store" } }
        );
      }

      const { data: payments, error: paymentsError } = await supabase
        .from("participant_payments")
        .select("bill_id, participant_id, status, confirmed_at")
        .in("bill_id", billIds)
        .in("status", ["Unpaid", "Waiting Confirmation"])
        .order("confirmed_at", { ascending: false, nullsFirst: false });

      if (paymentsError) throw paymentsError;

      const paymentRows = (payments ?? []) as PaymentRow[];

      if (paymentRows.length === 0) {
        return Response.json(
          { success: true, data: { activities: [], total: 0 } },
          { headers: { "Cache-Control": "no-store" } }
        );
      }

      const participantIds = [
        ...new Set(paymentRows.map((payment) => payment.participant_id)),
      ];

      const { data: participants, error: participantsError } = await supabase
        .from("participants")
        .select("id, name")
        .in("id", participantIds);

      if (participantsError) throw participantsError;

      const { data: proofs, error: proofsError } = await supabase
        .from("payment_proofs")
        .select(
          "id, bill_id, participant_id, original_file_name, mime_type, file_size, status"
        )
        .in("bill_id", billIds)
        .in("participant_id", participantIds)
        .eq("status", "Waiting Confirmation");

      if (proofsError) throw proofsError;

      const billMap = new Map(billRows.map((bill) => [bill.id, bill]));
      const participantMap = new Map(
        ((participants ?? []) as ParticipantRow[]).map((p) => [p.id, p])
      );
      const proofMap = new Map(
        ((proofs ?? []) as ProofRow[]).map((proof) => [
          `${proof.bill_id}:${proof.participant_id}`,
          proof,
        ])
      );

      const activities = paymentRows.flatMap((payment) => {
        const bill = billMap.get(payment.bill_id);
        const participant = participantMap.get(payment.participant_id);

        if (!bill || !participant) return [];

        const proof = proofMap.get(
          `${payment.bill_id}:${payment.participant_id}`
        );

        return [{
          billId: bill.id,
          billTitle: bill.name,
          billStatus: bill.status,
          createdAt: bill.created_at,
          participantId: participant.id,
          participantName: participant.name,
          paymentStatus: payment.status,
          confirmedAt: payment.confirmed_at,
          proof: proof
            ? {
                id: proof.id,
                fileName: proof.original_file_name,
                mimeType: proof.mime_type,
                fileSize: proof.file_size,
                status: proof.status,
                fileUrl: `/api/organizer/bills/${bill.id}/payment-proofs/${proof.id}/file`,
              }
            : null,
        }];
      });

      return Response.json(
        {
          success: true,
          data: { activities, total: activities.length },
        },
        {
          headers: { "Cache-Control": "no-store" },
        }
      );
    } catch (error) {
      console.error("Failed to fetch organizer activity.", error);

      return apiErrorResponse({
        status: 500,
        code: "ORGANIZER_ACTIVITY_FETCH_FAILED",
        message: "Gagal memuat aktivitas pembayaran.",
      });
    }
  }
