"use client";
import { useEffect, useRef } from "react";
const key = "lunas:support-until";
export const saweria = "https://saweria.co/lunas";
export function postpone(days: number) {
  try {
    localStorage.setItem(key, String(Date.now() + days * 86400000));
  } catch {}
}
export function askSupport() {
  window.dispatchEvent(new Event("lunas:support"));
}
export default function Support() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let timer: number,
      pending = false;
    function show() {
      if (!pending || document.hidden) return;
      pending = false;
      try {
        if (
          Number(localStorage.getItem(key)) > Date.now() ||
          document.querySelector(
            "dialog[open],[aria-modal=true],input:focus,textarea:focus",
          )
        )
          return;
        ref.current?.showModal();
        postpone(14);
      } catch {}
    }
    function schedule() {
      pending = true;
      clearTimeout(timer);
      timer = window.setTimeout(show, 1500);
    }
    function resume() {
      if (pending && !document.hidden) schedule();
    }
    window.addEventListener("lunas:support", schedule);
    document.addEventListener("visibilitychange", resume);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("lunas:support", schedule);
      document.removeEventListener("visibilitychange", resume);
    };
  }, []);
  return (
    <dialog className="lunas-support" ref={ref} aria-labelledby="support-title">
      <svg
        width="40"
        height="40"
        viewBox="0 0 24 24"
        fill="#d4f8e9"
        stroke="#08796b"
        strokeWidth="1.6"
      >
        <path d="M12 21 3 12C-2 5 6-1 12 6 18-1 26 5 21 12Z" />
      </svg>
      <h2 id="support-title">LUNAS membantu kamu?</h2>
      <p>
        Kalau patungan jadi lebih mudah, kamu bisa bantu LUNAS tetap gratis.
        Donasi sepenuhnya sukarela.
      </p>
      <a
        href={saweria}
        rel="noopener noreferrer"
        target="_blank"
        onClick={() => {
          postpone(60);
          ref.current?.close();
        }}
      >
        Dukung lewat Saweria
      </a>
      <button type="button" onClick={() => ref.current?.close()}>
        Nanti saja
      </button>
    </dialog>
  );
}
