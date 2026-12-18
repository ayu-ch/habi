# habi

A life tracker built with **React Native (Expo SDK 57)**. Plan your day across morning/afternoon/evening slots, grow six ability stats, deepen "social links" with the people in your life, keep a wallet ledger, and watch a full-screen rank-up "slam" when a bond levels. Ported faithfully from the original Claude Design canvas — every screen, sheet, and animation.

## Requirements

- Node 18+
- The **Expo Go** app on your phone (this project targets **SDK 57**, matching the Expo Go on the target iPhone)
- Or, for a standalone app on the iPhone without Expo Go: an unsigned IPA in LiveContainer, see [README-IOS.md](README-IOS.md)

## Run it

```bash
npm install        # if node_modules isn't present
npx expo start
```

Then scan the QR code with Expo Go (iOS: Camera app; Android: the Expo Go scanner). Press `i` / `a` in the terminal to open an iOS simulator / Android emulator if you have them.

> Expo Go runs exactly one SDK, so this project must match the Expo Go on your phone (currently **SDK 57**). When Expo Go updates to a new SDK, upgrade with `npx expo install expo@^<sdk>` then `npx expo install --fix`. Always add native packages with `npx expo install <pkg>` so versions match the SDK.

## What's inside

- **Home** — time-slot picker, today's plan (tap a card to complete it, `···` to edit), momentum tiles, evening forecast.
- **Social Stats** — six stats with animated ring gauges, tier labels, progress meters, weakest-link callout.
- **Social Links** — bond roster; tap one for a detail sheet with progress, unlock reward, history beats, things to remember, and *Spend time / Message / Edit*.
- **Calendar** — month grid (‹ › between months) with event dots + exam hatching and a selected-day detail with that day's journal.
- **Wallet** — balance headline, in/out/rent summary, editable ledger.
- **Command menu** — the floating **MENU** button opens the full-screen navigation takeover.
- **Hangout invites** — link a bond to a friend's account (by email), add a task with them and it's sent as an invite; when they accept it lands on their day too. INVITES screen in the menu; a PUBLIC/PRIVATE switch controls whether friends can find you. Your notes, journal and tasks are never shared — enforced by `firestore.rules` (tested in `firestore-tests/`).
- **Talk agent** — the **TALK** button: say what you'll do or how the day went; Gemini proposes tasks, events, money, bond memories and journal entries for you to apply. Setup in [README-AGENT.md](README-AGENT.md).
- **Self-hosted model** — TALK's fast tier can also run on Qwen3-8B (FP8) served by vLLM on a Modal L4, with Gemini as the fallback. Same accuracy as Gemini Flash-Lite on a 26-case English and Hindi tool-call eval, and with EAGLE-3 speculative decoding the median turn is about 2× faster (2.0 s vs 3.9 s). Setup and full results, including load tests: [serve/README.md](serve/README.md#results).
- **Jev auto-fill** — new tasks get their stat and effort picked by [Jev](https://docs.typesafe.ai) as you type, with its latency + confidence shown.

### Core mechanics (all ported 1:1)

- Stat leveling curve `statNeed(level)` and bond rank curve `need(rank, curve)`.
- "One action per time slot" lock with automatic slot advance on completion.
- Completing a task feeds a stat, optionally moves money (auto-ledger entry) and pushes an attached bond +14 — with **undo/refund**.
- Rank-up celebration, transient reward toasts.

## Architecture

```
App.tsx                 root: fonts, gesture root, safe area, overlay stack
src/
  theme.ts              colors, fonts, easing
  types.ts              domain types
  data/seed.ts          constants + initial seeded state
  logic/                progression math + ui helpers
  store/useStore.ts     zustand store — all game state & actions
  components/           primitives (Skew, HardShadow, AngledCard, Halftone,
                        ProgressRing, Bar, Chip, BottomSheet, Header, form)
  screens/              Home, Stats, Links, Calendar, Wallet
  sheets/               Task, Bond, Money, LinkDetail editing surfaces
  overlays/             RankSlam, Toast, CommandMenu, MenuTrigger, TalkOverlay
  agent/                talk agent client: data snapshot, apply, chat state
worker/                 Cloudflare Worker: talk agent (Gemini) + Jev auto-fill (free, no card)
```

## Motion & performance

All animation runs on the UI thread via **react-native-reanimated 4** (worklets) and **react-native-gesture-handler** — entrance transitions, band sweeps, the drag-to-dismiss sheets, ring/bar fills, the rank-up slam, and the marching header stripe. The angled clip-path silhouettes are drawn with **react-native-svg** polygons (RN has no CSS `clip-path`), and the hard offset "box-shadows" are real offset layers rather than blurred native shadows.
