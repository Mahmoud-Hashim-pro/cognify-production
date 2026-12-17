import React, { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { L } from '../lib/translations';
import { X, CheckCircle2, AlertCircle, Info, AlertTriangle, RefreshCw } from "lucide-react";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastItem {
  id: string;
  type: "success" | "error" | "warning" | "info";
  title: string;
  message: string;
  duration?: number;
  action?: ToastAction;
}

// Default toast headings. They are resolved where the toast is rendered, not where
// it is fired: the helper below runs from non-React code with no access to the
// profile, so it leaves the title empty and ToastContainer fills it in the UI
// language (Esraa 74947853: Arabic toasts led with the English "Success").
const DEFAULT_TOAST_TITLES: Record<ToastItem["type"], { en: string; ar: string }> = {
  success: { en: "Success", ar: "تم بنجاح" },
  error: { en: "API Error", ar: "خطأ في الخدمة" },
  warning: { en: "Warning", ar: "تنبيه" },
  info: { en: "Information", ar: "معلومة" },
};

// Global helper to trigger toasts from any file (including non-component files)
export const toast = {
  show: (type: ToastItem["type"], message: string, title?: string, duration = 6000, action?: ToastAction) => {
    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      const event = new CustomEvent("rafiqi-toast", {
        detail: {
          id: Math.random().toString(36).substring(2, 9),
          type,
          title: title || "",
          message,
          duration,
          action
        } as ToastItem
      });
      window.dispatchEvent(event);
    }
  },
  success: (message: string, title?: string, duration?: number) => {
    toast.show("success", message, title, duration);
  },
  error: (message: string, title?: string, duration?: number, action?: ToastAction) => {
    toast.show("error", message, title, duration, action);
  },
  warning: (message: string, title?: string, duration?: number) => {
    toast.show("warning", message, title, duration);
  },
  info: (message: string, title?: string, duration?: number) => {
    toast.show("info", message, title, duration);
  },
  loading: (message: string, titleOrOpts?: string | { id?: string }, duration?: number) => {
    const title = typeof titleOrOpts === 'string' ? titleOrOpts : "Loading";
    toast.show("info", message, title, duration);
    return typeof titleOrOpts === 'object' && titleOrOpts?.id ? titleOrOpts.id : "toast-loading";
  },
  dismiss: (_id?: string) => {}
};

interface ToastContainerProps {
  rtl?: boolean;
}

