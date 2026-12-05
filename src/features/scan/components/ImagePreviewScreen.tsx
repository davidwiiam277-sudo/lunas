
"use client";

import { useEffect, useState } from "react";
import AppNavigation from "@/components/layout/AppNavigation";
import styles from "./ImagePreviewScreen.module.css";

interface ImagePreviewScreenProps {
  receiptFile: File;
  onBack: () => void;
  onContinue: (file: File) => void;
  onReplaceImage: () => void;
  onHomeClick: () => void;
  onHistoryClick: () => void;
  onActivityClick: () => void;
  onProfileClick: () => void;
}

export default function ImagePreviewScreen({
  receiptFile,
  onBack,
  onContinue,
  onReplaceImage,
  onHomeClick,
  onHistoryClick,
  onActivityClick,
  onProfileClick,
}: ImagePreviewScreenProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);

  useEffect(() => {
    if (!receiptFile || !receiptFile.type.startsWith("image/")) {
      setPreviewUrl(null);
      setImageLoaded(false);
      setImageError(true);
      return;
    }

    const objectUrl = URL.createObjectURL(receiptFile);

    setPreviewUrl(objectUrl);
    setImageLoaded(false);
    setImageError(false);

    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [receiptFile]);

  const formatFileSize = (size: number) => {
    if (size < 1024 * 1024) {
      return `${(size / 1024).toFixed(0)} KB`;
    }

    return `${(size / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className={styles.page}>
      <AppNavigation
        activeItem="home"
        onHomeClick={onHomeClick}
        onHistoryClick={onHistoryClick}
        onActivityClick={onActivityClick}
        onProfileClick={onProfileClick}
      />

      <main className={styles.workspace}>
        <div className={styles.content}>
          <header className={styles.topbar}>
            <button
              type="button"
              className={styles.backButton}
              onClick={onBack}
            >
              <span aria-hidden="true">←</span>
              <span>Kembali</span>
            </button>
          </header>

          <section className={styles.progressSection}>
            <div className={styles.progressHeading}>
              <span>Scan & Review Struk</span>
              <span className={styles.progressCount}>
                02 / 06
              </span>
            </div>

            <div
              className={styles.progressTrack}
              aria-label="Langkah 2 dari 6"
            >
              {Array.from({ length: 6 }).map((_, index) => (
                <span
                  key={index}
                  className={
                    index < 1
                      ? styles.progressCompleted
                      : index === 1
                        ? styles.progressActive
                        : styles.progressUpcoming
                  }
                />
              ))}
            </div>
          </section>

          <section className={styles.intro}>
            <h1>Periksa foto strukmu</h1>
            <p>
              Pastikan foto struk terlihat jelas dan seluruh
              informasi transaksi dapat terbaca sebelum
              melanjutkan ke proses pemindaian.
            </p>
          </section>

          <section className={styles.previewCard}>
            <div className={styles.cardHeading}>
              <div>
                <h2>Preview struk</h2>
                <p>Pastikan gambar yang dipilih sudah benar.</p>
              </div>

              <span className={styles.imageBadge}>
                <span aria-hidden="true">✓</span>
                Foto dipilih
              </span>
            </div>

            <div className={styles.imageContainer}>
              {previewUrl && !imageError && (
                <img
                  key={previewUrl}
                  src={previewUrl}
                  alt="Preview foto struk yang dipilih"
                  className={styles.previewImage}
                  onLoad={() => setImageLoaded(true)}
                  onError={() => {
                    setImageLoaded(false);
                    setImageError(true);
                  }}
                  style={{
                    display: imageLoaded ? "block" : "none",
                  }}
                />
              )}

              {!imageLoaded && !imageError && (
                <p role="status">
                  Memuat preview gambar...
                </p>
              )}

              {imageError && (
                <div role="alert">
                  <p>Gambar tidak dapat ditampilkan.</p>
                  <p>
                    Coba pilih gambar lain dengan format JPEG
                    atau PNG.
                  </p>
                </div>
              )}
            </div>

            <div className={styles.fileInfo}>
              <div className={styles.fileIcon} aria-hidden="true">
                ▧
              </div>

              <div className={styles.fileDetails}>
                <p className={styles.fileName}>
                  {receiptFile.name}
                </p>

                <p className={styles.fileSize}>
                  {formatFileSize(receiptFile.size)}
                </p>
              </div>

              <button
                type="button"
                className={styles.replaceButton}
                onClick={onReplaceImage}
              >
                Ganti Foto
              </button>
            </div>

            <div className={styles.previewNotice}>
              <span aria-hidden="true">ⓘ</span>
              <p>
                Pastikan teks, nama item, dan nominal pada
                struk terlihat jelas. Hasil pemindaian dapat
                diperiksa dan dikoreksi pada tahap berikutnya.
              </p>
            </div>
          </section>

          <div className={styles.actionBar}>
            <button
              type="button"
              className={styles.continueButton}
              onClick={() => onContinue(receiptFile)}
              disabled={!imageLoaded || imageError}
            >
              <span>Gunakan Foto</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
