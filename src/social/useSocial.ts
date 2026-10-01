// ─────────────────────────────────────────────────────────────
// Social state (not persisted): your profile and your incoming / sent
// hangout invites, kept live from Firestore while you're signed in.
// Accepting an invite adds the task to your own day, attached to your
// bond for the sender (created if you don't have one yet).
// ─────────────────────────────────────────────────────────────
import type { Unsubscribe } from 'firebase/firestore';
import { create } from 'zustand';
import { reportError } from '../lib/report';
import { useStore } from '../store/useStore';
import * as api from './api';
import type { Invite, InviteTask, Profile } from './api';

interface SocialState {
  uid: string | null;
  email: string | null;
  profile: Profile | null;
  incoming: Invite[];
  sent: Invite[];
  error: string | null;

  start: (uid: string, email: string) => Promise<void>;
  stop: () => void;
  saveProfile: (p: Profile) => Promise<void>;
  invite: (toUid: string, task: InviteTask) => Promise<void>;
  accept: (inv: Invite) => Promise<void>;
  decline: (inv: Invite) => Promise<void>;
  cancel: (inv: Invite) => Promise<void>;
}

let unsubs: Unsubscribe[] = [];

/** Default display name from an email: "chandekarayush@…" → "chandekarayush". */
const nameFromEmail = (email: string) => email.split('@')[0].slice(0, api.NAME_MAX) || 'Me';

/** Newest first, most recently changed at the top. */
const byNewest = (list: Invite[]) => [...list].reverse();

export const useSocial = create<SocialState>()((set, get) => ({
  uid: null,
  email: null,
  profile: null,
  incoming: [],
  sent: [],
  error: null,

  start: async (uid, email) => {
    get().stop();
    set({ uid, email, error: null });
    try {
      let profile = await api.loadProfile(uid);
      if (!profile) {
        // First time: findable by default, so friends can link you; switch off on the INVITES screen.
        profile = { name: nameFromEmail(email), discoverable: true };
        await api.saveProfile(uid, email, profile);
      }
      if (get().uid === uid) set({ profile });
    } catch (e) {
      reportError(e, 'social profile');
      set({ error: 'Couldn’t load your profile. Check your connection.' });
    }

    const onError = (e: Error) => {
      reportError(e, 'social invites');
      set({ error: 'Invites are offline right now.' });
    };
    unsubs = [
      api.watchInvites(uid, 'toUid', (list) => set({ incoming: byNewest(list) }), onError),
      api.watchInvites(
        uid,
        'fromUid',
        (list) => {
          // Toast when someone accepts while the app is open.
          const before = new Map(get().sent.map((i) => [i.id, i.status]));
          for (const i of list) {
            if (before.get(i.id) === 'pending' && i.status === 'accepted') {
              useStore.getState().flash('✓', `${i.task.title.toUpperCase()} · ACCEPTED`);
            }
          }
          set({ sent: byNewest(list) });
        },
        onError,
      ),
    ];
  },

  stop: () => {
    unsubs.forEach((u) => u());
    unsubs = [];
    set({ uid: null, email: null, profile: null, incoming: [], sent: [], error: null });
  },

  saveProfile: async (p) => {
    const { uid, email } = get();
    if (!uid || !email) return;
    await api.saveProfile(uid, email, p);
    set({ profile: { ...p, name: p.name.trim().slice(0, api.NAME_MAX) } });
  },

  invite: async (toUid, task) => {
    const { uid, profile } = get();
    if (!uid || !profile) throw new Error('Not signed in');
    await api.sendInvite(uid, profile.name, toUid, task);
  },

  accept: async (inv) => {
    // Mark it accepted first: if that fails nothing changes locally, so a retry can't duplicate the task.
    await api.setInviteStatus(inv.id, 'accepted');
    const s = useStore.getState();
    let bondId = s.links.find((l) => l.uid === inv.fromUid)?.id;
    if (bondId == null) {
      bondId = s.addBond(inv.fromName, 'Friend');
      s.setBondAccount(bondId, { uid: inv.fromUid, name: inv.fromName });
    }
    const t = inv.task;
    s.addTask({
      date: t.date,
      slot: t.slot,
      time: t.time || undefined,
      title: t.title,
      sub: t.note,
      stat: s.statOf(t.stat) ? t.stat : 'kno',
      amt: t.amt,
      linkIds: [bondId],
      yen: 0,
    });
    s.flash('+', `${t.title.toUpperCase()} · WITH ${inv.fromName.toUpperCase()}`);
  },

  decline: (inv) => api.setInviteStatus(inv.id, 'declined'),
  cancel: (inv) => api.setInviteStatus(inv.id, 'cancelled'),
}));
