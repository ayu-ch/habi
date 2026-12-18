"""
Load test the self-hosted model with guidellm.

guidellm runs in a small CPU container on Modal, next to the server, so the
laptop needs only the Modal CLI. Each request is shaped like a TALK turn:
a shared prefix the size of habi's system prompt and tools (vLLM's prefix
cache serves it after the first request), a unique part the size of the app
state and the message, and a short answer.

  modal run serve/loadtest.py --url https://<workspace>--habi-llm-fp8-serve.modal.run --label fp8
  modal run serve/loadtest.py --url https://<workspace>--habi-llm-int4-serve.modal.run --label int4
  python3 serve/cost.py serve/results/fp8.json serve/results/int4.json

Writes serve/results/<label>.json (guidellm's full report) and <label>.html.
The server keeps max_containers=1, so the numbers are for one GPU.
See serve/README.md.
"""

import os
import pathlib
import subprocess
import urllib.request

import modal

MINUTES = 60
SERVED_NAME = "qwen3-8b"  # serve/llm.py SERVED_NAME
TOKENIZER = "Qwen/Qwen3-8B"  # the FP8 and AWQ checkpoints use the same tokenizer

app = modal.App("habi-loadtest")

image = (
    modal.Image.debian_slim(python_version="3.12")
    # guidellm needs torch. The CPU build is a fraction of the CUDA build's size.
    .uv_pip_install("torch", index_url="https://download.pytorch.org/whl/cpu")
    .uv_pip_install("guidellm==0.8.1")
)


def wait_for_health(url: str, max_s: int = 15 * MINUTES) -> None:
    """Wait out a cold start, so the test measures a running server."""
    import time

    t0 = time.monotonic()
    while time.monotonic() - t0 < max_s:
        try:
            with urllib.request.urlopen(f"{url}/health", timeout=60) as r:
                if r.status == 200:
                    print(f"server up after {time.monotonic() - t0:.0f} s")
                    return
        except Exception:
            pass
        time.sleep(5)
    raise RuntimeError(f"{url}/health did not answer in {max_s // 60} min")


@app.function(
    image=image,
    cpu=4,
    timeout=2 * 60 * MINUTES,
    secrets=[modal.Secret.from_name("habi-llm", required_keys=["VLLM_API_KEY"])],
)
def run(url: str, seconds: int, prompt_tokens: int, prefix_tokens: int, output_tokens: int, max_concurrency: int) -> dict[str, bytes]:
    url = url.rstrip("/")
    wait_for_health(url)
    out = pathlib.Path("/tmp/results")
    out.mkdir(exist_ok=True)
    backend = f"kind=openai_http,target={url},model={SERVED_NAME},request_format=/v1/chat/completions"
    cmd = [
        "guidellm", "run",
        "--backend", backend + f",api_key={os.environ['VLLM_API_KEY']}",
        # A sweep: first one request at a time, then all at once (the
        # throughput ceiling), then constant rates in between.
        "--profile", f"kind=sweep,max_concurrency={max_concurrency}",
        "--constraint", f"kind=max_duration,seconds={seconds}",
        # The prefix is the same in every request (prefix_count=1), like
        # habi's system prompt and tools. guidellm asks for exactly
        # output_tokens (max_tokens with ignore_eos).
        "--data", f"kind=synthetic_text,prompt_tokens={prompt_tokens},output_tokens={output_tokens},prefix_tokens={prefix_tokens},prefix_count=1",
        "--tokenizer", f"kind=huggingface_auto,model={TOKENIZER}",
        "--output", f"kind=json,path={out / 'report.json'}",
        "--output", f"kind=html,path={out / 'report.html'}",
        "--disable-console-interactive",
    ]
    print("guidellm run --backend", backend + ",api_key=***", *cmd[4:])
    # Not check=True: its CalledProcessError prints the whole command, API key included.
    rc = subprocess.run(cmd).returncode
    if rc != 0:
        raise RuntimeError(f"guidellm exited with code {rc} (its log is above)")
    return {name: (out / f"report.{name}").read_bytes() for name in ("json", "html")}


@app.local_entrypoint()
def main(
    url: str,
    label: str = "fp8",
    seconds: int = 60,
    prompt_tokens: int = 1000,
    prefix_tokens: int = 2700,
    output_tokens: int = 150,
    max_concurrency: int = 64,
):
    """
    Defaults: the system prompt and tools are about 2,700 tokens, the app
    state and message about 1,000 (it grows with the user's data: check
    the eval's "tokens per turn"), and a reply with a tool call about 150.
    Each of the sweep's 10 strategies runs for `seconds`.
    """
    files = run.remote(url, seconds, prompt_tokens, prefix_tokens, output_tokens, max_concurrency)
    dest = pathlib.Path(__file__).parent / "results"
    dest.mkdir(exist_ok=True)
    for name, data in files.items():
        (dest / f"{label}.{name}").write_bytes(data)
    print(f"saved serve/results/{label}.json and {label}.html")
    print(f"cost: python3 serve/cost.py serve/results/{label}.json")
