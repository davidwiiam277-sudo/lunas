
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
  const [isComingSoonOpen, setIsComingSoonOpen] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);

  const galleryInputRef = useRef<HTMLInputElement>(null);

  const handleReceiptSelected = (
    event: React.ChangeEvent<HTMLInputElement>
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

    <main className={styles.home}>
      <header className={styles.header}>
        <div className={styles.logo} aria-label="LUNAS">
          <span className={styles.logoMark}>L</span>
          <span>LUNAS</span>
        </div>

        <span className={styles.headerLabel}>SPLIT BILL MADE SIMPLE</span>
      </header>

      <PwaInstallBanner />

      <section className={styles.hero}>
        <div className={styles.heroContent}>
          <span className={styles.eyebrow}>WELCOME TO LUNAS</span>

          <h1>
            Split bills,
            <br />
            <span>without the hassle.</span>
          </h1>

          <p>
            Buat tagihan, bagi pengeluaran, dan pantau pembayaran
            bersama dengan lebih mudah.
          </p>
        </div>

        <div className={styles.featureSection}>
          <div className={styles.sectionHeading}>
            <h2>Mulai dari mana?</h2>
            <p>Pilih cara yang ingin kamu gunakan.</p>
          </div>

          <div className={styles.featureGrid}>
            <button
            type="button"
            className={`${styles.featureCard} ${styles.manualCard}`}
            onClick={onManualBill}
            >
              <span className={styles.featureIcon}>✎</span>
              <span className={styles.featureTitle}>Manual</span>
              <span className={styles.featureDescription}>
                Buat tagihan dan atur pembagian item secara manual.
              </span>
              <span className={styles.featureAction}>
                Buat Tagihan <span>→</span>
              </span>
            </button>

            <button
              type="button"
              className={`${styles.featureCard} ${styles.scanCard}`}
              onClick={onScanReceipt}
            >
              <span className={styles.featureIcon}>▧</span>
              <span className={styles.featureTitle}>Scan Receipt</span>
              <span className={styles.featureDescription}>
                Pindai struk untuk membantu memasukkan detail tagihan.
              </span>
              <span className={styles.featureAction}>
                Scan Struk <span>→</span>
              </span>
            </button>

            <button
              type="button"
              className={`${styles.featureCard} ${styles.sharedCard}`}
              onClick={() => setIsComingSoonOpen(true)}
            >
              <span className={styles.comingSoonBadge}>COMING SOON</span>
              <span className={styles.featureIcon}>♧</span>
              <span className={styles.featureTitle}>Shared Expenses</span>
              <span className={styles.featureDescription}>
                Kelola pengeluaran bersama dalam satu grup.
              </span>
              <span className={styles.featureAction}>
                Pelajari Fitur <span>→</span>
              </span>
            </button>
          </div>
        </div>
      </section>

      <footer className={styles.footer}>
        <span>© 2026 LUNAS</span>
        <span>Make every bill clear.</span>
      </footer>

      {isComingSoonOpen && (
        <div
          className={styles.modalOverlay}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setIsComingSoonOpen(false);
            }
          }}
        >
          <section
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="coming-soon-title"
          >
            <div className={styles.modalIcon}>✦</div>

            <span className={styles.modalEyebrow}>COMING SOON</span>

            <h2 id="coming-soon-title">Something exciting is coming!</h2>

            <p>
              Shared Expenses belum tersedia dan sedang dalam
              pengembangan.
            </p>

            <button
              type="button"
              className={styles.modalButton}
              onClick={() => setIsComingSoonOpen(false)}
            >
              Mengerti
            </button>
          </section>
        </div>
      )}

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

            <div className={styles.scanSourceIcon}>▧</div>

            <span className={styles.modalEyebrow}>
              SCAN RECEIPT
            </span>

            <h2 id="scan-source-title">
              Pilih sumber struk
            </h2>

            <p>
              Ambil foto struk atau pilih gambar yang sudah tersimpan
              di perangkat kamu.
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
