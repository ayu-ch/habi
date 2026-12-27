"""
Many simulated users talking to habi, on one GPU or two, with Prometheus watching.

  modal run serve/multiuser/bench.py --setup base     # 1 L4: Qwen3-ASR + Qwen3-8B
  modal run serve/multiuser/bench.py --setup copies   # 2 L4s: the same on each, behind vllm-router
  modal run serve/multiuser/bench.py --setup omni     # 2 L4s: Qwen3-Omni split with tensor parallelism

Everything runs inside one container (servers, router, Prometheus, users), so
the GPUs stop when the test ends and nothing is left up. Each setup has a hard
timeout, which caps what it can cost. Results: serve/results/multiuser/<setup>/.
"""
import json, os, pathlib, signal, subprocess, tarfile, threading, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, HTTPServer

import modal

MIN = 60
LLM, ASR = "Qwen/Qwen3-8B-FP8", "Qwen/Qwen3-ASR-0.6B"
OMNI = "sammysun0711/Qwen3-Omni-30B-A3B-Instruct-FP8-Dynamic"
PROM = "3.17.0"
HERE = pathlib.Path(__file__).parent
EVAL = HERE.parent.parent / "worker/eval" if modal.is_local() else None

app = modal.App("habi-multiuser")
hf_cache = modal.Volume.from_name("habi-hf-cache")
vllm_cache = modal.Volume.from_name("habi-vllm-cache")
VOLUMES = {"/root/.cache/huggingface": hf_cache, "/root/.cache/vllm": vllm_cache}

image = (
    modal.Image.debian_slim(python_version="3.12")
    .apt_install("curl", "xz-utils", "ffmpeg")
    .run_commands(
        "curl -fsSL https://nodejs.org/dist/v22.11.0/node-v22.11.0-linux-x64.tar.xz | tar -xJ -C /usr/local --strip-components=1",
        f"curl -fsSL https://github.com/prometheus/prometheus/releases/download/v{PROM}/prometheus-{PROM}.linux-amd64.tar.gz | tar -xz -C /opt && mv /opt/prometheus-* /opt/prometheus",
        "mkdir -p /habi && cd /habi && npm init -y >/dev/null && npm install --silent @google/genai@2.24.0",  # run.js imports it
    )
    .uv_pip_install("vllm[audio]==0.34.0", "vllm-router==0.1.18.1", "huggingface-hub")
    .env({"HF_XET_HIGH_PERFORMANCE": "1", "HABI_EVAL": "/habi/eval"})
)
if modal.is_local():
    image = (
        image.add_local_dir(EVAL / ".build", "/habi/eval/.build")
        .add_local_file(EVAL / "run.js", "/habi/eval/run.js")
        .add_local_file(EVAL / "cases.json", "/habi/eval/cases.json")
        .add_local_file(HERE / "load.js", "/habi/load.js")
        .add_local_dir(HERE / "audio", "/habi/audio")
    )

OUT = pathlib.Path("/tmp/out")
procs: list[tuple[str, subprocess.Popen]] = []


def start(name: str, cmd: list[str], gpus: str | None = None) -> None:
    print("start", name, " ".join(cmd), flush=True)
    env = {**os.environ, **({"CUDA_VISIBLE_DEVICES": gpus} if gpus is not None else {})}
    procs.append((name, subprocess.Popen(cmd, env=env, stdout=open(OUT / f"{name}.log", "w"), stderr=subprocess.STDOUT)))


def wait_up(name: str, url: str, minutes: float = 10) -> None:
    t0 = time.monotonic()
    proc = next(p for n, p in procs if n == name)
    while time.monotonic() - t0 < minutes * MIN:
        if proc.poll() is not None:
            break
        try:
            if urllib.request.urlopen(url, timeout=5).status == 200:
                print(f"{name} up after {time.monotonic() - t0:.0f} s", flush=True)
                return
        except Exception:
            time.sleep(2)
    print((OUT / f"{name}.log").read_text()[-5000:], flush=True)
    raise RuntimeError(f"{name} did not come up")


class Gpu(BaseHTTPRequestHandler):
    """nvidia-smi as Prometheus metrics."""

    def do_GET(self):
        q = "index,utilization.gpu,memory.used,power.draw"
        rows = subprocess.run(["nvidia-smi", f"--query-gpu={q}", "--format=csv,noheader,nounits"], capture_output=True, text=True).stdout
        text = ""
        for r in rows.strip().splitlines():
            i, util, mem, power = [x.strip() for x in r.split(",")]
            text += f'gpu_util_percent{{gpu="{i}"}} {util}\ngpu_memory_used_mib{{gpu="{i}"}} {mem}\ngpu_power_watts{{gpu="{i}"}} {power}\n'
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; version=0.0.4")
        self.end_headers()
        self.wfile.write(text.encode())

    def log_message(self, *a):
        pass


