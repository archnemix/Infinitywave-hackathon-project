"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/reception/ConfirmDialog";

interface ResetDemoButtonProps {
  /** Performs the reset. Throw to keep the dialog open with the error shown. */
  onReset: () => Promise<void>;
}

const CONFIRM_MESSAGE =
  "This deletes ALL appointments and chats and restores the demo seed. Continue?";

/** Prominent danger button → confirm dialog → reset. Errors stay visible in the dialog. */
export function ResetDemoButton({ onReset }: ResetDemoButtonProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (busy) return;
    setOpen(false);
    setError(null);
  }

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await onReset();
      setOpen(false);
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? `Reset failed: ${err.message}`
          : "Reset failed. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
        className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white shadow-sm ring-1 ring-red-700/10 hover:bg-red-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500 focus-visible:ring-offset-2"
        data-testid="reset-demo"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden>
          <path
            fillRule="evenodd"
            d="M4.755 10.059a7.5 7.5 0 0 1 12.548-3.364l1.903 1.903h-3.183a.75.75 0 1 0 0 1.5h4.992a.75.75 0 0 0 .75-.75V4.356a.75.75 0 0 0-1.5 0v3.18l-1.9-1.9A9 9 0 0 0 3.306 9.67a.75.75 0 1 0 1.45.388Zm11.49 1.881a7.5 7.5 0 0 1-12.548 3.364l-1.902-1.903h3.183a.75.75 0 0 0 0-1.5H2.984a.75.75 0 0 0-.75.75v4.992a.75.75 0 0 0 1.5 0v-3.18l1.9 1.9a9 9 0 0 0 15.059-4.035.75.75 0 0 0-1.45-.388Z"
            clipRule="evenodd"
          />
        </svg>
        Reset demo data
      </button>

      <ConfirmDialog
        open={open}
        title="Reset demo data?"
        message={CONFIRM_MESSAGE}
        confirmLabel="Yes, reset everything"
        cancelLabel="Keep data"
        danger
        busy={busy}
        error={error}
        onConfirm={confirm}
        onCancel={close}
      />
    </>
  );
}
