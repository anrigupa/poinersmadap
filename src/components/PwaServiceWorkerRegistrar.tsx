"use client";

import { useEffect } from "react";
import type { BeforeInstallPromptEvent } from "@/components/PwaInstallButton";

/**
 * Registers the lightweight PWA Service Worker and captures early
 * `beforeinstallprompt` events so the Landing Page install button
 * never misses the browser prompt.
 */
export default function PwaServiceWorkerRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      window.__DEFERRED_PWA_PROMPT__ = event as BeforeInstallPromptEvent;
      window.dispatchEvent(new CustomEvent("pwa-prompt-ready"));
    };

    const handleAppInstalled = () => {
      window.__DEFERRED_PWA_PROMPT__ = null;
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    if (
      "serviceWorker" in navigator &&
      process.env.NODE_ENV !== "test"
    ) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((err) => {
        console.warn("PWA Service Worker registration failed:", err);
      });
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  return null;
}
