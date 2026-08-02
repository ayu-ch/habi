# Data storage: local + optional cloud (Firebase)

## How it works now

- **Everything is saved locally on the device automatically** (via `AsyncStorage`, using Zustand's `persist`). Your tasks, bonds, groups, stats, wallet, ledger and events survive app restarts and **app updates** (installing a newer build over the old one).
- **Signing in is optional.** The app works fully without an account. Sign in only to **back up to the cloud** and **sync across devices** (and to recover data after an uninstall / on a new phone).

> ⚠️ Local storage survives updates and restarts, but **not an uninstall** (uninstalling clears the app's data). To be safe against that / to move to a new device, sign in so your data is also in Firestore.

You'll find **SIGN IN / SIGN OUT** in the **MENU** (bottom-right button). It shows your email when signed in.

## One-time Firebase setup (≈5 min)

1. Go to <https://console.firebase.google.com> → **Add project** (any name). Google Analytics optional.
2. **Authentication** → Get started → **Sign-in method** → enable **Email/Password** → Save.
3. **Firestore Database** → Create database → **Start in production mode** → pick a region → Enable.
4. **Project settings** (gear icon) → scroll to **Your apps** → click the **Web** icon `</>` → register an app (nickname anything). Copy the `firebaseConfig` values.
5. Paste them into the [`.env`](.env) file, replacing every `PASTE_…` value (keep the `EXPO_PUBLIC_` prefixes):
   ```
   EXPO_PUBLIC_FIREBASE_API_KEY=AIza…
   EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
   EXPO_PUBLIC_FIREBASE_PROJECT_ID=your-project
   EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
   EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=1234567890
   EXPO_PUBLIC_FIREBASE_APP_ID=1:1234567890:web:abcdef
   ```
   `src/firebaseConfig.ts` reads these automatically — you don't edit that file.
6. **Firestore → Rules** tab → replace with the rules below → **Publish**:
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       // Each user can read/write only their own document.
       match /users/{uid} {
         allow read, write: if request.auth != null && request.auth.uid == uid;
       }
     }
   }
   ```
7. Restart the dev server (`npx expo start -c`) so the new config is picked up.

That's it — create an account in the app, and your data is stored under `users/{your-uid}` in Firestore.

## Notes

- The config lives in **`.env`** (`EXPO_PUBLIC_FIREBASE_*`), which is **git-ignored**. `.env.example` is the committed template — new machines run `cp .env.example .env` and fill it in. After editing `.env`, restart with **`npx expo start -c`** (env values are inlined at bundle time).
- The Firebase web config is **not secret** — it ships in the app regardless; data is protected by the **security rules** above, not by hiding config.

### EAS builds need the vars too (because `.env` is git-ignored)

`eas build` pulls your code from git, so it won't see the ignored `.env`. Register the same variables with EAS **once** — easiest is to push your local file:

```bash
eas env:push --environment preview --path .env       # for the APK (preview profile)
eas env:push --environment production --path .env     # for store builds (production profile)
```

(`eas env:push` defaults to reading `.env.local`, so pass `--path .env`. These upload the vars to EAS. Set their visibility to **Plain text** when asked — they're `EXPO_PUBLIC_`, not secret.) The build profiles already point at these environments (`environment` in `eas.json`). You can also add/edit them in the Expo dashboard → your project → **Environment variables**. Re-run the push whenever the values change.
- Data model: the whole per-user state is one Firestore document (`users/{uid}`). Simple and well under Firestore's 1 MB/document limit for this app.
- Sync is **server-wins on sign-in if a cloud copy already exists**; if the cloud is empty (first sign-in), your current local data is pushed up. After that, local changes save to the cloud automatically (debounced).
