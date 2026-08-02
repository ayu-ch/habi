// ─────────────────────────────────────────────────────────────
// Firebase config, read from environment variables (.env).
// Set the EXPO_PUBLIC_FIREBASE_* values there, then restart with
// `npx expo start -c`.
//
// These values are NOT secret — they ship in the app. Data is protected
// by Firestore SECURITY RULES (see README-FIREBASE), not by hiding config.
// ─────────────────────────────────────────────────────────────
const apiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY;

export const firebaseConfig = {
  apiKey,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

/** True once real values are present in .env (not blank / not the placeholders). */
export const firebaseReady = !!apiKey && !apiKey.startsWith('PASTE_');
