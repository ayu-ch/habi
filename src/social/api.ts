// ─────────────────────────────────────────────────────────────
// Firestore calls for the social layer: profiles (finding friends) and
// hangout invites. Every write here matches firestore.rules exactly —
// the rules, not this file, are what keep people's data apart.
// ─────────────────────────────────────────────────────────────
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase';

export interface Profile {
  name: string;
  /** Whether others can find you by email. */
  discoverable: boolean;
}

/** The task part of an invite: what the recipient's copy will look like. */
export interface InviteTask {
  title: string;
  note: string;
  date: string; // "YYYY-MM-DD"
  slot: number; // 0 morning, 1 afternoon, 2 evening
  time: string; // "HH:MM" or ""
  stat: string;
  amt: number; // 1–5
}

export type InviteStatus = 'pending' | 'accepted' | 'declined' | 'cancelled';

export interface Invite {
  id: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  status: InviteStatus;
  task: InviteTask;
}

export const NAME_MAX = 40;

const profiles = () => collection(db, 'profiles');
const invites = () => collection(db, 'invites');

export async function loadProfile(uid: string): Promise<Profile | null> {
  const snap = await getDoc(doc(profiles(), uid));
  return snap.exists() ? (snap.data() as Profile) : null;
}

export async function saveProfile(uid: string, email: string, p: Profile): Promise<void> {
  await setDoc(doc(profiles(), uid), {
    name: p.name.trim().slice(0, NAME_MAX),
    emailLower: email.toLowerCase(),
    discoverable: p.discoverable,
    updatedAt: serverTimestamp(),
  });
}

/** A findable person by email, or null (not found, or they've hidden their profile). */
export async function findByEmail(email: string): Promise<{ uid: string; name: string } | null> {
  const q = query(profiles(), where('emailLower', '==', email.trim().toLowerCase()), where('discoverable', '==', true), limit(1));
  const snap = await getDocs(q);
  const d = snap.docs[0];
  return d ? { uid: d.id, name: (d.data() as Profile).name } : null;
}

export async function sendInvite(fromUid: string, fromName: string, toUid: string, task: InviteTask): Promise<void> {
  await setDoc(doc(invites()), {
    fromUid,
    fromName,
    toUid,
    status: 'pending',
    task,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function setInviteStatus(id: string, status: Exclude<InviteStatus, 'pending'>): Promise<void> {
  await updateDoc(doc(invites(), id), { status, updatedAt: serverTimestamp() });
}

/** Live list of invites where you're the recipient (`toUid`) or sender (`fromUid`). */
export function watchInvites(uid: string, side: 'toUid' | 'fromUid', onChange: (list: Invite[]) => void, onError: (e: Error) => void): Unsubscribe {
  return onSnapshot(
    query(invites(), where(side, '==', uid)),
    (snap) => onChange(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Invite, 'id'>) }))),
    onError,
  );
}