def prometheus(targets: dict[str, list[str]]) -> None:
    threading.Thread(target=HTTPServer(("127.0.0.1", 9400), Gpu).serve_forever, daemon=True).start()
    jobs = [{"job_name": j, "static_configs": [{"targets": t}]} for j, t in {**targets, "gpu": ["127.0.0.1:9400"]}.items()]
    # JSON is valid YAML.
    pathlib.Path("/tmp/prom.yml").write_text(json.dumps({"global": {"scrape_interval": "2s", "scrape_timeout": "2s"}, "scrape_configs": jobs}))
    start("prometheus", ["/opt/prometheus/prometheus", "--config.file=/tmp/prom.yml", "--storage.tsdb.path=/tmp/prom", "--web.listen-address=127.0.0.1:9090"])
    wait_up("prometheus", "http://127.0.0.1:9090/-/ready", 1)


def ask_prom(expr: str, at: float) -> dict[str, float]:
    url = "http://127.0.0.1:9090/api/v1/query?" + urllib.parse.urlencode({"query": expr, "time": at})
    res = json.load(urllib.request.urlopen(url, timeout=20))["data"]["result"]
    return {",".join(f"{k}={v}" for k, v in sorted(r["metric"].items()) if k in ("instance", "gpu")) or "all": round(float(r["value"][1]), 4) for r in res}


def server_view(label: str) -> None:
    """What Prometheus saw during each load level."""
    path = OUT / f"{label}.json"
    if not path.exists():
        return
    d = json.loads(path.read_text())
    for lv in d["levels"]:
        w = f"{max(10, int((lv['end'] - lv['start']) / 1000))}s"
        llm = '{job="llm"}'
        rate = lambda m: f"increase({m}{llm}[{w}])"
        exprs = {
            "gpu_util_avg": f"avg_over_time(gpu_util_percent[{w}])",
            "kv_cache_max": f"max_over_time(vllm:kv_cache_usage_perc{llm}[{w}])",
            "running_avg": f"avg_over_time(vllm:num_requests_running{llm}[{w}])",
            "waiting_max": f"max_over_time(vllm:num_requests_waiting{llm}[{w}])",
            "prefix_hit": f"{rate('vllm:prefix_cache_hits_total')} / {rate('vllm:prefix_cache_queries_total')}",
            "preemptions": rate("vllm:num_preemptions_total"),
            "prompt_tokens": rate("vllm:prompt_tokens_total"),
            "gen_tokens": rate("vllm:generation_tokens_total"),
        }
        lv["server"] = {}
        for k, e in exprs.items():
            try:
                lv["server"][k] = ask_prom(e, lv["end"] / 1000)
            except Exception as err:
                lv["server"][k] = {"error": str(err)}
        print(label, lv["users"], json.dumps(lv["server"]), flush=True)
    path.write_text(json.dumps(d))


def users(label: str, *args: str) -> None:
    cmd = ["node", "/habi/load.js", "--out", str(OUT), "--audio", "/habi/audio", "--label", label, *args]
    print("users", label, *args, flush=True)
    subprocess.run(cmd, check=True)
    server_view(label)


def cascade(gpu: int) -> None:
    """Speech-to-text and Qwen3-8B, sharing one GPU. Ports 8000+gpu (LLM), 8100+gpu (speech)."""
    # Speech first: each server sizes its memory at startup, so they start one at a time.
    start(f"asr{gpu}", ["vllm", "serve", ASR, "--served-model-name", "asr", "--port", str(8100 + gpu), "--gpu-memory-utilization", "0.15",
                        "--max-model-len", "4096", "--max-num-seqs", "16", "--limit-mm-per-prompt", '{"audio": 1}'], str(gpu))
    wait_up(f"asr{gpu}", f"http://127.0.0.1:{8100 + gpu}/health")
    # serve/llm.py's flags, with less memory because the speech model is here too.
    start(f"llm{gpu}", ["vllm", "serve", LLM, "--served-model-name", "qwen3-8b", "--port", str(8000 + gpu), "--gpu-memory-utilization", "0.76",
                        "--max-model-len", "16384", "--enable-auto-tool-choice", "--tool-call-parser", "hermes", "--reasoning-parser", "qwen3",
                        "--enable-prefix-caching", "--enable-prompt-tokens-details"], str(gpu))
    wait_up(f"llm{gpu}", f"http://127.0.0.1:{8000 + gpu}/health")


def finish() -> dict[str, bytes]:
    for _, p in reversed(procs):
        p.send_signal(signal.SIGTERM)
    for _, p in procs:
        try:
            p.wait(20)
        except subprocess.TimeoutExpired:
            p.kill()
    if pathlib.Path("/tmp/prom").exists():
        with tarfile.open(OUT / "prometheus.tar.gz", "w:gz") as t:
            t.add("/tmp/prom", "prom")
    return {f.name: f.read_bytes() for f in OUT.iterdir()}


