// ─────────────────────────────────────────────────────────────
// One metrics event per TALK request: who answered, how fast, how many
// tokens, whether the self-hosted model was skipped, and errors.
//
// Always written to the Worker's logs (Workers Logs keeps them). With
// LOKI_URL set, also pushed to Grafana Cloud Loki, where the dashboard
// and alerts in monitoring/ read them. This works while the GPU is scaled
// to zero. Scraping vLLM's /metrics all the time would keep the container
// up, so Prometheus only scrapes it during load tests.
//
// No user ids, messages or app data go into these events.
// ─────────────────────────────────────────────────────────────

export interface AgentEvent {
  event: 'agent';
  backend: 'vllm' | 'gemini';
  model: string;
  tier: 'fast' | 'smart' | null;
  voice: boolean;
  /** HTTP status sent to the app. */
  status: number;
  /** Error code sent to the app, if any. */
  error: string | null;
  /** Why the self-hosted model was skipped, e.g. "cold". */
  fallback: string | null;
  smart_limited: boolean;
  /** Self-hosted only: request → first token. */
  ttft_ms: number | null;
  total_ms: number;
  rounds: number | null;
  /** Self-hosted only (Gemini's usage isn't read). */
  prompt_tokens: number | null;
  cached_tokens: number | null;
  completion_tokens: number | null;
  proposals: number;
  invalid_calls: number | null;
}

export interface LokiConfig {
  /** e.g. https://logs-prod-012.grafana.net */
  url?: string;
  /** The numeric Loki user id from the Grafana Cloud portal. */
  user?: string;
  /** An access policy token with logs:write (a Worker secret). */
  token?: string;
}

export function record(ev: AgentEvent, loki: LokiConfig, exec: ExecutionContext): void {
  console.log(JSON.stringify(ev));
  if (!loki.url || !loki.user || !loki.token) return;

  // Few labels (Loki indexes them). Everything else is in the JSON line.
  const body = {
    streams: [
      {
        stream: { app: 'habi', event: ev.event, backend: ev.backend },
        values: [[`${Date.now()}000000`, JSON.stringify(ev)]],
      },
    ],
  };
  exec.waitUntil(
    fetch(`${loki.url.replace(/\/+$/, '')}/loki/api/v1/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Basic ${btoa(`${loki.user}:${loki.token}`)}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    }).then(
      (res) => {
        if (!res.ok) console.warn('Loki push failed', res.status);
      },
      (e) => console.warn('Loki push failed', String(e)),
    ),
  );
}
