"use client";
import InstallPopup from "@/components/pwa/PwaInstallBanner";

import { useState } from "react";

import AppNavigation from "@/components/layout/AppNavigation";

import styles from "./BillShareScreen.module.css";

interface BillShareScreenProps {
  billLink: string;
  onHomeClick: () => void;
  onViewBill: () => void;
  onHistoryClick: () => void;
  onActivityClick: () => void;
  onProfileClick: () => void;
}

export default function BillShareScreen({
  billLink,
  onHomeClick,
  onViewBill,
  onHistoryClick,
  onActivityClick,
  onProfileClick,
}: BillShareScreenProps) {
  const [offered, offer] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(billLink);

      setCopied(true);
      offer(true);
      setCopyError(false);
    } catch {
      setCopied(false);
      setCopyError(true);
    }
  };

  const handleWhatsAppShare = () => {
    const message = encodeURIComponent(
      `Halo! Ini link tagihan LUNAS. Silakan buka untuk melihat rincian tagihannya:\n${billLink}`,
    );

    offer(true);
    window.open(
      `https://wa.me/?text=${message}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  return (
    <div className={styles.page}>
      {offered && <InstallPopup afterShare />}
      <AppNavigation
        activeItem="home"
        onHomeClick={onHomeClick}
        onHistoryClick={onHistoryClick}
        onActivityClick={onActivityClick}
        onProfileClick={onProfileClick}
      />

      <main className={styles.workspace+" flow-workspace"}>
        <div className={styles.content}>
          <header className={styles.topbar}>
            <button
              type="button"
              className={styles.homeButton}
              onClick={onHomeClick}
            >
              <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m14 6-6 6 6 6"/></svg>
              <span>Kembali ke Beranda</span>
            </button>
          </header>

          {/* PROGRESS: 06 / 06 */}
          <section className={styles.progressSection+" flow-progress"}>
            <div className={styles.progressHeading}>
              <span>Bagikan Tagihan</span>
              <span className={styles.progressCount}>SELESAI</span>
            </div>

            <div
              className={styles.progressTrack}
              aria-label="Langkah 6 dari 6, selesai"
            >
              {Array.from({ length: 6 }).map((_, index) => (
                <span key={index} className={styles.progressCompleted} />
              ))}
            </div>
          </section>

          {/* INTRO */}
          <section className={styles.intro+" flow-intro"}>
            <h1>Bagikan Tagihan</h1>
            <p>
              Tagihan lu sudah siap. Bagikan link ini ke semua peserta agar
              mereka bisa melihat rincian tagihan.
            </p>
          </section>

          {/* SUCCESS CARD */}
          <section className={styles.successCard}>
            <div className={styles.successIcon}>
              <svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
                <circle
                  cx="24"
                  cy="24"
                  r="22"
                  stroke="currentColor"
                  strokeWidth="2.5"
                />

                <path
                  d="M14 24.5L21 31L34.5 17"
                  stroke="currentColor"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <h2>Tagihan Berhasil Dibuat!</h2>

            <p className={styles.successDescription}>
              Semua informasi tagihan sudah tersimpan dalam prototype ini.
              Sekarang bagikan link kepada peserta.
            </p>

            {/* BILL LINK */}
            <div className={styles.linkSection}>
              <label htmlFor="bill-link">Link Tagihan</label>

              <div className={styles.linkBox}>
                <span id="bill-link" title={billLink}>
                  {billLink}
                </span>

                <button
                  type="button"
                  className={styles.copyButton}
                  onClick={handleCopyLink}
                >
                  {copied ? "Tersalin" : "Salin Link"}
                </button>
              </div>

              {copied && (
                <p className={styles.copyMessage} role="status">
                  Link berhasil disalin.
                </p>
              )}

              {copyError && (
                <p className={styles.errorMessage} role="alert">
                  Link gagal disalin. Silakan salin secara manual.
                </p>
              )}
            </div>

            {/* SHARE ACTIONS */}
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.whatsappButton}
                onClick={handleWhatsAppShare}
              >
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12.04 2C6.53 2 2.05 6.48 2.05 11.99c0 1.76.46 3.48 1.34 5L2 22l5.15-1.35a9.97 9.97 0 0 0 4.88 1.27h.01c5.51 0 9.99-4.48 9.99-9.99A9.93 9.93 0 0 0 19.1 4.9 9.93 9.93 0 0 0 12.04 2Zm0 18.22h-.01a8.27 8.27 0 0 1-4.22-1.16l-.3-.18-3.06.8.82-2.98-.2-.31a8.26 8.26 0 1 1 6.97 3.83Zm4.54-6.19c-.25-.13-1.48-.73-1.71-.81-.23-.08-.4-.13-.57.13-.17.25-.65.81-.8.98-.15.17-.3.19-.55.06-.25-.13-1.05-.39-2-.1-.74-.67-1.24-1.5-1.39-1.75-.15-.25-.02-.39.11-.52.11-.11.25-.3.38-.44.13-.15.17-.25.25-.42.08-.17.04-.32-.02-.44-.06-.13-.57-1.37-.78-1.88-.2-.49-.41-.42-.57-.43h-.49c-.17 0-.44.06-.67.32-.23.25-.88.86-.88 2.1 0 1.24.9 2.44 1.03 2.61.13.17 1.77 2.7 4.29 3.79.6.26 1.07.42 1.44.53.61.19 1.16.16 1.59.1.49-.07 1.48-.61 1.69-1.2.21-.59.21-1.09.15-1.2-.06-.11-.23-.17-.48-.3Z" />
                </svg>

                <span>Bagikan melalui WhatsApp</span>
              </button>

              <button
                type="button"
                className={styles.viewButton}
                onClick={onViewBill}
              >
                <span>Lihat Tagihan</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </section>

          <p className={styles.footerNote}>
            Peserta dapat membuka link untuk melihat tagihan tanpa harus membuat
            akun LUNAS.
          </p>
        </div>
      </main>
    </div>
  );
}

