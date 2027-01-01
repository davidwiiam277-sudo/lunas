import { createAdminClient } from "@/lib/supabase/admin";

import { createClient } from "@/lib/supabase/server";
import { hashShareToken } from "@/server/security/share-token";

type RouteContext = {
  params: Promise<{ shareId: string }>;
};

type ParticipantDTO = {
  id: string;
  name: string;
  isOrganizer: boolean;
};

type AllocationDTO = {
  participantId: string;
  amount: number;
};

type BillItemDTO = {
  id: string;
  name: string;
  unitPrice: number;
  quantity: number;
  participantIds: string[];
  allocations: AllocationDTO[];
};

type BillStatus = "Active" | "Completed";

type PaymentStatus =
  | "Unpaid"
  | "Waiting Confirmation"
  | "Paid";

type ParticipantPaymentDTO = {
  participantId: string;
  status: PaymentStatus;
  confirmedAt: string | null;
  paidAt: string | null;
};

type BillChargesDTO = {
  taxAmount: number;
  serviceChargeAmount: number;
  discountAmount: number;
};

type PaymentDestinationDTO =
  | {
      type: "Bank" | "E-Wallet";
      provider: string;
      accountNumber: string;
      accountHolderName: string;
      details: null;
    }
  | {
      type: "Other";
      provider: null;
      accountNumber: null;
      accountHolderName: null;
      details: string;
    };

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function isRecord(
  value: unknown
): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value)
  );
}

function isSafeInteger(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value)
  );
}

function parseParticipants(
  value: unknown
): ParticipantDTO[] | null {
  if (!Array.isArray(value)) return null;

  const participants: ParticipantDTO[] = [];
  const participantIds = new Set<string>();

  for (const entry of value) {
    if (!isRecord(entry)) return null;

    const { id, name, isOrganizer } = entry;

    if (
      typeof id !== "string" ||
      !id ||
      typeof name !== "string" ||
      typeof isOrganizer !== "boolean" ||
      participantIds.has(id)
    ) {
      return null;
    }

    participantIds.add(id);

    participants.push({
      id,
      name,
      isOrganizer,
    });
  }

  return participants;
}

function parseItems(
  value: unknown,
  participants: ParticipantDTO[]
): BillItemDTO[] | null {
  if (!Array.isArray(value)) return null;

  const participantIds = new Set(
    participants.map((participant) => participant.id)
  );

  const itemIds = new Set<string>();
  const items: BillItemDTO[] = [];

  for (const entry of value) {
    if (!isRecord(entry)) return null;

    const {
      id,
      name,
      unitPrice,
      quantity,
      allocations,
    } = entry;

    if (
      typeof id !== "string" ||
      !id ||
      itemIds.has(id) ||
      typeof name !== "string" ||
      !name ||
      !isSafeInteger(unitPrice) ||
      unitPrice < 0 ||
      !isSafeInteger(quantity) ||
      quantity < 1 ||
      !Array.isArray(allocations)
    ) {
      return null;
    }

    const expectedSubtotal = unitPrice * quantity;

    if (!Number.isSafeInteger(expectedSubtotal)) {
      return null;
    }

    const allocationParticipantIds = new Set<string>();
    const parsedAllocations: AllocationDTO[] = [];

    let allocationTotal = 0;

    for (const allocation of allocations) {
      if (!isRecord(allocation)) return null;

      const { participantId, amount } = allocation;

      if (
        typeof participantId !== "string" ||
        !participantIds.has(participantId) ||
        allocationParticipantIds.has(participantId) ||
        !isSafeInteger(amount) ||
        amount < 0
      ) {
        return null;
      }

      allocationParticipantIds.add(participantId);
      allocationTotal += amount;

      if (!Number.isSafeInteger(allocationTotal)) {
        return null;
      }

      parsedAllocations.push({
        participantId,
        amount,
      });
    }

    if (
      parsedAllocations.length === 0 ||
      allocationTotal !== expectedSubtotal
    ) {
      return null;
    }

    itemIds.add(id);

    items.push({
      id,
      name,
      unitPrice,
      quantity,
      participantIds: parsedAllocations.map(
        (allocation) => allocation.participantId
      ),
      allocations: parsedAllocations,
    });
  }

  return items;
}

