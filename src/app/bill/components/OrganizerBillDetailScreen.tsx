
"use client";
import {Skeleton} from "@/components/layout/Surface";
import {askSupport} from "@/features/reports/Support";import Export from "@/features/reports/Export";import {billReport} from "@/features/reports/report";
import NextImage from "next/image";

import { useCallback, useEffect, useMemo, useState } from "react";
import styles from "./OrganizerBillDetailScreen.module.css";

import AppNavigation from "@/components/layout/AppNavigation";

type NavigationOrigin = "activity" | "history";
type PaymentStatus = "Unpaid" | "Waiting Confirmation" | "Paid";
type PaymentDecision = "accept" | "reject";

interface OrganizerBillDetailScreenProps {
  billId: string;
  origin: NavigationOrigin;
  onBack: () => void;
  onHomeClick: () => void;
  onActivityClick: () => void;
  onHistoryClick: () => void;
  onProfileClick: () => void;
  onDeleted: () => void;
}

interface BillDetail {
  id: string;
  name: string;
  status: "Active" | "Completed";
  date: string;
  merchant: string | null;
  notes: string | null;
  splitEvenlyEnabled: boolean;
  proofRequired: boolean;
  createdAt: string;
  sharedAt: string | null;
}

interface BillParticipant {
  id: string;
  name: string;
  isOrganizer: boolean;
  sortOrder: number;
  allocatedTotal: number;
  finalTotal: number;
  payment: {
    id: string;
    status: PaymentStatus;
    confirmedAt: string | null;
    paidAt: string | null;
    updatedAt: string | null;
  } | null;
}

interface BillItem {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  sortOrder: number;
  total: number;
  allocations: {
    id: string;
    participantId: string;
    participantName: string;
    amount: number;
  }[];
  participantIds: string[];
}

interface BillProof {
  id: string;
  participantId: string;
  participantName: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  status: string;
  uploadedAt: string;
  reviewedAt: string | null;
  fileUrl: string;
}

export interface BillDetailResponse {
  bill: BillDetail;
  participants: BillParticipant[];
  items: BillItem[];
  charges: {
    taxAmount: number;
    taxTreatment: "included" | "excluded";
    serviceChargeAmount: number;
    discountAmount: number;
  };
  paymentDestination: {
    type: string;
    provider: string;
    accountNumber: string;
    accountHolderName: string;
    details: string;
  } | null;
  proofs: BillProof[];
}

function getApiErrorMessage(
  error: unknown,
  fallback: string
): string {
  if (typeof error === "string") {
    return error;
  }

  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message;
  }

  return fallback;
}

const formatCurrency = (amount: number) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(amount);

const formatDate = (value: string | null | undefined) => {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
};

const getPaymentLabel = (status: PaymentStatus) => {
  if (status === "Paid") return "Sudah Dibayar";
  if (status === "Waiting Confirmation") {
    return "Menunggu Konfirmasi";
  }
  return "Belum Dibayar";
};

