"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ChatViewMessage, ProposalCardStates } from "@/components/chat/types";
import { ProposalConfirmationCard } from "@/components/chat/ProposalConfirmationCard";

interface ChatPanelProps {
  messages: ChatViewMessage[];
  loadingHistory: boolean;
  historyError: string | null;
  onRetryHistory: () => void;
  streaming: boolean;
  progressTexts: string[];
  sendDisabled: boolean;
  onSend: (message: string) => void;
  proposalStates: ProposalCardStates;
  onConfirmProposal: (proposalId: string) => void;
  onCancelProposal: (proposalId: string) => void;
  displayName?: string;
}

export function ChatPanel({
  messages,
  loadingHistory,
  historyError,
  onRetryHistory,
  streaming,
  progressTexts,
  sendDisabled,
  onSend,
  proposalStates,
  onConfirmProposal,
  onCancelProposal,
  displayName,
}: ChatPanelProps) {
  const [draft, setDraft] = useState("");
  const conversationRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const canSend = !sendDisabled && !loadingHistory && !streaming;
  const name = displayName?.trim().split(/\s+/)[0];

  useEffect(() => {
    const conversation = conversationRef.current;
    if (conversation) {
      conversation.scrollTo({ top: conversation.scrollHeight, behavior: "smooth" });
    }
  }, [messages, progressTexts, streaming]);

  function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || !canSend) return;
    onSend(message);
    setDraft("");
  }

  function useSuggestion(message: string) {
    setDraft(message);
    inputRef.current?.focus();
  }

  return (
    <section
      aria-labelledby="chat-heading"
      className="flex h-[min(74vh,900px)] min-h-[560px] flex-col overflow-hidden rounded-[1.75rem] border border-slate-200/80 bg-white shadow-[0_18px_50px_-32px_rgba(15,23,42,0.24)]"
    >
      <header className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-6 sm:py-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-700 text-white shadow-sm shadow-emerald-900/15">
            <AssistantIcon />
          </span>
          <div className="min-w-0">
            <h2 id="chat-heading" className="truncate text-base font-semibold tracking-tight text-slate-900 sm:text-lg">
              ShifaCare assistant
            </h2>
            <p className="mt-0.5 truncate text-xs text-slate-500 sm:text-sm">Appointments, made a little easier</p>
          </div>
        </div>
        <span className="hidden items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 sm:inline-flex">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
          Here to help
        </span>
      </header>

      <div
        ref={conversationRef}
        className="min-h-0 flex-1 space-y-5 overflow-y-auto bg-[linear-gradient(180deg,#fbfdfc_0%,#f8fbf9_100%)] px-4 py-5 sm:px-6 sm:py-6"
        aria-label="Conversation"
      >
        {historyError && (
          <div role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p>{historyError}</p>
              <button
                type="button"
                onClick={onRetryHistory}
                className="shrink-0 font-semibold underline underline-offset-2 hover:no-underline"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        {loadingHistory && messages.length === 0 ? (
          <div className="flex min-h-[270px] flex-col items-center justify-center text-center" aria-busy="true">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-emerald-700 shadow-sm ring-1 ring-slate-100">
              <AssistantIcon />
            </div>
            <p className="mt-4 text-sm font-medium text-slate-700">Opening your conversation…</p>
            <div className="mt-4 flex gap-1.5" aria-hidden="true">
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500 [animation-delay:-0.2s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500 [animation-delay:-0.1s]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-emerald-500" />
            </div>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex min-h-[270px] flex-col items-center justify-center py-5 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-800">
              <AssistantIcon />
            </div>
            <p className="mt-4 text-base font-semibold text-slate-900">
              {name ? `Hi ${name}, how can I help?` : "How can I help today?"}
            </p>
            <p className="mt-2 max-w-sm text-sm leading-6 text-slate-500">
              Ask me to book, move, or cancel an appointment. I’ll check the clinic schedule and show you any change before it’s confirmed.
            </p>
            <div className="mt-5 flex max-w-lg flex-wrap justify-center gap-2">
              {["I’d like to book an appointment", "What doctors are available?"].map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => useSuggestion(suggestion)}
                  className="rounded-full border border-emerald-100 bg-white px-3.5 py-2 text-xs font-medium text-emerald-800 shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((message) => {
            const isUser = message.role === "user";
            return (
              <article
                key={message.id}
                className={`flex ${isUser ? "justify-end" : "justify-start"}`}
              >
                <div className={`flex min-w-0 max-w-[94%] gap-2.5 sm:max-w-[88%] ${isUser ? "flex-row-reverse" : ""}`}>
                  {!isUser && (
                    <span className="mt-5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-800 shadow-sm ring-1 ring-slate-100">
                      <MiniAssistantIcon />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className={`mb-1 text-[11px] font-medium ${isUser ? "text-right text-slate-500" : "text-slate-500"}`}>
                      {isUser ? "You" : "ShifaCare assistant"}
                    </p>
                    <div
                      className={`rounded-2xl px-4 py-3 text-sm leading-6 shadow-sm ${
                        isUser
                          ? "rounded-tr-md bg-emerald-800 text-white"
                          : message.tone === "error"
                            ? "rounded-tl-md border border-rose-200 bg-rose-50 text-rose-900"
                            : "rounded-tl-md border border-slate-100 bg-white text-slate-700"
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">{message.content}</p>
                    </div>
                    {message.card && (
                      <div className="mt-3">
                        <ProposalConfirmationCard
                          card={message.card}
                          state={proposalStates[message.card.proposalId] ?? { phase: "idle" }}
                          onConfirm={onConfirmProposal}
                          onCancel={onCancelProposal}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}

        {streaming && <ProgressBubble texts={progressTexts} />}
      </div>

      <form onSubmit={submitMessage} className="border-t border-slate-100 bg-white px-4 pb-4 pt-4 sm:px-6 sm:pb-5">
        <label htmlFor="patient-chat-input" className="sr-only">Message the ShifaCare assistant</label>
        <div className={`flex items-center gap-2 rounded-2xl border bg-white p-1.5 transition focus-within:ring-4 ${
          canSend
            ? "border-slate-200 focus-within:border-emerald-300 focus-within:ring-emerald-100"
            : "border-slate-200 bg-slate-50"
        }`}>
          <input
            ref={inputRef}
            id="patient-chat-input"
            type="text"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={streaming ? "The assistant is checking…" : "Type a message…"}
            maxLength={2000}
            disabled={!canSend}
            autoComplete="off"
            className="min-w-0 flex-1 border-0 bg-transparent px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 disabled:cursor-not-allowed"
          />
          <button
            type="submit"
            disabled={!canSend || !draft.trim()}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            <SendIcon />
            <span className="hidden sm:inline">Send</span>
            <span className="sr-only sm:hidden">Send message</span>
          </button>
        </div>
        <p className="mt-2.5 text-center text-[11px] leading-5 text-slate-400">
          Your appointment changes only happen after you review and confirm them.
        </p>
      </form>
    </section>
  );
}

function ProgressBubble({ texts }: { texts: string[] }) {
  const steps = texts.length > 0 ? texts : ["Sending your request to the care assistant…"];

  return (
    <div className="flex justify-start" role="status" aria-live="polite" aria-atomic="false">
      <span className="mt-5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-800 shadow-sm ring-1 ring-slate-100">
        <MiniAssistantIcon />
      </span>
      <div className="ml-2.5 max-w-[90%] rounded-2xl rounded-tl-md border border-emerald-100 bg-white px-4 py-3.5 shadow-sm sm:max-w-[82%]">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-emerald-800">
          <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-500" aria-hidden="true" />
          Working on it
        </div>
        <ol className="mt-3 space-y-2.5">
          {steps.map((text, index) => {
            const current = index === steps.length - 1;
            return (
              <li key={`${index}-${text}`} className="flex items-start gap-2.5 text-sm leading-5 text-slate-600">
                <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full ${
                  current ? "text-emerald-700" : "bg-emerald-100 text-emerald-800"
                }`} aria-hidden="true">
                  {current ? <SmallSpinner /> : <SmallCheck />}
                </span>
                <span>{text}</span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

function AssistantIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" aria-hidden="true">
      <path d="M12 3.5v4m0 9v4m8.5-8.5h-4m-9 0h-4M18 6l-2.8 2.8m-6.4 6.4L6 18m12 0-2.8-2.8M9.2 8.8 6 6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="12" cy="12" r="3.5" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

function MiniAssistantIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
      <path d="M10 2.5v3m0 9v3m7.5-7.5h-3m-9 0h-3m13.3-5.3-2.1 2.1m-6.4 6.4-2.1 2.1m10.6 0-2.1-2.1m-6.4-6.4-2.1-2.1" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="10" cy="10" r="2.7" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

function SmallCheck() {
  return (
    <svg viewBox="0 0 16 16" fill="none" className="h-3 w-3" aria-hidden="true">
      <path d="m3 8.5 3 3L13 4.8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SmallSpinner() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4 animate-spin" aria-hidden="true">
      <circle cx="10" cy="10" r="7" stroke="currentColor" strokeOpacity=".28" strokeWidth="2.5" />
      <path d="M17 10a7 7 0 0 0-7-7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
      <path d="m17.5 2.5-7 15-2.7-6.3L1.5 8.5l16-6Z" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m7.8 11.2 4.5-4.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
