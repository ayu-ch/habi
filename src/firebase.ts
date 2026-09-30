// ─────────────────────────────────────────────────────────────
// Firebase initialization: Auth (with AsyncStorage session persistence
// so logins survive app restarts), Firestore, and Cloud Functions (the
// talk agent).
// Uses the pure-JS Firebase SDK, which runs in Expo Go.
// ─────────────────────────────────────────────────────────────
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp } from 'firebase/app';
import * as fbAuth from 'firebase/auth';
import type { Auth } from 'firebase/auth';
import { getFirestore, initializeFirestore, type Firestore } from 'firebase/firestore';
import { getFunctions } from 'firebase/functions';
import { firebaseConfig } from './firebaseConfig';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// getReactNativePersistence ships only in firebase/auth's React Native build,
// so it isn't in the default type surface — reach it through the namespace.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getReactNativePersistence = (fbAuth as any).getReactNativePersistence as (storage: unknown) => unknown;

let auth: Auth;
try {
  auth = fbAuth.initializeAuth(app, {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    persistence: getReactNativePersistence(AsyncStorage) as any,
  });
} catch {
  // Fast refresh can re-run this after auth is already initialized.
  auth = fbAuth.getAuth(app);
}

export { auth };

// ignoreUndefinedProperties so a stray undefined field never rejects a write.
let db: Firestore;
try {
  db = initializeFirestore(app, { ignoreUndefinedProperties: true });
} catch {
  db = getFirestore(app);
}
export { db };

export const functions = getFunctions(app);
