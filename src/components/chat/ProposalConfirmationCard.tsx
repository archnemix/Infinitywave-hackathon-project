"use client";

import type { ConfirmationCard as ConfirmationCardData } from "@/lib/types";
import type { ProposalCardState } from "@/components/chat/types";

interface ProposalConfirmationCardProps {
  card: ConfirmationCardData;
  state: ProposalCardState;
  onConfirm: (proposalId: string) => void;
  onCancel: (proposalId: string) => void;
}

export function ProposalConfirmationCard({
  card,
  state,
  onConfirm,
  onCancel,
}: ProposalConfirmationCardProps) {
  const busy = state.phase === "confirming" || state.phase === "cancelling";
  const complete = state.phase === "confirmed" || state.phase === "cancelled";
  const isDanger = Boolean(card.danger) || card.action === "CANCEL";

  return (
    <section
      aria-label="Appointment change confirmation"
      aria-busy={busy}
      className={`overflow-hidden rounded-2xl border shadow-sm ${
        isDanger
          ? "border-amber-200 bg-amber-50/80"
          : "border-emerald-200 bg-emerald-50/70"
      }`}
    >
      <div className="flex gap-3 p-4 sm:p-5">
        <div
          aria-hidden="true"
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
            isDanger ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
          }`}
        >
          {isDanger ? <AlertIcon /> : <CalendarCheckIcon />}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-slate-900">{card.headline}</h3>
          <ul className="mt-3 space-y-2">
            {card.lines.map((line, index) => (
              <li
                key={`${index}-${line}`}
                className="flex items-start gap-2 text-sm leading-5 text-slate-700"
              >
                <span
                  aria-hidden="true"
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-600"
                />
                <span>{line}</span>
              </li>
            ))}
          </ul>

          {state.phase === "confirmed" && (
            <p
              role="status"
              className="mt-4 flex items-center gap-2 rounded-xl bg-white/80 px-3 py-2 text-sm font-medium text-emerald-800"
            >
              <CheckIcon />
              {card.action === "CANCEL"
                ? "Cancellation confirmed."
                : "Confirmed — your appointment is updated."}
            </p>
          )}
          {state.phase === "cancelled" && (
            <p
              role="status"
              className="mt-4 rounded-xl bg-white/80 px-3 py-2 text-sm font-medium text-slate-700"
            >
              Nothing changed.
            </p>
          )}
          {state.phase === "error" && (
            <div
              role="alert"
              className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800"
            >
              <p>{state.message}</p>
              {state.alternatives && state.alternatives.length > 0 && (
                <div className="mt-2">
                  <p className="font-semibold">Available alternatives:</p>
                  <ul className="mt-1 space-y-1">
                    {state.alternatives.map((slot) => (
                      <li key={`${slot.doctorSlug}-${slot.startAt}`}>
                        {slot.label} · {slot.doctorName}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {!complete && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => onConfirm(card.proposalId)}
                className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:-translate-y-0.5 disabled:cursor-wait disabled:opacity-70 ${
                  isDanger
                    ? "bg-rose-700 hover:bg-rose-800"
                    : "bg-emerald-700 hover:bg-emerald-800"
                }`}
              >
                {state.phase === "confirming" && <Spinner />}
                {state.phase === "confirming" ? "Confirming…" : card.confirmLabel || "Confirm"}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onCancel(card.proposalId)}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-wait disabled:opacity-70"
              >
                {state.phase === "cancelling" && <Spinner />}
                {state.phase === "cancelling" ? "Cancelling…" : "Cancel"}
              </button>
              <span className="w-full text-xs leading-5 text-slate-500 sm:w-auto">
                Nothing changes unless you confirm.
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function CalendarCheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
      <path
        d="M7 3v3m10-3v3M4.5 9h15M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v12A1.5 1.5 0 0 1 19 20.5H5A1.5 1.5 0 0 1 3.5 19V7A1.5 1.5 0 0 1 5 5.5Z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="m8.5 14 2.2 2.2 4.8-4.8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" aria-hidden="true">
      <path d="M12 8v4m0 4h.01M10.3 4.7 2.8 18a1.5 1.5 0 0 0 1.3 2.2h15.8a1.5 1.5 0 0 0 1.3-2.2l-7.5-13.3a1.9 1.9 0 0 0-3.4 0Z" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path d="m4 10.5 4 4L16.5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Spinner() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4 animate-spin" aria-hidden="true">
      <circle cx="10" cy="10" r="7" stroke="currentColor" strokeOpacity=".35" strokeWidth="2.5" />
      <path d="M17 10a7 7 0 0 0-7-7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
