"use client";
import { useState } from "react";
import s from "./Groups.module.css";
export default function Invite({ code, name }: { code: string; name: string }) {
  const url = window.location.origin + "/#join=" + code;
  const text = "Gabung grup " + name + " di LUNAS";
  const [hint, set] = useState("");
  async function copy(instagram = false) {
    try {
      await navigator.clipboard.writeText(url);
      set(
        instagram
          ? "Tautan disalin. Tempel di DM Instagram."
          : "Tautan disalin.",
      );
    } catch {
      set("Pilih dan salin tautan di atas secara manual.");
    }
  }
  async function share() {
    if (!navigator.share) {
      await copy();
      return;
    }
    try {
      await navigator.share({ title: "LUNAS", text, url });
    } catch (e) {
      if ((e as Error).name !== "AbortError") await copy();
    }
  }
  return (
    <>
      <p>Bagikan tautan ini. Anggota baru perlu persetujuan kamu.</p>
      <input
        aria-label="Tautan undangan"
        value={url}
        readOnly
        onFocus={(e) => e.currentTarget.select()}
      />
      <div className={s.actions}>
        <button onClick={() => copy()}>Salin tautan</button>
        <button className={s.primary} onClick={share}>
          Bagikan
        </button>
      </div>
      <div className={s.actions}>
        <a
          rel="noopener noreferrer"
          target="_blank"
          href={"https://wa.me/?text=" + encodeURIComponent(text + " " + url)}
        >
          WhatsApp
        </a>
        <a
          rel="noopener noreferrer"
          target="_blank"
          href={
            "https://social-plugins.line.me/lineit/share?url=" +
            encodeURIComponent(url)
          }
        >
          LINE
        </a>
        <button onClick={() => copy(true)}>Salin untuk Instagram</button>
      </div>
      {hint && (
        <p role="status">
          {hint}{" "}
          {hint.includes("Instagram") && (
            <a
              href="https://www.instagram.com/direct/inbox/"
              target="_blank"
              rel="noopener noreferrer"
            >
              Buka Instagram
            </a>
          )}
        </p>
      )}
      <details>
        <summary>Kode undangan</summary>
        <code>{code}</code>
      </details>
    </>
  );
}
