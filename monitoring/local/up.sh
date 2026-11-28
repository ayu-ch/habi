#!/usr/bin/env bash
# Start Prometheus + Grafana against a deployed vLLM app.
#   ./up.sh https://<workspace>--habi-llm-fp8-serve.modal.run
# Grafana: http://localhost:3000   Prometheus: http://localhost:9090
# Stop with `docker compose down` (scraping keeps the GPU container up).
set -euo pipefail
cd "$(dirname "$0")"
url="${1:?usage: ./up.sh https://<workspace>--habi-llm-fp8-serve.modal.run}"
host="${url#https://}"
host="${host%%/*}"
sed "s|__VLLM_HOST__|${host}|" prometheus.template.yml > prometheus.yml
docker compose up -d
echo "Scraping https://${host}/metrics. Grafana: http://localhost:3000"
