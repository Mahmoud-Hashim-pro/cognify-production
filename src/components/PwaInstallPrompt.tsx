import React, { useState, useEffect } from 'react';
import { Download, X, Sparkles, Smartphone, Share2, PlusSquare } from 'lucide-react';
import { localize } from '../lib/translations';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

interface PwaInstallPromptProps {
  language?: string;
}

const STORAGE_KEY = 'rafiqi_pwa_dismissed';
// A visitor who has seen the app once should not be asked to install it on the very
// first screen; the prompt waits for the second visit and never returns after a dismissal.
const VISITS_KEY = 'rafiqi_pwa_visits';

export default function PwaInstallPrompt({ language }: PwaInstallPromptProps) {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isVisible, setIsVisible] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [isIosDevice, setIsIosDevice] = useState(false);

  const L = (en: string, ar: string) => localize(language, en, ar);

  useEffect(() => {
    // If running inside standalone PWA mode (already installed), never show
    const isStandalone = typeof window !== 'undefined' && (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as any).standalone === true
    );
    if (isStandalone) return;

    // If previously dismissed in this browser session, do not prompt again
    try {
      if (typeof window !== 'undefined' && localStorage.getItem(STORAGE_KEY) === 'true') {
        return;
      }
    } catch {
      // Ignore sessionStorage access errors in restricted sandbox environments
    }

    // Check if iOS Safari
    const isIos = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/i.test(navigator.userAgent);
    // Count visits so the first visit is never interrupted by an install prompt.
    let visits = 0;
    try {
      visits = Number(localStorage.getItem(VISITS_KEY) || '0') + 1;
      localStorage.setItem(VISITS_KEY, String(visits));
    } catch {}

    if (isIos) {
      setIsIosDevice(true);
      if (visits < 2) return;
      // Show on iOS after a brief delay so page renders first
      const timer = setTimeout(() => setIsVisible(true), 2500);
      return () => clearTimeout(timer);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      // Prevent automatic mini-infobar or default banner
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      if (visits >= 2) setIsVisible(true);
    };

    const handleAppInstalled = () => {
      setIsVisible(false);
      setDeferredPrompt(null);
      try {
        localStorage.setItem(STORAGE_KEY, 'true');
      } catch {}
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    setIsInstalling(true);

    try {
      await deferredPrompt.prompt();
      const choiceResult = await deferredPrompt.userChoice;
      if (choiceResult.outcome === 'accepted') {
        try {
          localStorage.setItem(STORAGE_KEY, 'true');
        } catch {}
      }
    } catch (err) {
      console.warn('PWA installation prompt error:', err);
    } finally {
      setIsInstalling(false);
      setDeferredPrompt(null);
      setIsVisible(false);
    }
  };

  const handleDismiss = () => {
    try {
      localStorage.setItem(STORAGE_KEY, 'true');
    } catch {}
    setIsVisible(false);
  };

  // Keyboard accessibility: Escape to dismiss
  useEffect(() => {
    if (!isVisible) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isVisible]);

  if (!isVisible) {
    return null;
  }

  // If on Android/Desktop and beforeinstallprompt hasn't triggered yet, don't show
  if (!isIosDevice && !deferredPrompt) {
    return null;
  }

  return (
    <aside
      role="alert"
      aria-live="polite"
      aria-label={L('Install Rafiqi Application', 'تثبيت تطبيق رفيقي')}
      className="mx-[16px] mt-[16px] flex items-center gap-2 rounded-2xl border border-[#24476F] bg-[#112C4F] px-3 py-2 min-h-[44px]"
    >
      <Smartphone className="w-4 h-4 shrink-0 text-sky-400" aria-hidden="true" />
      <p className="flex-1 min-w-0 truncate text-sm text-[#F8FAFC]">
        {L('Install Rafiqi on your home screen', 'ثبّت رفيقي على شاشتك الرئيسية')}
      </p>
      {!isIosDevice && (
        <button
          type="button"
          onClick={handleInstall}
          disabled={isInstalling}
          className="shrink-0 min-h-[36px] px-3 rounded-xl bg-[#1769AA] hover:bg-[#0D4778] text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-60"
        >
          {isInstalling ? L('Installing…', 'جاري التثبيت…') : L('Install', 'تثبيت')}
        </button>
      )}
      <button
        type="button"
        onClick={handleDismiss}
        aria-label={L('Close install banner', 'إغلاق نافذة التثبيت')}
        className="shrink-0 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-[#94A3B8] hover:text-white hover:bg-[#16395E] transition-colors cursor-pointer"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </aside>
  );
}
