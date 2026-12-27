// ─────────────────────────────────────────────────────────────
// Firebase initialization: Auth (with AsyncStorage session persistence
// so logins survive app restarts) + Firestore.
// Uses the pure-JS Firebase SDK, which runs in Expo Go.
// ─────────────────────────────────────────────────────────────
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { getApp, getApps, initializeApp } from 'firebase/app';
import * as fbAuth from 'firebase/auth';
import type { Auth } from 'firebase/auth';
import { getFirestore, initializeFirestore, type Firestore } from 'firebase/firestore';
import { firebaseConfig } from './firebaseConfig';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

// getReactNativePersistence ships only in firebase/auth's React Native build,
// so it isn't in the default type surface — reach it through the namespace.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const getReactNativePersistence = (fbAuth as any).getReactNativePersistence as (storage: unknown) => unknown;

let auth: Auth;
try {
  auth = fbAuth.initializeAuth(app, {
    // The web app keeps the login in the browser. getReactNativePersistence doesn't exist there.
    persistence:
      Platform.OS === 'web'
        ? [fbAuth.indexedDBLocalPersistence, fbAuth.browserLocalPersistence]
        : // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (getReactNativePersistence(AsyncStorage) as any),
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
