#!/usr/bin/env bash
# Serve habi's model on your own GPU, with the same vLLM flags as serve/llm.py
# (Modal), to test before spending GPU money. The eval, the Worker and
# guidellm work against it the same way.
#
#   serve/local.sh fp8            # Qwen/Qwen3-8B-FP8
#   serve/local.sh int4           # Qwen/Qwen3-8B-AWQ
#   serve/local.sh fp8 eagle3     # plus RedHat's EAGLE-3 draft model
#   serve/local.sh int4 --kv-cache-memory 1073741824   # any other vLLM flags go last
#
# It listens on 127.0.0.1 only. From another machine, use an SSH tunnel:
#   ssh -N -L 8000:localhost:8000 <gpu-host>
#
# Settings (environment):
#   VLLM          the vllm command (default: vllm on PATH)
#   PORT          8000
#   GPU_UTIL      share of GPU memory vLLM may take (default 0.85, lower it on a shared GPU)
#   MAX_LEN       context length (default 16384, Modal uses 32768)
#   VLLM_API_KEY  the key clients must send (default: a random one, printed at start)
#   MODEL         any Hugging Face model instead of the 8B, e.g. Qwen/Qwen3-4B-AWQ
#                 for a smaller GPU (SERVED_NAME then sets the name clients use)
#
# Keep the flags in step with vllm_command() in serve/llm.py.
set -euo pipefail

quant=${1:-fp8}
[ $# -gt 0 ] && shift
spec=
if [ "${1:-}" = eagle3 ]; then spec=eagle3; shift; fi
case $quant in
  fp8) model=Qwen/Qwen3-8B-FP8 ;;
  int4) model=Qwen/Qwen3-8B-AWQ ;;
  bf16) model=Qwen/Qwen3-8B ;;
  *) echo "usage: $0 fp8|int4|bf16 [eagle3] [vllm flags...]" >&2; exit 2 ;;
esac
model=${MODEL:-$model}

export VLLM_API_KEY=${VLLM_API_KEY:-$(openssl rand -hex 24)}
args=(
  serve "$model"
  --served-model-name "${SERVED_NAME:-qwen3-8b}"
  --host 127.0.0.1
  --port "${PORT:-8000}"
  --max-model-len "${MAX_LEN:-16384}"
  --gpu-memory-utilization "${GPU_UTIL:-0.85}"
  --enable-auto-tool-choice --tool-call-parser hermes
  --reasoning-parser qwen3
  --enable-prefix-caching --enable-prompt-tokens-details
)
if [ "$spec" = eagle3 ]; then
  # Draft model trained by Red Hat for Qwen3-8B. It proposes 3 tokens a step and the 8B model checks them.
  args+=(--speculative-config '{"method": "eagle3", "model": "RedHatAI/Qwen3-8B-speculator.eagle3", "num_speculative_tokens": 3}')
fi
# On a shared GPU, --gpu-memory-utilization can be off: vLLM measures its own
# use from the GPU's free memory, which other processes change. A fixed
# --kv-cache-memory (bytes) doesn't depend on that.
args+=("$@")

echo "model $model${spec:+ + $spec}, port ${PORT:-8000}"
echo "API key: $VLLM_API_KEY"
exec "${VLLM:-vllm}" "${args[@]}"
