"use client";

// ─── KARIXO PWA INSTALL PROMPT ─────────────────────────────────────────────
// Shows a dismissible banner at the top of the page inviting the user to
// install the site as a web app. It hooks the browser's native
// `beforeinstallprompt` event (Chrome / Edge / Android), which the platform
// used to surface but had gone missing.
//
// The prompt is only rendered when the browser actually offers installability
// (valid manifest + HTTPS + not already installed), so it never appears
// otherwise. iOS Safari does not fire `beforeinstallprompt`; those users use
// the native "Add to Home Screen" share-sheet flow instead.

import { useEffect, useRef, useState } from "react";
import { Download, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia?.("(display-mode: standalone)").matches) return true;
  return Boolean(
    (navigator as Navigator & { standalone?: boolean }).standalone
  );
}

export function PWAInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;

    // Register the (network-only) service worker so Chrome/Edge consider the
    // app installable and will dispatch `beforeinstallprompt`. Skipped during
    // `next dev` to avoid interfering with hot reload.
    if (
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      process.env.NODE_ENV === "production"
    ) {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/" })
        .catch(() => undefined);
    }

    if (isStandalone()) return;

    const onBeforeInstall = (e: Event) => {
      // Prevent the mini-infobar so we can show our own styled banner.
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onInstalled = () => {
      setDeferredPrompt(null);
      setDismissed(true);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      mountedRef.current = false;
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!deferredPrompt || dismissed) return null;

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setDeferredPrompt(null);
      setDismissed(true);
    }
  };

  return (
    <div
      role="region"
      aria-label="نصب وب‌اپلیکیشن کاریکسو"
      className="fixed top-0 inset-x-0 z-50 px-3 sm:px-4 py-2.5 bg-zinc-950/95 border-b border-blue-500/30 backdrop-blur-xl shadow-xl shadow-black/40"
    >
      <div className="max-w-7xl mx-auto flex items-center gap-3">
        {/* Brand mark */}
        <div className="w-9 h-9 shrink-0 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center">
          <Download size={18} className="text-blue-400" />
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold text-white leading-snug">
            نصب وب‌اپ کاریکسو
          </p>
          <p className="text-[11px] text-zinc-400 leading-snug truncate">
            دسترسی سریع‌تر و تجربهٔ بهتر در موبایل، بدون نیاز به مرورگر
          </p>
        </div>

        <button
          type="button"
          onClick={handleInstall}
          className="shrink-0 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-4 py-2 transition-colors"
        >
          نصب کن
        </button>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="بستن پیام نصب"
          className="shrink-0 p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-zinc-800 transition-colors"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}

export default PWAInstallPrompt;
