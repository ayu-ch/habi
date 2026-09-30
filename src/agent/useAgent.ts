// ─────────────────────────────────────────────────────────────
// Talk-agent session state (not persisted — a chat is short-lived).
// Sends messages to the `agent` Cloud Function with a snapshot of the
// user's data, and holds the proposals it returns until the user
// applies or dismisses them.
// ─────────────────────────────────────────────────────────────
import * as Speech from 'expo-speech';
import { httpsCallable } from 'firebase/functions';
import { create } from 'zustand';
import { functions } from '../firebase';
import { reportError } from '../lib/report';
import { useStore } from '../store/useStore';
import { applyProposals } from './apply';
import { buildState } from './snapshot';
import type { AgentResponse, ChatItem } from './types';

const call = httpsCallable<object, AgentResponse>(functions, 'agent', { timeout: 180_000 });

interface AgentState {
  open: boolean;
  busy: boolean;
  error: string | null;
  /** Read replies aloud (on-device, no API key). Off by default. */
  voice: boolean;
  items: ChatItem[];
  /** Conversation id returned by the function (history lives server-side). */
  session: string | null;
  /** Outcome of the last reviewed proposals, reported on the next turn. */
  lastSuggestions: string | null;

  show: () => void;
  hide: () => void;
  toggleVoice: () => void;
  reset: () => void;
  send: (text: string) => Promise<void>;
  toggle: (item: number, idx: number) => void;
  apply: (item: number) => void;
  dismiss: (item: number) => void;
}

const friendly = (e: unknown): string => {
  const code = (e as { code?: string })?.code ?? '';
  if (code.endsWith('unauthenticated')) return 'Sign in to talk.';
  if (code.endsWith('failed-precondition')) return 'This chat expired — tap NEW to start another.';
  if (code.endsWith('resource-exhausted')) return 'Busy right now — try again in a moment.';
  if (code.endsWith('not-found')) return 'The agent isn’t deployed yet (see README-AGENT.md).';
  if (code.endsWith('unavailable') || code.endsWith('deadline-exceeded')) return 'Couldn’t reach the agent. Check your connection.';
  return 'Something went wrong. Try again.';
};

export const useAgent = create<AgentState>()((set, get) => ({
  open: false,
  busy: false,
  error: null,
  voice: false,
  items: [],
  session: null,
  lastSuggestions: null,

  show: () => set({ open: true }),
  hide: () => {
    Speech.stop();
    set({ open: false });
  },
  toggleVoice: () => {
    if (get().voice) Speech.stop();
    set((s) => ({ voice: !s.voice }));
  },
  reset: () => {
    Speech.stop();
    set({ items: [], session: null, lastSuggestions: null, error: null });
  },

  send: async (text) => {
    const msg = text.trim();
    if (!msg || get().busy) return;
    Speech.stop();

    const unreviewed = get().items.some((i) => i.status === 'pending');
    const lastSuggestions = unreviewed
      ? [get().lastSuggestions, 'The user has not reviewed your latest proposals yet.'].filter(Boolean).join('\n')
      : get().lastSuggestions;

    set((s) => ({ busy: true, error: null, items: [...s.items, { role: 'user', text: msg }] }));
    try {
      const { data } = await call({
        session: get().session,
        text: msg,
        state: buildState(useStore.getState()),
        lastSuggestions: lastSuggestions ?? undefined,
      });
      const proposals = data.proposals ?? [];
      set((s) => ({
        busy: false,
        session: data.session,
        lastSuggestions: null,
        items: [
          ...s.items,
          proposals.length
            ? { role: 'agent', text: data.reply, proposals, picks: proposals.map(() => true), status: 'pending' }
            : { role: 'agent', text: data.reply },
        ],
      }));
      if (get().voice) Speech.speak(data.reply);
    } catch (e) {
      reportError(e, 'agent call');
      set({ busy: false, error: friendly(e) });
    }
  },

  toggle: (item, idx) =>
    set((s) => ({
      items: s.items.map((it, i) => (i === item && it.picks ? { ...it, picks: it.picks.map((v, k) => (k === idx ? !v : v)) } : it)),
    })),

  apply: (item) => {
    const it = get().items[item];
    if (!it?.proposals || it.status !== 'pending') return;
    const chosen = it.proposals.filter((_, k) => it.picks?.[k]);
    const skipped = it.proposals.filter((_, k) => !it.picks?.[k]);
    const report = applyProposals(chosen, skipped);
    set((s) => ({
      lastSuggestions: report,
      items: s.items.map((x, i) => (i === item ? { ...x, status: 'applied' } : x)),
    }));
  },

  dismiss: (item) => {
    const it = get().items[item];
    if (!it?.proposals || it.status !== 'pending') return;
    set((s) => ({
      lastSuggestions: it.proposals!.map((p) => `skipped by user: ${p.name}`).join('\n'),
      items: s.items.map((x, i) => (i === item ? { ...x, status: 'dismissed' } : x)),
    }));
  },
}));
