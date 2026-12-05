"use client";

import { usePwaInstall } from "@/features/pwa/hooks/usePwaInstall";
import PwaInstallGuide from "./PwaInstallGuide";
import styles from "./PwaInstallBanner.module.css";

export default function PwaInstallBanner() {
  const {
    showHomeBanner,
    isIOS,
    isIOSGuideOpen,
    installApp,
    dismissBanner,
    openIOSGuide,
    closeIOSGuide,
  } = usePwaInstall();

  if (!showHomeBanner) {
    return null;
  }

  return (
    <>
      <section
        className={styles.banner}
        aria-label="Instal aplikasi LUNAS"
      >
        <div className={styles.icon}>L</div>

        <div className={styles.content}>
          <strong>Gunakan LUNAS lebih praktis</strong>
          <p>
            Tambahkan LUNAS ke perangkat kamu agar lebih mudah diakses.
          </p>
        </div>

        <button
          type="button"
          className={styles.installButton}
          onClick={() => {
            if (isIOS) {
              openIOSGuide();
            } else {
              void installApp();
            }
          }}
        >
          Instal
        </button>

        <button
          type="button"
          className={styles.dismissButton}
          onClick={dismissBanner}
          aria-label="Tutup banner instalasi"
        >
          ×
        </button>
      </section>

      <PwaInstallGuide
        isOpen={isIOSGuideOpen}
        onClose={closeIOSGuide}
      />
    </>
  );
}