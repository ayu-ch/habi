# Talk agent

Tap **TALK** (bottom-left) and say what you're doing or how the day went. Type, or tap the mic on your phone keyboard to dictate. The agent answers in a sentence or two and proposes changes as cards. Tick the ones you want and hit **APPLY**. Nothing changes until you apply.

What you can say:

| You say | It proposes |
|---|---|
| "gym today at 5pm with Ren" | a task: today, afternoon, 17:00, Athleticism, with Ren |
| "chem exam Friday 9am, essay due the 20th" | an exam and a deadline on the calendar |
| "spent 800 on lunch" | a wallet entry |
| **DAILY RECALL** → "went to a cafe with Ren, she's moving to Osaka in December; skipped the gym" | ✓ completes the matching task · a **beat** on Ren's timeline (+bond points) · a **note** on Ren: "Moving to Osaka in December" · a **journal** entry for today |
| **PLAN TODAY** / **PLAN MY WEEK** | a few tasks in your open slots, weighted toward upcoming exams, weak stats and bonds you haven't seen lately |
| **DEBRIEF** | a spoken-length recap: what got done, money in/out, quiet bonds, what's next |

**VOICE ON** reads replies aloud using your phone's built-in voice (no API key). It's off by default.

Where recall ends up:
- **Journal:** Calendar, under the selected day.
- **Beats:** a bond's timeline (tap the bond).
- **Notes:** "Things to remember" on the bond. Long-press a note to remove it. The planner reads these, so "plan something with Ren" can suggest the cafe.

## How it works

```
app (TALK)  ──  session id + message + snapshot of your data  ──▶  Cloud Function `agent`
            ◀──  reply + proposals + session id              ──  Gemini (function calling)
```

- `functions/src/index.ts` is a Firebase callable function. It requires sign-in and runs a Gemini (`gemini-3.8-flash`) function-calling loop using the Interactions API. The conversation is stored on Google's side, so the app only keeps a session ID.
- `functions/src/tools.ts` defines the tools. Every tool is a **proposal**. The server checks it against your data (date in the current month, a real task ID, a known person). Missing fields are filled in and fixed-choice fields (slot, stat, kind, category) are validated. If something's wrong, Gemini gets the error and can fix it or ask you.
- `src/agent/` is the app side:
  - `snapshot.ts` builds the data sent each turn.
  - `apply.ts` turns applied cards into store writes.
  - `useAgent.ts` holds chat state.
  - `src/overlays/TalkOverlay.tsx` is the UI.
- Your Gemini API key lives only in Firebase Secret Manager. It never ships in the app.
- Privacy: each message sends a compact snapshot to your function and then to Google. The snapshot covers this month's tasks and events, your bonds with notes and last 3 beats, the last 15 wallet entries, and 14 days of journal.
- Free tier vs paid: stored chats last **1 day** on Gemini's free tier and 55 days on paid; an expired chat just asks you to tap **NEW**. Check Google's [Gemini API terms](https://ai.google.dev/gemini-api/terms) for how free-tier data may be used; this snapshot includes notes about people in your life.

## One-time setup

Cloud Functions need the Firebase **Blaze** (pay-as-you-go) plan. It has a free tier, and a personal app like this costs cents at most on the Firebase side. Gemini usage is billed (or free-tier limited) on your Google AI Studio key; Jev on your TypeSafe account.

1. Firebase console → your project → **Upgrade** to Blaze.
2. Install the CLI and log in:
   ```bash
   npm i -g firebase-tools
   firebase login
   firebase use --add            # pick the project from your .env (EXPO_PUBLIC_FIREBASE_PROJECT_ID)
   ```
3. Store your API keys as secrets (each command prompts for the value):
   ```bash
   firebase functions:secrets:set GEMINI_API_KEY      # from https://aistudio.google.com/apikey
   ```
4. Deploy:
   ```bash
   cd functions && npm install && cd ..
   firebase deploy --only functions
   ```
5. In the app, sign in (MENU → SIGN IN) and tap **TALK**.

To iterate on the prompt or tools, edit `functions/src/prompt.ts` / `tools.ts` and redeploy. If you change a tool's shape, update `src/agent/types.ts` and `apply.ts` to match.

## Jev task auto-fill

When you type a **new task's** title, [Jev](https://docs.typesafe.ai) (TypeSafe's System One model) picks the **stat** it feeds (a Choice) and the **effort** (a Score). The badge under the title shows Jev's latency and confidence, e.g. `⚡ JEV · 142 MS · 91% SURE`.

- Answers below the confidence bar aren't applied. You'll see "NOT SURE — PICK THE STAT". Thresholds: `MIN_CONFIDENCE` in `src/jev/useJevAutofill.ts`.
- Anything you set by hand is never overwritten.
- People named in the title (e.g. "coffee with Ren") are attached by plain name matching, not by Jev.
- Code: `worker/src/jev.ts` (served at `/classify` by a Cloudflare Worker) and `src/jev/`.
- The Worker only answers users signed in to the app's Firebase project. To lock it to just you, put your sign-in email in `ALLOWED_EMAILS` in `worker/wrangler.jsonc` and redeploy.
- Jev bills input tokens only (about $0.042 per million), so a call on every typing pause costs almost nothing.

### Setup (free, no card)

Jev runs on a Cloudflare Worker (free plan) so the key never ships in the app.

1. Make a free account at <https://dash.cloudflare.com/sign-up>.
2. From the repo:
   ```bash
   cd worker
   npm install
   npx wrangler login                       # opens a browser
   npx wrangler deploy                      # prints https://habi.<you>.workers.dev
   npx wrangler secret put TYPESAFE_API_KEY # paste your Jev key at the prompt
   ```
3. In the app's `.env`, set `EXPO_PUBLIC_WORKER_URL=` to the URL `deploy` printed, then restart with `npx expo start -c`.
4. Sign in to the app (MENU → SIGN IN). Jev only runs for signed-in users.

`worker/` pins Wrangler 4.86 because newer versions need Node 22.

## Limits

- Dates must be in the **current month**, because tasks and events store only a day-of-month. The agent will say so if you ask for something later.
- "Talking" uses your keyboard's dictation (works in Expo Go). A hold-to-talk mic button needs a development build with `expo-speech-recognition`. That's a possible next step.
- A chat lasts until you tap **NEW** or restart the app (and at most a day on Gemini's free tier).
