"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
}

interface PwaInstallContextValue {
  isInstalled: boolean;
  canPromptInstall: boolean;
  isIOS: boolean;
  isBannerDismissed: boolean;
  isIOSGuideOpen: boolean;
  canInstall: boolean;
  showHomeBanner: boolean;
  installApp: () => Promise<void>;
  dismissBanner: () => void;
  openIOSGuide: () => void;
  closeIOSGuide: () => void;
}

const PwaInstallContext =
  createContext<PwaInstallContextValue | null>(null);

const DISMISS_KEY = "lunas-pwa-banner-dismissed";

interface PwaInstallProviderProps {
  children: ReactNode;
}

export function PwaInstallProvider({
  children,
}: PwaInstallProviderProps) {
  const [isInstalled, setIsInstalled] = useState(false);
  const [canPromptInstall, setCanPromptInstall] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isBannerDismissed, setIsBannerDismissed] = useState(true);
  const [isIOSGuideOpen, setIsIOSGuideOpen] = useState(false);

  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const standaloneMedia = window.matchMedia(
      "(display-mode: standalone)"
    );

    function checkInstalled() {
      const installed =
        standaloneMedia.matches ||
        (navigator as Navigator & { standalone?: boolean })
          .standalone === true;

      setIsInstalled(installed);
    }

    function checkIOS() {
      const userAgent = window.navigator.userAgent;

      const isAppleMobile =
        /iPhone|iPad|iPod/i.test(userAgent) ||
        (navigator.platform === "MacIntel" &&
          navigator.maxTouchPoints > 1);

      setIsIOS(isAppleMobile);
    }

    function handleBeforeInstallPrompt(event: Event) {
      event.preventDefault();

      const promptEvent =
        event as BeforeInstallPromptEvent;

      setInstallPrompt(promptEvent);
      setCanPromptInstall(true);
    }

    function handleAppInstalled() {
      setIsInstalled(true);
      setCanPromptInstall(false);
      setInstallPrompt(null);
    }

    const timer=setTimeout(()=>{checkInstalled();
    checkIOS();

    setIsBannerDismissed(
      sessionStorage.getItem(DISMISS_KEY) === "true"
    );

    },0);
    window.addEventListener(
      "beforeinstallprompt",
      handleBeforeInstallPrompt
    );

    window.addEventListener(
      "appinstalled",
      handleAppInstalled
    );

    standaloneMedia.addEventListener("change", checkInstalled);

    return () => {
      clearTimeout(timer);
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );

      window.removeEventListener(
        "appinstalled",
        handleAppInstalled
      );

      standaloneMedia.removeEventListener(
        "change",
        checkInstalled
      );
    };
  }, []);

  const installApp = useCallback(async () => {
    if (!installPrompt) {
      return;
    }

    await installPrompt.prompt();

    const choice = await installPrompt.userChoice;

    setInstallPrompt(null);
    setCanPromptInstall(false);

    if (choice.outcome === "accepted") {
      setIsInstalled(true);
    }
  }, [installPrompt]);

  const dismissBanner = useCallback(() => {
    sessionStorage.setItem(DISMISS_KEY, "true");
    setIsBannerDismissed(true);
  }, []);

  const openIOSGuide = useCallback(() => {
    setIsIOSGuideOpen(true);
  }, []);

  const closeIOSGuide = useCallback(() => {
    setIsIOSGuideOpen(false);
  }, []);

  const canInstall = !isInstalled && (canPromptInstall || isIOS);

  const showHomeBanner =
    !isInstalled &&
    !isBannerDismissed &&
    (canPromptInstall || isIOS);

  return (
    <PwaInstallContext.Provider
      value={{
        isInstalled,
        canPromptInstall,
        isIOS,
        isBannerDismissed,
        isIOSGuideOpen,
        canInstall,
        showHomeBanner,
        installApp,
        dismissBanner,
        openIOSGuide,
        closeIOSGuide,
      }}
    >
      {children}
    </PwaInstallContext.Provider>
  );
}

export function usePwaInstall() {
  const context = useContext(PwaInstallContext);

  if (!context) {
    throw new Error(
      "usePwaInstall must be used inside PwaInstallProvider"
    );
  }

  return context;
}