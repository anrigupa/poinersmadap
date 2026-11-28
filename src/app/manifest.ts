import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "POINER SMADAP | Sistem Poin Pelanggaran & Karakter Siswa",
    short_name: "POINER SMADAP",
    description:
      "Aplikasi Web Pemantauan Ketertiban, Poin Pelanggaran, dan Penghargaan Karakter Siswa Terintegrasi SMAN 2 Pangkep.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#E6F0F9",
    theme_color: "#2575FC",
    lang: "id",
    icons: [
      {
        src: "/icons/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/assets/favicon.ico",
        sizes: "16x16 32x32",
        type: "image/x-icon",
      },
    ],
  };
}
