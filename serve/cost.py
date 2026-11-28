"""
Cost per million tokens for the self-hosted model.

Two ways to count, because a GPU that scales to zero is paid for while it
is up, not per token:

1. From a load test (serve/loadtest.py). For each rate guidellm ran, the
   cost if the GPU were kept that busy: price per second / tokens per
   second. This is the floor, what a full GPU costs.

     python3 serve/cost.py serve/results/fp8.json serve/results/int4.json

2. From real use. Tokens from the Worker's metrics (Grafana: sum of
   prompt_tokens + completion_tokens), GPU seconds from Modal's usage page,
   over the same period. Idle time before scale-down is included, so this
   is what habi actually pays.

     python3 serve/cost.py --tokens 1.8e6 --gpu-seconds 5400

The L4 price is Modal's listed GPU rate (about $0.80 an hour when this was
written). Modal also bills the container's CPU and memory on top. Check
https://modal.com/pricing and pass --price-per-hour.
"""

import argparse
import json
import sys

L4_PER_HOUR = 0.80


def dig(d, *keys, default=None):
    for k in keys:
        if not isinstance(d, dict) or k not in d:
            return default
        d = d[k]
    return d


def stat(metrics, name, field="mean"):
    """A guidellm metric for the successful requests: mean, median, or a percentile like p95."""
    s = dig(metrics, name, "successful")
    if s is None:
        return None
    if field.startswith("p"):
        return dig(s, "percentiles", field)
    return s.get(field)


def strategy(b):
    s = dig(b, "config", "strategy") or {}
    kind = s.get("type_") or s.get("type") or dig(b, "scheduler_metrics", "strategy_type") or "?"
    rate = s.get("rate")
    if kind in ("constant", "poisson") and rate:
        return f"{kind} {rate:.2f}/s"
    return kind


def fmt(x, nd=0):
    return "-" if x is None else f"{x:,.{nd}f}"


def from_report(path, per_hour, ttft_slo_ms):
    with open(path) as f:
        report = json.load(f)
    benches = report.get("benchmarks") or []
    if not benches:
        sys.exit(f"{path}: no benchmarks in this file. Is it guidellm's JSON report?")
    per_s = per_hour / 3600
    print(f"\n{path}   (GPU ${per_hour:.2f}/h)")
    head = f"{'strategy':<20} {'req/s':>6} {'conc':>5} {'out tok/s':>9} {'all tok/s':>9} {'TTFT p50':>8} {'p95':>7} {'ITL p50':>7} {'errors':>6} {'$/1M out':>8} {'$/1M all':>8}"
    print(head)
    print("-" * len(head))
    best = None
    for b in benches:
        m = b.get("metrics") or {}
        out_tps = stat(m, "output_tokens_per_second")
        all_tps = stat(m, "tokens_per_second")
        ttft95 = stat(m, "time_to_first_token_ms", "p95")
        row = {
            "name": strategy(b),
            "out_tps": out_tps,
            "cost_out": per_s / out_tps * 1e6 if out_tps else None,
            "cost_all": per_s / all_tps * 1e6 if all_tps else None,
            "ttft95": ttft95,
        }
        errors = dig(m, "request_totals", "errored")
        print(
            f"{row['name']:<20} {fmt(stat(m, 'requests_per_second'), 2):>6} {fmt(stat(m, 'request_concurrency'), 1):>5} "
            f"{fmt(out_tps):>9} {fmt(all_tps):>9} {fmt(stat(m, 'time_to_first_token_ms', 'p50')):>8} {fmt(ttft95):>7} "
            f"{fmt(stat(m, 'inter_token_latency_ms', 'p50'), 1):>7} {fmt(errors):>6} "
            f"{fmt(row['cost_out'], 3):>8} {fmt(row['cost_all'], 3):>8}"
        )
        if out_tps and ttft95 is not None and ttft95 <= ttft_slo_ms and (best is None or out_tps > best["out_tps"]):
            best = row
    print("(latencies in ms; $ per million tokens if the GPU ran at that rate all the time)")
    if best:
        print(
            f"busiest rate with TTFT p95 under {ttft_slo_ms:.0f} ms: {best['name']}, {best['out_tps']:,.0f} output tok/s, "
            f"${best['cost_out']:.3f} per 1M output tokens (${best['cost_all']:.3f} per 1M prompt + output)"
        )
    else:
        print(f"no rate kept TTFT p95 under {ttft_slo_ms:.0f} ms")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("reports", nargs="*", help="guidellm JSON reports from serve/loadtest.py")
    ap.add_argument("--price-per-hour", type=float, default=L4_PER_HOUR, help="GPU price in $ per hour (default: L4 on Modal)")
    ap.add_argument("--ttft-slo-ms", type=float, default=1000, help="first-token target used to pick the busiest usable rate")
    ap.add_argument("--tokens", type=float, help="real use: prompt + completion tokens over a period")
    ap.add_argument("--gpu-seconds", type=float, help="real use: GPU seconds billed over the same period")
    a = ap.parse_args()
    if not a.reports and a.tokens is None:
        ap.error("give guidellm reports, or --tokens and --gpu-seconds")
    for path in a.reports:
        from_report(path, a.price_per_hour, a.ttft_slo_ms)
    if a.tokens is not None:
        if not a.gpu_seconds:
            ap.error("--tokens needs --gpu-seconds")
        cost = a.price_per_hour / 3600 * a.gpu_seconds
        print(
            f"\nreal use: {a.tokens:,.0f} tokens in {a.gpu_seconds / 3600:,.2f} GPU hours = ${cost:,.2f}, "
            f"${cost / a.tokens * 1e6:,.2f} per million tokens"
        )


if __name__ == "__main__":
    main()
