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
