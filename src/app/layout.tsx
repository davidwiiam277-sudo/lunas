import type { Metadata, Viewport } from "next";
import ServiceWorkerRegistration from "@/components/pwa/ServiceWorkerRegistration";
import { PwaInstallProvider } from "@/features/pwa/hooks/usePwaInstall";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "LUNAS — Split Bill Made Simple",
    template: "%s | LUNAS",
  },
  description:
    "Kelola tagihan bersama, bagi pengeluaran, dan pantau pembayaran dengan mudah menggunakan LUNAS.",
  applicationName: "LUNAS",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      {
        url: "/icon/lunas-icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        url: "/icon/lunas-icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
    apple: [
      {
        url: "/icon/lunas-icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
    ],
  },
  appleWebApp: {
    capable: true,
    title: "LUNAS",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F7FAF8",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body>
        <ServiceWorkerRegistration />

        <PwaInstallProvider>
          {children}
        </PwaInstallProvider>
      </body>
    </html>
  );
}