# iPhone: a standalone build in LiveContainer

Expo Go needs the laptop running Metro. To have the app on the iPhone by itself, without a paid Apple Developer account, build an unsigned IPA on GitHub Actions and run it inside [LiveContainer](https://github.com/LiveContainer/LiveContainer).

## Why this works

- LiveContainer is sideloaded once with SideStore (a free Apple ID is enough). It runs other apps inside itself and signs them with its own certificate, so the IPA can be unsigned. It also doesn't use up one of the free account's three app slots. On iOS 26.4 or later, use LiveContainer 3.6.65 or newer.
- The app needs nothing LiveContainer can't give: sign-in is Firebase email and password (plain JS), data is in AsyncStorage, and there are no push notifications, widgets or app extensions.
- SideStore keeps LiveContainer itself refreshed (every 7 days on a free Apple ID).

## One-time setup

1. **Repo secrets.** The app's settings are baked into the build. In GitHub: **Settings → Secrets and variables → Actions → New repository secret**, one for each line of your `.env`: the six `EXPO_PUBLIC_FIREBASE_*` values and `EXPO_PUBLIC_WORKER_URL`. With the GitHub CLI it's one command: `gh secret set -f .env`. They aren't really secret (they ship inside the app, see `.env.example`), this just keeps them out of git.
2. **Get the workflow onto `main`.** GitHub only offers "Run workflow" for workflows that exist on the default branch. After that, a run can use any branch that also has the file.

## Build

**Actions → iOS IPA (unsigned) → Run workflow**, pick the branch, run. It takes about 20 to 30 minutes on a macOS runner. Download the `habi-ipa` artifact from the run (a zip with `habi.ipa` inside), unzip it, and move `habi.ipa` to the iPhone (AirDrop, or Files through iCloud Drive).

With the GitHub CLI:

```bash
gh workflow run ios-ipa.yml --ref main
gh run watch
gh run download -n habi-ipa
```

## Install and check

In LiveContainer, tap **+**, pick `habi.ipa`, then open the app from LiveContainer's list. Check these first:

- **Sign in** (MENU → SIGN IN), so the data is backed up to Firestore.
- **TALK** with a typed message: the Worker URL is in the build.
- **MIC** in TALK. Permissions inside LiveContainer come from LiveContainer, not from the app. If no microphone prompt appears, or the app closes when you tap MIC, that's the cause. Check LiveContainer's settings and issues for microphone access.

## Updating

- **JS-only changes** (most of them): publish an update instead of rebuilding.

  ```bash
  npx eas-cli update --channel preview --message "what changed"
  ```

  The build checks the `preview` channel when it opens and uses the new code the next time it opens. The runtime version is the app's `version` (1.0.0), so an update only reaches builds with the same version.
- **Native changes** (a new native package, an Expo SDK upgrade): bump `version` in `app.json`, run the workflow again and install the new IPA in LiveContainer. Sign in before reinstalling, so nothing depends on local data.

The workflow's `channel` input picks the channel the build listens to. Leave it empty for a build that never updates itself.

## Cost

The repo is private. GitHub's free plan includes 2,000 Actions minutes a month, and macOS minutes count ten times, so that is about 200 macOS minutes, or roughly 8 builds. Updates through EAS Update don't use any. Check **Settings → Billing** for your current usage.
