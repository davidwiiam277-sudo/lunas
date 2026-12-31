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
  displayName: string;
  loginOpen: boolean;
  onGroups: () => void;
  onScanReceipt: () => void;
  onManualBill: () => void;
  isScanSourceOpen: boolean;
  onCloseScanSource: () => void;
  onSelectReceipt: (file: File) => void;
  onBell?: () => void;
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
  onRetryQuota: () => void;
  quotaMessage: string;
}

export default function HomeScreen({
  displayName,
  loginOpen,
  onGroups,
  onScanReceipt,
  onManualBill,
  isScanSourceOpen,
  onCloseScanSource,
  onSelectReceipt,
  onBell,
  onActivityClick,
  onHistoryClick,
  onProfileClick,
  ocrQuota,
  isOcrQuotaLoading,
  isOcrQuotaError,
  onRetryQuota,
  quotaMessage,
}: HomeScreenProps) {
  const [isCameraOpen, setIsCameraOpen] = useState(false);

  const [unread, setUnread] = useState(0);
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
        onUnread={setUnread}
        activeItem="home"
        onHomeClick={handleHomeNavigation}
        onHistoryClick={onHistoryClick}
        onActivityClick={onActivityClick}
        onProfileClick={onProfileClick}
      />

      <main className={styles.home + " lunas-surface"}>
        <div className={styles.shortcuts}>
          <button onClick={onProfileClick} aria-label="Buka profil">
            <b>{displayName.charAt(0).toUpperCase()}</b>
            <span>
              Halo,<strong>{displayName}</strong>
            </span>
          </button>
          <button
            onClick={onBell || onActivityClick}
            aria-label={unread ? "Notifikasi baru" : "Buka aktivitas"}
          >
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.8"
            >
              <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
            </svg>
            {unread > 0 && <i />}
          </button>
        </div>
        {!loginOpen && !isScanSourceOpen && <PwaInstallBanner />}

        <section className={styles.hero}>
          <div className={styles.heroContent}>
            <span className="welcome-label">SELAMAT DATANG DI LUNAS</span>
            <h1>
              Bagi tagihan,
              <br />
              <span>tanpa ribet</span>
            </h1>
            <p>
              Buat tagihan, bagi pengeluaran, dan pantau pembayaran bersama
              dengan lebih mudah.
            </p>
          </div>

          <div className={styles.featureSection}>
            <div className={styles.sectionHeading}>
              <h2>Mulai dari mana?</h2>
            </div>
            <div className={styles.featureGrid}>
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

              {!isOcrQuotaLoading &&
              !isOcrQuotaError &&
              ocrQuota?.remaining === 0 ? (
                <>
                  <h2 id="scan-source-title">Scan bulan ini sudah habis</h2>
                  <p>
                    Kuota diperbarui awal bulan depan. Kamu tetap bisa membagi
                    tagihan secara manual.
                  </p>
                  <button
                    type="button"
                    className={styles.scanSourceOption}
                    onClick={() => {
                      onCloseScanSource();
                      onManualBill();
                    }}
                  >
                    Input Manual
                  </button>
                </>
              ) : (
                <>
                  <h2 id="scan-source-title">Pilih sumber struk</h2>
                  {isOcrQuotaError && (
                    <p className={styles.scanQuotaWarning}>
                      {quotaMessage}
                      <button
                        className="retry-ocr"
                        type="button"
                        onClick={onRetryQuota}
                      >
                        Coba lagi
                      </button>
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
                </>
              )}
              <button
                type="button"
                className={styles.scanSourceCancel}
                onClick={onCloseScanSource}
              >
                Kembali ke Beranda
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
