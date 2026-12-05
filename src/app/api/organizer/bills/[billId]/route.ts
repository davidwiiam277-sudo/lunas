
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

type RouteContext = {
  params: Promise<{ billId: string }>;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  { params }: RouteContext
) {
  let billId = "unknown";

  try {
    const routeParams = await params;
    billId = routeParams.billId;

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

    // Pastikan tagihan memang milik organizer yang sedang login.
    const { data: bill, error: billError } = await supabase
      .from("bills")
      .select("*")
      .eq("id", billId)
      .eq("owner_id", user.id)
      .maybeSingle();

    if (billError) {
      console.error("[LUNAS] Bill query failed:", {
        billId,
        error: billError,
      });

      throw billError;
    }

    if (!bill) {
      return NextResponse.json(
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

    // Ambil seluruh data detail secara paralel.
    const [
      participantsResult,
      itemsResult,
      allocationsResult,
      chargesResult,
      destinationResult,
      paymentsResult,
      proofsResult,
    ] = await Promise.all([
      supabase
        .from("participants")
        .select("*")
        .eq("bill_id", billId)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),

      supabase
        .from("bill_items")
        .select("*")
        .eq("bill_id", billId)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),

      supabase
        .from("bill_item_allocations")
        .select("*")
        .eq("bill_id", billId),

      supabase
        .from("bill_charges")
        .select("*")
        .eq("bill_id", billId)
        .maybeSingle(),

      supabase
        .from("bill_payment_destinations")
        .select("*")
        .eq("bill_id", billId)
        .maybeSingle(),

      supabase
        .from("participant_payments")
        .select("*")
        .eq("bill_id", billId),

      supabase
        .from("payment_proofs")
        .select(
          "id, participant_id, original_file_name, mime_type, file_size, status, uploaded_at, reviewed_at"
        )
        .eq("bill_id", billId)
        .order("uploaded_at", { ascending: false }),
    ]);

    // Identifikasi tabel yang query-nya gagal.
    const queryResults = [
      { name: "participants", error: participantsResult.error },
      { name: "bill_items", error: itemsResult.error },
      {
        name: "bill_item_allocations",
        error: allocationsResult.error,
      },
      { name: "bill_charges", error: chargesResult.error },
      {
        name: "bill_payment_destinations",
        error: destinationResult.error,
      },
      {
        name: "participant_payments",
        error: paymentsResult.error,
      },
      { name: "payment_proofs", error: proofsResult.error },
    ];

    const failedQuery = queryResults.find(
      (result) => result.error !== null
    );

    if (failedQuery?.error) {
      console.error("[LUNAS] Detail query failed:", {
        billId,
        table: failedQuery.name,
        error: failedQuery.error,
      });

      throw failedQuery.error;
    }

    const participants = participantsResult.data ?? [];
    const items = itemsResult.data ?? [];
    const allocations = allocationsResult.data ?? [];
    const payments = paymentsResult.data ?? [];
    const proofs = proofsResult.data ?? [];

    const participantMap = new Map(
      participants.map((participant) => [
        participant.id,
        participant,
      ])
    );

    const paymentMap = new Map(
      payments.map((payment) => [
        payment.participant_id,
        payment,
      ])
    );

    const mappedItems = items.map((item) => {
      const itemAllocations = allocations
        .filter((allocation) => allocation.item_id === item.id)
        .map((allocation) => ({
          id: allocation.id,
          participantId: allocation.participant_id,
          participantName:
            participantMap.get(allocation.participant_id)?.name ?? null,
          amount: allocation.amount,
        }));

      return {
        id: item.id,
        name: item.name,
        quantity: item.quantity,
        unitPrice: item.unit_price,
        sortOrder: item.sort_order,
        total: Number(item.quantity) * Number(item.unit_price),
        allocations: itemAllocations,
        participantIds: itemAllocations.map(
          (allocation) => allocation.participantId
        ),
      };
    });


    const subtotal = items.reduce(
      (total, item) =>
        total + Number(item.quantity) * Number(item.unit_price),
      0
    );

    const taxAmount = Number(chargesResult.data?.tax_amount ?? 0);

    const taxTreatment =
      chargesResult.data?.tax_treatment ?? "excluded";

    const serviceChargeAmount = Number(
      chargesResult.data?.service_charge_amount ?? 0
    );

    const discountAmount = Number(
      chargesResult.data?.discount_amount ?? 0
    );

    // Pajak hanya ditambahkan jika belum termasuk dalam subtotal.
    const appliedTaxAmount =
      taxTreatment === "excluded" ? taxAmount : 0;

    const grandTotal =
      subtotal +
      appliedTaxAmount +
      serviceChargeAmount -
      discountAmount;

    const participantAllocatedTotals = participants.map((participant) => {
      const allocatedTotal = allocations
        .filter(
          (allocation) =>
            allocation.participant_id === participant.id
        )
        .reduce(
          (total, allocation) =>
            total + Number(allocation.amount),
          0
        );

      return {
        participant,
        allocatedTotal,
      };
    });

    // Bagikan grand total secara proporsional berdasarkan subtotal
    // masing-masing peserta. Pembulatan menggunakan sisa terbesar.
    const totalAllocated = participantAllocatedTotals.reduce(
      (total, item) => total + item.allocatedTotal,
      0
    );

    const finalTotalMap = new Map<string, number>();

    if (
      !Number.isSafeInteger(grandTotal) ||
      grandTotal < 0
    ) {
      throw new Error("Total tagihan tidak valid.");
    }

    if (totalAllocated === 0) {
      if (grandTotal !== 0) {
        throw new Error(
          "Total alokasi peserta tidak sesuai dengan total tagihan."
        );
      }

      for (const item of participantAllocatedTotals) {
        finalTotalMap.set(item.participant.id, 0);
      }
    } else {
      const shares = participantAllocatedTotals.map((item) => {
        const exactShare =
          (grandTotal * item.allocatedTotal) / totalAllocated;

        const baseAmount = Math.floor(exactShare);

        return {
          participantId: item.participant.id,
          baseAmount,
          remainder: exactShare - baseAmount,
          sortOrder: item.participant.sort_order,
        };
      });

      const allocatedFinalTotal = shares.reduce(
        (total, share) => total + share.baseAmount,
        0
      );

      let remainingAmount = grandTotal - allocatedFinalTotal;

      const remainderOrder = [...shares].sort(
        (a, b) =>
          b.remainder - a.remainder ||
          a.sortOrder - b.sortOrder ||
          a.participantId.localeCompare(b.participantId)
      );

      for (const share of remainderOrder) {
        if (remainingAmount <= 0) break;

        share.baseAmount += 1;
        remainingAmount -= 1;
      }

      if (remainingAmount !== 0) {
        throw new Error("Pembagian total tagihan gagal.");
      }

      for (const share of shares) {
        finalTotalMap.set(
          share.participantId,
          share.baseAmount
        );
      }
    }

    const mappedParticipants = participantAllocatedTotals.map(
      ({ participant, allocatedTotal }) => {
        const payment = paymentMap.get(participant.id);

        return {
          id: participant.id,
          name: participant.name,
          isOrganizer: participant.is_organizer,
          sortOrder: participant.sort_order,
          payment: payment
            ? {
                id: payment.id,
                status: payment.status,
                confirmedAt: payment.confirmed_at,
                paidAt: payment.paid_at,
                updatedAt: payment.updated_at,
              }
            : null,
          allocatedTotal,
          finalTotal: finalTotalMap.get(participant.id) ?? allocatedTotal,
        };
      }
    );

    const mappedProofs = proofs.map((proof) => ({
      id: proof.id,
      participantId: proof.participant_id,
      participantName:
        participantMap.get(proof.participant_id)?.name ?? null,
      fileName: proof.original_file_name,
      mimeType: proof.mime_type,
      fileSize: proof.file_size,
      status: proof.status,
      uploadedAt: proof.uploaded_at,
      reviewedAt: proof.reviewed_at,
      fileUrl:
        `/api/organizer/bills/${billId}/payment-proofs/${proof.id}/file`,
    }));

    return NextResponse.json(
      {
        success: true,
        data: {
          bill: {
            id: bill.id,
            name: bill.name,
            status:
              bill.status === "active"
                ? "Active"
                : bill.status === "completed"
                  ? "Completed"
                  : bill.status,
            date: bill.bill_date,
            merchant: bill.merchant,
            notes: bill.notes,
            splitEvenlyEnabled: bill.split_evenly_enabled,
            proofRequired: bill.proof_required,
            createdAt: bill.created_at,
            sharedAt: bill.shared_at,
          },
          participants: mappedParticipants,
          items: mappedItems,
          charges: chargesResult.data
            ? {
                taxAmount: Number(chargesResult.data.tax_amount ?? 0),
                taxTreatment:
                  chargesResult.data.tax_treatment ?? "excluded",
                serviceChargeAmount: Number(
                  chargesResult.data.service_charge_amount ?? 0
                ),
                discountAmount: Number(
                  chargesResult.data.discount_amount ?? 0
                ),
              }
            : {
                taxAmount: 0,
                taxTreatment: "excluded",
                serviceChargeAmount: 0,
                discountAmount: 0,
              },
          paymentDestination: destinationResult.data
            ? {
                type: destinationResult.data.destination_type,
                provider: destinationResult.data.provider,
                accountNumber: destinationResult.data.account_number,
                accountHolderName:
                  destinationResult.data.account_holder_name,
                details: destinationResult.data.other_details,
              }
            : null,
          proofs: mappedProofs,
        },
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error: unknown) {
    console.error("[GET ORGANIZER BILL DETAIL ERROR]", {
      billId,
      error,
    });

    return NextResponse.json(
      {
        success: false,
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Gagal memuat detail tagihan.",
        },
      },
      { status: 500 }
    );
  }
}
