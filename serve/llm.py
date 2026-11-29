"""
habi's self-hosted LLM: Qwen3-8B on vLLM, served by Modal.

vLLM's OpenAI-compatible server runs inside a Modal web server function.
Modal gives it an HTTPS URL, and the Cloudflare Worker
calls it with an API key. Modal scales it to zero when idle, so it only
bills while it's up.

  modal secret create habi-llm VLLM_API_KEY=<random string>
  modal run serve/llm.py::download            # weights into a Volume, once (CPU only)
  modal deploy serve/llm.py                   # FP8 on an L4
  HABI_QUANT=int4 modal deploy serve/llm.py   # same model in 4-bit AWQ, as a second app
  HABI_SPEC=eagle3 modal deploy serve/llm.py  # plus Red Hat's EAGLE-3 draft (app habi-llm-fp8-eagle3)
  VLLM_API_KEY=<same string> modal run serve/llm.py   # smoke test: one tool call

See serve/README.md.
"""

import json
import os
import subprocess
import time
import urllib.error
import urllib.request

import modal

# Which checkpoint to serve. Each variant deploys as its own app
# (habi-llm-fp8, habi-llm-int4), so the eval can compare them side by side.
QUANT = os.environ.get("HABI_QUANT", "fp8")
MODELS = {
    "fp8": "Qwen/Qwen3-8B-FP8",  # block-wise FP8 weights, needs Ada or newer (L4 is Ada)
    "int4": "Qwen/Qwen3-8B-AWQ",  # 4-bit AWQ weights, Marlin kernels
    "bf16": "Qwen/Qwen3-8B",  # unquantized, for reference
}
MODEL = MODELS[QUANT]
# Speculative decoding. "eagle3" adds Red Hat's EAGLE-3 draft for Qwen3-8B:
# it proposes 3 tokens a step and the 8B model checks them in one pass.
SPEC = os.environ.get("HABI_SPEC", "")
if SPEC not in ("", "eagle3"):
    raise SystemExit(f"HABI_SPEC is empty or eagle3, not {SPEC!r}")
DRAFT = "RedHatAI/Qwen3-8B-speculator.eagle3"
SERVED_NAME = "qwen3-8b"  # what clients put in "model"
VLLM_VERSION = "0.34.0"

GPU = "L4"  # 24 GB, Ada: runs both FP8 and INT4. A10G has no FP8, T4 has no FP8 or bf16.
PORT = 8000
MINUTES = 60
# How long a container stays up after its last request. Longer means fewer
# cold starts and a bigger bill.
SCALEDOWN_SECONDS = 5 * MINUTES
# Skip torch.compile and CUDA graph capture: boots faster, decodes slower.
ENFORCE_EAGER = os.environ.get("HABI_EAGER", "0") == "1"

app = modal.App(f"habi-llm-{QUANT}" + (f"-{SPEC}" if SPEC else ""))

image = (
    modal.Image.debian_slim(python_version="3.12")
    .uv_pip_install(f"vllm=={VLLM_VERSION}", "huggingface-hub")
    # The container imports this file again, so it needs the same settings.
    .env({"HABI_QUANT": QUANT, "HABI_SPEC": SPEC, "HABI_EAGER": "1" if ENFORCE_EAGER else "0", "HF_XET_HIGH_PERFORMANCE": "1"})
)

# Weights and vLLM's compile cache live in Volumes, so a cold start reads
# them from disk instead of downloading or recompiling.
hf_cache = modal.Volume.from_name("habi-hf-cache", create_if_missing=True)
vllm_cache = modal.Volume.from_name("habi-vllm-cache", create_if_missing=True)
VOLUMES = {"/root/.cache/huggingface": hf_cache, "/root/.cache/vllm": vllm_cache}


@app.function(image=image, volumes=VOLUMES, timeout=30 * MINUTES)
def download():
    """Fetch the weights into the Volume. Runs on CPU, so it costs almost nothing."""
    from huggingface_hub import snapshot_download

    for repo in [MODEL] + ([DRAFT] if SPEC else []):
        path = snapshot_download(repo, ignore_patterns=["*.pt", "*.bin", "*.pth"])
        print(f"{repo} is in the Volume at {path}")
    hf_cache.commit()


