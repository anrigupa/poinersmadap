import type { Metadata, Viewport } from "next";
import "./globals.css";
import PwaServiceWorkerRegistrar from "@/components/PwaServiceWorkerRegistrar";

export const metadata: Metadata = {
  title: "POINER SMADAP | Sistem Poin Pelanggaran & Karakter Siswa",
  description: "Aplikasi Web Pemantauan Ketertiban, Poin Pelanggaran, dan Penghargaan Karakter Siswa Terintegrasi.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "POINER SMADAP",
  },
  icons: {
    icon: "/assets/favicon.ico",
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#2575FC",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="antialiased font-sans">
        <PwaServiceWorkerRegistrar />
        {children}
      </body>
    </html>
  );
}
