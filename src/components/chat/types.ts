import type { ConfirmationCard, SlotOption } from "@/lib/types";

export interface ChatViewMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  card?: ConfirmationCard | null;
  tone?: "error";
}

export type ProposalCardState =
  | { phase: "idle" }
  | { phase: "confirming" | "cancelling" }
  | { phase: "confirmed" | "cancelled" }
  | { phase: "error"; message: string; alternatives?: SlotOption[] };

export type ProposalCardStates = Record<string, ProposalCardState | undefined>;