def vllm_command() -> list[str]:
    cmd = [
        "vllm", "serve", MODEL,
        "--served-model-name", SERVED_NAME,
        "--host", "0.0.0.0",
        "--port", str(PORT),
        # Qwen3-8B's native context. habi's longest prompts (system, tools,
        # app state, history) stay well under this.
        "--max-model-len", "32768",
        "--gpu-memory-utilization", "0.90",
        # Tool calling: Qwen3 writes Hermes-style <tool_call> blocks.
        "--enable-auto-tool-choice",
        "--tool-call-parser", "hermes",
        # Thinking goes to `reasoning_content`, apart from the reply.
        "--reasoning-parser", "qwen3",
        # Every request starts with the same system prompt and tools, so their
        # KV cache is reused. Usage reports how many prompt tokens were cached.
        "--enable-prefix-caching",
        "--enable-prompt-tokens-details",
    ]
    if SPEC == "eagle3":
        spec = {"method": "eagle3", "model": DRAFT, "num_speculative_tokens": 3}
        cmd += ["--speculative-config", json.dumps(spec)]
    if ENFORCE_EAGER:
        cmd.append("--enforce-eager")
    return cmd


@app.function(
    image=image,
    gpu=GPU,
    volumes=VOLUMES,
    # VLLM_API_KEY: vLLM reads it and requires it on every /v1 request.
    secrets=[modal.Secret.from_name("habi-llm", required_keys=["VLLM_API_KEY"])],
    scaledown_window=SCALEDOWN_SECONDS,
    timeout=10 * MINUTES,  # the longest a single request may take
    max_containers=1,  # at most one GPU, which caps the bill. Raise it for load tests.
)
@modal.concurrent(max_inputs=64)  # vLLM batches these together on the one GPU
@modal.web_server(port=PORT, startup_timeout=15 * MINUTES)
def serve():
    subprocess.Popen(vllm_command())


# ── Smoke test: `VLLM_API_KEY=... modal run serve/llm.py` ──

TEST_TOOL = {
    "type": "function",
    "function": {
        "name": "add_task",
        "description": "Propose a planned task on a day and time slot.",
        "parameters": {
            "type": "object",
            "properties": {
                "title": {"type": "string"},
                "date": {"type": "string", "description": "YYYY-MM-DD."},
                "time": {"type": "string", "description": "HH:MM, 24h."},
            },
            "required": ["title", "date", "time"],
        },
    },
}


def _request(url: str, key: str, body: dict | None = None, timeout: float = 60):
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return json.loads(res.read() or b"null")


@app.local_entrypoint()
def main():
    key = os.environ.get("VLLM_API_KEY")
    if not key:
        raise SystemExit("Set VLLM_API_KEY to the value in the habi-llm secret.")
    url = serve.get_web_url()
    print(f"{MODEL} at {url}")

    # The first request starts a container, so wait for vLLM to come up.
    started = time.monotonic()
    while True:
        try:
            urllib.request.urlopen(f"{url}/health", timeout=30)
            break
        except (urllib.error.URLError, TimeoutError):
            if time.monotonic() - started > 15 * MINUTES:
                raise SystemExit("vLLM didn't come up in 15 minutes. Check `modal app logs`.")
            time.sleep(5)
    print(f"healthy after {time.monotonic() - started:.0f} s (includes the cold start)")

    started = time.monotonic()
    res = _request(
        f"{url}/v1/chat/completions",
        key,
        {
            "model": SERVED_NAME,
            "messages": [
                {"role": "system", "content": "Today is 2026-12-01. Use tools to make changes."},
                {"role": "user", "content": "gym tomorrow at 6pm"},
            ],
            "tools": [TEST_TOOL],
            "chat_template_kwargs": {"enable_thinking": False},
            "max_tokens": 256,
        },
    )
    msg = res["choices"][0]["message"]
    print(f"answered in {time.monotonic() - started:.2f} s")
    print("tool calls:", json.dumps(msg.get("tool_calls"), indent=1))
    print("text:", msg.get("content"))
    print("usage:", res.get("usage"))