def run(body) -> dict[str, bytes]:
    OUT.mkdir(exist_ok=True)
    try:
        body()
    except Exception as e:  # keep the logs and whatever was measured
        print("FAILED:", e, flush=True)
        (OUT / "FAILED.txt").write_text(str(e))
    return finish()


@app.function(image=image, volumes=VOLUMES, timeout=30 * MIN)
def download(repos: str):
    from huggingface_hub import snapshot_download

    for r in repos.split(","):
        print(r, snapshot_download(r, ignore_patterns=["*.pt", "*.bin", "*.pth"]))
    hf_cache.commit()


@app.function(image=image, volumes=VOLUMES, gpu="L4", cpu=6, memory=24 * 1024, timeout=30 * MIN, max_containers=1)
def base(levels: str, seconds: int, evals: int) -> dict[str, bytes]:
    def body():
        cascade(0)
        prometheus({"llm": ["127.0.0.1:8000"], "asr": ["127.0.0.1:8100"]})
        users("base", "--llm", "http://127.0.0.1:8000", "--asr", "http://127.0.0.1:8100", "--eval", str(evals), "--users", levels, "--seconds", str(seconds))

    return run(body)


@app.function(image=image, volumes=VOLUMES, gpu="L4:2", cpu=8, memory=40 * 1024, timeout=40 * MIN, max_containers=1)
def copies(levels: str, seconds: int, evals: int) -> dict[str, bytes]:
    def router(name: str, port: int, metrics: int, policy: str, workers: list[str]) -> None:
        start(name, ["vllm-router", "--host", "127.0.0.1", "--port", str(port), "--policy", policy, "--prometheus-port", str(metrics), "--worker-urls", *workers])
        wait_up(name, f"http://127.0.0.1:{port}/health", 2)

    def body():
        with ThreadPoolExecutor(2) as ex:
            list(ex.map(cascade, [0, 1]))
        policies = {"round_robin": 9000, "power_of_two": 9001, "consistent_hash": 9002}
        llms = ["http://127.0.0.1:8000", "http://127.0.0.1:8001"]
        router("asr-router", 9010, 9110, "round_robin", ["http://127.0.0.1:8100", "http://127.0.0.1:8101"])
        for p, port in policies.items():
            router(p, port, port + 100, p, llms)
        prometheus({"llm": ["127.0.0.1:8000", "127.0.0.1:8001"], "asr": ["127.0.0.1:8100", "127.0.0.1:8101"],
                    "router": ["127.0.0.1:9100", "127.0.0.1:9101", "127.0.0.1:9102", "127.0.0.1:9110"]})
        # The same messages spoken and typed, on the same servers.
        users("accuracy", "--llm", "http://127.0.0.1:9000", "--asr", "http://127.0.0.1:9010", "--eval", str(evals), "--typed", str(evals))
        for p, port in policies.items():
            users(p, "--llm", f"http://127.0.0.1:{port}", "--asr", "http://127.0.0.1:9010", "--users", levels, "--seconds", str(seconds))

    return run(body)


@app.function(image=image, volumes=VOLUMES, gpu="L4:2", cpu=8, memory=40 * 1024, timeout=35 * MIN, max_containers=1)
def omni(levels: str, seconds: int, evals: int) -> dict[str, bytes]:
    def body():
        start("llm0", ["vllm", "serve", OMNI, "--served-model-name", "omni", "--port", "8000", "--tensor-parallel-size", "2", "--gpu-memory-utilization", "0.92",
                       "--max-model-len", "16384", "--max-num-seqs", "64", "--limit-mm-per-prompt", '{"audio": 1, "image": 0, "video": 0}',
                       "--enable-auto-tool-choice", "--tool-call-parser", "hermes", "--enable-prefix-caching", "--enable-prompt-tokens-details"], "0,1")
        wait_up("llm0", "http://127.0.0.1:8000/health", 14)
        prometheus({"llm": ["127.0.0.1:8000"]})
        users("omni", "--mode", "omni", "--llm", "http://127.0.0.1:8000", "--eval", str(evals), "--users", levels, "--seconds", str(seconds))

    return run(body)


@app.local_entrypoint()
def main(setup: str, levels: str = "1,4,8,16,32", seconds: int = 75, evals: int = 2):
    dest = HERE.parent / "results/multiuser" / setup
    dest.mkdir(parents=True, exist_ok=True)
    files = {"base": base, "copies": copies, "omni": omni}[setup].remote(levels, seconds, evals)
    for name, data in files.items():
        (dest / name).write_bytes(data)
    print("saved", sorted(files), "to", dest)
