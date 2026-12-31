
"use client";
import {useRouter} from "next/navigation";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";

import type { SharedBillPayload } from "@/features/bill/lib/sharedBillStorage";

import type {
  BillItem,
  BillCharges,
} from "@/app/bill/components/ItemsAllocationScreen";

import styles from "./page.module.css";

type PaymentStatus =
  | "Unpaid"
  | "Waiting Confirmation"
  | "Paid";

type PaymentRecord = {
  participantId: string;
  status: PaymentStatus;
  confirmedAt?: string | null;
  paidAt?: string | null;
};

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
  items: BillItem[];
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
  payments: PaymentRecord[];
};

type ApiResponse = {
  success: boolean;
  data?: ParticipantBillResponse;
  error?: {
    code: string;
    message: string;
  };
};

interface ParticipantPaymentDetail {
  subtotal: number;
  tax: number;
  serviceCharge: number;
  discount: number;
  total: number;
}

const formatRupiah = (amount: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);

function distributeProportionally(
  amount: number,
  weights: number[]
): number[] {
  if (amount <= 0 || weights.length === 0) {
    return weights.map(() => 0);
  }

  const totalWeight = weights.reduce(
    (sum, weight) => sum + weight,
    0
  );

  if (totalWeight <= 0) {
    return weights.map(() => 0);
  }

  const exactAmounts = weights.map(
    (weight) => (amount * weight) / totalWeight
  );

  const roundedAmounts = exactAmounts.map(Math.floor);

  let remainder =
    amount -
    roundedAmounts.reduce((sum, value) => sum + value, 0);

  const remainderOrder = exactAmounts
    .map((value, index) => ({
      index,
      fraction: value - Math.floor(value),
    }))
    .sort((a, b) => b.fraction - a.fraction);

  let cursor = 0;

  while (remainder > 0 && remainderOrder.length > 0) {
    roundedAmounts[remainderOrder[cursor].index] += 1;
    remainder -= 1;
    cursor = (cursor + 1) % remainderOrder.length;
  }

  return roundedAmounts;
}

function getParticipantPaymentDetails(
  participantId: string,
  participants: SharedBillPayload["participants"],
  items: BillItem[],
  charges: BillCharges
): ParticipantPaymentDetail {
  const subtotals = participants.map((participant) =>
    items.reduce((sum, item) => {
      const allocation = item.allocations?.find(
        (entry) => entry.participantId === participant.id
      );

      return sum + (allocation?.amount ?? 0);
    }, 0)
  );

  const participantIndex = participants.findIndex(
    (participant) => participant.id === participantId
  );

  if (participantIndex < 0) {
    return {
      subtotal: 0,
      tax: 0,
      serviceCharge: 0,
      discount: 0,
      total: 0,
    };
  }

  const taxAllocations = distributeProportionally(
    charges.tax.amount,
    subtotals
  );

  const serviceAllocations = distributeProportionally(
    charges.serviceCharge.amount,
    subtotals
  );

  const discountAllocations = distributeProportionally(
    charges.discount.amount,
    subtotals
  );

  const subtotal = subtotals[participantIndex];
  const tax = taxAllocations[participantIndex];
  const serviceCharge = serviceAllocations[participantIndex];
  const discount = discountAllocations[participantIndex];

  return {
    subtotal,
    tax,
    serviceCharge,
    discount,
    total: subtotal + tax + serviceCharge - discount,
  };
}

