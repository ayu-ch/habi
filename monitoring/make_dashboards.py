"""Writes the Grafana dashboards in monitoring/ and deploy/helm/habi-llm/dashboards/. Edit here, then run: python3 monitoring/make_dashboards.py monitoring"""
import json, sys
out = sys.argv[1]

def panel(i, title, targets, unit="short", w=12, kind="timeseries", desc=""):
    x, y = (i % 2) * 12 if w == 12 else 0, (i // 2) * 8
    return {"id": i + 1, "type": kind, "title": title, "description": desc,
            "gridPos": {"x": x, "y": y, "w": w, "h": 8},
            "datasource": DS, "fieldConfig": {"defaults": {"unit": unit}, "overrides": []},
            "options": {"legend": {"displayMode": "list", "placement": "bottom"}},
            "targets": [dict(t, refId=chr(65 + j), datasource=DS) for j, t in enumerate(targets)]}

# ── Local: vLLM's own metrics, scraped by Prometheus during load tests ──
DS = {"type": "prometheus", "uid": "prometheus"}
P = lambda expr, legend: {"expr": expr, "legendFormat": legend}
q = lambda p, m: f'histogram_quantile({p}, sum by (le) (rate({m}_bucket[1m])))'
engine = [
    ("Time to first token", [P(q(0.5, "vllm:time_to_first_token_seconds"), "p50"), P(q(0.95, "vllm:time_to_first_token_seconds"), "p95")], "s",
     "Queue wait plus prefill. Grows with prompt length and with load."),
    ("Inter-token latency", [P(q(0.5, "vllm:inter_token_latency_seconds"), "p50"), P(q(0.95, "vllm:inter_token_latency_seconds"), "p95")], "s",
     "Time between streamed tokens. Decode speed as one user feels it."),
    ("Token throughput", [P("sum(rate(vllm:prompt_tokens_total[1m]))", "prompt tok/s"), P("sum(rate(vllm:generation_tokens_total[1m]))", "generated tok/s")], "short",
     "Generated tokens per second at full load sets the cost per million tokens."),
    ("Requests running and waiting", [P("sum(vllm:num_requests_running)", "running"), P("sum(vllm:num_requests_waiting)", "waiting")], "short",
     "Waiting above zero for long means the GPU is saturated."),
    ("KV cache usage", [P("max(vllm:kv_cache_usage_perc)", "used")], "percentunit",
     "Near 100% means requests start getting preempted."),
    ("Prefix cache hit rate", [P("sum(rate(vllm:prefix_cache_hits_total[1m])) / sum(rate(vllm:prefix_cache_queries_total[1m]))", "hit rate")], "percentunit",
     "Share of prompt tokens served from cache. The shared system prompt and tools should keep this high."),
    ("Queue time", [P(q(0.95, "vllm:request_queue_time_seconds"), "p95")], "s", "How long requests wait before they're scheduled."),
    ("Preemptions", [P("sum(rate(vllm:num_preemptions_total[1m]))", "per s")], "short", "Requests pushed out of the KV cache to make room."),
    ("End-to-end request latency", [P(q(0.5, "vllm:e2e_request_latency_seconds"), "p50"), P(q(0.95, "vllm:e2e_request_latency_seconds"), "p95")], "s", ""),
]
dash = {"title": "habi · vLLM engine", "uid": "habi-vllm-engine", "schemaVersion": 39, "time": {"from": "now-30m", "to": "now"},
        "refresh": "5s", "tags": ["habi", "vllm"], "panels": [panel(i, t, tg, u, desc=d) for i, (t, tg, u, d) in enumerate(engine)]}
json.dump(dash, open(f"{out}/local/grafana/dashboards/vllm-engine.json", "w"), indent=2)
# The Helm chart ships the same dashboard to kube-prometheus-stack's Grafana
chart = f"{out}/../deploy/helm/habi-llm/dashboards"
json.dump(dash, open(f"{chart}/vllm-engine.json", "w"), indent=2)

# ── Kubernetes, local setup: llama.cpp's metrics plus the pods' own (kube-state-metrics, cAdvisor) ──
pods = 'namespace="habi",container="server"'
llama = [
    ("Requests running and waiting", [P("sum(llamacpp:requests_processing)", "running"), P("sum(llamacpp:requests_deferred)", "waiting")], "short",
     "Waiting is what KEDA scales on: a pod per 2 waiting requests."),
    ("Pods", [P('kube_deployment_status_replicas_available{namespace="habi",deployment="habi-llm"}', "ready"),
              P('kube_horizontalpodautoscaler_status_desired_replicas{namespace="habi"}', "wanted by the autoscaler")], "short",
     "The autoscaler asks for more pods when requests wait. New pods count once their readiness probe passes."),
    ("Token throughput", [P("sum(rate(llamacpp:prompt_tokens_total[1m]))", "prompt tok/s"), P("sum(rate(llamacpp:tokens_predicted_total[1m]))", "generated tok/s")], "short", ""),
    ("Decode speed", [P("sum(rate(llamacpp:tokens_predicted_total[1m])) / sum(rate(llamacpp:tokens_predicted_seconds_total[1m]))", "tok/s while decoding")], "short",
     "Tokens per second of decoding time. Drops when several requests share the CPU."),
    ("Memory per pod", [P(f"container_memory_working_set_bytes{{{pods}}}", "{{pod}}"),
                        P(f'max(kube_pod_container_resource_limits{{{pods},resource="memory"}})', "limit")], "bytes",
     "Above the limit, the kernel kills the container (OOMKilled) and Kubernetes restarts it."),
    ("CPU per pod", [P(f"rate(container_cpu_usage_seconds_total{{{pods}}}[1m])", "{{pod}}")], "short", "CPU cores in use."),
    ("Restarts in the last 15 minutes", [P(f"increase(kube_pod_container_status_restarts_total{{{pods}}}[15m])", "{{pod}}")], "short",
     "Crash loops, failed liveness probes and out-of-memory kills all show here."),
]
dash = {"title": "habi · llama.cpp engine", "uid": "habi-llamacpp-engine", "schemaVersion": 39, "time": {"from": "now-30m", "to": "now"},
        "refresh": "5s", "tags": ["habi", "llamacpp"], "panels": [panel(i, t, tg, u, desc=d) for i, (t, tg, u, d) in enumerate(llama)]}
json.dump(dash, open(f"{chart}/llamacpp-engine.json", "w"), indent=2)

# ── Grafana Cloud: the Worker's per-request events in Loki ──
DS = {"type": "loki", "uid": "${loki}"}
sel = '{app="habi", event="agent"}'
L = lambda expr, legend: {"expr": expr, "legendFormat": legend, "queryType": "range"}
cloud = [
    ("TALK requests by backend", [L(f'sum by (backend) (count_over_time({sel} [$__auto]))', "{{backend}}")], "short",
     "Who answered: vllm (self-hosted) or gemini."),
    ("Fallbacks to Gemini, by reason", [L(f'sum by (fallback) (count_over_time({sel} | json | fallback != "" [$__auto]))', "{{fallback}}")], "short",
     "cold: no token in time, usually a Modal cold start. http-5xx: vLLM errors."),
    ("Time to first token (self-hosted)", [
        L(f'quantile_over_time(0.5, {{app="habi", event="agent", backend="vllm"}} | json | ttft_ms > 0 | __error__="" | unwrap ttft_ms [$__auto]) by (app)', "p50"),
        L(f'quantile_over_time(0.95, {{app="habi", event="agent", backend="vllm"}} | json | ttft_ms > 0 | __error__="" | unwrap ttft_ms [$__auto]) by (app)', "p95")], "ms", ""),
    ("Reply latency by backend (p95)", [L(f'quantile_over_time(0.95, {sel} | json | status = 200 | __error__="" | unwrap total_ms [$__auto]) by (backend)', "{{backend}}")], "ms",
     "Whole request at the Worker, including routing, retries and the history save."),
    ("Errors sent to the app", [L(f'sum by (error) (count_over_time({sel} | json | status >= 400 | __error__="" [$__auto]))', "{{error}}")], "short", ""),
    ("Prompt tokens served from cache", [L(f'sum(sum_over_time({sel} | json | cached_tokens > 0 | __error__="" | unwrap cached_tokens [$__auto])) / sum(sum_over_time({sel} | json | prompt_tokens > 0 | __error__="" | unwrap prompt_tokens [$__auto]))', "cached share")], "percentunit",
     "vLLM's prefix cache at work: system prompt, tools and earlier turns."),
    ("Tokens per hour (self-hosted)", [
        L(f'sum(sum_over_time({sel} | json | prompt_tokens > 0 | __error__="" | unwrap prompt_tokens [1h]))', "prompt"),
        L(f'sum(sum_over_time({sel} | json | completion_tokens > 0 | __error__="" | unwrap completion_tokens [1h]))', "completion")], "short",
     "Feeds the cost per million tokens (serve/cost.py)."),
    ("Invalid tool calls per request", [L(f'avg_over_time({sel} | json | invalid_calls >= 0 | __error__="" | unwrap invalid_calls [$__auto]) by (backend)', "{{backend}}")], "short",
     "Calls the Worker rejected (bad JSON, unknown people, bad dates). Each one costs a retry round."),
]
dash = {"title": "habi · TALK", "uid": "habi-talk", "schemaVersion": 39, "time": {"from": "now-24h", "to": "now"}, "tags": ["habi"],
        "templating": {"list": [{"name": "loki", "label": "Loki", "type": "datasource", "query": "loki", "current": {}}]},
        "panels": [panel(i, t, tg, u, desc=d) for i, (t, tg, u, d) in enumerate(cloud)]}
json.dump(dash, open(f"{out}/grafana-cloud/habi-talk.json", "w"), indent=2)
print("ok")
