"use client";
import { useEffect, useRef } from "react";
import { usePwaInstall } from "@/features/pwa/hooks/usePwaInstall";
import PwaInstallGuide from "./PwaInstallGuide";
import s from "./PwaInstallBanner.module.css";
export default function InstallPopup({
  afterShare = false,
}: {
  afterShare?: boolean;
}) {
  const {
    showHomeBanner,
    canInstall,
    isIOS,
    isIOSGuideOpen,
    installApp,
    dismissBanner,
    openIOSGuide,
    closeIOSGuide,
  } = usePwaInstall();
  const eligible = afterShare ? canInstall : showHomeBanner;
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (
      !eligible ||
      !el ||
      (afterShare && sessionStorage.getItem("lunas:install-shared"))
    )
      return;
    const timer = setTimeout(
      () => {
        if (afterShare) sessionStorage.setItem("lunas:install-shared", "1");
        el.showModal();
      },
      afterShare ? 2500 : 1500,
    );
    return () => {
      clearTimeout(timer);
      el.close();
    };
  }, [eligible, afterShare]);
  return (
    <>
      {eligible && (
        <dialog
          ref={dialog}
          className={s.popup}
          aria-labelledby="install-title"
          onCancel={dismissBanner}
        >
          <div className={s.icon}>L</div>
          <h2 id="install-title">Instal LUNAS</h2>
          <p>
            {afterShare
              ? "Tagihan berhasil dibuat. Instal LUNAS untuk memantau pembayaran dari layar utama."
              : "Buka tagihan dan grup langsung dari layar utama perangkat kamu."}
          </p>
          <button
            className={s.installButton}
            onClick={() => {
              dialog.current?.close();
              dismissBanner();
              if (isIOS) openIOSGuide();
              else void installApp();
            }}
          >
            Instal aplikasi
          </button>
          <button
            className={s.later}
            onClick={() => {
              dialog.current?.close();
              dismissBanner();
            }}
          >
            Nanti saja
          </button>
        </dialog>
      )}
      <PwaInstallGuide isOpen={isIOSGuideOpen} onClose={closeIOSGuide} />
    </>
  );
}
