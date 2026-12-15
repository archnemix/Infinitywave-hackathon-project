"use client";

import { useEffect } from "react";

export interface ToastState {
  /** Changes on every new toast so the auto-dismiss timer restarts. */
  id: number;
  tone: "success" | "error";
  message: string;
}

const TONE_STYLES: Record<ToastState["tone"], string> = {
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  error: "border-red-200 bg-red-50 text-red-700",
};

/** Fixed bottom-right notification that auto-dismisses after a few seconds. */
export function Toast({
  toast,
  onDismiss,
  durationMs = 4000,
}: {
  toast: ToastState | null;
  onDismiss: () => void;
  durationMs?: number;
}) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, durationMs);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss, durationMs]);

  if (!toast) return null;

  return (
    <div
      role={toast.tone === "error" ? "alert" : "status"}
      aria-live="polite"
      className={`fixed bottom-4 right-4 z-50 flex max-w-sm items-start gap-3 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg ${TONE_STYLES[toast.tone]}`}
      data-testid="toast"
    >
      <span className="flex-1">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="-my-1 rounded px-1 text-current opacity-60 hover:opacity-100"
        aria-label="Dismiss notification"
      >
        ×
      </button>
    </div>
  );
}
