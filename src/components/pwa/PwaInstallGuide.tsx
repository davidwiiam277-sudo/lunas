"use client";

import styles from "./PwaInstallGuide.module.css";

interface PwaInstallGuideProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function PwaInstallGuide({
  isOpen,
  onClose,
}: PwaInstallGuideProps) {
  if (!isOpen) {
    return null;
  }

  return (
    <div
      className={styles.overlay}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-guide-title"
      >
        <button
          type="button"
          className={styles.closeButton}
          onClick={onClose}
          aria-label="Tutup panduan"
        >
          ×
        </button>

        <div className={styles.icon}>L</div>

        <span className={styles.eyebrow}>
          INSTALL LUNAS
        </span>

        <h2 id="pwa-guide-title">
          Tambahkan LUNAS ke Home Screen
        </h2>

        <p>
          Ikuti langkah berikut melalui Safari di iPhone atau iPad.
        </p>

        <ol className={styles.steps}>
          <li>
            <span>1</span>
            <div>
              <strong>Buka melalui Safari</strong>
              <small>
                Pastikan halaman LUNAS dibuka menggunakan Safari.
              </small>
            </div>
          </li>

          <li>
            <span>2</span>
            <div>
              <strong>Tekan tombol Share</strong>
              <small>
                Pilih ikon Share pada menu Safari.
              </small>
            </div>
          </li>

          <li>
            <span>3</span>
            <div>
              <strong>Pilih Add to Home Screen</strong>
              <small>
                Gulir menu jika pilihan tersebut belum terlihat.
              </small>
            </div>
          </li>

          <li>
            <span>4</span>
            <div>
              <strong>Tekan Add</strong>
              <small>
                LUNAS akan muncul sebagai aplikasi di Home Screen.
              </small>
            </div>
          </li>
        </ol>

        <button
          type="button"
          className={styles.primaryButton}
          onClick={onClose}
        >
          Mengerti
        </button>
      </section>
    </div>
  );
}