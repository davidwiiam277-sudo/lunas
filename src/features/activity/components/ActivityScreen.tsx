
"use client";

import { useCallback, useEffect, useState } from "react";

import AppNavigation from "@/components/layout/AppNavigation";

import styles from "./ActivityScreen.module.css";

interface ActivityScreenProps {
  onHomeClick: () => void;
  onHistoryClick: () => void;
  onOpenBill: (billId: string) => void;
  onProfileClick?: () => void;
}

type PaymentStatus = "Unpaid" | "Waiting Confirmation";

type PaymentDecision = "accept" | "reject";

interface ActivityItem {
  billId: string;
  billTitle: string;
  billStatus: string;
  createdAt: string;
  participantId: string;
  participantName: string;
  paymentStatus: PaymentStatus;
  confirmedAt: string | null;
  proof: {
    id: string;
    fileName: string;
    mimeType: string;
    fileSize: number;
    status: string;
    fileUrl: string;
  } | null;
}

interface ActivityResponse {
  success: boolean;
  data?: {
    activities: ActivityItem[];
    total: number;
  };
  error?: {
    message?: string;
  };
}

function formatDate(value: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleDateString("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function ActivityScreen({
  onHomeClick,
  onHistoryClick,
  onOpenBill,
  onProfileClick,
}: ActivityScreenProps) {
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [processingKey, setProcessingKey] = useState("");

  const loadActivity = useCallback(async () => {
    setIsLoading(true);

    try {
      const response = await fetch("/api/organizer/activity", {
        method: "GET",
        cache: "no-store",
      });

      const result = (await response.json()) as ActivityResponse;

      if (!response.ok || !result.success || !result.data) {
        throw new Error(
          result.error?.message || "Aktivitas gagal dimuat."
        );
      }

      setActivities(result.data.activities);
      setError("");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Aktivitas gagal dimuat. Silakan coba kembali."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadActivity();

    const handleFocus = () => {
      void loadActivity();
    };

    window.addEventListener("focus", handleFocus);

    return () => {
      window.removeEventListener("focus", handleFocus);
    };
  }, [loadActivity]);

  const handleOpenActivityBill = (activity: ActivityItem) => {
    onOpenBill(activity.billId);
  };

  const handleReviewConfirmation = async (
    activity: ActivityItem,
    decision: PaymentDecision
  ) => {
    const key = `${activity.billId}:${activity.participantId}`;

    if (processingKey === key) return;

    if (decision === "reject") {
      const confirmed = window.confirm(
        `Tolak konfirmasi pembayaran dari ${activity.participantName}? Status pembayaran peserta akan dikembalikan menjadi Unpaid.`
      );

      if (!confirmed) return;
    }

    setProcessingKey(key);

    try {
      const response = await fetch(
        `/api/organizer/bills/${activity.billId}/participants/${activity.participantId}/confirmation`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ decision }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error?.message ||
            (decision === "accept"
              ? "Konfirmasi pembayaran gagal diterima."
              : "Konfirmasi pembayaran gagal ditolak.")
        );
      }

      await loadActivity();
    } catch (err) {
      window.alert(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan saat memproses konfirmasi pembayaran."
      );
    } finally {
      setProcessingKey("");
    }
  };

  const handleSetPaid = async (activity: ActivityItem) => {
    const key = `${activity.billId}:${activity.participantId}`;

    if (processingKey === key) return;

    const confirmed = window.confirm(
      `Tandai pembayaran ${activity.participantName} sebagai Paid?`
    );

    if (!confirmed) return;

    setProcessingKey(key);

    try {
      const response = await fetch(
        `/api/organizer/bills/${activity.billId}/participants/paid`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            participantId: activity.participantId,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error?.message ||
            "Gagal memperbarui status pembayaran."
        );
      }

      await loadActivity();
    } catch (err) {
      window.alert(
        err instanceof Error
          ? err.message
          : "Operasi gagal."
      );
    } finally {
      setProcessingKey("");
    }
  };

  const groupedActivities = Array.from(
    activities.reduce((map, activity) => {
      const existing = map.get(activity.billId) ?? [];
      existing.push(activity);
      map.set(activity.billId, existing);
      return map;
    }, new Map<string, ActivityItem[]>())
  );

  return (
    <div className={styles.activityLayout}>
      <AppNavigation
        activeItem="activity"
        onHomeClick={onHomeClick}
        onActivityClick={() => void loadActivity()}
        onHistoryClick={onHistoryClick}
        onProfileClick={onProfileClick}
      />

      <main className={styles.activityMain}>
        <section className={styles.pageHeading}>
          <div>
            <h1>Aktivitas</h1>
            <p>
              Pantau pembayaran peserta dari tagihan yang kamu buat.
            </p>
          </div>
        </section>

        {isLoading ? (
          <section className={styles.stateCard}>
            <div className={styles.loadingSpinner} />
            <p>Memuat aktivitas...</p>
          </section>
        ) : error ? (
          <section className={styles.stateCard}>
            <div className={styles.stateIcon}>!</div>
            <h2>Aktivitas gagal dimuat</h2>
            <p>{error}</p>
            <button
              type="button"
              className={styles.primaryButton}
              onClick={() => void loadActivity()}
            >
              Coba Lagi
            </button>
          </section>
        ) : groupedActivities.length === 0 ? (
          <section className={styles.emptyState}>
            <div className={styles.emptyIcon}>✓</div>
            <h2>Semua pembayaran sudah beres</h2>
            <p>
              Belum ada peserta yang perlu dikonfirmasi atau ditandai
              pembayarannya.
            </p>
          </section>
        ) : (
          <section className={styles.billList}>
            {groupedActivities.map(([billId, billActivities]) => {
              const first = billActivities[0];

              return (
                <article className={styles.billCard} key={billId}>
                  <div className={styles.billHeader}>
                    <div className={styles.billHeading}>
                      <span className={styles.billEyebrow}>TAGIHAN</span>
                      <h2>{first.billTitle || "Tagihan Bersama"}</h2>
                    </div>

                    <span className={styles.createdDate}>
                      Dibuat {formatDate(first.createdAt)}
                    </span>

                    <button
                      type="button"
                      className={styles.detailButton}
                      onClick={() => handleOpenActivityBill(first)}
                    >
                      Lihat Detail
                      <span aria-hidden="true"> →</span>
                    </button>
                  </div>

                  <div className={styles.participantList}>
                    {billActivities.map((activity) => {
                      const key =
                        `${activity.billId}:${activity.participantId}`;

                      const isProcessing = processingKey === key;

                      return (
                        <div
                          className={styles.participantRow}
                          key={activity.participantId}
                        >
                          <div className={styles.participantInfo}>
                            <div className={styles.avatar}>
                              {activity.participantName
                                .trim()
                                .charAt(0)
                                .toUpperCase() || "?"}
                            </div>

                            <div className={styles.participantText}>
                              <strong>{activity.participantName}</strong>

                              <span
                                className={
                                  activity.paymentStatus ===
                                  "Waiting Confirmation"
                                    ? styles.waitingStatus
                                    : styles.unpaidStatus
                                }
                              >
                                <span className={styles.statusDot} />
                                {activity.paymentStatus}
                              </span>
                            </div>
                          </div>

                          <div className={styles.participantActions}>
                            {activity.paymentStatus ===
                              "Waiting Confirmation" && (
                              <>
                                {activity.proof && (
                                  <a
                                    className={styles.proofLink}
                                    href={activity.proof.fileUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    <span aria-hidden="true">↗</span>
                                    Lihat Bukti
                                  </a>
                                )}

                                <button
                                  type="button"
                                  className={styles.acceptButton}
                                  disabled={isProcessing}
                                  onClick={() =>
                                    void handleReviewConfirmation(
                                      activity,
                                      "accept"
                                    )
                                  }
                                >
                                  {isProcessing ? "Memproses..." : "Accept"}
                                </button>

                                <button
                                  type="button"
                                  className={styles.rejectButton}
                                  disabled={isProcessing}
                                  onClick={() =>
                                    void handleReviewConfirmation(
                                      activity,
                                      "reject"
                                    )
                                  }
                                >
                                  Reject
                                </button>
                              </>
                            )}

                            {activity.paymentStatus === "Unpaid" && (
                              <button
                                type="button"
                                className={styles.setPaidButton}
                                disabled={isProcessing}
                                onClick={() =>
                                  void handleSetPaid(activity)
                                }
                              >
                                {isProcessing
                                  ? "Memproses..."
                                  : "Set as Paid"}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
}