export default function OrganizerBillDetailScreen({
  billId,
  origin,
  onBack,
  onHomeClick,
  onActivityClick,
  onHistoryClick,
  onProfileClick,
  onDeleted,
}: OrganizerBillDetailScreenProps) {
  const [data, setData] = useState<BillDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [selectedProof, setSelectedProof] = useState<BillProof | null>(
    null
  );

  const [shareLink, setShareLink] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  const loadBill = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/organizer/bills/${encodeURIComponent(billId)}`,
        {
          method: "GET",
          cache: "no-store",
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success || !result.data) {
        throw new Error(
          getApiErrorMessage(
            result.error,
            "Detail tagihan gagal dimuat."
          )
        );
      }

      setData(result.data as BillDetailResponse);
    } catch (err) {
      setData(null);
      setError(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan saat memuat detail tagihan."
      );
    } finally {
      setLoading(false);
    }
  }, [billId]);

  // Tetap mengambil share link untuk tagihan Active maupun Completed.
  // Endpoint GET share-link harus dapat mengambil token dari ciphertext
  // meskipun share_token_hash sudah dinonaktifkan.
  const loadShareLink = useCallback(async () => {
    try {
      const response = await fetch(
        `/api/organizer/bills/${encodeURIComponent(billId)}/share-link`,
        {
          method: "GET",
          cache: "no-store",
        }
      );

      const result = await response.json();

      if (
        !response.ok ||
        !result.success ||
        typeof result.data?.shareToken !== "string" ||
        !result.data.shareToken
      ) {
        setShareLink("");
        return;
      }

      setShareLink(
        `${window.location.origin}/bill/${result.data.shareToken}`
      );
    } catch {
      setShareLink("");
    }
  }, [billId]);

  const refreshBill = useCallback(async () => {
    await Promise.all([loadBill(), loadShareLink()]);
  }, [loadBill, loadShareLink]);

  useEffect(() => {
    const timer=setTimeout(refreshBill,0);
    return ()=>clearTimeout(timer);
  }, [refreshBill]);

  const bill = data?.bill ?? null;

  const participants = useMemo(
    () =>
      data?.participants
        .filter((participant) => !participant.isOrganizer)
        .sort((a, b) => a.sortOrder - b.sortOrder) ?? [],
    [data]
  );

  // Bukti terbaru untuk setiap peserta.
  const proofsByParticipant = useMemo(() => {
    const result: Record<string, BillProof> = {};

    for (const proof of data?.proofs ?? []) {
      if (!result[proof.participantId]) {
        result[proof.participantId] = proof;
      }
    }

    return result;
  }, [data]);

  // Bukti yang masih menunggu review.
  const pendingProofsByParticipant = useMemo(() => {
    const result: Record<string, BillProof> = {};

    for (const proof of data?.proofs ?? []) {
      if (
        proof.status === "Waiting Confirmation" &&
        !result[proof.participantId]
      ) {
        result[proof.participantId] = proof;
      }
    }

    return result;
  }, [data]);

  const completedCount = participants.filter(
    (participant) => participant.payment?.status === "Paid"
  ).length;

  const isCompleted = bill?.status === "Completed";
  const isActive = bill?.status === "Active";

  const subtotal = useMemo(
    () =>
      (data?.items ?? []).reduce(
        (total, item) => total + Number(item.total || 0),
        0
      ),
    [data]
  );

  const taxAmount = Number(data?.charges.taxAmount ?? 0);

  const taxTreatment =
    data?.charges.taxTreatment ?? "excluded";

  const serviceChargeAmount = Number(
    data?.charges.serviceChargeAmount ?? 0
  );

  const discountAmount = Number(
    data?.charges.discountAmount ?? 0
  );

  const appliedTaxAmount =
    taxTreatment === "excluded" ? taxAmount : 0;

  const grandTotal =
    subtotal +
    appliedTaxAmount +
    serviceChargeAmount -
    discountAmount;

  const handlePaymentAction = async (
    endpoint: string,
    body: Record<string, string | null>,
    fallbackMessage: string
  ) => {
    if (busy) return false;

    setBusy(true);
    setError("");

    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          getApiErrorMessage(result.error, fallbackMessage)
        );
      }

      await refreshBill();
      return true;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : fallbackMessage
      );
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Mark as Done:
  // participantId null berarti seluruh peserta ditandai Paid.
  // Database otomatis mengubah tagihan menjadi Completed
  // jika seluruh pembayaran sudah Paid.
  const handleMarkAsDone = async () => {
    if (!isActive || busy) return;

    if (participants.length === 0) {
      setError(
        "Tagihan belum memiliki peserta sehingga belum dapat diselesaikan."
      );
      return;
    }

    const confirmed = window.confirm(
      "Selesaikan tagihan ini?\n\n" +
      "Seluruh peserta akan ditandai sebagai sudah membayar. " +
      "Status tagihan akan berubah menjadi Completed dan link tagihan dinonaktifkan."
    );

    if (!confirmed) return;

    await handlePaymentAction(
      `/api/organizer/bills/${encodeURIComponent(billId)}/participants/paid`,
      { participantId: null },
      "Tagihan gagal diselesaikan."
    );
  };

  const handleSetAsPaid = async (participantId: string) => {
    if (!isActive || busy) return;

    const confirmed = window.confirm(
      "Tandai peserta ini sebagai sudah membayar?"
    );

    if (!confirmed) return;

    await handlePaymentAction(
      `/api/organizer/bills/${encodeURIComponent(billId)}/participants/paid`,
      { participantId },
      "Status pembayaran gagal diperbarui."
    );
  };

  // Review konfirmasi berdasarkan participantId.
  // Bukti bersifat opsional.
  const handleConfirmationDecision = async (
    participantId: string,
    decision: PaymentDecision,
    hasProof: boolean
  ) => {
    if (!isActive || busy) return;

    const confirmed =
      decision === "accept"
        ? window.confirm(
            "Terima konfirmasi pembayaran peserta ini?"
          )
        : window.confirm(
            hasProof
              ? "Tolak konfirmasi pembayaran ini? Bukti pembayaran akan dihapus dan peserta harus mengonfirmasi pembayaran kembali."
              : "Tolak konfirmasi pembayaran ini? Peserta harus mengonfirmasi pembayaran kembali."
          );

    if (!confirmed) return;

    const success = await handlePaymentAction(
      `/api/organizer/bills/${encodeURIComponent(billId)}/participants/${encodeURIComponent(participantId)}/confirmation`,
      { decision },
      "Konfirmasi pembayaran gagal diproses."
    );

    if (success) {
      setSelectedProof(null);
    }
  };

  // Koreksi berlaku pada bill Active maupun Completed.
  const handleCorrection = async (
    participant: BillParticipant
  ) => {
    if (busy) return;

    if (participant.payment?.status !== "Paid") {
      setError(
        "Koreksi hanya dapat dilakukan pada peserta yang berstatus Paid."
      );
      return;
    }

    const confirmed = window.confirm(
      `Koreksi pembayaran ${participant.name}?\n\n` +
      "Status pembayaran peserta ini akan dikembalikan menjadi Unpaid. " +
      "Peserta lain tidak akan terpengaruh.\n\n" +
      "Jika tagihan sudah Completed, tagihan akan kembali menjadi Active."
    );

    if (!confirmed) return;

    await handlePaymentAction(
      `/api/organizer/bills/${encodeURIComponent(billId)}/payments/correction`,
      {
        participantId: participant.id,
      },
      "Gagal mengoreksi pembayaran."
    );
  };

  const handleCopyShareLink = async () => {
    if (!shareLink || busy) return;

    try {
      await navigator.clipboard.writeText(shareLink);askSupport();
      setCopiedLink(true);

      window.setTimeout(() => {
        setCopiedLink(false);
      }, 2000);
    } catch {
      setError(
        "Link gagal disalin. Silakan salin URL secara manual."
      );
    }
  };

  const handleShareWhatsApp = () => {
    if (!shareLink || !bill || busy) return;

    const message = `Hai! Ini link tagihan ${bill.name}: ${shareLink}`;

    askSupport();window.open(
      `https://wa.me/?text=${encodeURIComponent(message)}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  const handleDelete = async () => {
    if (!bill || busy || !isCompleted) return;

    const confirmed = window.confirm(
      `Hapus permanen tagihan "${bill.name}"? Seluruh data tagihan terkait akan dihapus. Tindakan ini tidak dapat dibatalkan.`
    );

    if (!confirmed) return;

    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/organizer/history", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          billIds: [billId],
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          getApiErrorMessage(
            result.error,
            "Tagihan gagal dihapus."
          )
        );
      }

      const deletedIds: string[] = result.deletedBillIds ?? [];

      if (!deletedIds.includes(billId)) {
        throw new Error(
          "Tagihan tidak berhasil dihapus. Silakan muat ulang halaman."
        );
      }

      onDeleted();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Tagihan gagal dihapus."
      );
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <main className={styles.page+" lb-page"}>
        <Skeleton home/>      </main>
    );
  }

  if (!data || !bill) {
    return (
      <main className={styles.page+" lb-page"}>
        <div className={styles.errorState}>
          <h1>Tagihan tidak tersedia</h1>
          <p>{error || "Tagihan tidak dapat dibuka."}</p>
          <button type="button" onClick={onBack}>
            Kembali
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className={styles.layout}>
      <AppNavigation
        activeItem={origin}
        onHomeClick={onHomeClick}
        onActivityClick={onActivityClick}
        onHistoryClick={onHistoryClick}
        onProfileClick={onProfileClick}
      />

      <main className={styles.main+" lb-main"}>
        <div className={styles.content+" lb-content"}>
          <button
            type="button"
            className={styles.backButton+" flow-back"}
            onClick={onBack}
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m14 6-6 6 6 6"/></svg>
            Kembali
          </button>

          <header className={styles.header+" lb-header"}>
            <div>
              <p className={styles.eyebrow}>DETAIL TAGIHAN</p>

              <div className={styles.titleRow}>
                <h1>{bill.name}</h1>
              </div>

              <p className={styles.merchant}>
                {bill.merchant || "-"}
              </p>
            </div>

            <span
              className={`${styles.statusBadge} ${
                isCompleted
                  ? styles.completedBadge
                  : styles.activeBadge
              }`}
            >
              {bill.status}
            </span>
          </header>

          {error && (
            <div className={styles.errorMessage}>
              {error}
            </div>
          )}

          <Export report={()=>billReport(data)}/><section className={styles.summaryGrid+" lb-summaryGrid"}>
            <div className={styles.summaryCard+" lb-summaryCard"}>
              <span>Tanggal Tagihan</span>
              <strong>{formatDate(bill.date)}</strong>
            </div>

            <div className={styles.summaryCard+" lb-summaryCard"}>
              <span>Total Tagihan</span>
              <strong>{formatCurrency(grandTotal)}</strong>
            </div>

            <div className={styles.summaryCard+" lb-summaryCard"}>
              <span>Status Pembayaran</span>
              <strong>
                {completedCount} dari {participants.length} peserta
              </strong>
            </div>
          </section>

          {/* Share link selalu tersedia untuk Organizer, termasuk Completed. */}
          <details className="lb-fold"><summary>Link Tagihan</summary>
            <div className={styles.sectionHeading+" lb-sectionHeading"}>
              <div>
                <h2>Link Tagihan</h2>
                <p>
                  {isCompleted
                    ? "Tagihan sudah selesai. Peserta tetap dapat membuka link untuk melihat detail tagihan dan status pembayaran, tetapi tidak dapat mengirim konfirmasi atau bukti pembayaran."
                    : "Bagikan link ini agar peserta dapat melihat tagihan dan mengonfirmasi pembayaran."}
                </p>
              </div>
            </div>

            <div className={styles.shareLinkCard+" lb-shareLinkCard"}>
              {shareLink ? (
                <p className={styles.shareLinkValue+" lb-shareLinkValue"}>
                  {shareLink}
                </p>
              ) : (
                <p className={styles.emptyText}>
                  Link tagihan belum tersedia.
                </p>
              )}

              <div className={styles.shareLinkActions}>
                <button
                  type="button"
                  className={styles.copyShareButton}
                  disabled={!shareLink || busy}
                  onClick={handleCopyShareLink}
                >
                  {copiedLink ? "Tersalin" : "Salin Link"}
                </button>

                <button
                  type="button"
                  className={styles.whatsappShareButton}
                  disabled={!shareLink || busy}
                  onClick={handleShareWhatsApp}
                >
                  Bagikan via WhatsApp
                </button>
              </div>
            </div>
          </details>

          <details className="lb-fold"><summary>Tujuan Pembayaran</summary>
            <div className={styles.sectionHeading+" lb-sectionHeading"}>
              <div>
                <h2>Tujuan Pembayaran</h2>
                <p>
                  Informasi rekening yang digunakan untuk pembayaran tagihan ini
                </p>
              </div>
            </div>

            <div className={styles.paymentDestinationCard+" lb-paymentDestinationCard"}>
              {!data.paymentDestination ? (
                <p className={styles.emptyText}>
                  Organizer belum menentukan tujuan pembayaran.
                </p>
              ) : (
                <>
                  <div className={styles.paymentDestinationHeader}>
                    <span className={styles.destinationType}>
                      {data.paymentDestination.type}
                    </span>
                    <strong>
                      {data.paymentDestination.provider}
                    </strong>
                  </div>

                  {data.paymentDestination.accountNumber ? (
                    <div className={styles.paymentDestinationGrid}>
                      <div className={styles.paymentDestinationRow}>
                        <span>Nomor Rekening / Akun</span>
                        <strong>
                          {data.paymentDestination.accountNumber}
                        </strong>
                      </div>

                      <div className={styles.paymentDestinationRow}>
                        <span>Nama Pemilik</span>
                        <strong>
                          {data.paymentDestination.accountHolderName}
                        </strong>
                      </div>
                    </div>
                  ) : (
                    <div className={styles.legacyDestination}>
                      <span>Detail Tujuan Pembayaran</span>
                      <p>{data.paymentDestination.details}</p>
                    </div>
                  )}
                </>
              )}
            </div>
          </details>

          <section className={styles.section+" lb-section"}>
            <div className={styles.sectionHeading+" lb-sectionHeading"}>
              <div>
                <h2>Pembayaran peserta</h2>
                <p>
                  {completedCount} dari {participants.length} peserta sudah membayar
                </p>
              </div>
            </div>

            <div className={styles.participantList+" lb-participantList"}>
              {participants.map((participant) => {
                const status =
                  participant.payment?.status ?? "Unpaid";

                const latestProof =
                  proofsByParticipant[participant.id];

                const pendingProof =
                  pendingProofsByParticipant[participant.id];

                const proof =
                  status === "Waiting Confirmation"
                    ? pendingProof
                    : latestProof;

                return (
                  <article
                    className={styles.participantCard+" lb-participantCard"}
                    key={participant.id}
                  >
                    <div className={styles.participantTop}>
                      <div className={styles.participantIdentity}>
                        <div className={styles.avatar}>
                          {participant.name.charAt(0).toUpperCase()}
                        </div>

                        <div>
                          <strong>{participant.name}</strong>
                          <span>
                              {formatCurrency(
                                Number(participant.finalTotal ?? 0)
                              )}
                          </span>
                        </div>
                      </div>

                      <span
                        className={`${styles.paymentBadge} ${
                          status === "Paid"
                            ? styles.paidBadge
                            : status === "Waiting Confirmation"
                              ? styles.waitingBadge
                              : styles.unpaidBadge
                        }`}
                      >
                        {getPaymentLabel(status)}
                      </span>
                    </div>

                    {proof && (
                      <div className={styles.proofActions}>
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          onClick={() => setSelectedProof(proof)}
                        >
                          Lihat Bukti
                        </button>
                      </div>
                    )}

                    {status === "Waiting Confirmation" && isActive && (
                      <div className={styles.proofActions}>
                        <button
                          type="button"
                          className={styles.acceptButton}
                          disabled={busy}
                          onClick={() =>
                            handleConfirmationDecision(
                              participant.id,
                              "accept",
                              Boolean(proof)
                            )
                          }
                        >
                          Terima
                        </button>

                        <button
                          type="button"
                          className={styles.rejectButton}
                          disabled={busy}
                          onClick={() =>
                            handleConfirmationDecision(
                              participant.id,
                              "reject",
                              Boolean(proof)
                            )
                          }
                        >
                          Tolak
                        </button>
                      </div>
                    )}

                    {status === "Waiting Confirmation" && !proof && (
                      <p className={styles.emptyText}>
                        Peserta mengonfirmasi pembayaran tanpa mengunggah bukti.
                      </p>
                    )}

                    {status === "Unpaid" && isActive && (
                      <div className={styles.proofActions}>
                        <button
                          type="button"
                          className={styles.acceptButton}
                          disabled={busy}
                          onClick={() =>
                            handleSetAsPaid(participant.id)
                          }
                        >
                          Set as Paid
                        </button>
                      </div>
                    )}

                    {status === "Paid" && (
                      <div className={styles.proofActions}>
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          disabled={busy}
                          onClick={() => handleCorrection(participant)}
                        >
                          Koreksi Pembayaran
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}

              {participants.length === 0 && (
                <p className={styles.emptyText}>
                  Belum ada peserta dalam tagihan ini.
                </p>
              )}
            </div>
          </section>

          <details className="lb-fold"><summary>Rincian Tagihan</summary>
            <div className={styles.sectionHeading+" lb-sectionHeading"}>
              <div>
                <h2>Rincian Tagihan</h2>
                <p>
                  Informasi transaksi yang dibagikan kepada peserta
                </p>
              </div>
            </div>

            <div className={styles.detailCard+" lb-detailCard"}>
              <div className={styles.detailRow}>
                <span>Nama Tempat / Merchant</span>
                <strong>{bill.merchant || "-"}</strong>
              </div>

              {bill.notes && (
                <div className={styles.notes}>
                  <span>Catatan</span>
                  <p>{bill.notes}</p>
                </div>
              )}

              <div className={styles.itemList}>
                <h3>Daftar Item</h3>

                {(data.items ?? []).length === 0 ? (
                  <p className={styles.emptyText}>
                    Belum ada item.
                  </p>
                ) : (
                  (data.items ?? [])
                    .slice()
                    .sort((a, b) => a.sortOrder - b.sortOrder)
                    .map((item) => (
                      <div className={styles.itemRow} key={item.id}>
                        <div>
                          <strong>{item.name}</strong>
                          <span>
                            {item.quantity} ×{" "}
                            {formatCurrency(Number(item.unitPrice))}
                          </span>
                        </div>

                        <strong>
                          {formatCurrency(Number(item.total))}
                        </strong>
                      </div>
                    ))
                )}
              </div>

              <div className={styles.totalList}>
                <div>
                  <span>Subtotal</span>
                  <strong>{formatCurrency(subtotal)}</strong>
                </div>

                {taxAmount > 0 && (
                  <div>
                    <span>
                      {taxTreatment === "included"
                        ? "Pajak (Sudah Termasuk)"
                        : "Pajak"}
                    </span>
                    <strong>{formatCurrency(taxAmount)}</strong>
                  </div>
                )}

                {serviceChargeAmount > 0 && (
                  <div>
                    <span>Service Charge</span>
                    <strong>{formatCurrency(serviceChargeAmount)}</strong>
                  </div>
                )}

                {discountAmount > 0 && (
                  <div>
                    <span>Diskon</span>
                    <strong>
                      -{formatCurrency(discountAmount)}
                    </strong>
                  </div>
                )}

                <div className={styles.grandTotal}>
                  <span>Total Tagihan</span>
                  <strong>{formatCurrency(grandTotal)}</strong>
                </div>
              </div>
            </div>
          </details>

          <div className={styles.footerActions+" lb-footerActions"}>
            {isActive && (
              <button
                type="button"
                className={styles.acceptButton}
                disabled={busy}
                onClick={handleMarkAsDone}
              >
                {busy ? "Memproses..." : "Mark as Done"}
              </button>
            )}

            {isCompleted && (
              <button
                type="button"
                className={styles.deleteButton}
                disabled={busy}
                onClick={handleDelete}
              >
                {busy ? "Memproses..." : "Hapus Tagihan"}
              </button>
            )}
          </div>
        </div>
      </main>

      {selectedProof && (
        <div
          className={styles.modalBackdrop}
          role="presentation"
          onClick={() => setSelectedProof(null)}
        >
          <section
            className={styles.proofModal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="proof-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className={styles.modalHeader}>
              <div>
                <h2 id="proof-title">Bukti Pembayaran</h2>
                <p>{selectedProof.participantName}</p>
              </div>

              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setSelectedProof(null)}
              >
                ×
              </button>
            </div>

            <p className={styles.fileName}>
              {selectedProof.fileName}
            </p>

            {selectedProof.mimeType === "application/pdf" ? (
              <iframe
                className={styles.pdfPreview}
                src={selectedProof.fileUrl}
                title={`Bukti pembayaran ${selectedProof.participantName}`}
              />
            ) : (
              <NextImage unoptimized width={1024} height={1024} style={{height:"auto"}}
                className={styles.imagePreview}
                src={selectedProof.fileUrl}
                alt={`Bukti pembayaran ${selectedProof.participantName}`}
              />
            )}

            <p className={styles.uploadDate}>
              Diunggah {formatDate(selectedProof.uploadedAt)}
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
