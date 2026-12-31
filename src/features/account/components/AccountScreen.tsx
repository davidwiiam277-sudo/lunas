
"use client";

import { useEffect, useState } from "react";
import AppNavigation from "@/components/layout/AppNavigation";
import PwaInstallSetting from "@/components/pwa/PwaInstallSetting";
import {
  enablePushNotifications,
  disablePushNotifications,
  getPushNotificationStatus,
} from "@/features/notifications/lib/push-notifications";
import styles from "./ProfileScreen.module.css";

interface AccountScreenProps {
  onHomeClick: () => void;
  onHistoryClick: () => void;
  onActivityClick: () => void;
  onPaymentSettingsClick: () => void;
  onHelpSupportClick: () => void;
  onLoginClick: () => void;
  onLogout: () => void;
  userName: string;
  userEmail: string;
  isGoogleAuthenticated: boolean;
}

export default function AccountScreen({
  onHomeClick,
  onHistoryClick,
  onActivityClick,
  onPaymentSettingsClick,
  onHelpSupportClick,
  onLoginClick,
  onLogout,
  userName,
  userEmail,
  isGoogleAuthenticated,
}: AccountScreenProps) {
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [isNotificationLoading, setIsNotificationLoading] = useState(true);
  const [isNotificationBusy, setIsNotificationBusy] = useState(false);
  const [notificationMessage, setNotificationMessage] = useState("");

  useEffect(() => {
    let isMounted = true;

    async function loadNotificationStatus() {
      try {
        const enabled = await getPushNotificationStatus();

        if (isMounted) {
          setNotificationsEnabled(enabled);
        }
      } catch {
        if (isMounted) {
          setNotificationMessage(
            "Status notifikasi gagal diperiksa. Coba muat ulang halaman.",
          );
        }
      } finally {
        if (isMounted) {
          setIsNotificationLoading(false);
        }
      }
    }

    void loadNotificationStatus();

    return () => {
      isMounted = false;
    };
  }, []);

  async function handleNotificationToggle() {
    if (isNotificationBusy || isNotificationLoading) {
      return;
    }

    const nextEnabled = !notificationsEnabled;

    setIsNotificationBusy(true);
    setNotificationMessage("");

    try {
      if (nextEnabled) {
        await enablePushNotifications();
        setNotificationsEnabled(true);
      } else {
        await disablePushNotifications();
        setNotificationsEnabled(false);
      }
    } catch (error) {
      setNotificationMessage(
        error instanceof Error
          ? error.message
          : "Pengaturan notifikasi gagal diperbarui. Coba lagi.",
      );
    } finally {
      setIsNotificationBusy(false);
    }
  }

  const displayName = userName.trim() || "Pengguna LUNAS";

  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <div className={styles.appShell}>
      <AppNavigation
        activeItem="profile"
        onHomeClick={onHomeClick}
        onHistoryClick={onHistoryClick}
        onActivityClick={onActivityClick}
        onProfileClick={() => {}}
      />

      <main className={styles.mainContent}>
        <div className={styles.pageContainer}>
          <header className={styles.pageHeader}>
            <div>
              <p className={styles.eyebrow}>AKUN SAYA</p>
              <h1>Profil</h1>
              <p className={styles.pageDescription}>
                Kelola informasi akun dan pengaturan LUNAS.
              </p>
            </div>
          </header>

          <section className={styles.profileCard}>
            <div className={styles.avatar}>{initials || "L"}</div>

            <div className={styles.profileIdentity}>
              <h2>{displayName}</h2>
              <p>
                {isGoogleAuthenticated
                  ? "Akun Google terhubung"
                  : "Menggunakan LUNAS sebagai tamu"}
              </p>
            </div>

            <span
              className={`${styles.accountStatus} ${
                isGoogleAuthenticated ? styles.connected : ""
              }`}
            >
              {isGoogleAuthenticated ? "Terhubung" : "Tamu"}
            </span>
          </section>

          <section className={styles.section}>
            <div className={styles.sectionHeading}>
              <h2>Informasi Akun</h2>
              <p>Informasi dasar akun yang sedang digunakan.</p>
            </div>

            <div className={styles.informationCard}>
              <div className={styles.informationRow}>
                <span>Nama</span>
                <strong>{displayName}</strong>
              </div>

              <div className={styles.informationDivider} />

              <div className={styles.informationRow}>
                <span>Email</span>
                <strong className={userEmail ? "" : styles.mutedValue}>
                  {userEmail || "Belum tersedia"}
                </strong>
              </div>
            </div>

            <p className={styles.helperText}>
              {isGoogleAuthenticated
                ? "Informasi akun berasal dari akun Google yang terhubung."
                : "Login dengan Google untuk menghubungkan akun dan menampilkan alamat email."}
            </p>
          </section>

          <section className={styles.section}>
            <div className={styles.sectionHeading}>
              <h2>Pengaturan Akun</h2>
              <p>Atur preferensi dan informasi akun LUNAS.</p>
            </div>

            <div className={styles.settingList}>
              <div className={styles.settingItem}>
                <span className={styles.settingIcon} aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
                    <path d="M10 21h4" />
                  </svg>
                </span>

                <span className={styles.settingText}>
                  <strong>Notifikasi</strong>
                  <small>
                    {isNotificationLoading
                      ? "Memeriksa status notifikasi..."
                      : notificationsEnabled
                        ? "Notifikasi aktif pada perangkat ini"
                        : "Aktifkan untuk menerima notifikasi aktivitas LUNAS"}
                  </small>
                </span>

                <button
                  type="button"
                  className={`${styles.toggle} ${
                    notificationsEnabled ? styles.toggleActive : ""
                  }`}
                  role="switch"
                  aria-checked={notificationsEnabled}
                  aria-label="Aktifkan notifikasi"
                  disabled={isNotificationLoading || isNotificationBusy}
                  aria-busy={isNotificationBusy}
                  onClick={handleNotificationToggle}
                >
                  <span className={styles.toggleThumb} />
                </button>
              </div>
              {notificationMessage&&<p role="status">{notificationMessage}</p>}
              <PwaInstallSetting />
              <button
                type="button"
                className={styles.settingItem}
                onClick={onPaymentSettingsClick}
              >
                <span className={styles.settingIcon} aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
                    <path d="M2.5 10h19M7 15h4" />
                  </svg>
                </span>

                <span className={styles.settingText}>
                  <strong>Pengaturan Pembayaran</strong>
                  <small>Kelola rekening bank dan e-wallet</small>
                </span>

                <span className={styles.chevron} aria-hidden="true">
                  →
                </span>
              </button>

              <button
                type="button"
                className={styles.settingItem}
                onClick={onHelpSupportClick}
              >
                <span className={styles.settingIcon} aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M9.6 9a2.5 2.5 0 1 1 4.3 1.7c-1 .9-1.9 1.2-1.9 2.8" />
                    <path d="M12 17.5h.01" />
                  </svg>
                </span>

                <span className={styles.settingText}>
                  <strong>Bantuan & Dukungan</strong>
                  <small>Temukan panduan dan bantuan penggunaan LUNAS</small>
                </span>

                <span className={styles.chevron} aria-hidden="true">
                  →
                </span>
              </button>

              <button
                type="button"
                className={styles.settingItem}
                onClick={isGoogleAuthenticated ? onLogout : onLoginClick}
              >
                <span className={styles.settingIcon} aria-hidden="true">
                  {isGoogleAuthenticated ? (
                    <svg viewBox="0 0 24 24">
                      <path d="M10 17l5-5-5-5" />
                      <path d="M15 12H3" />
                      <path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24">
                      <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                      <path d="M10 17l5-5-5-5" />
                      <path d="M15 12H3" />
                    </svg>
                  )}
                </span>

                <span className={styles.settingText}>
                  <strong>{isGoogleAuthenticated ? "Keluar" : "Login"}</strong>
                  <small>
                    {isGoogleAuthenticated
                      ? "Keluar dari akun yang terhubung"
                      : "Login untuk akses fitur OCR"}
                  </small>
                </span>

                <span className={styles.chevron} aria-hidden="true">
                  →
                </span>
              </button>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
