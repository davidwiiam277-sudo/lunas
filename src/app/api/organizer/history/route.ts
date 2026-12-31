import { NextRequest } from "next/server";

import { requireOrganizer } from "@/server/auth/require-organizer";
import { apiErrorResponse } from "@/server/errors/api-error";
type BillStatus = "draft" | "active" | "completed";
type StatusFilter = "all" | BillStatus;
type DateSort = "newest" | "oldest";

type OrganizerHistoryBill = {
  id: string;
  name: string;
  status: string;
  bill_date: string | null;
  created_at: string;
  updated_at: string;
  shared_at: string | null;
  completed_at: string | null;
  bill_items: { quantity: number; unit_price: number }[];
  bill_charges: {
    tax_amount: number;
    tax_treatment: string;
    service_charge_amount: number;
    discount_amount: number;
  } | null;
  participants: {
    is_organizer: boolean;
    participant_payments: { status: string } | { status: string }[] | null;
  }[];
};

const VALID_STATUSES: StatusFilter[] = ["all", "draft", "active", "completed"];

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isBillStatus(value: string): value is BillStatus {
  return value === "draft" || value === "active" || value === "completed";
}

function noStoreHeaders() {
  return {
    "Cache-Control": "no-store",
  };
}

export async function GET(request: NextRequest) {
  const auth = await requireOrganizer();

  if (!auth.ok) {
    return auth.response;
  }

  try {
    const { searchParams } = new URL(request.url);

    const rawStatus = (searchParams.get("status") ?? "all").toLowerCase();

    const rawSort = (searchParams.get("sort") ?? "newest").toLowerCase();

    if (!VALID_STATUSES.includes(rawStatus as StatusFilter)) {
      return apiErrorResponse({
        status: 400,
        code: "INVALID_HISTORY_FILTER",
        message: "Filter History tidak valid.",
      });
    }

    if (rawSort !== "newest" && rawSort !== "oldest") {
      return apiErrorResponse({
        status: 400,
        code: "INVALID_HISTORY_SORT",
        message: "Urutan tanggal tidak valid.",
      });
    }

    const statusFilter = rawStatus as StatusFilter;
    const dateSort = rawSort as DateSort;

    const { data, error } = await auth.context.supabase
      .from("bills")
      .select(
        "id,name,status,bill_date,created_at,updated_at,shared_at,completed_at,bill_items(quantity,unit_price),bill_charges(tax_amount,tax_treatment,service_charge_amount,discount_amount),participants(is_organizer,participant_payments(status))",
      )
      .eq("owner_id", auth.context.user.id)
      .order("created_at", { ascending: false });
    if (error) throw error;
    const bills = (data ?? []) as unknown as OrganizerHistoryBill[];
    const validBills = bills.filter((bill) =>
      isBillStatus(String(bill.status).toLowerCase()),
    );

    const filteredBills = validBills.filter((bill) => {
      const status = String(bill.status).toLowerCase();

      return statusFilter === "all" || status === statusFilter;
    });

    const summaries = filteredBills.map(
      ({ bill_items, bill_charges, participants, ...bill }) => {
        const c = bill_charges;
        const total =
          bill_items.reduce((sum, i) => sum + i.quantity * i.unit_price, 0) +
          (c?.tax_treatment === "included" ? 0 : Number(c?.tax_amount ?? 0)) +
          Number(c?.service_charge_amount ?? 0) -
          Number(c?.discount_amount ?? 0);
        const others = participants.filter((p) => !p.is_organizer);
        const paid = others.filter((p) => {
          const payment = p.participant_payments;
          return (
            (Array.isArray(payment) ? payment[0] : payment)?.status === "Paid"
          );
        }).length;
        return { ...bill, total, paid, people: others.length };
      },
    );
    const statusOrder: Record<BillStatus, number> = {
      draft: 0,
      active: 1,
      completed: 2,
    };

    const sortedBills = [...summaries].sort((a, b) => {
      const statusA = String(a.status).toLowerCase() as BillStatus;

      const statusB = String(b.status).toLowerCase() as BillStatus;

      if (statusFilter === "all") {
        const difference = statusOrder[statusA] - statusOrder[statusB];

        if (difference !== 0) {
          return difference;
        }
      }

      const dateA = new Date(a.bill_date || a.created_at).getTime();
      const dateB = new Date(b.bill_date || b.created_at).getTime();

      const safeDateA = Number.isNaN(dateA) ? 0 : dateA;
      const safeDateB = Number.isNaN(dateB) ? 0 : dateB;

      return dateSort === "newest"
        ? safeDateB - safeDateA
        : safeDateA - safeDateB;
    });

    const counts = {
      all: validBills.length,
      draft: validBills.filter(
        (bill) => String(bill.status).toLowerCase() === "draft",
      ).length,
      active: validBills.filter(
        (bill) => String(bill.status).toLowerCase() === "active",
      ).length,
      completed: validBills.filter(
        (bill) => String(bill.status).toLowerCase() === "completed",
      ).length,
    };

    return Response.json(
      {
        success: true,
        data: {
          bills: sortedBills,
          total: sortedBills.length,
          counts,
          filter: statusFilter,
          sort: dateSort,
        },
      },
      {
        status: 200,
        headers: noStoreHeaders(),
      },
    );
  } catch (error) {
    console.error("[LUNAS] Failed to fetch Organizer History.", error);

    return apiErrorResponse({
      status: 500,
      code: "ORGANIZER_HISTORY_FETCH_FAILED",
      message: "Gagal memuat History.",
    });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireOrganizer();

  if (!auth.ok) {
    return auth.response;
  }

  try {
    const body: unknown = await request.json();

    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return apiErrorResponse({
        status: 400,
        code: "INVALID_REQUEST",
        message: "Permintaan penghapusan tidak valid.",
      });
    }

    const billIds = (body as Record<string, unknown>).billIds;

    if (
      !Array.isArray(billIds) ||
      billIds.length === 0 ||
      billIds.length > 100 ||
      !billIds.every((id) => typeof id === "string" && UUID_REGEX.test(id))
    ) {
      return apiErrorResponse({
        status: 400,
        code: "INVALID_BILL_IDS",
        message: "Daftar tagihan tidak valid.",
      });
    }

    const uniqueBillIds = [...new Set(billIds as string[])];

    const deletedBillIds: string[] = [];
    const rejectedBillIds: string[] = [];

    for (const billId of uniqueBillIds) {
      const { data, error } = await auth.context.supabase.rpc(
        "delete_bill_with_cleanup",
        {
          p_bill_id: billId,
        },
      );

      const deletionSucceeded =
        !error &&
        typeof data === "object" &&
        data !== null &&
        "success" in data &&
        data.success === true;

      if (deletionSucceeded) {
        deletedBillIds.push(billId);
      } else {
        rejectedBillIds.push(billId);
      }
    }

    return Response.json(
      {
        // Request berhasil diproses meskipun sebagian penghapusan ditolak.
        success: true,
        deletedBillIds,
        rejectedBillIds,
      },
      {
        status: 200,
        headers: noStoreHeaders(),
      },
    );
  } catch (error) {
    console.error("[LUNAS] Failed to delete Organizer bills.", error);

    return apiErrorResponse({
      status: 500,
      code: "BILL_DELETE_FAILED",
      message: "Terjadi kesalahan saat menghapus tagihan.",
    });
  }
}
