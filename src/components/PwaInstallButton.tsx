"use client";

import React, { useEffect, useState, useCallback } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Download,
  Share,
  PlusSquare,
  CheckCircle2,
  X,
  ShieldCheck,
  Smartphone,
} from "lucide-react";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: "accepted" | "dismissed";
    platform: string;
  }>;
  prompt(): Promise<void>;
}

declare global {
  interface Window {
    __DEFERRED_PWA_PROMPT__?: BeforeInstallPromptEvent | null;
  }
}

function checkIsStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: window-controls-overlay)").matches ||
    window.matchMedia("(display-mode: minimal-ui)").matches ||
    nav.standalone === true ||
    document.referrer.startsWith("android-app://")
  );
}

function checkIsIosSafari(): boolean {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent;
  const isIosDevice =
    /iphone|ipad|ipod/i.test(ua) ||
    (window.navigator.platform === "MacIntel" &&
      window.navigator.maxTouchPoints > 1);
  if (!isIosDevice) return false;
  // Exclude third-party iOS browsers when detecting Safari specifically
  const isOtherIosBrowser = /crios|fxios|edgios|opios/i.test(ua);
  return !isOtherIosBrowser;
}

export default function PwaInstallButton() {
  const [mounted, setMounted] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);

  useEffect(() => {
    setMounted(true);

    if (checkIsStandalone()) {
      setIsInstalled(true);
      return;
    }

    setIsIosSafari(checkIsIosSafari());

    if (window.__DEFERRED_PWA_PROMPT__) {
      setDeferredPrompt(window.__DEFERRED_PWA_PROMPT__);
    }

    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      const promptEvent = event as BeforeInstallPromptEvent;
      window.__DEFERRED_PWA_PROMPT__ = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const handleAppInstalled = () => {
      window.__DEFERRED_PWA_PROMPT__ = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
      setIsModalOpen(false);
    };

    const standaloneQuery = window.matchMedia("(display-mode: standalone)");
    const handleDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsInstalled(true);
        setIsModalOpen(false);
      }
    };

    const handlePromptReady = () => {
      if (window.__DEFERRED_PWA_PROMPT__) {
        setDeferredPrompt(window.__DEFERRED_PWA_PROMPT__);
      }
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("pwa-prompt-ready", handlePromptReady);
    window.addEventListener("appinstalled", handleAppInstalled);
    standaloneQuery.addEventListener("change", handleDisplayModeChange);

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("pwa-prompt-ready", handlePromptReady);
      window.removeEventListener("appinstalled", handleAppInstalled);
      standaloneQuery.removeEventListener("change", handleDisplayModeChange);
    };
  }, []);

  useEffect(() => {
    if (!isModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isModalOpen]);

  const handleInstallClick = useCallback(async () => {
    if (deferredPrompt) {
      setIsInstalling(true);
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === "accepted") {
          window.__DEFERRED_PWA_PROMPT__ = null;
          setDeferredPrompt(null);
          setIsInstalled(true);
        }
      } catch (err) {
        console.warn("PWA install prompt error:", err);
      } finally {
        setIsInstalling(false);
      }
      return;
    }

    // iOS Safari or fallback browser without beforeinstallprompt: show instructions modal
    setIsModalOpen(true);
  }, [deferredPrompt]);

  if (!mounted || isInstalled) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        disabled={isInstalling}
        title="Install POINER SMADAP"
        aria-label="Pasang Aplikasi POINER SMADAP"
        data-testid="pwa-install-button"
        className="px-3.5 sm:px-4 py-2 rounded-full glass-pill hover:bg-white/95 text-slate-800 text-xs font-semibold shadow-sm border border-white transition hover:scale-105 active:scale-95 flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
      >
        <span aria-hidden="true">📲</span>
        <span>Pasang Aplikasi</span>
      </button>

      {mounted &&
        createPortal(
          <AnimatePresence>
            {isModalOpen && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center p-4"
                role="dialog"
                aria-modal="true"
                aria-labelledby="pwa-install-modal-title"
                data-testid="pwa-install-modal"
              >
                {/* Backdrop */}
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setIsModalOpen(false)}
                  className="fixed inset-0 bg-slate-900/45 backdrop-blur-sm"
                />

                {/* Modal Card */}
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: 14 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 14 }}
                  transition={{ duration: 0.2 }}
                  className="relative z-10 w-full max-w-md bg-white rounded-3xl border border-slate-200/90 shadow-2xl overflow-hidden"
                >
                  {/* Header */}
                  <div className="bg-slate-50/90 border-b border-slate-200/80 px-6 py-5 flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 shadow-sm flex items-center justify-center overflow-hidden shrink-0">
                        <img
                          src="/icons/icon-192x192.png"
                          alt="Ikon Aplikasi POINER SMADAP"
                          className="w-10 h-10 object-contain"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src =
                              "/assets/favicon.ico";
                          }}
                        />
                      </div>
                      <div>
                        <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-blue-700 bg-blue-100 border border-blue-200 px-2 py-0.5 rounded-full mb-1">
                          <ShieldCheck className="w-3 h-3" />
                          <span>SMAN 2 PANGKEP</span>
                        </div>
                        <h3
                          id="pwa-install-modal-title"
                          className="text-base font-bold text-slate-900 leading-tight"
                        >
                          Install POINER SMADAP
                        </h3>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setIsModalOpen(false)}
                      aria-label="Tutup panduan instalasi"
                      className="w-8 h-8 rounded-full bg-white hover:bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 transition shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Body */}
                  <div className="p-6 space-y-4">
                    {isIosSafari ? (
                      <>
                        <p className="text-sm text-slate-700 leading-relaxed">
                          Pasang aplikasi{" "}
                          <strong className="text-slate-900">
                            POINER SMADAP
                          </strong>{" "}
                          ke layar utama iPhone / iPad Anda melalui Safari:
                        </p>

                        <ol className="space-y-3" data-testid="ios-install-steps">
                          <li className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                            <span className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                              1
                            </span>
                            <div className="flex-1 flex items-center justify-between gap-2">
                              <div>
                                <p className="text-sm font-bold text-slate-900">
                                  Tap Share
                                </p>
                                <p className="text-xs text-slate-500">
                                  Ketuk ikon Bagikan di bilah bawah Safari
                                </p>
                              </div>
                              <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                                <Share className="w-4 h-4" />
                              </div>
                            </div>
                          </li>

                          <li className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                            <span className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                              2
                            </span>
                            <div className="flex-1 flex items-center justify-between gap-2">
                              <div>
                                <p className="text-sm font-bold text-slate-900">
                                  Tap Add to Home Screen
                                </p>
                                <p className="text-xs text-slate-500">
                                  Gulir menu lalu pilih Tambah ke Layar Utama
                                </p>
                              </div>
                              <div className="w-8 h-8 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                                <PlusSquare className="w-4 h-4" />
                              </div>
                            </div>
                          </li>

                          <li className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                            <span className="w-7 h-7 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center shrink-0">
                              3
                            </span>
                            <div className="flex-1 flex items-center justify-between gap-2">
                              <div>
                                <p className="text-sm font-bold text-slate-900">
                                  Tap Add
                                </p>
                                <p className="text-xs text-slate-500">
                                  Ketuk Tambah di pojok kanan atas untuk selesai
                                </p>
                              </div>
                              <div className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                                <CheckCircle2 className="w-4 h-4" />
                              </div>
                            </div>
                          </li>
                        </ol>
                      </>
                    ) : (
                      <>
                        <p className="text-sm text-slate-700 leading-relaxed">
                          Pasang{" "}
                          <strong className="text-slate-900">
                            POINER SMADAP
                          </strong>{" "}
                          sebagai aplikasi untuk akses lebih cepat ke dashboard
                          kedisiplinan SMAN 2 Pangkep.
                        </p>

                        <div className="p-4 rounded-2xl bg-blue-50 border border-blue-200 flex items-start gap-3">
                          <Smartphone className="w-5 h-5 text-blue-700 shrink-0 mt-0.5" />
                          <div className="text-xs text-slate-700 leading-relaxed space-y-1">
                            <p className="font-semibold text-slate-900">
                              Cara Install melalui Browser:
                            </p>
                            <p>
                              Buka menu browser Anda (ikon ⋮ atau Share), lalu
                              pilih{" "}
                              <strong className="text-blue-900">
                                Install POINER SMADAP
                              </strong>{" "}
                              atau{" "}
                              <strong className="text-blue-900">
                                Add to Home Screen
                              </strong>
                              .
                            </p>
                          </div>
                        </div>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => setIsModalOpen(false)}
                      className="w-full py-2.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition flex items-center justify-center gap-2 shadow-sm"
                    >
                      <Download className="w-4 h-4" />
                      <span>Mengerti</span>
                    </button>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
