# Self-hosted LLM (Qwen3-8B on vLLM, on Modal)

TALK's fast tier can run on our own model instead of Gemini: **Qwen3-8B**, served by **vLLM** on a **Modal** GPU. vLLM exposes an OpenAI-compatible API with streaming and tool calling. Modal gives it an HTTPS URL, and the Cloudflare Worker calls it. Hard messages still go to Gemini, and Gemini also covers for the server when it's starting up or down (see [README-AGENT.md](../README-AGENT.md#self-hosted-fast-tier)).

## Why these choices

| Choice | Why |
|---|---|
| Modal, scale to zero | Pay per second while a container is up, nothing while idle. No server to run or tunnel to keep open. |
| L4 GPU (24 GB, Ada) | Runs Qwen3-8B in both FP8 and INT4, so the quantization comparison runs on the same card. An A10G (Ampere) has no FP8, and a T4 has neither FP8 nor bf16. |
| `Qwen/Qwen3-8B-FP8` by default | FP8 weights are half the size of bf16 and use the L4's FP8 tensor cores, with accuracy close to bf16. `HABI_QUANT=int4` serves the 4-bit AWQ checkpoint instead. |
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
