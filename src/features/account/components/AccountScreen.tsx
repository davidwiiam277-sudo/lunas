"use client";
import { createClient } from "@/lib/supabase/client";
import { Heading, Skeleton } from "@/components/layout/Surface";

import { useEffect, useState } from "react";
import AppNavigation from "@/components/layout/AppNavigation";
import { postpone, saweria } from "@/features/reports/Support";
import PwaInstallSetting from "@/components/pwa/PwaInstallSetting";
import {
  enablePushNotifications,
  disablePushNotifications,
  getPushNotificationStatus,
} from "@/features/notifications/lib/push-notifications";
import styles from "./ProfileScreen.module.css";

const contactAddress = "lunas.verify@gmail.com";
const contactSubject = encodeURIComponent("Saran dan masukan LUNAS");
const gmailWeb = "https://mail.google.com/mail/?view=cm&fs=1&to=" +
  encodeURIComponent(contactAddress) + "&su=" + contactSubject;

function openDeveloperContact(event: React.MouseEvent<HTMLAnchorElement>) {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) {
    event.preventDefault();
    window.location.href = "intent:" + contactAddress + "?subject=" + contactSubject +
      "#Intent;scheme=mailto;action=android.intent.action.SENDTO;package=com.google.android.gm;" +
      "S.browser_fallback_url=" + encodeURIComponent(gmailWeb) + ";end";
  } else if (/iPhone|iPad|iPod/i.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) {
    event.preventDefault();
    const cancel = () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", cancel);
      window.removeEventListener("pagehide", cancel);
    };
    const timer = window.setTimeout(() => {
      cancel();
      if (!document.hidden) window.location.href = gmailWeb;
    }, 2500);
    document.addEventListener("visibilitychange", cancel);
    window.addEventListener("pagehide", cancel);
    window.location.href = "googlegmail:///co?to=" + encodeURIComponent(contactAddress) +
      "&subject=" + contactSubject;
  }
}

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

  const [editName, edit] = useState(false),
    [saving, save] = useState(false),
    [error, fail] = useState("");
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

      <main className={styles.mainContent + " lunas-surface"}>
        <div className={styles.pageContainer + " lunas-inner"}>
          <Heading title="Profil" description="" />
          <section className={styles.profileCard}>
            <div className={styles.avatar}>{initials || "L"}</div>

            <div className={styles.profileIdentity}>
              {editName ? (
                <form
                  className="name-editor"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const name = String(
                      new FormData(e.currentTarget).get("name") || "",
                    ).trim();
                    if (!name || name.length > 32) {
                      fail("Isi nama 1–32 karakter.");
                      return;
                    }
                    save(true);
                    fail("");
                    try {
                      const { error } = await createClient().auth.updateUser({
                        data: { lunas_name: name },
                      });
                      if (error) throw error;
                      edit(false);
                    } catch {
                      fail("Nama belum tersimpan. Coba lagi.");
                    } finally {
                      save(false);
                    }
                  }}
                >
                  <label>
                    Nama profil
                    <input
                      name="name"
                      autoFocus
                      autoComplete="nickname"
                      required
                      maxLength={32}
                      defaultValue={displayName.slice(0, 32)}
                    />
                  </label>
                  {error && <p role="alert">{error}</p>}
                  <button disabled={saving}>
                    {saving ? "Menyimpan…" : "Simpan"}
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => edit(false)}
                  >
                    Batal
                  </button>
                </form>
              ) : (
                <>
                  <h2>{displayName}</h2>
                  {isGoogleAuthenticated && (
                    <button
                      type="button"
                      className="edit-profile"
                      onClick={() => {
                        fail("");
                        edit(true);
                      }}
                    >
                      Ubah nama
                    </button>
                  )}
                </>
              )}
              <p>
                {isGoogleAuthenticated
                  ? userEmail
                  : "Masuk untuk menyimpan akunmu"}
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
              {" "}
              <h2>Pengaturan Akun</h2>
            </div>

            <div className={styles.settingList}>
              {isNotificationLoading ? (
                <Skeleton rows={1} />
              ) : (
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
                          ? "Aktif di perangkat ini"
                          : "Nonaktif di perangkat ini"}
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
              )}
              {notificationMessage && (
                <dialog
                  ref={(el) => {
                    if (el && !el.open) el.showModal();
                  }}
                  onClose={() => setNotificationMessage("")}
                  className="push-message"
                  aria-label="Izin notifikasi"
                >
                  <h3>Notifikasi perangkat</h3>
                  <p>{notificationMessage}</p>
                  <button
                    className="profile-back"
                    onClick={() => setNotificationMessage("")}
                  >
                    Mengerti
                  </button>
                </dialog>
              )}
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
                  <strong>Pusat bantuan</strong>
                  <small>Tagihan, pembayaran, grup, dan akun</small>
                </span>
              </button>
              <PwaInstallSetting />
              <a
                className={styles.settingItem}
                style={{ textDecoration: "none", color: "inherit" }}
                href={saweria}
                onClick={() => postpone(60)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span className={styles.settingIcon} aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <path d="M12 21 3 12C-2 5 6-1 12 6 18-1 26 5 21 12Z" />
                  </svg>
                </span>
                <span className={styles.settingText}>
                  <strong>Dukung LUNAS</strong>
                  <small>Donasi sukarela untuk developer</small>
                </span>
              </a>
              <a
                className={styles.settingItem}
                style={{ textDecoration: "none", color: "inherit" }}
                href={gmailWeb}
                onClick={openDeveloperContact}
                target="_blank"
                rel="noopener noreferrer"
              >
                <span className={styles.settingIcon} aria-hidden="true">
                  <svg viewBox="0 0 24 24">
                    <rect x="2" y="4.5" width="20" height="15" rx="3" />
                    <path d="m3 6 9 7 9-7" />
                  </svg>
                </span>
                <span className={styles.settingText}>
                  <strong>Kontak Developer</strong>
                  <small>Kirim saran dan masukan untuk developer</small>
                </span>
              </a>
              <button
                type="button"
                className={styles.sessionButton}
                data-action={isGoogleAuthenticated ? "logout" : "login"}
                onClick={isGoogleAuthenticated ? onLogout : onLoginClick}
              >
                {isGoogleAuthenticated ? "Keluar" : "Masuk"}
              </button>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
