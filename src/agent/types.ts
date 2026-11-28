// ─────────────────────────────────────────────────────────────
// Talk-agent types. Proposals mirror the tool schemas in
// functions/src/tools.ts — keep the two in step.
// ─────────────────────────────────────────────────────────────

type Slot = 'morning' | 'afternoon' | 'evening';

export type Proposal = { id: string } & (
  | { name: 'add_task'; input: { title: string; note: string; date: string; slot: Slot; time: string; stat: string; effort: number; people: string[]; money: number } }
  | { name: 'edit_task'; input: { task_id: string; title?: string; note?: string; date?: string; slot?: Slot; time?: string; stat?: string; effort?: number; people?: string[]; money?: number } }
  | { name: 'withdraw_proposal'; input: { ref: string } }
  | { name: 'complete_task'; input: { task_id: string } }
  | { name: 'add_event'; input: { title: string; date: string; time: string; kind: 'EXAM' | 'DUE' | 'EVENT'; note: string } }
  | { name: 'add_money'; input: { label: string; amount: number; category: string } }
  | { name: 'log_memory'; input: { people: string[]; beat: string; kind: 'hangout' | 'message' } }
  | { name: 'remember_fact'; input: { person: string; fact: string } }
  | { name: 'write_journal'; input: { date: string; text: string; people: string[]; task_id: string } }
  | { name: 'add_bond'; input: { name: string; role: string } }
);

/** One line in the chat. Agent lines may carry proposals to review. */
export interface ChatItem {
  role: 'user' | 'agent';
  text: string;
  /** Set on a voice message: its length in seconds. `text` is the transcript (may arrive late or be empty). */
  voice?: number;
  proposals?: Proposal[];
  /** Agent lines: which model Jev routed this message to. */
  route?: Route;
  /** Per-proposal toggle (true = will apply). Same order as `proposals`. */
  picks?: boolean[];
  status?: 'pending' | 'applied' | 'dismissed' | 'replaced';
}

/** What the `agent` callable returns. `session` is opaque to the app. */
export interface AgentResponse {
  reply: string;
  proposals: Proposal[];
  session: string;
  /** Tool calls whose results are owed to the model; sent back with the next message. */
  pending: PendingCall[];
  /** Transcript of a voice message ("" for typed messages or if it failed). */
  heard: string;
  route: Route;
}

/** Jev's routing decision for a message (see worker/src/router.ts). */
export interface Route {
  tier: 'fast' | 'smart';
  model: string;
  /** Jev's confidence, or null when Jev wasn't used (e.g. it errored). */
  confidence: number | null;
  ms: number | null;
  /** Jev chose smart but its daily quota was used up, so the fast model answered. */
  smartLimited?: boolean;
  /** Self-hosted tier on (worker/src/selfhosted.ts): which backend answered. */
  backend?: 'vllm' | 'gemini';
  /** Why the self-hosted model was skipped for this reply, e.g. "cold". */
  fallback?: string | null;
}

export interface PendingCall {
  call_id: string;
  name: string;
}
