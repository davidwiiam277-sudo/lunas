
"use client";
import ParticipantLoading from "../../ParticipantLoading";
import NextImage from "next/image";
import {useRouter} from "next/navigation";
import {useFileUrl} from "@/features/scan/useFileUrl";

import { Suspense, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";

import styles from "./page.module.css";

const MAX_FILE_SIZE = 3 * 1024 * 1024;

const ALLOWED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

type PaymentStatus =
  | "Unpaid"
  | "Waiting Confirmation"
  | "Paid";

type ParticipantBillResponse = {
  billId: string;
  billTitle: string;
  status: "Active" | "Completed";
  proofRequired: boolean;
  participants: Array<{
    id: string;
    name: string;
    isOrganizer: boolean;
  }>;
  payments: Array<{
    participantId: string;
    status: PaymentStatus;
  }>;
};

type ApiResponse = {
  success: boolean;
  data?: ParticipantBillResponse & {
    proofId?: string;
    fileName?: string;
    fileSize?: number;
  };
  error?: {
    code: string;
    message: string;
  };
};

function ParticipantPaymentProofContent({ shareId }: { shareId: string }) {
  const router=useRouter();

  const [billTitle, setBillTitle] = useState("");
  const [participantId, setParticipantId] = useState("");
  const [participantName, setParticipantName] = useState("");
  const [paymentStatus, setPaymentStatus] =
    useState<PaymentStatus>("Unpaid");

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const previewUrl=useFileUrl(selectedFile);

  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function loadBill() {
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

        const responseText = await response.text();

let result: ApiResponse;

try {
  result = JSON.parse(responseText) as ApiResponse;
} catch {
  throw new Error(
    `Server mengembalikan respons yang bukan JSON (HTTP ${response.status}): ${responseText.slice(0, 300)}`
  );
}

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

        if (data.status !== "Active") {
          throw new Error(
            "Tagihan ini sudah selesai dan tidak menerima pembayaran baru."
          );
        }

        if (!data.proofRequired) {
          router.push(`/bill/${shareId}/payment`);
          return;
        }

        const participant = data.participants.find(
          (item) => item.id === selectedId
        );

        if (!participant) {
          throw new Error(
            "Identitas peserta tidak ditemukan. Silakan pilih ulang."
          );
        }

        if (participant.isOrganizer) {
          router.push(`/bill/${shareId}`);
          return;
        }

        const payment = data.payments?.find(
          (item) => item.participantId === selectedId
        );

        if (!payment) {
          throw new Error(
            "Data pembayaran peserta tidak ditemukan."
          );
        }

        setBillTitle(data.billTitle);
        setParticipantId(participant.id);
        setParticipantName(participant.name);
        setPaymentStatus(payment.status);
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

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;

    setError("");

    if (
      !ALLOWED_TYPES.includes(
        file.type as (typeof ALLOWED_TYPES)[number]
      )
    ) {
      setError("Format file harus JPG, PNG, WEBP, atau PDF.");
      return;
    }

    if (file.size <= 0 || file.size > MAX_FILE_SIZE) {
      setError("Ukuran file maksimal 3 MB.");
      return;
    }

    setSelectedFile(file);
  };

  const handleSubmit = async () => {
    if (!participantId || !selectedFile || isSubmitting) {
      setError("Pilih bukti pembayaran terlebih dahulu.");
      return;
    }

    if (paymentStatus !== "Unpaid") {
      setError(
        "Bukti hanya dapat dikirim ketika status pembayaran masih Unpaid."
      );
      return;
    }

    setIsSubmitting(true);
    setError("");

    try {
      const formData = new FormData();
      formData.append("participantId", participantId);
      formData.append("proof", selectedFile);

      const response = await fetch(
        `/api/participant/bills/${encodeURIComponent(shareId)}/payment-proof`,
        {
          method: "POST",
          body: formData,
        }
      );

      const responseText = await response.text();

      let result: ApiResponse;

      try {
        result = JSON.parse(responseText) as ApiResponse;
      } catch {
        throw new Error(
          `Server mengembalikan respons yang bukan JSON (HTTP ${response.status}): ${responseText.slice(0, 300)}`
        );
      }

      if (!response.ok || !result.success) {
        throw new Error(
          result.error?.message ??
            "Bukti pembayaran gagal dikirim. Silakan coba kembali."
        );
      }

      setPaymentStatus("Waiting Confirmation");
      setIsSubmitted(true);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Terjadi kesalahan saat mengunggah bukti pembayaran."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) return <ParticipantLoading title="Unggah bukti pembayaran" />;

  if (error && !participantId) {
    return (
      <main className={styles.centerPage}>
        <div className={styles.messageCard}>
          <h1>Halaman tidak tersedia</h1>
          <p>{error}</p>
          <Link href="/">Kembali ke Beranda</Link>
        </div>
      </main>
    );
  }

  if (!participantId) return <ParticipantLoading title="Unggah bukti pembayaran" />;

  if (
    isSubmitted ||
    paymentStatus === "Waiting Confirmation" ||
    paymentStatus === "Paid"
  ) {
    const isPaid = paymentStatus === "Paid";

    return (
      <main className={styles.centerPage}>
        <div className={styles.successCard}>
          <div className={styles.successIcon}>
            {isPaid ? "✓" : "◷"}
          </div>

          <span className={styles.eyebrow}>BUKTI PEMBAYARAN</span>

          <h1>
            {isPaid
              ? "Pembayaran Dikonfirmasi"
              : "Bukti Berhasil Dikirim"}
          </h1>

          <p>
            {isPaid
              ? "Organizer sudah menerima dan mengonfirmasi pembayaran kamu."
              : "Bukti pembayaran kamu sudah dikirim dan sedang menunggu pemeriksaan Organizer."}
          </p>

          {selectedFile && (
            <div className={styles.uploadedFile}>
              <span className={styles.fileIcon}>▤</span>
              <div>
                <strong>{selectedFile.name}</strong>
                <small>
                  {new Date().toLocaleString("id-ID")}
                </small>
              </div>
            </div>
          )}

          <Link
            href={`/bill/${shareId}/payment`}
            className={styles.secondaryButton}
          >
            Kembali ke pembayaran
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className={styles.page+" lb-page"}>
      <div className={styles.container+" lb-container"}>
        <Link
          href={`/bill/${shareId}/payment`}
          className={styles.backLink+" flow-back"}
        >
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m14 6-6 6 6 6"/></svg> Kembali ke pembayaran
        </Link>

        <header className={styles.header+" lb-header"}>
          <span className={styles.eyebrow}>LANGKAH PEMBAYARAN</span>
          <h1>Upload Bukti Pembayaran</h1>
          <p>
            Unggah bukti pembayaran agar Organizer dapat memeriksa dan
            mengonfirmasi pembayaran kamu.
          </p>
        </header>

        <section className={styles.identityCard+" lb-identityCard"}>
          <div className={styles.avatar}>
            {participantName.charAt(0).toUpperCase()}
          </div>
          <div>
            <span>Peserta</span>
            <strong>{participantName}</strong>
            <small>{billTitle}</small>
          </div>
        </section>

        <section className={styles.uploadCard+" lb-uploadCard"}>
          <div className={styles.uploadHeading}>
            <h2>Bukti Pembayaran</h2>
            <span className={styles.requiredBadge}>Wajib</span>
          </div>

          <p className={styles.helperText}>
            Pastikan bukti pembayaran menampilkan informasi transaksi yang
            jelas dan dapat dibaca.
          </p>

          {!selectedFile ? (
            <label className={styles.uploadArea}>
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                onChange={(event) => {
                  handleFileChange(event.target.files?.[0]);
                  event.target.value = "";
                }}
                disabled={isSubmitting}
              />
              <span className={styles.uploadIcon}>↑</span>
              <strong>Pilih file bukti pembayaran</strong>
              <span>JPG, PNG, WEBP, atau PDF · Maksimal 3 MB</span>
            </label>
          ) : (
            <div className={styles.previewCard+" lb-previewCard"}>
              <div className={styles.previewHeader}>
                <div className={styles.previewInfo}>
                  <strong>Preview Bukti</strong>
                  <small>{selectedFile.name}</small>
                </div>

                <div className={styles.previewActions}>
                  <label className={styles.replaceFileButton}>
                    Ganti Gambar
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                      onChange={(event) => {
                        handleFileChange(event.target.files?.[0]);
                        event.target.value = "";
                      }}
                      disabled={isSubmitting}
                    />
                  </label>

                  <button
                    type="button"
                    className={styles.removeFileButton}
                    onClick={() => {
                      setSelectedFile(null);
                      setError("");
                    }}
                    disabled={isSubmitting}
                  >
                    Hapus
                  </button>
                </div>
              </div>

              {selectedFile.type === "application/pdf" ? (
                previewUrl ? (
                  <iframe
                    src={previewUrl}
                    title="Preview bukti pembayaran PDF"
                    className={styles.pdfPreview}
                  />
                ) : null
              ) : previewUrl ? (
                <NextImage unoptimized width={1024} height={1024} style={{height:"auto"}}
                  src={previewUrl}
                  alt="Preview bukti pembayaran"
                  className={styles.imagePreview}
                />
              ) : null}
            </div>
          )}

          {error && (
            <p className={styles.errorMessage} role="alert">
              {error}
            </p>
          )}

          <button
            type="button"
            className={styles.submitButton}
            onClick={handleSubmit}
            disabled={!selectedFile || isSubmitting}
          >
            {isSubmitting ? "Mengirim Bukti..." : "Kirim Bukti Pembayaran"}
          </button>

          <p className={styles.privacyNote}>
            Bukti pembayaran akan disimpan bersama data tagihan agar dapat
            diperiksa oleh Organizer.
          </p>
        </section>
      </div>
    </main>
  );
}

function ParticipantRoute() {
  const { shareId } = useParams<{ shareId: string }>();
  return <ParticipantPaymentProofContent key={shareId} shareId={shareId} />;
}

export default function ParticipantPaymentProofPage() {
  return (
    <Suspense fallback={<ParticipantLoading title="Unggah bukti pembayaran" />}>
      <ParticipantRoute />
    </Suspense>
  );
}
