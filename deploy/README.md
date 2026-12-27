# Running habi's model on Kubernetes

The same model server as [`serve/`](../serve/README.md), packaged the way inference teams run it on Kubernetes: a Helm chart, health checks, Prometheus metrics and alerts, autoscaling on queue length, Terraform to build it all, and CI that tests every change in a throwaway cluster.

```
Terraform ──creates──▶ kind cluster
          ──installs─▶ kube-prometheus-stack   Prometheus, Alertmanager, Grafana, kube-state-metrics
                       KEDA                    autoscaling on Prometheus queries
                       habi-llm chart          the model server, below

habi-llm chart
  Deployment ── pods running vLLM (GPU) or llama.cpp (CPU), port 8000, /health, /metrics
  Service ───── one stable address for all pods
  Secret ────── the API key clients send
  PVC ───────── model cache, so restarts don't download the weights again
  ServiceMonitor ─▶ Prometheus scrapes /metrics every 15 s
  PrometheusRule ─▶ alerts: down, restarting, out of memory, queue building, KV cache full, slow first token
  ScaledObject ───▶ KEDA adds a pod per N waiting requests
  ConfigMap ──────▶ Grafana dashboard
  helm test ──────▶ one chat request with and without the key
```

## Two setups, one chart

| | `values.yaml` (production) | `values-local.yaml` (laptop, CI) |
|---|---|---|
| Server | vLLM 0.34.0, Qwen3-8B FP8, the flags from `serve/llm.py` | llama.cpp, Qwen3-0.6B Q4_0, on the CPU |
| Needs | a node with an NVIDIA GPU | nothing but Docker |
| Updates | stop the old pod first (no spare GPU) | start the new pod first (no downtime) |
| Autoscaling | off by default, 1 to 3 pods when on | on, 1 to 2 pods, a pod per 2 waiting requests |
| Alerts | all six | the four that don't need vLLM's metrics |

`vllm.tensorParallelSize: 2` splits the model across 2 GPUs. The pod then asks for 2 GPUs on one node and gets more shared memory for them to talk through.

The GPU setup is checked against the Kubernetes schema in CI but has not been run on a GPU cluster. The vLLM dashboard was used with a real vLLM server on Modal during a load test (2026-12-02, see `monitoring/`). The two vLLM-only alerts haven't seen real vLLM data yet.

## Run it

Needs Docker, Terraform and Helm. About 5 GB of disk. Memory: about 2.5 GB idle, 4.5 GB with two model pods under load.

```bash
cd deploy/terraform
terraform init
terraform apply            # about 10 minutes the first time: images and the model download
export KUBECONFIG=$PWD/kubeconfig
helm -n habi test habi-llm --logs
```

Look around:

```bash
kubectl get pods -A
kubectl -n monitoring port-forward svc/monitoring-grafana 3000:80      # dashboard "habi · llama.cpp engine"
kubectl -n monitoring get secret monitoring-grafana -o jsonpath='{.data.admin-password}' | base64 -d
kubectl -n monitoring port-forward svc/kps-prometheus 9090             # Alerts tab: the habi-llm group
kubectl -n habi get scaledobject,hpa
```

Load it and watch the queue, the autoscaler and the alerts:

```bash
kubectl apply -f ../loadtest.yaml        # 8 clients for 3 minutes, from inside the cluster
watch -n 2 kubectl -n habi get hpa,pods
```

Change something in the chart, bump `version` in `Chart.yaml`, then `terraform apply` again. Terraform compares the chart version and the values, not the template files, so without the bump it reports no changes.

`terraform destroy` deletes the cluster. The model cache goes with it.

## Files

| Path | What |
|---|---|
| `helm/habi-llm/` | The chart. `values.yaml` explains every setting |
| `helm/habi-llm/templates/deployment.yaml` | The pod: both engines, probes, volumes, graceful shutdown |
| `helm/habi-llm/templates/prometheusrule.yaml` | The alerts and why each one matters |
| `monitoring/kube-prometheus-stack.yaml` | Prometheus stack, trimmed for one small node |
| `monitoring/keda.yaml` | KEDA |
| `terraform/` | Cluster plus the three Helm releases |
| `loadtest.yaml` | A Job that sends steady load, for autoscaling and alerts |
| `../.github/workflows/k8s.yml` | CI: lint, schema checks, then the whole thing in kind |

## What was tested (2026-12-23, laptop kind cluster, local setup)

| Check | Result |
|---|---|
| `terraform apply` from nothing | Cluster, monitoring, KEDA and the chart in about 10 minutes |
| `helm test` | 401 without the key, 200 and a reply with it |
| Prometheus | Scrapes both pods through the API key, `up` = 1, all four habi alerts loaded |
| Grafana | The llama.cpp dashboard loaded by itself and shows live data |
| Autoscaling | 8 clients: 7 requests waiting, KEDA asked for a 2nd pod, ready about 20 s later (weights already cached). Back to 1 pod after the load |
| Queue alert | Fired after 5 minutes of queueing and reached Alertmanager |
| Restart alert | Caught a real crash loop from a bad first deploy (wrong flag syntax) |
| Out of memory | Under load, pods were killed at their 1.5 GiB limit every 2 to 3 minutes. Cause: llama.cpp's prompt cache defaults to 8 GB of RAM. Capped at 256 MiB, memory stays near 1.1 GiB. kind reports these kills as exit code 137, not OOMKilled, so the alert matches both |
| CI checks | Lint, schema validation of both setups and `terraform validate` pass locally. The workflow itself runs once the branch is pushed |

## Choices

| Choice | Why | Instead |
|---|---|---|
| Helm chart | One template, a values file per environment. The standard way to ship an app to Kubernetes | Kustomize overlays, also common. Plain YAML repeats itself across environments |
| Scale on queue length (KEDA) | An LLM server shows load as requests waiting long before CPU or memory change. GPU utilisation sits near 100% even when it could take more | HPA on CPU (wrong signal for a GPU server). vLLM's production-stack router or llm-d for KV-cache-aware routing at larger scale |
| Startup probe of 10 minutes | Downloading and loading 9 GB of weights and compiling takes minutes. Without it the liveness probe kills the pod while it's still loading | A long `initialDelaySeconds`, which also delays restarts of a pod that's already crashed |
| Loose liveness probe | A busy server answers `/health` slowly. A strict probe restarts healthy pods under load, which makes the overload worse | |
| `preStop` sleep | The Service takes a moment to stop sending traffic to a pod that's shutting down. The sleep covers that gap, so no request hits a closed port | |
| API key in a file for llama.cpp | Not visible in the pod spec or the environment | An environment variable from the Secret (how vLLM takes it) |
| Model cache on a PVC | A restart reuses the weights instead of downloading them | Baking weights into the image (huge images), or object storage with a fast loader at larger scale |
| kube-prometheus-stack | The usual Prometheus setup on Kubernetes. Apps add their own ServiceMonitor and PrometheusRule next to their code | Grafana Cloud's agent, or a hosted Prometheus |
| Terraform for everything | One command from nothing to a tested setup, and the same code runs in CI | Argo CD to keep the cluster in step with git (GitOps), the next step for a real team |

## Not done

- Run the GPU setup on a real GPU cluster (needs a GPU node pool and NVIDIA's GPU Operator).
- Alertmanager routes to Slack or PagerDuty. Alerts only show in its UI.
- GPU metrics (NVIDIA's DCGM exporter), which the GPU Operator would add.
- Scale to zero. KEDA can do it, but the first request then waits for a cold start, so habi's Worker would need to fall back to Gemini the way it does with Modal.
- Remote Terraform state. It's local and holds the API key, so it's gitignored.
