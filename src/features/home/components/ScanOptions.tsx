import styles from "./HomeScreen.module.css";

export function ScanTitle() {
  return (
    <>
      <div className={styles.scanSourceIcon}>
        <svg
          viewBox="0 0 24 24"
          width="22"
          height="22"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 8V4a1 1 0 0 1 1-1h4m8 0h4a1 1 0 0 1 1 1v4M3 16v4a1 1 0 0 0 1 1h4m8 0h4a1 1 0 0 0 1-1v-4M3 12h18" />
        </svg>
      </div>

      <span className={styles.modalEyebrow}>SCAN STRUK</span>
    </>
  );
}

export function ScanOptions({ camera, gallery, disabled = false }: {
  camera: () => void;
  gallery: () => void;
  disabled?: boolean;
}) {
  return (
    <div className={styles.scanSourceOptions}>
      <button
        type="button"
        className={styles.scanSourceOption}
        onClick={camera}
        disabled={disabled}
      >
        <span className={styles.scanSourceOptionIcon}>◎</span>

        <span>
          <strong>Ambil Foto</strong>
          <small>Gunakan kamera perangkat</small>
        </span>

        <span className={styles.scanSourceArrow}>→</span>
      </button>

      <button
        type="button"
        className={styles.scanSourceOption}
        onClick={gallery}
        disabled={disabled}
      >
        <span className={styles.scanSourceOptionIcon}>▤</span>

        <span>
          <strong>Pilih dari Galeri</strong>
          <small>Gunakan gambar yang tersimpan</small>
        </span>

        <span className={styles.scanSourceArrow}>→</span>
      </button>
    </div>
  );
}
