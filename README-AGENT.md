# Talk agent

Tap **TALK** (bottom-left) and say what you're doing or how the day went. Tap **MIC**, talk, and tap it again: it goes straight to the agent, which replies right away. You can also type. The agent answers in a sentence or two and proposes changes as cards. Tick the ones you want and hit **APPLY**. Nothing changes until you apply.

What you can say:

| You say | It proposes |
|---|---|
| "gym today at 5pm with Ren" | a task: today, afternoon, 17:00, Athleticism, with Ren |
| "chem exam Friday 9am, essay due the 20th" | an exam and a deadline on the calendar |
| "spent 800 on lunch" | a wallet entry |
| **DAILY RECALL** → "went to a cafe with Ren, she's moving to Osaka in December; skipped the gym" | ✓ completes the matching task · a **beat** on Ren's timeline (+bond points) · a **note** on Ren: "Moving to Osaka in December" · a **journal** entry for today |
| **PLAN TODAY** / **PLAN MY WEEK** | a few tasks in your open slots, weighted toward upcoming exams, weak stats and bonds you haven't seen lately |
| "move gym to 6pm" (already applied) | an **EDIT** card with just the changes: time 18:00, evening |
| "no, make it 6pm" (card not applied yet) | the old card is **replaced** by a corrected one, so you never get both |
| **DEBRIEF** | a spoken-length recap: what got done, money in/out, quiet bonds, what's next |

**VOICE ON** reads replies aloud using your phone's built-in voice (no API key). It's off by default.

Where recall ends up:
- **Journal:** Calendar, under the selected day.
- **Beats:** a bond's timeline (tap the bond).
- **Notes:** "Things to remember" on the bond. Long-press a note to remove it. The planner reads these, so "plan something with Ren" can suggest the cafe.

## How it works

Both features run on one **Cloudflare Worker** (`worker/`, free plan, no card). The Worker holds the API keys as secrets and only answers users signed in to the app's Firebase project.

```
app ──(Firebase sign-in token)──▶ Worker  POST /agent       ──▶ Gemini   (TALK)
                                          POST /classify    ──▶ Jev      (task auto-fill)
```

### TALK

- `worker/src/agent.ts` runs a Gemini (`gemini-3.8-flash`) function-calling loop using the Interactions API. The conversation is stored on Google's side, so the app only keeps a session ID.
- `worker/src/tools.ts` defines the tools. Every tool is a **proposal**. The Worker checks it against your data (date in the current month, a real task ID, a known person), fills in missing fields and validates fixed choices (slot, stat, kind, category). If something's wrong, Gemini gets the error and can fix it or ask you.
- `src/agent/` is the app side:
  - `snapshot.ts` builds the data sent each turn.
  - `apply.ts` turns applied cards into store writes.
  - `useAgent.ts` holds chat state.
  - `src/overlays/TalkOverlay.tsx` is the UI.
