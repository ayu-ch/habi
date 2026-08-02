// ─────────────────────────────────────────────────────────────
// Offline-first Firestore sync.
//
//  • Local data is always saved (Zustand persist → AsyncStorage), so nothing
//    is ever lost, online or off.
//  • When signed in we keep users/{uid} in sync:
//      – a real-time onSnapshot listener pulls remote changes (other devices),
//        but never clobbers un-pushed local edits (dirty tracking);
//      – local changes are pushed (debounced); failures are retried on
//        reconnect (NetInfo);
//      – syncStatus (offline / syncing / synced / error) is surfaced in the UI.
// ─────────────────────────────────────────────────────────────
import NetInfo from '@react-native-community/netinfo';
import { doc, getDoc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { reportError } from '../lib/report';
import { PERSIST_KEYS, PersistedData, useStore } from './useStore';

const extract = (): PersistedData => {
  const s = useStore.getState();
  const out = {} as PersistedData;
  for (const k of PERSIST_KEYS) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (out as any)[k] = (s as any)[k];
  }
  return out;
};

const hash = (d: PersistedData) => JSON.stringify(d);

let unsubStore: (() => void) | null = null;
let unsubSnap: (() => void) | null = null;
let unsubNet: (() => void) | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

let currentUid: string | null = null;
let online = true;
let dirty = false; // local changes not yet confirmed saved
let lastSavedHash = ''; // hash of the last state we successfully saved/loaded

const setStatus = useStore.getState().setSyncStatus;

function flush() {
  if (!currentUid || !dirty) return;
  if (!online) {
    setStatus('offline');
    return;
  }
  const uid = currentUid;
  const snapshot = extract();
  const h = hash(snapshot);
  setStatus('syncing');
  setDoc(doc(db, 'users', uid), snapshot, { merge: true })
    .then(() => {
      lastSavedHash = h;
      // Only clear dirty if nothing changed again while the write was in flight.
      if (hash(extract()) === h) {
        dirty = false;
        setStatus('synced');
      } else {
        scheduleSave();
      }
    })
    .catch((e) => {
      reportError(e, 'firestore save'); // logs the real code, e.g. permission-denied
      setStatus(online ? 'error' : 'offline');
    });
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 800);
}

export async function startSync(uid: string) {
  currentUid = uid;
  dirty = false;
  setStatus('syncing');

  const ref = doc(db, 'users', uid);

  // Initial load: server wins if a cloud copy exists, else push local up.
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      useStore.getState().hydrate(snap.data() as Partial<PersistedData>);
    } else {
      await setDoc(ref, extract());
    }
    lastSavedHash = hash(extract());
    setStatus('synced');
  } catch (e) {
    reportError(e, 'firestore load');
    setStatus('offline'); // offline at launch — local data is still shown
  }

  // Real-time updates from other devices.
  unsubSnap = onSnapshot(
    ref,
    { includeMetadataChanges: false },
    (snap) => {
      if (!snap.exists() || snap.metadata.hasPendingWrites) return; // ignore our own echoes
      const remote = snap.data() as PersistedData;
      const remoteHash = hash(remote);
      if (remoteHash === lastSavedHash) return; // nothing new
      if (dirty) return; // we have un-pushed local edits — don't overwrite them
      useStore.getState().hydrate(remote);
      lastSavedHash = remoteHash;
      setStatus('synced');
    },
    () => setStatus('offline'),
  );

  // Push local changes. NOTE: do not write to the store here (e.g. setStatus) —
  // that would re-notify this same subscriber and recurse. flush() owns status.
  unsubStore = useStore.subscribe(() => {
    if (!currentUid) return;
    const h = hash(extract());
    if (h === lastSavedHash) return; // no data change (probably UI-only)
    dirty = true;
    scheduleSave();
  });

  // React to connectivity changes: flush queued writes when we come back.
  unsubNet = NetInfo.addEventListener((state) => {
    const nowOnline = !!state.isConnected;
    const wasOffline = !online;
    online = nowOnline;
    if (nowOnline && wasOffline && dirty) flush();
    else if (!nowOnline && dirty) setStatus('offline');
  });
}

export function stopSync() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  unsubStore?.();
  unsubSnap?.();
  unsubNet?.();
  unsubStore = unsubSnap = unsubNet = null;
  currentUid = null;
  dirty = false;
  lastSavedHash = '';
  setStatus('idle');
}
