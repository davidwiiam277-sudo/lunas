"use client";
import { useEffect, useRef } from "react";
import { usePwaInstall } from "@/features/pwa/hooks/usePwaInstall";
import PwaInstallGuide from "./PwaInstallGuide";
import s from "./PwaInstallBanner.module.css";
export default function InstallPopup() {
  const {
    showHomeBanner,
    isIOS,
    isIOSGuideOpen,
    installApp,
    dismissBanner,
    openIOSGuide,
    closeIOSGuide,
  } = usePwaInstall();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (!showHomeBanner || !el) return;
    const timer = setTimeout(() => el.showModal(), 1500);
    return () => {
      clearTimeout(timer);
      el.close();
    };
  }, [showHomeBanner]);
  return (
    <>
      {showHomeBanner && (
        <dialog
          ref={dialog}
          className={s.popup}
          aria-labelledby="install-title"
          onCancel={dismissBanner}
        >
          <div className={s.icon}>L</div>
          <h2 id="install-title">Instal LUNAS</h2>
          <p>Buka tagihan dan grup langsung dari layar utama perangkat kamu.</p>
          <button
            className={s.installButton}
            onClick={() => {
              dismissBanner();
              if (isIOS) openIOSGuide();
              else void installApp();
            }}
          >
            Instal aplikasi
          </button>
          <button className={s.later} onClick={dismissBanner}>
            Nanti saja
          </button>
        </dialog>
      )}
      <PwaInstallGuide isOpen={isIOSGuideOpen} onClose={closeIOSGuide} />
    </>
  );
}
