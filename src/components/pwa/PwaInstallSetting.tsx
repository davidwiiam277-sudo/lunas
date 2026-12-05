"use client";

import { usePwaInstall } from "@/features/pwa/hooks/usePwaInstall";
import PwaInstallGuide from "./PwaInstallGuide";
import styles from "./PwaInstallSetting.module.css";

export default function PwaInstallSetting() {
  const {
    canInstall,
    isIOS,
    isIOSGuideOpen,
    installApp,
    openIOSGuide,
    closeIOSGuide,
  } = usePwaInstall();

  if (!canInstall) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        className={styles.settingItem}
        onClick={() => {
          if (isIOS) {
            openIOSGuide();
          } else {
            void installApp();
          }
        }}
      >
        <span className={styles.settingIcon} aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <rect x="4" y="2.5" width="16" height="19" rx="2.5" />
            <path d="M9 18h6" />
            <path d="M12 6v7" />
            <path d="m9 10 3 3 3-3" />
          </svg>
        </span>

        <span className={styles.settingText}>
          <strong>Instal Aplikasi LUNAS</strong>
          <small>
            Tambahkan LUNAS ke perangkat kamu
          </small>
        </span>

        <span className={styles.chevron} aria-hidden="true">
          →
        </span>
      </button>

      <PwaInstallGuide
        isOpen={isIOSGuideOpen}
        onClose={closeIOSGuide}
      />
    </>
  );
}