function parseCharges(
  value: unknown
): BillChargesDTO | null {
  if (!isRecord(value)) return null;

  const {
    taxAmount,
    serviceChargeAmount,
    discountAmount,
  } = value;

  if (
    !isSafeInteger(taxAmount) ||
    taxAmount < 0 ||
    !isSafeInteger(serviceChargeAmount) ||
    serviceChargeAmount < 0 ||
    !isSafeInteger(discountAmount) ||
    discountAmount < 0
  ) {
    return null;
  }

  return {
    taxAmount,
    serviceChargeAmount,
    discountAmount,
  };
}

function parsePaymentDestination(
  value: unknown
): PaymentDestinationDTO | null | undefined {
  if (value === null) return null;

  if (!isRecord(value)) return undefined;

  if (
    value.type === "Bank" ||
    value.type === "E-Wallet"
  ) {
    if (
      typeof value.provider !== "string" ||
      !value.provider.trim() ||
      typeof value.accountNumber !== "string" ||
      !value.accountNumber.trim() ||
      typeof value.accountHolderName !== "string" ||
      !value.accountHolderName.trim()
    ) {
      return undefined;
    }

    return {
      type: value.type,
      provider: value.provider,
      accountNumber: value.accountNumber,
      accountHolderName: value.accountHolderName,
      details: null,
    };
  }

  if (value.type === "Other") {
    if (
      typeof value.details !== "string" ||
      !value.details.trim()
    ) {
      return undefined;
    }

    return {
      type: "Other",
      provider: null,
      accountNumber: null,
      accountHolderName: null,
      details: value.details,
    };
  }

  return undefined;
}

function parsePayments(
  value: unknown,
  participants: ParticipantDTO[]
): ParticipantPaymentDTO[] | null {
  if (!Array.isArray(value)) return null;

  const participantIds = new Set(
    participants.map((participant) => participant.id)
  );

  const seenParticipantIds = new Set<string>();
  const payments: ParticipantPaymentDTO[] = [];

  for (const entry of value) {
    if (!isRecord(entry)) return null;

    const {
      participantId,
      status,
      confirmedAt,
      paidAt,
    } = entry;

    if (
      typeof participantId !== "string" ||
      !participantIds.has(participantId) ||
      seenParticipantIds.has(participantId) ||
      !["Unpaid", "Waiting Confirmation", "Paid"].includes(
        String(status)
      ) ||
      !(confirmedAt === null || typeof confirmedAt === "string") ||
      !(paidAt === null || typeof paidAt === "string")
    ) {
      return null;
    }

    seenParticipantIds.add(participantId);

    payments.push({
      participantId,
      status: status as PaymentStatus,
      confirmedAt: confirmedAt as string | null,
      paidAt: paidAt as string | null,
    });
  }

  // Setiap peserta harus mempunyai satu status pembayaran.
  if (payments.length !== participants.length) {
    return null;
  }

  return payments;
}

