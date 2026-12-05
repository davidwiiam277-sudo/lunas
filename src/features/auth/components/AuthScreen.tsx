
"use client";

import styles from "./AuthScreen.module.css";

interface AuthScreenProps {
  onBack: () => void;
  onGoogleLogin: () => void;
}

export default function AuthScreen({
  onBack,
  onGoogleLogin,
}: AuthScreenProps) {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <button
          type="button"
          className={styles.backButton}
          onClick={onBack}
        >
          ← Kembali
        </button>

        <div className={styles.logo}>
          <span className={styles.logoMark}>L</span>
          LUNAS
        </div>

        <span className={styles.headerSpacer} />
      </header>

      <section className={styles.content}>
        <div className={styles.illustration}>
          <div className={styles.illustrationCard}>
            <span className={styles.illustrationIcon}>✓</span>
            <div>
              <strong>Secure Access</strong>
              <span>One account, simple experience.</span>
            </div>
          </div>
          <div className={styles.illustrationAccent} />
        </div>

        <div className={styles.authPanel}>
          <span className={styles.eyebrow}>WELCOME TO LUNAS</span>

          <h1>Sign in to continue</h1>

          <p className={styles.description}>
            Masuk dengan akun Google untuk menggunakan fitur
            Scan Receipt dan menyimpan identitas akunmu.
          </p>

          <button
            type="button"
            className={styles.googleButton}
            onClick={onGoogleLogin}
          >
            <span className={styles.googleIcon}>G</span>
            Continue with Google
          </button>

          <p className={styles.privacyNote}>
            Dengan melanjutkan, kamu menggunakan autentikasi
            melalui akun Google.
          </p>
        </div>
      </section>

      <footer className={styles.footer}>
        <span>© 2026 LUNAS</span>
        <span>Secure and simple bill management.</span>
      </footer>
    </main>
  );
}