export function ToastContainer({ rtl = false }: ToastContainerProps) {
  // Exactly one toast is visible at a time. Identical messages arriving while a copy
  // is visible or queued are dropped (dedupe), and distinct messages wait in a FIFO
  // queue instead of stacking across the screen (Esraa 49729782: API-error spam).
  const [visible, setVisible] = useState<ToastItem | null>(null);
  const [queue, setQueue] = useState<ToastItem[]>([]);
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearVisibleTimer = () => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
  };

  const removeToast = (id: string) => {
    setVisible(prev => {
      if (prev && prev.id === id) { clearVisibleTimer(); return null; }
      return prev;
    });
    setQueue(prev => prev.filter(x => x.id !== id));
  };

  useEffect(() => {
    const handleAddToast = (event: Event) => {
      const customEvent = event as CustomEvent<ToastItem>;
      const newToast = customEvent.detail;
      const sameAs = (x: ToastItem | null) =>
        !!x && x.type === newToast.type && x.title === newToast.title && x.message === newToast.message;
      setVisible(prevVisible => {
        if (sameAs(prevVisible)) return prevVisible; // identical toast already on screen
        setQueue(prevQueue => {
          if (prevQueue.some(sameAs)) return prevQueue; // identical toast already waiting
          return [...prevQueue, newToast].slice(-10);
        });
        return prevVisible;
      });
    };

    window.addEventListener("rafiqi-toast", handleAddToast);
    return () => {
      window.removeEventListener("rafiqi-toast", handleAddToast);
      clearVisibleTimer();
    };
  }, []);

  // Show the next queued toast whenever nothing is on screen, and run its timer.
  useEffect(() => {
    if (visible || queue.length === 0) return;
    const [next, ...rest] = queue;
    setQueue(rest);
    setVisible(next);
  }, [visible, queue]);

  useEffect(() => {
    if (!visible) return;
    if (visible.duration === 0) return;
    clearVisibleTimer();
    timerRef.current = setTimeout(() => setVisible(null), visible.duration || 6000);
    return clearVisibleTimer;
  }, [visible]);

  const toasts = visible ? [visible] : [];

  return (
    <div
      role="region"
      aria-label={rtl ? 'الإشعارات' : L('Notifications')}
      aria-live="polite"
      aria-atomic="false"
      className={`fixed top-4 z-[9999] flex flex-col gap-3 w-full max-w-sm pointer-events-none px-4 ${
        rtl ? "left-0 sm:left-4" : L("right-0 sm:right-4")
      }`}
      style={{ direction: rtl ? "rtl" : "ltr" }}
    >
      <AnimatePresence>
        {toasts.map(item => {
          let Icon = Info;
          let borderAccent = "border-s-2 border-s-[#38BDF8] border-[#4A1224]/60 shadow-[#4A1224]/40";
          let iconColor = "text-[#38BDF8]";

          switch (item.type) {
            case "success":
              Icon = CheckCircle2;
              borderAccent = "border-s-2 border-s-emerald-400 border-white/10 shadow-emerald-950/40";
              iconColor = "text-emerald-400";
              break;
            case "error":
              Icon = AlertCircle;
              borderAccent = "border-s-2 border-s-rose-500 border-white/10 shadow-rose-950/40";
              iconColor = "text-rose-400";
              break;
            case "warning":
              Icon = AlertTriangle;
              borderAccent = "border-s-2 border-s-sky-400 border-white/10 shadow-sky-950/40";
              iconColor = "text-sky-400";
              break;
          }

          return (
            <motion.div
              key={item.id}
              layout
              role={item.type === "error" ? "alert" : "status"}
              aria-live={item.type === "error" ? "assertive" : "polite"}
              initial={{ opacity: 0, y: -20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9, y: -10 }}
              transition={{ type: "spring", stiffness: 400, damping: 28 }}
              className={`pointer-events-auto flex w-full rounded-[24px] shadow-2xl p-[20px] bg-[#0E0610]/95 border-2 backdrop-blur-2xl transition-all duration-300 hover:shadow-[#38BDF8]/10 ring-1 ring-[#38BDF8]/10 ${borderAccent}`}
            >
              <div className="flex gap-3 w-full">
                <div className="flex-shrink-0 mt-0.5">
                  <Icon className={`h-5 w-5 ${iconColor}`} />
                </div>
                
                <div className="flex-1 min-w-0">
                  <h3 className="text-sm font-semibold text-text-main dark:text-slate-100 flex items-center gap-2">
                    {item.title ||
                      (rtl ? DEFAULT_TOAST_TITLES[item.type].ar : L(DEFAULT_TOAST_TITLES[item.type].en))}
                  </h3>
                  <p className="mt-1 text-xs text-text-muted dark:text-faint break-words leading-relaxed">
                    {item.message}
                  </p>

                  {item.action && (
                    <button
                      onClick={() => {
                        item.action?.onClick();
                        removeToast(item.id);
                      }}
                      className="mt-2.5 flex items-center gap-2 px-3 py-1 bg-surface-3 hover:bg-surface-3 text-xs font-medium text-text-main dark:text-slate-200 rounded-xl border border-border transition"
                    >
                      <RefreshCw className="h-3 w-3 animate-pulse" />
                      {item.action.label}
                    </button>
                  )}
                </div>

                <div className="flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => removeToast(item.id)}
                    aria-label={rtl ? "إغلاق الإشعار" : L("Dismiss notification")}
                    title={rtl ? "إغلاق الإشعار" : L("Dismiss notification")}
                    className="min-h-[36px] min-w-[36px] p-2 rounded-xl text-text-muted hover:text-text-main hover:bg-surface-3 transition flex items-center justify-center cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
