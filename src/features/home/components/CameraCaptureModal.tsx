"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./CameraCaptureModal.module.css";

interface CameraCaptureModalProps {
  onCapture: (file: File) => void;
  onClose: () => void;
}

export default function CameraCaptureModal({
  onCapture,
  onClose,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [isStarting, setIsStarting] = useState(true);
  const [cameraError, setCameraError] = useState("");

  useEffect(() => {
    let isMounted = true;

    const startCamera = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("BROWSER_NOT_SUPPORTED");
        }

        const baseVideoConstraints = {
          width: { ideal: 1280 },
          height: { ideal: 720 },
        };

        let stream: MediaStream;

        try {
          // Prioritaskan kamera belakang pada perangkat mobile.
          // Pada laptop, browser akan memilih webcam yang tersedia.
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              ...baseVideoConstraints,
              facingMode: { ideal: "environment" },
            },
            audio: false,
          });
        } catch (error) {
          // Browser/perangkat yang tidak mendukung facingMode dapat
          // mencoba ulang tanpa preferensi arah kamera.
          const constraintError = error as Error;

          if (
            constraintError.name !== "OverconstrainedError" &&
            constraintError.name !== "ConstraintNotSatisfiedError"
          ) {
            throw error;
          }

          stream = await navigator.mediaDevices.getUserMedia({
            video: baseVideoConstraints,
            audio: false,
          });
        }

        if (!isMounted) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        if (isMounted) {
          setIsStarting(false);
        }
      } catch (error) {
        if (!isMounted) return;

        const cameraError = error as Error;

        if (
          cameraError.name === "NotAllowedError" ||
          cameraError.name === "PermissionDeniedError"
        ) {
          setCameraError(
            "Izin kamera ditolak. Izinkan akses kamera melalui pengaturan situs di Chrome."
          );
        } else if (
          cameraError.name === "NotFoundError" ||
          cameraError.name === "DevicesNotFoundError"
        ) {
          setCameraError(
            "Kamera tidak ditemukan. Pastikan perangkat memiliki kamera yang tersedia."
          );
        } else if (cameraError.name === "NotReadableError") {
          setCameraError(
            "Kamera sedang digunakan aplikasi lain. Tutup aplikasi tersebut lalu coba lagi."
          );
        } else if (cameraError.message === "BROWSER_NOT_SUPPORTED") {
          setCameraError(
            "Browser tidak mendukung akses kamera. Gunakan Chrome versi terbaru melalui localhost atau HTTPS."
          );
        } else {
          setCameraError(
            "Kamera tidak dapat dibuka. Periksa koneksi kamera dan izin browser."
          );
        }

        setIsStarting(false);
      }
    };

    void startCamera();

    return () => {
      isMounted = false;

      streamRef.current?.getTracks().forEach((track) => {
        track.stop();
      });

      streamRef.current = null;
    };
  }, []);

  const handleCapture = () => {
    const video = videoRef.current;

    if (!video || !video.videoWidth || !video.videoHeight) {
      return;
    }

    const canvas = document.createElement("canvas");

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const context = canvas.getContext("2d");

    if (!context) return;

    context.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;

        const file = new File(
          [blob],
          `lunas-receipt-${Date.now()}.jpg`,
          { type: "image/jpeg" }
        );

        onCapture(file);
      },
      "image/jpeg",
      0.92
    );
  };

  return (
    <div className={styles.overlay}>
      <section
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="camera-title"
      >
        <header className={styles.header}>
          <div>
            <span className={styles.eyebrow}>SCAN RECEIPT</span>
            <h2 id="camera-title">Ambil Foto Struk</h2>
          </div>

          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="Tutup kamera"
          >
            ×
          </button>
        </header>

        <div className={styles.cameraPreview}>
          {!cameraError && (
            <video
              ref={videoRef}
              className={styles.video}
              autoPlay
              muted
              playsInline
            />
          )}

          {isStarting && (
            <div className={styles.cameraMessage}>
              <span className={styles.loader} />
              <p>Menghubungkan kamera...</p>
            </div>
          )}

          {cameraError && (
            <div className={styles.cameraMessage}>
              <span className={styles.errorIcon}>!</span>
              <p>{cameraError}</p>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={onClose}
              >
                Kembali
              </button>
            </div>
          )}
        </div>

        {!cameraError && (
          <footer className={styles.footer}>
            <p>Posisikan struk di depan kamera dengan jelas.</p>

            <div className={styles.actions}>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={onClose}
              >
                Batal
              </button>

              <button
                type="button"
                className={styles.captureButton}
                onClick={handleCapture}
                disabled={isStarting}
              >
                <span className={styles.captureIcon} />
                Ambil Gambar
              </button>
            </div>
          </footer>
        )}
      </section>
    </div>
  );
}
