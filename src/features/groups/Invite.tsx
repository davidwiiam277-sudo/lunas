"use client";
import { useState } from "react";
import s from "./Groups.module.css";
export default function Invite({ code, name }: { code: string; name: string }) {
  const url = window.location.origin + "/#join=" + code;
  const text = "Gabung grup " + name + " di LUNAS";
  const [hint, set] = useState("");
  async function copy(onlyCode = false) {
    try {
      await navigator.clipboard.writeText(onlyCode ? code : url);
      set(onlyCode ? "Kode disalin." : "Tautan disalin.");
    } catch {
      set("Pilih dan salin teks di atas secara manual.");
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
      <label>
        Kode undangan
        <input
          readOnly
          value={code}
          onFocus={(e) => e.currentTarget.select()}
        />
      </label>
      <button onClick={() => copy(true)}>Salin kode</button>
      {hint && <p role="status">{hint}</p>}
    </>
  );
}
