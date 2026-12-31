"use client";

import { useEffect, useState } from "react";
import styles from "./AppNavigation.module.css";

type NavigationItem = "home" | "history" | "activity" | "profile";

interface AppNavigationProps {
  activeItem?: NavigationItem;
  onHomeClick: () => void;
  onHistoryClick?: () => void;
  onActivityClick?: () => void;
  onProfileClick?: () => void;
}

const navigationItems: {
  id: NavigationItem;
  label: string;
  icon: string;
}[] = [
  { id: "home", label: "Beranda", icon: "home" },
  { id: "history", label: "Riwayat", icon: "history" },
  { id: "activity", label: "Aktivitas", icon: "activity" },
  { id: "profile", label: "Profil", icon: "profile" },
];

function NavigationIcon({ name }: { name: string }) {
  if (name === "home") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z" />
      </svg>
    );
  }

  if (name === "history") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 12a9 9 0 1 0 2.64-6.36L3 8" />
        <path d="M3 3v5h5" />
        <path d="M12 7v5l3 2" />
      </svg>
    );
  }

  if (name === "activity") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M3 12h4l3-8 4 16 3-8h4" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </svg>
  );
}

export default function AppNavigation({
  activeItem = "home",
  onHomeClick,
  onHistoryClick,
  onActivityClick,
  onProfileClick,
}: AppNavigationProps) {
  const enabled = Boolean(onActivityClick);
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    let pending: AbortController | undefined;
    const refresh = async () => {
      if (document.hidden) return;
      pending?.abort();
      const controller = new AbortController();
      pending = controller;
      try {
        const res = await fetch("/api/organizer/action-count", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          if (!controller.signal.aborted) setCount(data.count);
        }
      } catch {
        /* Keep last successful count while offline. */
      }
    };
    const start = setTimeout(refresh, 0);
    const timer = setInterval(refresh, 30000);
    const events = ["focus", "lunas:actions", "lunas:refresh"];
    events.forEach((e) => window.addEventListener(e, refresh));
    return () => {
      clearTimeout(start);
      clearInterval(timer);
      pending?.abort();
      events.forEach((e) => window.removeEventListener(e, refresh));
    };
  }, [enabled]);
  const handleNavigation = (id: NavigationItem) => {
    if (id === "home") onHomeClick();
    if (id === "history") onHistoryClick?.();
    if (id === "activity") onActivityClick?.();
    if (id === "profile") onProfileClick?.();
  };

  const isDisabled = (id: NavigationItem) => {
    if (id === "history") return !onHistoryClick;
    if (id === "activity") return !onActivityClick;
    if (id === "profile") return !onProfileClick;
    return false;
  };

  return (
    <>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <span className={styles.brandMark}>L</span>
          <span className={styles.brandName}>LUNAS</span>
        </div>

        <nav className={styles.desktopMenu} aria-label="Navigasi utama">
          {navigationItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`${styles.navItem} ${
                activeItem === item.id ? styles.active : ""
              }`}
              onClick={() => handleNavigation(item.id)}
              disabled={isDisabled(item.id)}
              aria-current={activeItem === item.id ? "page" : undefined}
            >
              <NavigationIcon name={item.icon} />
              <span>{item.label}</span>
              {item.id === "activity" && count > 0 && (
                <b
                  className={styles.badge}
                  aria-label={count + " perlu ditindaklanjuti"}
                >
                  {count > 99 ? "99+" : count}
                </b>
              )}
            </button>
          ))}
        </nav>

        <div className={styles.sidebarFooter}>
          <span>Make every bill clear.</span>
        </div>
      </aside>

      <nav className={styles.mobileNavigation} aria-label="Navigasi utama">
        {navigationItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`${styles.mobileNavItem} ${
              activeItem === item.id ? styles.mobileActive : ""
            }`}
            onClick={() => handleNavigation(item.id)}
            disabled={isDisabled(item.id)}
            aria-current={activeItem === item.id ? "page" : undefined}
          >
            <NavigationIcon name={item.icon} />
            <span>{item.label}</span>
            {item.id === "activity" && count > 0 && (
              <b
                className={styles.badge}
                aria-label={count + " perlu ditindaklanjuti"}
              >
                {count > 99 ? "99+" : count}
              </b>
            )}
          </button>
        ))}
      </nav>
    </>
  );
}