- Privacy: each message sends a compact snapshot to the Worker and then to Google. The snapshot covers this month's tasks and events, your bonds with notes and last 3 beats, the last 15 wallet entries, and 14 days of journal.
- Free tier vs paid: stored chats last **1 day** on Gemini's free tier and 55 days on paid; an expired chat just asks you to tap **NEW**. Check Google's [Gemini API terms](https://ai.google.dev/gemini-api/terms) for how free-tier data may be used; this snapshot includes notes about people in your life.

To change the prompt or tools, edit `worker/src/prompt.ts` / `tools.ts` and run `npx wrangler deploy` in `worker/`. If you change a tool's shape, update `src/agent/types.ts` and `apply.ts` to match.

### MIC (voice)

- `src/agent/useVoiceInput.ts` records a short clip (16 kHz mono AAC, up to 90 s) with `expo-audio`, which works in Expo Go.
- The Worker transcribes it alongside the reply with the fast model (~1 s, `worker/src/transcribe.ts`), so Jev can route it and the chat bubble can show what you said.
- The clip is deleted from the phone after upload. It does go to Google, and the free tier's data terms apply.

### Jev routing (speed without the mistakes)

Every TALK message goes to Jev first (`worker/src/router.ts`, ~0.2 s):

| Jev says | Model | Typical reply |
|---|---|---|
| **fast**: one or two concrete changes, a quick correction | `FAST_MODEL` (gemini-3.5-flash-lite) | ~3–4 s |
| **smart**: planning, daily recall, debrief, many changes, vague requests | `SMART_MODEL` (gemini-3.8-flash) | ~6 s |

- Routing costs no extra time on fast messages: the fast model starts immediately while Jev (and, for voice, the transcript) run alongside. A "fast" verdict keeps that answer; "smart" swaps in the smart model. If Jev hasn't decided 0.7 s after the fast answer is ready, the fast answer is used.
- If Jev is under 40% confident, or errors, the message goes to the smart model.
- **Free-tier quota:** gemini-3.8-flash allows only ~20 requests a day on the free tier (limits are per project and reset at midnight Pacific; see your AI Studio rate-limit page). When it runs out, the fast model answers instead (the reply shows `DAILY LIMIT, FAST USED`) and the Worker skips the smart model for 10 minutes. No SDK retries, so a limit never stalls a reply.
- For voice, both models hear the audio; the smart one also gets the transcript as a hint.
- Each reply shows the decision, e.g. `▸ JEV → FAST · 190 MS`.
- Proposals usually cost one model call: their acknowledgements are sent with your next message (`pending`), and the agent only loops to fix invalid calls.
- Change the models in `worker/wrangler.jsonc` and redeploy.

### Self-hosted fast tier

With `"AGENT_BACKEND": "vllm"` in `worker/wrangler.jsonc`, the fast tier runs on our own model: **Qwen3-8B on vLLM**, on a Modal GPU (setup in [serve/README.md](serve/README.md)). Gemini still handles the smart tier, transcripts and the fallback.

```
app ──▶ Worker ──(Jev: fast)──▶ Modal: vLLM, Qwen3-8B ──(cold or down)──▶ Gemini fast model
              └─(Jev: smart)──▶ Gemini smart model ──(quota used up)──▶ Qwen3-8B, thinking on
```

| Jev says | Who answers |
|---|---|
| **fast** | Qwen3-8B, thinking off |
| **smart** | the Gemini smart model. If its quota is used up or it fails, Qwen3-8B with thinking on |
| no Jev key | Qwen3-8B |

- **The Worker owns the chat.** vLLM keeps no history, so each user's chats are stored in a Durable Object (`worker/src/chat.ts`, one per user, kept for a day, newest 10) and sent with every request. Only the newest message carries the app snapshot. Earlier turns are kept as words and tool calls. Because the history is ours, any model can answer any turn.
- **Streaming.** `worker/src/llm.ts` streams from vLLM's OpenAI-compatible API, puts the tool-call pieces back together and records the time to the first token.
- **Fallback.** If no token arrives within `LLM_FIRST_TOKEN_MS` (8 s), usually because Modal is starting a container, or if vLLM errors, the Gemini fast model answers, with the history as text. The reply's tag says so, e.g. `▸ SELF-HOSTED COLD → GEMINI-3.5-FLASH-LITE`.
- **Warm-up.** Opening TALK calls `/warm`, which pings the model's `/health`, so a container is starting before the first message.
- **Voice** is transcribed first, since Qwen3 reads text. If the transcript comes back empty, Gemini hears the audio itself.
- Tool calls go through the same checks as on Gemini (`tools.ts`). Arguments that aren't valid JSON count as an invalid call and go back to the model to fix.
- **Metrics.** Every request logs one event: who answered, time to first token, tokens and cached tokens, fallbacks, invalid calls and errors. Dashboards and alerts: [monitoring/README.md](monitoring/README.md).
- **Eval, load test and cost.** `npm run eval` in `worker/` scores the model on 26 TALK messages (English, Hindi and Hinglish) through the same checks. `serve/loadtest.py` and `serve/cost.py` give throughput, latency and the cost per million tokens. See [serve/README.md](serve/README.md#is-it-good-enough-the-tool-call-eval).
- Privacy: on the fast tier, messages and the snapshot go to your own Modal container instead of Google. vLLM doesn't log prompts by default.

Turn it on (from `worker/`):

```bash
npx wrangler secret put LLM_API_KEY    # the VLLM_API_KEY in the habi-llm Modal secret
# wrangler.jsonc: "AGENT_BACKEND": "vllm", "LLM_URL": "https://<workspace>--habi-llm-fp8-serve.modal.run"
npx wrangler deploy
```

To switch back, set `"AGENT_BACKEND": "gemini"` and redeploy. Open chats start over once after a switch.

### Jev task auto-fill

When you type a **new task's** title, [Jev](https://docs.typesafe.ai) (TypeSafe's System One model) picks the **stat** it feeds (a Choice) and the **effort** (a Score). The badge under the title shows Jev's latency and confidence, e.g. `▸ JEV · 142 MS · 91% SURE`.

- Answers below the confidence bar aren't applied. You'll see "NOT SURE — PICK THE STAT". Thresholds: `MIN_CONFIDENCE` in `src/jev/useJevAutofill.ts`.
- Anything you set by hand is never overwritten.
- People named in the title (e.g. "coffee with Ren") are attached by plain name matching, not by Jev.
- Code: `worker/src/jev.ts` and `src/jev/`.
- Jev bills input tokens only (about $0.042 per million), so a call on every typing pause costs almost nothing.

## Limits and resource use

Everyone's usage runs on the app's own keys, so the Worker enforces **per-user limits** before any paid call (`worker/src/quota.ts`, one Durable Object per user, free plan):

| What | Per minute | Per day (UTC) |
|---|---|---|
| TALK messages | 6 | 60 |
| Smart-model replies | 3 | 5 (over that → the fast model answers) |
| Jev auto-fill | 30 | 300 |

Over a limit, the app shows the Worker's message (e.g. "You've used today's 60 TALK messages. They reset at midnight UTC."). Tune the numbers in `LIMITS` and redeploy.

Other savings:
- Typed messages are routed by Jev before any model call, so no call is wasted; only voice starts the fast model early (its transcript is slow).
- Gemini calls have no automatic retries and a 60 s timeout.
- The model conversation restarts quietly every 15 messages (long histories are re-read, and billed, every turn); the chat on screen stays.
- The data snapshot sent each turn is capped: 2 weeks back / 2 months ahead, 2 timeline entries and 8 notes per person, 10 wallet entries.
- Jev auto-fill answers are cached for the session, and requests are debounced while typing.

## Setup (free, no card)

1. Make a free Cloudflare account at <https://dash.cloudflare.com/sign-up>.
2. Get the keys:
   - **Gemini:** <https://aistudio.google.com/apikey> → Create API key. Keep it on the free tier by putting it in a project with no billing.
   - **Jev:** your TypeSafe console.
3. From the repo (paste each key only when the prompt asks for the value):
   ```bash
   cd worker
   npm install
   npx wrangler login                        # opens a browser
   npx wrangler deploy                       # prints https://habi.<you>.workers.dev
   npx wrangler secret put GEMINI_API_KEY
   npx wrangler secret put TYPESAFE_API_KEY
   ```
4. In the app's `.env`, set `EXPO_PUBLIC_WORKER_URL=` to the URL `deploy` printed, then restart with `npx expo start -c`.
5. Sign in to the app (MENU → SIGN IN).

To lock the Worker to just you, run `npx wrangler secret put ALLOWED_EMAILS` and enter your sign-in email (comma-separate several). For `wrangler dev`, add `ALLOWED_EMAILS=you@example.com` to `worker/.dev.vars`.

`worker/` pins Wrangler 4.86 because newer versions need Node 22.

## Limits

- MIC sends when you stop, not while you speak. Streaming live audio would need a different setup.
- A chat lasts until you tap **NEW** or restart the app (and at most a day on Gemini's free tier).
