"use client";

import { useRef, useState } from "react";
import styles from "./HomeScreen.module.css";
import AppNavigation from "@/components/layout/AppNavigation";
import CameraCaptureModal from "./CameraCaptureModal";
import PwaInstallBanner from "@/components/pwa/PwaInstallBanner";
const handleHomeNavigation = () => {
  window.scrollTo({ top: 0, behavior: "smooth" });
};

interface HomeScreenProps {
  loginOpen:boolean;
  onGroups: () => void;
  onScanReceipt: () => void;
  onManualBill: () => void;
  isScanSourceOpen: boolean;
  onCloseScanSource: () => void;
  onSelectReceipt: (file: File) => void;
  onActivityClick?: () => void;
  onHistoryClick?: () => void;
  onProfileClick?: () => void;

  // OCR monthly quota
  ocrQuota: {
    remaining: number;
    limit: number;
  } | null;
  isOcrQuotaLoading: boolean;
  isOcrQuotaError: boolean;
}

export default function HomeScreen({
  loginOpen,
  onGroups,
  onScanReceipt,
  onManualBill,
  isScanSourceOpen,
  onCloseScanSource,
  onSelectReceipt,
  onActivityClick,
  onHistoryClick,
  onProfileClick,
  ocrQuota,
  isOcrQuotaLoading,
  isOcrQuotaError,
}: HomeScreenProps) {
  const [isCameraOpen, setIsCameraOpen] = useState(false);

  const galleryInputRef = useRef<HTMLInputElement>(null);

  const handleReceiptSelected = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      event.target.value = "";
      return;
    }

    onSelectReceipt(file);
    event.target.value = "";
  };

  return (
    <div className={styles.homeLayout}>
      <AppNavigation
        activeItem="home"
        onHomeClick={handleHomeNavigation}
        onHistoryClick={onHistoryClick}
        onActivityClick={onActivityClick}
        onProfileClick={onProfileClick}
      />

      <main className={styles.home+" lunas-surface"}>
        <header className={styles.header}>
          <div className={styles.logo} aria-label="LUNAS">
            <span className={styles.logoMark}>L</span>
            <span>LUNAS</span>
          </div>
        </header>

        {!loginOpen && !isScanSourceOpen && <PwaInstallBanner />}

        <section className={styles.hero}>
          <div className={styles.heroContent}>
            <span className="welcome-label">WELCOME TO LUNAS</span><h1>Split bills,<br/><span>without the hassle</span></h1>
          </div>

          <div className={styles.featureSection}>
            <div className={styles.sectionHeading}><h2>Mulai dari mana?</h2></div><div className={styles.featureGrid}>
              <button
                type="button"
                className={`${styles.featureCard} ${styles.manualCard}`}
                onClick={onManualBill}
              >
                <span className={styles.featureIcon}>
                  <svg
                    viewBox="0 0 24 24"
                    width="22"
                    height="22"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m15 5 4 4M4 20l4-1L21 6l-4-4L4 15z" />
                  </svg>
                </span>
                <span className={styles.featureTitle}>Input Manual</span>
                <span className={styles.featureDescription}>
                  Bagi satu tagihan per item.
                </span>
              </button>

              <button
                type="button"
                className={`${styles.featureCard} ${styles.scanCard}`}
                onClick={onScanReceipt}
              >
                <span className={styles.featureIcon}>
                  <svg
                    viewBox="0 0 24 24"
                    width="22"
                    height="22"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M3 8V4a1 1 0 0 1 1-1h4m8 0h4a1 1 0 0 1 1 1v4M3 16v4a1 1 0 0 0 1 1h4m8 0h4a1 1 0 0 0 1-1v-4M3 12h18" />
                  </svg>
                </span>
                <span className={styles.featureTitle}>Scan Struk</span>
                <span className={styles.featureDescription}>
                  Ambil foto atau pilih gambar struk.
                </span>
              </button>

              <button
                type="button"
                className={`${styles.featureCard} ${styles.sharedCard}`}
                onClick={onGroups}
              >
                <span className={styles.featureIcon}>
                  <svg
                    viewBox="0 0 24 24"
                    width="22"
                    height="22"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="9" cy="8" r="4" />
                    <path d="M2 21a7 7 0 0 1 14 0M16 4a4 4 0 0 1 0 8m2 3a6 6 0 0 1 4 6" />
                  </svg>
                </span>
                <span className={styles.featureTitle}>Shared Expenses</span>
                <span className={styles.featureDescription}>
                  Catat pengeluaran dan hitung saldo grup.
                </span>

              </button>
            </div>
          </div>
        </section>

        <footer className={styles.footer}>
          <span>© 2026 LUNAS</span>
        </footer>

        {isScanSourceOpen && (
          <div
            className={styles.scanSourceOverlay}
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                onCloseScanSource();
              }
            }}
          >
            <section
              className={styles.scanSourceModal}
              role="dialog"
              aria-modal="true"
              aria-labelledby="scan-source-title"
            >
              <div className={styles.scanSourceHandle} />

              <button
                type="button"
                className={styles.scanSourceClose}
                onClick={onCloseScanSource}
                aria-label="Tutup"
              >
                ×
              </button>

              <div className={styles.scanSourceIcon}>
                <svg
                  viewBox="0 0 24 24"
                  width="22"
                  height="22"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M3 8V4a1 1 0 0 1 1-1h4m8 0h4a1 1 0 0 1 1 1v4M3 16v4a1 1 0 0 0 1 1h4m8 0h4a1 1 0 0 0 1-1v-4M3 12h18" />
                </svg>
              </div>

              <span className={styles.modalEyebrow}>SCAN STRUK</span>

              <h2 id="scan-source-title">Pilih sumber struk</h2>

              <p>
                Ambil foto struk atau pilih gambar yang sudah tersimpan di
                perangkat kamu.
              </p>

              <div className={styles.scanQuota}>
                <span>Sisa kuota OCR</span>

                <strong>
                  {isOcrQuotaLoading
                    ? "Memuat..."
                    : isOcrQuotaError || !ocrQuota
                      ? "Tidak tersedia"
                      : `${ocrQuota.remaining}/${ocrQuota.limit}`}
                </strong>
              </div>

              {isOcrQuotaError && (
                <p className={styles.scanQuotaWarning}>
                  Gagal memuat kuota OCR. Tutup modal ini dan coba buka kembali.
                </p>
              )}

              {!isOcrQuotaLoading &&
                !isOcrQuotaError &&
                ocrQuota?.remaining === 0 && (
                  <p className={styles.scanQuotaWarning}>
                    Kuota OCR bulan ini sudah habis. Kamu masih bisa membuat
                    tagihan secara manual.
                  </p>
                )}

              <div className={styles.scanSourceOptions}>
                <button
                  type="button"
                  className={styles.scanSourceOption}
                  onClick={() => setIsCameraOpen(true)}
                  disabled={
                    isOcrQuotaLoading ||
                    isOcrQuotaError ||
                    !ocrQuota ||
                    ocrQuota.remaining <= 0
                  }
                >
                  <span className={styles.scanSourceOptionIcon}>◎</span>

                  <span>
                    <strong>Ambil Foto</strong>
                    <small>Gunakan kamera perangkat</small>
                  </span>

                  <span className={styles.scanSourceArrow}>→</span>
                </button>

                <button
                  type="button"
                  className={styles.scanSourceOption}
                  onClick={() => galleryInputRef.current?.click()}
                  disabled={
                    isOcrQuotaLoading ||
                    isOcrQuotaError ||
                    !ocrQuota ||
                    ocrQuota.remaining <= 0
                  }
                >
                  <span className={styles.scanSourceOptionIcon}>▤</span>

                  <span>
                    <strong>Pilih dari Galeri</strong>
                    <small>Gunakan gambar yang tersimpan</small>
                  </span>

                  <span className={styles.scanSourceArrow}>→</span>
                </button>
              </div>

              <button
                type="button"
                className={styles.scanSourceCancel}
                onClick={onCloseScanSource}
              >
                Kembali ke Home
              </button>
            </section>
          </div>
        )}

        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          className={styles.hiddenFileInput}
          onChange={handleReceiptSelected}
        />

        {isCameraOpen && (
          <CameraCaptureModal
            onClose={() => setIsCameraOpen(false)}
            onCapture={(file) => {
              setIsCameraOpen(false);
              onSelectReceipt(file);
            }}
          />
        )}
      </main>
    </div>
  );
}
