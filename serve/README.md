# Self-hosted LLM (Qwen3-8B on vLLM, on Modal)

TALK's fast tier can run on our own model instead of Gemini: **Qwen3-8B**, served by **vLLM** on a **Modal** GPU. vLLM exposes an OpenAI-compatible API with streaming and tool calling. Modal gives it an HTTPS URL, and the Cloudflare Worker calls it. Hard messages still go to Gemini, and Gemini also covers for the server when it's starting up or down (see [README-AGENT.md](../README-AGENT.md#self-hosted-fast-tier)).

## Results

Measured on Nov 30, 2026: one Modal L4 in us-east, vLLM 0.34.0, `Qwen/Qwen3-8B-FP8` with thinking off. The EAGLE-3 runs add Red Hat's draft model (`RedHatAI/Qwen3-8B-speculator.eagle3`), which proposes 3 tokens per step.

**Accuracy and turn latency**, from the [tool-call eval](#is-it-good-enough-the-tool-call-eval) (26 cases × 3 runs). The eval ran from a laptop in India, so turn times include the round trip to us-east, for Gemini too. All three rows use the same prompt (commit `14ae7c9`).

| | Passed | English | Hindi | Turn p50 | Turn p95 | First token p50 |
|---|---|---|---|---|---|---|
| Gemini Flash-Lite (API) | 66/78 (84.6%) | 45/54 | 21/24 | 3.9 s | 4.6 s | not streamed |
| Qwen3-8B FP8 | 66/78 (84.6%) | 45/54 | 21/24 | 3.6 s | 7.2 s | 1.2 s |
| Qwen3-8B FP8 + EAGLE-3 | 66/78 (84.6%) | 45/54 | 21/24 | **2.0 s** | 4.9 s | 0.9 s |

The self-hosted runs sent 2 turns at a time, Gemini 1. A later prompt change (journal entries only when asked) lifted Gemini to 71/78. The L4 runs were not repeated with it.

**EAGLE-3**, from vLLM's `/metrics` during the eval: 2.45 tokens per step (2,998 of 6,213 drafted tokens accepted, 48.3%, over 2,071 steps). Acceptance by draft position: 69%, 47%, 29%. Accuracy is unchanged, because the target model checks every drafted token.

**Load test** ([guidellm](#load-test) 0.8.1, client in a Modal CPU container next to the server). Each request is shaped like a TALK turn: 4,100 prompt tokens (2,700 shared prefix + 1,400 unique) and 65 output tokens, 60 s per rate.

| | FP8 | FP8 + EAGLE-3 |
|---|---|---|
| **One request at a time** | | |
| Requests/s | 0.30 | 0.42 |
| Output tokens/s | 19.5 | 27.1 |
| TTFT p50 / p99 | 941 / 1,977 ms | 798 / 1,880 ms |
| ITL p50 / p99 | 35.3 / 35.6 ms | 22.9 / 31.1 ms |
| **Constant 0.64 requests/s** | | |
| TTFT p50 / p99 | 1,049 / 2,649 ms | 976 / 2,570 ms |
| ITL p50 / p99 | 56.3 / 58.6 ms | 35.4 / 52.1 ms |
| **Ceiling (31 requests in flight)** | | |
| Requests/s | 0.68 | 0.77 |
| Output tokens/s | 44 | 50 |
| ITL p50 | 449 ms | 309 ms |
| **$ per 1M output tokens** ([cost.py](#cost-per-million-tokens), GPU kept busy) | | |
| One at a time / ceiling | $11.40 / $5.00 | $8.21 / $4.46 |

**Prefix cache:** 97.5% of prompt tokens hit the cache during the eval. In the load test it was 63.8%, close to its design (2,700 of 4,100 tokens shared = 66%).

**Cold start:** about 100 s of vLLM startup once the compile cache is warm (13 s loading weights, 59 s engine start, 14 s capturing CUDA graphs), plus however long Modal takes to find a free L4 (from 0 to over 9 minutes in these runs).

What the numbers say:
- **Decode is limited by memory bandwidth.** One request at a time, every new token reads all the weights: about 8.8 GB at the L4's ~300 GB/s is 29 ms, and the measured ITL is 35 ms. vLLM runs this block-scaled FP8 checkpoint with its Marlin weight-only kernel (FP8 weights, 16-bit math), so FP8 halves the bytes read, not the math.
- **EAGLE-3 turns one weight read into 2.45 tokens.** ITL falls from 35 to 23 ms and the median turn from 3.6 to 2.0 s, about 2× faster than Gemini Flash-Lite at the same accuracy.
- **EAGLE-3 helped all the way to the L4's ceiling.** With 4,100-token prompts, the L4 runs out of prefill compute at about 0.7 to 0.8 requests/s, before decode batches grow big enough for the draft's extra work to cost more than it saves.
- **Gemini's tail is tighter:** p95 4.6 s against 4.9 s with EAGLE-3.
- **Caveat:** in the FP8-only ceiling test, guidellm warned that its own request dispatch fell behind (p95 56 s late), so FP8's ceiling may be understated.

The raw reports aren't committed, because they contain the server's URL. The commands to reproduce them are in the sections below.

## Why these choices

| Choice | Why |
|---|---|
| Modal, scale to zero | Pay per second while a container is up, nothing while idle. No server to run or tunnel to keep open. |
| L4 GPU (24 GB, Ada) | Runs Qwen3-8B in both FP8 and INT4, so the quantization comparison runs on the same card. An A10G (Ampere) has no FP8, and a T4 has neither FP8 nor bf16. |
| `Qwen/Qwen3-8B-FP8` by default | FP8 weights are half the size of bf16, so each decode step reads half the bytes, with accuracy close to bf16. vLLM runs this block-scaled checkpoint with its Marlin weight-only kernel (FP8 weights, 16-bit math), not the L4's FP8 tensor cores. `HABI_QUANT=int4` serves the 4-bit AWQ checkpoint instead. |
| Weights in a Modal Volume | A cold start reads them from disk instead of downloading 9 GB. vLLM's compile cache is kept in a second Volume. |
| `max_containers=1` | One GPU at most, so a bug or a flood of requests can't run up the bill. Raise it for load tests. |

## Setup

You need a Modal account and the CLI (`pip install modal`, then `modal setup`).

```bash
# 1. The key vLLM will require. The Worker gets the same value.
KEY=$(openssl rand -hex 24)
modal secret create habi-llm VLLM_API_KEY=$KEY

# 2. Download the weights into the Volume (CPU only, a few minutes, once per variant).
modal run serve/llm.py::download

# 3. Deploy. Prints the URL, e.g. https://<workspace>--habi-llm-fp8-serve.modal.run
modal deploy serve/llm.py

# 4. Smoke test: waits through the cold start, then makes one tool call.
VLLM_API_KEY=$KEY modal run serve/llm.py
```

Then point the Worker at it (from `worker/`):

```bash
npx wrangler secret put LLM_API_KEY      # paste $KEY
# in wrangler.jsonc: "AGENT_BACKEND": "vllm", "LLM_URL": "<the URL from step 3>"
npx wrangler deploy
```

For the INT4 comparison, deploy the second variant next to the first:

```bash
HABI_QUANT=int4 modal run serve/llm.py::download
HABI_QUANT=int4 modal deploy serve/llm.py    # → ...--habi-llm-int4-serve.modal.run
```

Stop an app with `modal app stop habi-llm-int4`. Logs: `modal app logs habi-llm-fp8`. Metrics and dashboards: [monitoring/README.md](../monitoring/README.md).

## What the vLLM flags do

| Flag | Why |
|---|---|
| `--enable-auto-tool-choice --tool-call-parser hermes` | Qwen3 writes tool calls as Hermes-style `<tool_call>` JSON. vLLM parses them into OpenAI `tool_calls`, also while streaming. |
| `--reasoning-parser qwen3` | When thinking is on, the thoughts come back in `reasoning_content`, apart from the reply. The Worker turns thinking off for the fast tier (`chat_template_kwargs: {"enable_thinking": false}`). |
| `--enable-prefix-caching` | Every TALK request starts with the same system prompt and tool list. Their KV cache is computed once and reused, so only the new part of each prompt is prefilled. |
| `--enable-prompt-tokens-details` | Usage then reports `cached_tokens`, so the Worker can log how much of each prompt hit the cache. |
| `--max-model-len 32768` | Qwen3-8B's native context. habi's prompts are far shorter. |
| `--served-model-name qwen3-8b` | Clients say `"model": "qwen3-8b"` whichever checkpoint is behind it. |

The API key guards `/v1/*`. `/health` and `/metrics` stay open, and they expose no user data.

## Cold starts

Modal scales to zero, so the first request after an idle period waits for a container to start and vLLM to load. The smoke test prints how long that took.

The Worker doesn't make the user wait for it. If no token arrives within `LLM_FIRST_TOKEN_MS` (8 s by default), it answers from Gemini and logs the fallback. The app also calls `/warm` when TALK opens, so a container is usually starting before the first message. Check in Modal's dashboard that a container keeps booting after the Worker stops waiting.

What to try next to make cold starts shorter, and to measure each change:
- `HABI_EAGER=1` skips torch.compile and CUDA graph capture. It boots faster and decodes slower.
- Modal's memory snapshots (CPU, and GPU in their newer releases) can restore a started vLLM instead of booting it.
- A longer `SCALEDOWN_SECONDS`, or `min_containers=1` during the hours you use the app. Both cost more.

## Is it good enough? The tool-call eval

`worker/eval/` has 26 TALK messages (18 English, 8 Hindi and Hinglish) against a fixed app state, each with the calls it should produce: planning, money, edits, memories, ambiguous names, corrections and plain questions. The runner does a turn the way the Worker does: the same prompt, tools, client (`llm.ts`) and checks, with invalid calls sent back to the model to fix. Then it compares the valid calls with the expected ones.

```bash
cd worker
LLM_URL=https://<workspace>--habi-llm-fp8-serve.modal.run LLM_API_KEY=$KEY npm run eval -- --label fp8 --repeat 3
LLM_URL=https://<workspace>--habi-llm-int4-serve.modal.run LLM_API_KEY=$KEY npm run eval -- --label int4 --repeat 3
GEMINI_API_KEY=... npm run eval -- --target gemini --concurrency 1     # the baseline
```

It prints each case (PASS, FAIL, or SOME with `--repeat`), what went wrong, and the totals: pass rate by language, turn latency, invalid calls, and prompt and cached tokens per turn. The full results go to `worker/eval/results/`. The Worker samples at temperature 0.7, so run each case a few times (`--repeat 3`) before comparing variants.

To add a case, copy one in `cases.json`. `expect` lists the calls that must come back. Strings ignore case, lists compare as sets, and a key ending in `~` means "contains". `allow_extra` names calls that may also appear, and `forbid` lists calls that must not.

## Load test

`serve/loadtest.py` runs [guidellm](https://github.com/vllm-project/guidellm) in a CPU container on Modal, next to the server, so nothing heavy installs on your laptop. Each request is shaped like a TALK turn: a shared 2,700-token prefix (the system prompt and tools, which the prefix cache serves), a 1,000-token unique part (the app state and message) and 150 tokens out. Set `--prompt-tokens` from the eval's "tokens per turn" once you have real numbers.

```bash
# Optional: watch vLLM's engine metrics while it runs
monitoring/local/up.sh https://<workspace>--habi-llm-fp8-serve.modal.run

modal run serve/loadtest.py --url https://<workspace>--habi-llm-fp8-serve.modal.run --label fp8
modal run serve/loadtest.py --url https://<workspace>--habi-llm-int4-serve.modal.run --label int4
```

guidellm runs a sweep: one request at a time (best-case latency), then as many as fit (the throughput ceiling), then constant rates in between, `--seconds` each (60 by default, so about 10 minutes in all). The reports go to `serve/results/<label>.json` and `.html`. The server keeps `max_containers=1`, so the numbers are for one L4.

## Cost per million tokens

```bash
python3 serve/cost.py serve/results/fp8.json serve/results/int4.json
python3 serve/cost.py --tokens 1.8e6 --gpu-seconds 5400     # real use over a period
```

For each rate in a load test, it prints the throughput, first-token and inter-token latency, and the cost per million tokens **if the GPU stayed that busy**: price per second ÷ tokens per second. That is the floor. It also picks the busiest rate whose TTFT p95 stays under 1 s (`--ttft-slo-ms`).

Real use costs more per token, because a container that scales to zero is paid for while it is up, including the idle minutes before it scales down. For that number, give it the tokens from the Worker's metrics (Grafana: the sum of prompt and completion tokens) and the GPU seconds from Modal's usage page for the same period. The default price is Modal's L4 rate (about $0.80 an hour when this was written). Modal also bills CPU and memory, so check [modal.com/pricing](https://modal.com/pricing) and pass `--price-per-hour`.
