import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "LUNAS — Split Bill Made Simple",
    short_name: "LUNAS",
    description:
      "Kelola tagihan bersama, bagi pengeluaran, dan pantau pembayaran dengan mudah.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F7FAF8",
    theme_color: "#F7FAF8",
    lang: "id",
    icons: [
      {
        src: "/icon/lunas-icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon/lunas-icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}