function ParticipantPaymentContent() {
  const router=useRouter();
  const params = useParams<{ shareId: string }>();
  const shareId = params.shareId;

  const [showPersonalDetails, setShowPersonalDetails] =
    useState(false);
  const [showAllBillDetails, setShowAllBillDetails] =
    useState(false);

  const [bill, setBill] =
    useState<SharedBillPayload | null>(null);

  const [participantName, setParticipantName] = useState("");
  const [participantId, setParticipantId] = useState("");

  const [paymentStatus, setPaymentStatus] =
    useState<PaymentStatus>("Unpaid");

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function loadBill() {
      setIsLoading(true);
      setError("");

      const selectedId = sessionStorage.getItem(
        `lunas:selected-participant:${shareId}`
      );

      if (!selectedId) {
        router.push(`/bill/${shareId}`);
        return;
      }

      try {
        const response = await fetch(
          `/api/participant/bills/${encodeURIComponent(shareId)}`,
          {
            method: "GET",
            cache: "no-store",
            signal: controller.signal,
          }
        );

        const result = (await response.json()) as ApiResponse;

        if (
          !response.ok ||
          !result.success ||
          !result.data
        ) {
          throw new Error(
            result.error?.message ??
              "Tagihan tidak ditemukan atau link sudah tidak valid."
          );
        }

        const data = result.data;

        const participant = data.participants.find(
          (item) => item.id === selectedId
        );

        if (!participant) {
          throw new Error(
            "Identitas peserta tidak ditemukan. Silakan pilih ulang."
          );
        }

        const payment = data.payments?.find(
          (item) => item.participantId === selectedId
        );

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
        setParticipantId(participant.id);
        setParticipantName(participant.name);

        if (participant.isOrganizer) {
          setPaymentStatus("Paid");
        } else if (data.status === "Completed") {
          setPaymentStatus("Paid");
        } else {
          setPaymentStatus(payment?.status ?? "Unpaid");
        }
      } catch (loadError) {
        if (
          loadError instanceof Error &&
          loadError.name === "AbortError"
        ) {
          return;
        }

        setError(
          loadError instanceof Error
            ? loadError.message
            : "Gagal memuat data tagihan."
        );
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    if (shareId) void loadBill();

    return () => controller.abort();
  }, [shareId, router]);

  const paymentDetails = useMemo(() => {
    if (!bill || !participantId) return null;

    return getParticipantPaymentDetails(
      participantId,
      bill.participants,
      bill.items as BillItem[],
      bill.charges as BillCharges
    );
  }, [bill, participantId]);

  const selectedParticipant = bill?.participants.find(
    (participant) => participant.id === participantId
  );

  const isOrganizer = selectedParticipant?.isOrganizer ?? false;
  const isCompleted = bill?.status === "Completed";

  const billDisplayName =
    bill?.billInfo.billTitle?.trim() || "Tagihan Bersama";

  const merchantName = bill?.billInfo.merchant?.trim() || "";
  const billDate = bill?.billInfo.date?.trim() || "";

  const personalItems = useMemo(() => {
    if (!bill || !participantId) return [];

    return (bill.items as BillItem[])
      .map((item) => {
        const allocation = item.allocations?.find(
          (entry) => entry.participantId === participantId
        );

        return {
          ...item,
          participantAmount: allocation?.amount ?? 0,
        };
      })
      .filter((item) => item.participantAmount > 0);
  }, [bill, participantId]);

  const allBillItems = useMemo(() => {
    if (!bill) return [];

    return (bill.items as BillItem[]).map((item) => ({
      ...item,
      totalAllocation: (item.allocations ?? []).reduce(
        (sum, allocation) => sum + allocation.amount,
        0
      ),
    }));
  }, [bill]);


  const handlePaymentAction = async () => {
    if (!bill || !participantId || isSubmitting) return;

    if (isOrganizer || bill.status === "Completed") return;
    if (paymentStatus !== "Unpaid") return;

    if (bill.paymentSettings?.requirePaymentProof) {
      router.push(`/bill/${shareId}/payment/proof`);
      return;
    }

    setIsSubmitting(true);
    setError("");

    try {
      const response = await fetch(
        `/api/participant/bills/${encodeURIComponent(shareId)}/confirm-payment`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ participantId }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error?.message ??
            "Konfirmasi pembayaran gagal dikirim."
        );
      }

      setPaymentStatus("Waiting Confirmation");
    } catch (submissionError) {
      setError(
        submissionError instanceof Error
          ? submissionError.message
          : "Terjadi kesalahan saat mengirim konfirmasi."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return <main className={styles.loading}>Memuat tagihan...</main>;
  }

  if (error && !bill) {
    return (
      <main className={styles.errorPage}>
        <div className={styles.errorCard}>
          <h1>Tagihan tidak tersedia</h1>
          <p>{error}</p>
          <Link href="/">Kembali ke Beranda</Link>
        </div>
      </main>
    );
  }

  if (!bill || !paymentDetails) {
    return (
      <main className={styles.errorPage}>
        <div className={styles.errorCard}>
          <h1>Tagihan tidak tersedia</h1>
          <p>Data tagihan tidak dapat dimuat.</p>
          <Link href="/">Kembali ke Beranda</Link>
        </div>
      </main>
    );
  }

  const destination = bill.paymentSettings?.destination;
  const isWaiting = paymentStatus === "Waiting Confirmation";
  const isPaid = paymentStatus === "Paid";
  const charges = bill.charges as BillCharges;

  return (
    <main className={styles.page+" lb-page"}>
      <div className={styles.container+" lb-container"}>
        <header className={styles.header+" lb-header"}>
          <Link href={`/bill/${shareId}`} className={styles.backLink+" flow-back"}>
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m14 6-6 6 6 6"/></svg> Ganti Peserta
          </Link>

          <div className={styles.billHeader}>
            <div>
              <span className={styles.eyebrow}>RINCIAN TAGIHAN</span>
              <h1>{billDisplayName}</h1>
              {(merchantName || billDate) && (
                <p>{[merchantName, billDate].filter(Boolean).join(" · ")}</p>
              )}
            </div>
            <span className={styles.activeBadge}>
              {bill.status ?? "Active"}
            </span>
          </div>
        </header>

        <section className={styles.identityCard+" lb-identityCard"}>
          <div className={styles.avatar}>
            {participantName.charAt(0).toUpperCase()}
          </div>
          <div>
            <span className={styles.mutedLabel}>Tagihan untuk</span>
            <strong>{participantName}</strong>
            {isOrganizer && (
              <span className={styles.mutedLabel}>Organizer</span>
            )}
          </div>
        </section>

        <section className={styles.card+" lb-card"}>
          <div className={styles.sectionHeader}>
            <h2>Bagian kamu</h2>

          </div>

          <div className={styles.totalAmount+" lb-totalAmount"}>
            {formatRupiah(paymentDetails.total)}
          </div>

          <div className={styles.breakdown}>
            <div>
              <span>Subtotal item</span>
              <strong>{formatRupiah(paymentDetails.subtotal)}</strong>
            </div>
            <div>
              <span>Pajak</span>
              <strong>{formatRupiah(paymentDetails.tax)}</strong>
            </div>
            <div>
              <span>Service charge</span>
              <strong>{formatRupiah(paymentDetails.serviceCharge)}</strong>
            </div>
            <div>
              <span>Diskon</span>
              <strong className={styles.discount}>
                −{formatRupiah(paymentDetails.discount)}
              </strong>
            </div>
          </div>

          <div className={styles.detailActions}>
            <button
              type="button"
              className={styles.detailToggle}
              aria-expanded={showPersonalDetails}
              onClick={() => setShowPersonalDetails((value) => !value)}
            >
              <span>
                <strong>Rincian Pembayaran Saya</strong>
                <small>
                  Lihat item dan biaya yang menjadi tanggung jawab kamu
                </small>
              </span>
              <span className={styles.toggleIcon}>
                {showPersonalDetails ? "−" : "+"}
              </span>
            </button>

            {showPersonalDetails && (
              <div className={styles.detailPanel}>
                {personalItems.length === 0 ? (
                  <p className={styles.emptyDetail}>
                    Tidak ada item yang dialokasikan kepada kamu.
                  </p>
                ) : (
                  personalItems.map((item) => (
                    <div className={styles.itemDetail} key={item.id}>
                      <div><small>{item.name}</small></div>
                      <strong>
                        {formatRupiah(item.participantAmount)}
                      </strong>
                    </div>
                  ))
                )}
                <div className={styles.detailSubtotal}>
                  <span>Subtotal item saya</span>
                  <strong>{formatRupiah(paymentDetails.subtotal)}</strong>
                </div>
              </div>
            )}

            <button
              type="button"
              className={styles.detailToggle}
              aria-expanded={showAllBillDetails}
              onClick={() => setShowAllBillDetails((value) => !value)}
            >
              <span>
                <strong>Rincian Seluruh Tagihan</strong>
                <small>
                  Lihat seluruh item dan pembagian setiap peserta
                </small>
              </span>
              <span className={styles.toggleIcon}>
                {showAllBillDetails ? "−" : "+"}
              </span>
            </button>

            {showAllBillDetails && (
              <div className={styles.detailPanel}>
                {allBillItems.map((item) => (
                  <div className={styles.allItemDetail} key={item.id}>
                    <div className={styles.allItemHeader}>
                      <div>
                        <strong>{item.name}</strong>
                        <small>
                          {item.quantity} × {formatRupiah(item.unitPrice)}
                        </small>
                      </div>
                      <strong>{formatRupiah(item.totalAllocation)}</strong>
                    </div>

                    <div className={styles.allocationList}>
                      {(item.allocations ?? []).map(
                        (allocation, index) => {
                          const participant = bill.participants.find(
                            (person) =>
                              person.id === allocation.participantId
                          );

                          return (
                            <div
                              className={styles.allocationRow}
                              key={`${item.id}-${allocation.participantId}-${index}`}
                            >
                              <span>
                                {participant?.name ?? "Peserta tidak ditemukan"}
                              </span>
                              <strong>{formatRupiah(allocation.amount)}</strong>
                            </div>
                          );
                        }
                      )}
                    </div>
                  </div>
                ))}

                <div className={styles.allBillCharges}>
                  <div>
                    <span>Subtotal seluruh item</span>
                    <strong>
                      {formatRupiah(
                        allBillItems.reduce(
                          (sum, item) => sum + item.totalAllocation,
                          0
                        )
                      )}
                    </strong>
                  </div>
                  <div>
                    <span>Pajak</span>
                    <strong>{formatRupiah(charges.tax.amount)}</strong>
                  </div>
                  <div>
                    <span>Service charge</span>
                    <strong>
                      {formatRupiah(charges.serviceCharge.amount)}
                    </strong>
                  </div>
                  <div>
                    <span>Diskon</span>
                    <strong>−{formatRupiah(charges.discount.amount)}</strong>
                  </div>
                  <div className={styles.allBillTotal}>
                    <strong>Total seluruh tagihan</strong>
                    <strong>
                      {formatRupiah(
                        allBillItems.reduce(
                          (sum, item) => sum + item.totalAllocation,
                          0
                        ) +
                          charges.tax.amount +
                          charges.serviceCharge.amount -
                          charges.discount.amount
                      )}
                    </strong>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className={styles.card+" lb-card"}>
          <div className={styles.sectionHeader}>
            <h2>Tujuan Pembayaran</h2>
          </div>

          {destination ? (
            <div className={styles.destination}>
              {"type" in destination ? (
                <>
                  <div className={styles.destinationHeader}>
                    <div className={styles.destinationProvider}>
                      <span className={styles.destinationType}>
                        {destination.type === "Bank" ? "TRANSFER BANK" : "E-WALLET"}
                      </span>
                      <strong>{destination.provider}</strong>
                    </div>
                    <span className={styles.destinationBadge}>
                      Tujuan Pembayaran
                    </span>
                  </div>
                  <div className={styles.destinationAccount}>
                    <span>Nomor Rekening / Akun</span>
                    <strong>{destination.accountNumber}</strong>
                  </div>
                  <div className={styles.destinationOwner}>
                    <span>Nama Pemilik</span>
                    <strong>{destination.accountHolderName}</strong>
                  </div>
                </>
              ) : (
                <div className={styles.destinationLegacy}>
                  <span>Detail Tujuan Pembayaran</span>
                  <strong>{destination.details}</strong>
                </div>
              )}
            </div>
          ) : (
            <div className={styles.warning}>
              <strong>Tujuan pembayaran belum tersedia</strong>
              <p>
                Organizer belum menambahkan informasi tujuan pembayaran.
                Silakan hubungi Organizer untuk memastikan cara pembayaran.
                Kamu tetap dapat mengirim konfirmasi pembayaran.
              </p>
            </div>
          )}
        </section>

        <section className={styles.card+" lb-card"}>
          <div className={styles.sectionHeader}>
            <h2>Status Pembayaran</h2>
            <span
              className={`${styles.statusBadge} ${
                isPaid
                  ? styles.paid
                  : isWaiting
                    ? styles.waiting
                    : styles.unpaid
              }`}
            >
              {paymentStatus}
            </span>
          </div>

          {isOrganizer ? (
            <p className={styles.statusMessage}>
              Organizer tidak perlu melakukan pembayaran.
            </p>
          ) : isCompleted || isPaid ? (
            <p className={styles.statusMessage}>
              Pembayaran kamu sudah diterima dan dikonfirmasi oleh Organizer.
            </p>
          ) : isWaiting ? (
            <p className={styles.statusMessage}>
              Konfirmasi pembayaran sudah dikirim. Tunggu Organizer
              memeriksa dan mengonfirmasi pembayaran kamu.
            </p>
          ) : (
            <p className={styles.statusMessage}>
              Selesaikan pembayaran sebesar{" "}
              <strong>{formatRupiah(paymentDetails.total)}</strong>, lalu
              konfirmasikan pembayaran kamu.
            </p>
          )}
        </section>

        <section className={styles.actionArea}>
          {isOrganizer ? (
            <div className={styles.paidNotice}>
              <span className={styles.noticeIcon}>✓</span>
              <span>Organizer berstatus Paid</span>
            </div>
          ) : isCompleted ? (
            <div className={styles.paidNotice}>
              <span className={styles.noticeIcon}>✓</span>
              <span>Tagihan sudah selesai</span>
            </div>
          ) : paymentStatus === "Unpaid" ? (
            <>
              <button
                type="button"
                className={styles.primaryButton}
                onClick={handlePaymentAction}
                disabled={isSubmitting}
              >
                {isSubmitting ? "Mengirim..." : "Saya Sudah Bayar"}
              </button>
              {error && (
                <p className={styles.errorMessage} role="alert">
                  {error}
                </p>
              )}
            </>
          ) : isWaiting ? (
            <div className={styles.waitingNotice}>
              <span className={styles.noticeIcon}>◷</span>
              <span>Menunggu konfirmasi Organizer</span>
            </div>
          ) : (
            <div className={styles.paidNotice}>
              <span className={styles.noticeIcon}>✓</span>
              <span>Pembayaran berhasil dikonfirmasi</span>
            </div>
          )}

          <p className={styles.footerNote}>
            Ada kesalahan pada identitas peserta?{" "}
            <Link href={`/bill/${shareId}`}>Ganti peserta</Link>
          </p>
        </section>
      </div>
    </main>
  );
}

export default function ParticipantPaymentPage() {
  return (
    <Suspense fallback={<main className={styles.loading}>Memuat...</main>}>
      <ParticipantPaymentContent />
    </Suspense>
  );
}
