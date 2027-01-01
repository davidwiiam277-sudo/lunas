
"use client";
import ParticipantLoading from "./ParticipantLoading";

import { Suspense, useEffect, useState } from "react";
import { useParams } from "next/navigation";

import ParticipantIdentityScreen from "@/features/bill/components/ParticipantIdentityScreen";

import type { SharedBillPayload } from "@/features/bill/lib/sharedBillStorage";

type ParticipantBillResponse = {
  billId: string;
  billTitle: string;
  date: string | null;
  merchant: string | null;
  notes: string | null;
  status: "Active" | "Completed";
  participants: Array<{
    id: string;
    name: string;
    isOrganizer: boolean;
  }>;
  items: Array<{
    id: string;
    name: string;
    unitPrice: number;
    quantity: number;
    participantIds: string[];
    allocations: Array<{
      participantId: string;
      amount: number;
    }>;
  }>;
  proofRequired: boolean;
  charges: {
    taxAmount: number;
    serviceChargeAmount: number;
    discountAmount: number;
  };
  paymentDestination:
    | {
        id: string;
        type: "Bank" | "E-Wallet";
        provider: string;
        accountNumber: string;
        accountHolderName: string;
        isDefault: boolean;
      }
    | {
        id: string;
        details: string;
      }
    | null;
  payments: Array<{
    participantId: string;
    status: "Unpaid" | "Waiting Confirmation" | "Paid";
    confirmedAt?: string | null;
    paidAt?: string | null;
  }>;
};

type ParticipantBillApiResponse = {
  success: boolean;
  data?: ParticipantBillResponse;
  error?: {
    code: string;
    message: string;
  };
};

function ParticipantIdentityContent({ shareId }: { shareId: string }) {

  const [bill, setBill] = useState<SharedBillPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();

    async function loadBill() {

      try {
        const response = await fetch(
          `/api/participant/bills/${encodeURIComponent(shareId)}`,
          {
            method: "GET",
            cache: "no-store",
            signal: controller.signal,
          }
        );

        const result =
          (await response.json()) as ParticipantBillApiResponse;

        if (
          !response.ok ||
          !result.success ||
          !result.data ||
          !Array.isArray(result.data.participants) ||
          !Array.isArray(result.data.items)
        ) {
          setBill(null);
          return;
        }

        const data = result.data;

        const normalizedBill: SharedBillPayload = {
          billInfo: {
            billTitle: data.billTitle,
            date: data.date ?? "",
            merchant: data.merchant ?? "",
            notes: data.notes ?? "",
          },
          participants: data.participants,
          items: data.items,
          charges: {
            tax: { amount: data.charges?.taxAmount ?? 0 },
            serviceCharge: {
              amount: data.charges?.serviceChargeAmount ?? 0,
            },
            discount: {
              amount: data.charges?.discountAmount ?? 0,
            },
          },
          paymentSettings: {
            destination: data.paymentDestination ?? null,
            requirePaymentProof: data.proofRequired === true,
            destinationSelectionInitialized: true,
          },
          createdAt: "",
          status: data.status,
        };

        setBill(normalizedBill);
      } catch (error) {
        if (
          error instanceof Error &&
          error.name === "AbortError"
        ) {
          return;
        }

        setBill(null);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    if (shareId) {
      void loadBill();
    }

    return () => controller.abort();
  }, [shareId]);

  if (isLoading) return <ParticipantLoading title="Pilih nama kamu" />;

  if (!bill) {
    return (
      <main
        style={{
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
          background: "#F7FAF8",
          color: "#14231F",
          fontFamily: "Inter, sans-serif",
          textAlign: "center",
        }}
      >
        <div>
          <h1>Tagihan tidak ditemukan</h1>
          <p>
            Link mungkin tidak valid atau tagihan sudah tidak tersedia.
          </p>
        </div>
      </main>
    );
  }

  return <ParticipantIdentityScreen shareId={shareId} bill={bill} />;
}

function ParticipantRoute() {
  const { shareId } = useParams<{ shareId: string }>();
  return <ParticipantIdentityContent key={shareId} shareId={shareId} />;
}

export default function ParticipantIdentityPage() {
  return (
    <Suspense fallback={<ParticipantLoading title="Pilih nama kamu" />}>
      <ParticipantRoute />
    </Suspense>
  );
}
