"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppointmentPanel } from "@/components/appointments/AppointmentPanel";
import { ClinicDateBadge } from "@/components/ClinicDateBadge";
import { ChatPanel } from "@/components/chat/ChatPanel";
import type { ChatViewMessage, ProposalCardState, ProposalCardStates } from "@/components/chat/types";
import { api, ApiError } from "@/lib/api";
import { streamChat } from "@/lib/sse";
import { supabaseBrowser } from "@/lib/supabase/browser";
import type {
  AppointmentDTO,
  ChatMessageDTO,
  Profile,
  SlotOption,
} from "@/lib/types";

export default function PatientPage() {
  const router = useRouter();
  const [booting, setBooting] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [startupNotice, setStartupNotice] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatViewMessage[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [progressTexts, setProgressTexts] = useState<string[]>([]);
  const streamingRef = useRef(false);
  const localMessageCounter = useRef(0);

  const [appointments, setAppointments] = useState<AppointmentDTO[]>([]);
  const [loadingAppointments, setLoadingAppointments] = useState(true);
  const [refreshingAppointments, setRefreshingAppointments] = useState(false);
  const [appointmentsError, setAppointmentsError] = useState<string | null>(null);
  const [proposalStates, setProposalStates] = useState<ProposalCardStates>({});
  const [signingOut, setSigningOut] = useState(false);

  const nextLocalMessageId = useCallback(() => {
    localMessageCounter.current += 1;
    return `local-${Date.now()}-${localMessageCounter.current}`;
  }, []);

  const appendAssistantMessage = useCallback(
    (content: string, tone?: "error") => {
      const id = nextLocalMessageId();
      setMessages((current) => [...current, { id, role: "assistant", content, tone }]);
    },
    [nextLocalMessageId]
  );

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    setHistoryError(null);
    try {
      const result = await api<{ messages: ChatMessageDTO[] }>("/api/chat/messages");
      setMessages(
        (result.messages ?? []).map((message) => ({
          id: message.id,
          role: message.role,
          content: message.content,
        }))
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace("/login");
      }
      setHistoryError(getFriendlyError(error, "We couldn’t load your recent conversation."));
    } finally {
      setLoadingHistory(false);
    }
  }, [router]);

  const refreshAppointments = useCallback(async () => {
    setRefreshingAppointments(true);
    setAppointmentsError(null);
    try {
      const result = await api<{ appointments: AppointmentDTO[] }>("/api/appointments");
      setAppointments(result.appointments ?? []);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        router.replace("/login");
      }
      setAppointmentsError(getFriendlyError(error, "We couldn’t load your appointments."));
    } finally {
      setLoadingAppointments(false);
      setRefreshingAppointments(false);
    }
  }, [router]);

  useEffect(() => {
    let cancelled = false;

    async function openPatientSpace() {
      try {
        const {
          data: { session },
        } = await supabaseBrowser.auth.getSession();
        if (cancelled) return;
        if (!session) {
          router.replace("/login");
          return;
        }

        try {
          const result = await api<{ user: Profile }>("/api/me");
          if (cancelled) return;
          if (result.user?.role === "reception") {
            router.replace("/reception");
            return;
          }
          setProfile(result.user ?? null);
        } catch (error) {
          if (cancelled) return;
          if (error instanceof ApiError && error.status === 401) {
            router.replace("/login");
            return;
          }
          setStartupNotice("We couldn’t load your account details just now. You can still try your appointment list or assistant.");
        }

        if (cancelled) return;
        setBooting(false);
        void loadHistory();
        void refreshAppointments();
      } catch {
        if (!cancelled) router.replace("/login");
      }
    }

    void openPatientSpace();
    return () => {
      cancelled = true;
    };
  }, [loadHistory, refreshAppointments, router]);

  const sendMessage = useCallback(
    async (message: string) => {
      if (streamingRef.current) return;
      streamingRef.current = true;
      setStreaming(true);
      setProgressTexts([]);
      const userMessageId = nextLocalMessageId();
      setMessages((current) => [
        ...current,
        { id: userMessageId, role: "user", content: message },
      ]);

      let responseHandled = false;
      try {
        await streamChat(message, {
          onProgress: (text) => {
            if (text) setProgressTexts((current) => [...current, text]);
          },
          onMessage: (finalMessage) => {
            if (responseHandled) return;
            responseHandled = true;
            const assistantMessage: ChatViewMessage = {
              id: nextLocalMessageId(),
              role: "assistant",
              content: finalMessage.content || "I’m here to help with your appointment.",
              card: finalMessage.card ?? null,
            };
            setMessages((current) => [...current, assistantMessage]);
          },
          onError: (messageText) => {
            if (responseHandled) return;
            responseHandled = true;
            appendAssistantMessage(messageText, "error");
          },
        });

        if (!responseHandled) {
          responseHandled = true;
          appendAssistantMessage(
            "I didn’t receive a reply. Please try sending your request again.",
            "error"
          );
        }
      } catch {
        if (!responseHandled) {
          appendAssistantMessage(
            "Something interrupted the conversation. Please try again.",
            "error"
          );
        }
      } finally {
        streamingRef.current = false;
        setStreaming(false);
        setProgressTexts([]);
      }
    },
    [appendAssistantMessage, nextLocalMessageId]
  );

  const setProposalState = useCallback((proposalId: string, state: ProposalCardState) => {
    setProposalStates((current) => ({ ...current, [proposalId]: state }));
  }, []);

  const confirmProposal = useCallback(
    async (proposalId: string) => {
      setProposalState(proposalId, { phase: "confirming" });
      try {
        const result = await api<{ ok: true; appointment: AppointmentDTO }>(
          `/api/proposals/${encodeURIComponent(proposalId)}/confirm`,
          { method: "POST" }
        );
        setProposalState(proposalId, { phase: "confirmed" });
        if (result.appointment) {
          setAppointments((current) => {
            const withoutUpdated = current.filter((appointment) => appointment.id !== result.appointment.id);
            return [...withoutUpdated, result.appointment].sort((a, b) => a.startAt.localeCompare(b.startAt));
          });
        }
        appendAssistantMessage("Confirmed — your appointment has been updated.");
        // Confirm may book, reschedule, or cancel; always re-read the panel from
        // the authoritative endpoint immediately after a successful mutation.
        void refreshAppointments();
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          router.replace("/login");
        }
        setProposalState(proposalId, getProposalErrorState(error));
      }
    },
    [appendAssistantMessage, refreshAppointments, router, setProposalState]
  );

  const cancelProposal = useCallback(
    async (proposalId: string) => {
      setProposalState(proposalId, { phase: "cancelling" });
      try {
        await api<{ ok: true }>(
          `/api/proposals/${encodeURIComponent(proposalId)}/cancel`,
          { method: "POST" }
        );
        setProposalState(proposalId, { phase: "cancelled" });
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) {
          router.replace("/login");
        }
        setProposalState(proposalId, getProposalErrorState(error));
      }
    },
    [router, setProposalState]
  );

  async function signOut() {
    setSigningOut(true);
    try {
      await supabaseBrowser.auth.signOut();
    } catch {
      // Leave the page regardless; the login route will re-check the session.
    } finally {
      router.replace("/login");
    }
  }

  if (booting) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f4f8f6] px-5 py-10">
        <div className="flex flex-col items-center text-center">
          <BrandMark />
          <p className="mt-5 text-lg font-semibold text-slate-900">Opening your care space…</p>
          <p className="mt-1 text-sm text-slate-500">Checking your ShifaCare session</p>
          <div className="mt-5 h-8 w-8 animate-spin rounded-full border-[3px] border-emerald-700 border-t-transparent" aria-label="Loading" />
          <ClinicDateBadge className="mt-5" />
        </div>
      </main>
    );
  }

  const firstName = profile?.fullName?.trim().split(/\s+/)[0];

  return (
    <div className="min-h-screen bg-[#f4f8f6] text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200/70 bg-[#f4f8f6]/90 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-3 px-4 py-4 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <div className="flex items-center gap-3">
            <BrandMark />
            <div>
              <p className="text-base font-semibold tracking-tight text-slate-950 sm:text-lg">ShifaCare Family Clinic</p>
              <p className="text-xs text-slate-500">Patient portal</p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 sm:justify-start">
            <ClinicDateBadge className="px-2.5 text-[10px] sm:px-3 sm:text-xs" />
            <button
              type="button"
              onClick={signOut}
              disabled={signingOut}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-700 shadow-sm transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-800 disabled:cursor-wait disabled:opacity-60"
            >
              <LogoutIcon />
              <span>{signingOut ? "Signing out…" : "Log out"}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 pb-8 pt-6 sm:px-6 sm:pt-8 lg:px-8">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-800">Your patient space</p>
            <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
              {firstName ? `Welcome back, ${firstName}` : "Welcome to ShifaCare"}
            </h1>
            <p className="mt-1.5 text-sm leading-6 text-slate-500">What would you like to take care of today?</p>
          </div>
          <div className="hidden items-center gap-2 rounded-full border border-emerald-100 bg-white/80 px-3.5 py-2 text-xs font-medium text-slate-600 shadow-sm sm:flex">
            <ShieldIcon />
            Your private appointment space
          </div>
        </div>

        {startupNotice && (
          <div role="status" className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
            {startupNotice}
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(310px,0.9fr)] xl:grid-cols-[minmax(0,1.65fr)_minmax(350px,0.9fr)]">
          <ChatPanel
            messages={messages}
            loadingHistory={loadingHistory}
            historyError={historyError}
            onRetryHistory={loadHistory}
            streaming={streaming}
            progressTexts={progressTexts}
            sendDisabled={booting}
            onSend={sendMessage}
            proposalStates={proposalStates}
            onConfirmProposal={confirmProposal}
            onCancelProposal={cancelProposal}
            displayName={profile?.fullName}
          />
          <aside className="space-y-4 lg:sticky lg:top-28 lg:self-start">
            <AppointmentPanel
              appointments={appointments}
              loading={loadingAppointments}
              refreshing={refreshingAppointments}
              error={appointmentsError}
              onRefresh={refreshAppointments}
            />
            <div className="flex items-start gap-3 rounded-2xl border border-slate-200/70 bg-white/70 px-4 py-3.5 text-xs leading-5 text-slate-500">
              <span className="mt-0.5 text-emerald-700"><ShieldIcon /></span>
              <p>Your visits are private. The assistant only works with your own appointment details.</p>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}

function getFriendlyError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message || fallback;
  return fallback;
}

function getProposalErrorState(error: unknown): ProposalCardState {
  if (error instanceof ApiError) {
    const alternatives: SlotOption[] | undefined = error.alternatives;
    return { phase: "error", message: error.message, alternatives };
  }
  return {
    phase: "error",
    message: "We couldn’t complete that change. Please check your connection and try again.",
  };
}

function BrandMark() {
  return (
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-700 text-white shadow-sm shadow-emerald-900/15" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" className="h-6 w-6">
        <path d="M12 4v16M4 12h16" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" strokeOpacity=".5" />
      </svg>
    </span>
  );
}

function LogoutIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4" aria-hidden="true">
      <path d="M8 3.5H4.5A1.5 1.5 0 0 0 3 5v10a1.5 1.5 0 0 0 1.5 1.5H8m4-3 3.5-3.5L12 6.5m3.5 3.5H7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ShieldIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" className="h-4 w-4 shrink-0" aria-hidden="true">
      <path d="M10 2.5 16 5v4.5c0 4-2.6 6.7-6 8-3.4-1.3-6-4-6-8V5l6-2.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="m7.5 9.8 1.7 1.7 3.6-3.7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