export async function GET(
  _request: Request,
  { params }: RouteContext
) {
  try {
    const { shareId } = await params;

    if (!TOKEN_PATTERN.test(shareId)) {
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

    const tokenHash = hashShareToken(shareId);
    const supabase = await createClient();

    const [
      billResult,
      paymentResult,
    ] = await Promise.all([
      supabase.rpc("get_bill_by_share_token_hash", {
        p_share_token_hash: tokenHash,
      }),
      supabase.rpc(
        "get_bill_payment_data_by_share_token_hash",
        {
          p_share_token_hash: tokenHash,
        }
      ),
    ]);

    if (
      billResult.error ||
      paymentResult.error ||
      !isRecord(billResult.data) ||
      !isRecord(paymentResult.data)
    ) {
      return Response.json(
        {
          success: false,
          error: {
            code: "BILL_NOT_FOUND",
            message:
              "Tagihan tidak ditemukan atau link sudah tidak valid.",
          },
        },
        { status: 404 }
      );
    }

    const {
      billId,
      billTitle,
      date,
      merchant,
      notes,
      status,
      participants: rawParticipants,
      items: rawItems,
    } = billResult.data;

    if (
      typeof billId !== "string" ||
      typeof billTitle !== "string" ||
      !["active", "completed", "Active", "Completed"].includes(
        String(status)
      ) ||
      paymentResult.data.billId !== billId
    ) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_BILL_DATA",
            message: "Data tagihan tidak valid.",
          },
        },
        { status: 500 }
      );
    }

    const participants = parseParticipants(rawParticipants);

    if (!participants) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_PARTICIPANT_DATA",
            message: "Data peserta tidak valid.",
          },
        },
        { status: 500 }
      );
    }

    const items = parseItems(rawItems, participants);

    if (!items || items.length === 0) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_BILL_ITEM_DATA",
            message: "Data item tagihan tidak valid.",
          },
        },
        { status: 500 }
      );
    }

    const paymentData = paymentResult.data;

    if (typeof paymentData.proofRequired !== "boolean") {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_PAYMENT_SETTINGS",
            message: "Pengaturan pembayaran tidak valid.",
          },
        },
        { status: 500 }
      );
    }

    const charges = parseCharges(paymentData.charges);

    if (!charges) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_BILL_CHARGES",
            message: "Rincian biaya tagihan tidak valid.",
          },
        },
        { status: 500 }
      );
    }

    const paymentDestination = parsePaymentDestination(
      paymentData.paymentDestination
    );

    if (paymentDestination === undefined) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_PAYMENT_DESTINATION",
            message: "Tujuan pembayaran tidak valid.",
          },
        },
        { status: 500 }
      );
    }

    const payments = parsePayments(
      paymentData.payments,
      participants
    );

    if (!payments) {
      return Response.json(
        {
          success: false,
          error: {
            code: "INVALID_PAYMENT_STATUS",
            message: "Status pembayaran peserta tidak valid.",
          },
        },
        { status: 500 }
      );
    }

    // Migration 009 exposes the printed tax but predates tax_treatment.
    // Both token-scoped queries above must agree on the bill before reading
    // this one field. Participants only need the tax added to the balance.
    if (charges.taxAmount > 0) {
      const { data, error } = await createAdminClient()
        .from("bill_charges")
        .select("tax_treatment")
        .eq("bill_id", billId)
        .maybeSingle();

      if (error || !data || !["included", "excluded"].includes(data.tax_treatment)) {
        return Response.json(
          {
            success: false,
            error: {
              code: "BILL_TAX_UNAVAILABLE",
              message: "Pajak tagihan belum bisa diperiksa. Coba lagi.",
            },
          },
          { status: 503, headers: { "Cache-Control": "no-store" } }
        );
      }
      if (data.tax_treatment === "included") charges.taxAmount = 0;
    }

    const normalizedStatus: BillStatus =
      String(status).toLowerCase() === "completed"
        ? "Completed"
        : "Active";

    return Response.json(
      {
        success: true,
        data: {
          billId,
          billTitle,
          date: typeof date === "string" ? date : null,
          merchant:
            typeof merchant === "string" ? merchant : null,
          notes: typeof notes === "string" ? notes : null,
          status: normalizedStatus,
          participants,
          items,

          // Data pembayaran dari Migration 009.
          proofRequired: paymentData.proofRequired,
          charges,
          paymentDestination,
          payments,
        },
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch {
    return Response.json(
      {
        success: false,
        error: {
          code: "INTERNAL_SERVER_ERROR",
          message: "Terjadi kesalahan saat memuat tagihan.",
        },
      },
      { status: 500 }
    );
  }
}
