"use client";
import { useEffect, useRef, useState } from "react";
import styles from "./AuthScreen.module.css";
export default function AuthScreen({
  onBack,
  onGoogleLogin,
}: {
  onBack: () => void;
  onGoogleLogin: (email?: string) => Promise<void | boolean>;
}) {
  const [sent, send] = useState(false),
    [email, update] = useState("");
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={styles.modal}
      aria-labelledby="login-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onBack();
      }}
      onClick={(e) => {
        if (e.target === ref.current && !busy) onBack();
      }}
    >
      <section>
        <button
          aria-label="Tutup"
          disabled={busy}
          className={styles.close}
          onClick={onBack}
        >
          ×
        </button>
        <div className={styles.logo}>L</div>
        <h2 id="login-title">Masuk ke LUNAS</h2>
        <p>
          Simpan tagihan di akunmu, scan struk, dan kelola pengeluaran bersama
          teman.
        </p>
        <button
          disabled={busy}
          className={styles.google}
          onClick={async () => {
            setBusy(true);
            try {
              await onGoogleLogin();
            } finally {
              setBusy(false);
            }
          }}
        >
          <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.6 12.3c0-.8-.1-1.5-.2-2.1H12v4.1h6a5.1 5.1 0 0 1-2.2 3.4l3.5 2.7c2.1-2 3.3-4.7 3.3-8.1"
            />
            <path
              fill="#34A853"
              d="M12 23c3 0 5.5-1 7.3-2.6l-3.5-2.7c-1 .7-2.3 1-3.8 1-2.9 0-5.4-2-6.3-4.6l-3.6 2.8A11 11 0 0 0 12 23"
            />
            <path
              fill="#FBBC05"
              d="M5.7 14.1a6.7 6.7 0 0 1 0-4.2L2.1 7a11 11 0 0 0 0 9.9z"
            />
            <path
              fill="#EA4335"
              d="M12 5.3c1.7 0 3.2.6 4.4 1.7l3.2-3.1A11 11 0 0 0 2.1 7l3.6 2.9A6.6 6.6 0 0 1 12 5.3"
            />
          </svg>
          {busy ? "Memproses…" : "Lanjut dengan Google"}
        </button>
        <small>atau gunakan email</small>
        {sent ? (
          <div role="status">
            <p>Cek {email}. Buka tautan masuk di browser ini.</p>
            <button className={styles.google} onClick={() => send(false)}>
              Ganti email
            </button>
          </div>
        ) : (
          <form
            className="email-login"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                if (await onGoogleLogin(email.trim())) send(true);
              } finally {
                setBusy(false);
              }
            }}
          >
            <input
              aria-label="Alamat email"
              autoComplete="email"
              type="email"
              required
              placeholder="nama@email.com"
              value={email}
              onChange={(e) => update(e.target.value)}
            />
            <button className={styles.google} disabled={busy}>
              Kirim tautan masuk
            </button>
            <small>
              Belum punya akun? Akun dibuat saat email dikonfirmasi.
            </small>
          </form>
        )}
      </section>
    </dialog>
  );
}
