"use client";
import Image from "next/image";
import { reserveOffer } from "./policy.mjs";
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
    canInstall,
    isIOS,
    isIOSGuideOpen,
    installApp,
    dismissBanner,
    openIOSGuide,
    closeIOSGuide,
  } = usePwaInstall();
  const eligible = canInstall;
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (!eligible || !el) return;
    let timer: number;
    const offer = () => {
      if (
        document.hidden ||
        document.querySelector("dialog[open],[aria-modal=true]") ||
        document.activeElement?.matches("input,textarea,select")
      )
        return;
      if (reserveOffer(afterShare)) el.showModal();
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = window.setTimeout(offer, afterShare ? 2200 : 3000);
    };
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      document.removeEventListener("visibilitychange", schedule);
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
          <Image
            src="/icon/lunas-icon-192.png"
            alt=""
            width={60}
            height={60}
            className={s.icon}
          />
          <h2 id="install-title">Patungan makin praktis.</h2>
          <p>
            {afterShare
              ? "Pantau pembayaran dan pengeluaran bersama langsung dari layar utama."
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
            Instal LUNAS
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
