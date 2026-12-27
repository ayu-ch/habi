// ─────────────────────────────────────────────────────────────
// Talk-agent session state (not persisted — a chat is short-lived).
// Sends typed or voice messages to the Worker's /agent (see worker/) with a
// snapshot of the user's data, and holds the proposals it returns until the user
// applies or dismisses them.
// ─────────────────────────────────────────────────────────────
import * as Speech from 'expo-speech';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { reportError } from '../lib/report';
import { callWorker, friendlyError } from '../lib/worker';
import { useStore } from '../store/useStore';
import { applyProposals, describe, withdrawProposals } from './apply';
import { buildState } from './snapshot';
import type { AgentResponse, ChatItem, PendingCall } from './types';

const call = (body: object) => callWorker<AgentResponse>('/agent', body, 180_000);

/**
 * Start a fresh model conversation after this many messages. Gemini re-reads
 * the whole stored conversation every turn, so long chats cost more per
 * message; the app's data is sent fresh each turn anyway. The chat on screen
 * is unaffected.
 */
const MAX_TURNS_PER_SESSION = 15;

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
  /** Tool calls the model is still owed results for (see worker/src/agent.ts). */
  pending: PendingCall[];
  /** Messages sent in the current model session. */
  turns: number;

  show: () => void;
  hide: () => void;
  toggleVoice: () => void;
  reset: () => void;
  send: (text: string) => Promise<void>;
  /** Send a voice recording (base64 m4a) straight to the agent. */
  sendVoice: (audio: { data: string; mimeType: string }, seconds: number) => Promise<void>;
  toggle: (item: number, idx: number) => void;
  apply: (item: number) => void;
  dismiss: (item: number) => void;
}


export const useAgent = create<AgentState>()((set, get) => {
  /** Send one message (typed or voice) and append the reply. */
  const talk = async (message: { text: string } | { audio: { data: string; mimeType: string } }, bubble: ChatItem) => {
    if (get().busy) return;
    Speech.stop();

    // Cards not yet applied or skipped, with refs the agent can withdraw.
    const unreviewed = get().items.flatMap((i) => (i.status === 'pending' ? i.proposals ?? [] : []));
    const lastSuggestions =
      [
        get().lastSuggestions,
        ...unreviewed.map((p) => {
          const d = describe(p);
          return `unreviewed ref=${p.id}: ${p.name} "${d.title}" (${d.meta})`;
        }),
      ]
        .filter(Boolean)
        .join('\n') || null;

    set((s) => ({ busy: true, error: null, items: [...s.items, bubble] }));

    try {
      const rotate = get().turns >= MAX_TURNS_PER_SESSION;
      const data = await call({
        ...message,
        session: rotate ? null : get().session,
        pending: rotate ? [] : get().pending,
        state: buildState(useStore.getState()),
        lastSuggestions: lastSuggestions ?? undefined,
      });
      const all = data.proposals ?? [];
      const withdrawn = new Set(all.flatMap((p) => (p.name === 'withdraw_proposal' ? [p.input.ref] : [])));
      const proposals = all.filter((p) => p.name !== 'withdraw_proposal');
      set((s) => ({
        busy: false,
        session: data.session,
        pending: data.pending ?? [],
        turns: rotate ? 1 : s.turns + 1,
        lastSuggestions: null,
        items: [
          // A voice bubble shows what was heard; withdrawn cards drop out.
          ...s.items.map((it) => withdrawProposals(it === bubble && data.heard ? { ...it, text: data.heard } : it, withdrawn)),
          proposals.length
            ? { role: 'agent', text: data.reply, route: data.route, proposals, picks: proposals.map(() => true), status: 'pending' }
            : { role: 'agent', text: data.reply, route: data.route },
        ],
      }));
      if (get().voice) Speech.speak(data.reply);
    } catch (e) {
      reportError(e, 'agent call');
      set({ busy: false, error: friendlyError(e) });
    }
  };

  return {
    open: false,
    busy: false,
    error: null,
    voice: false,
    items: [],
    session: null,
    lastSuggestions: null,
    pending: [],
    turns: 0,

    show: () => {
      set({ open: true });
      // Wake the self-hosted model, if the Worker uses one, so it's up by the first message.
      callWorker('/warm', {}, 10_000).catch(() => {});
    },
    hide: () => {
      Speech.stop();
      set({ open: false });
    },
    toggleVoice: () => {
      if (get().voice) Speech.stop();
      // iPhone browsers only allow speech after a tap has started some, so start it here.
      else if (Platform.OS === 'web') Speech.speak('Voice on');
      set((s) => ({ voice: !s.voice }));
    },
    reset: () => {
      Speech.stop();
      set({ items: [], session: null, lastSuggestions: null, pending: [], turns: 0, error: null });
    },

    send: async (text) => {
      const msg = text.trim();
      if (!msg) return;
      await talk({ text: msg }, { role: 'user', text: msg });
    },

    sendVoice: async (audio, seconds) => {
      await talk({ audio }, { role: 'user', text: '', voice: seconds });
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
  };
});
