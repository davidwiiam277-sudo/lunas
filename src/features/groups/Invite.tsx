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
    <section className={s.invitation}>
      <h3>Undang anggota</h3>
      <input
        aria-label="Link undangan"
        value={url}
        readOnly
        onFocus={e => e.currentTarget.select()}
      />
      <div className={s.inviteButtons}>
        <button type="button" onClick={() => copy()}>Salin link</button>
        <button type="button" className={s.primary} onClick={share}>Bagikan</button>
      </div>
      <label htmlFor="group-invite-code">Kode undangan</label>
      <div className={s.inviteCode}>
        <input
          id="group-invite-code"
          readOnly
          value={code}
          onFocus={e => e.currentTarget.select()}
        />
        <button type="button" onClick={() => copy(true)}>Salin</button>
      </div>
      {hint && <p role="status">{hint}</p>}
    </section>
  );
}
