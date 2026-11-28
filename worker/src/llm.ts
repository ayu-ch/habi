// ─────────────────────────────────────────────────────────────
// Client for the self-hosted model: vLLM's OpenAI-compatible
// /v1/chat/completions on Modal (serve/llm.py).
//
// It streams, for two reasons. The time to the first streamed token is
// the TTFT the Worker logs. And a missing first token is how a cold start
// shows up: Modal holds the request while a container boots, so if no
// token arrives within `firstTokenMs` the call gives up and the caller
// answers from Gemini instead.
// ─────────────────────────────────────────────────────────────
import type { Message, ToolCall } from './messages';
import { OPENAI_TOOLS } from './messages';

export interface LlmConfig {
  /** Base URL, e.g. https://<workspace>--habi-llm-fp8-serve.modal.run */
  url: string;
  key: string;
  /** The served model name (serve/llm.py SERVED_NAME). */
  model: string;
  /** Give up if no token has streamed by then (cold start, or a queue). */
  firstTokenMs: number;
  /** Give up on the whole reply after this. */
  totalMs: number;
}

export interface Completion {
  content: string;
  toolCalls: ToolCall[];
  finishReason: string | null;
  /** Request sent → first streamed token (reply, thinking or tool call). */
  ttftMs: number;
  totalMs: number;
  usage: { prompt: number; completion: number; cached: number } | null;
}

/**
 * Why a call failed. `cold`: no response at all in time (a container is
 * starting). `slow`: the server answered but no token came in time.
 */
export type LlmFailure = 'cold' | 'slow' | 'timeout' | 'network' | 'http' | 'bad-stream';

export class LlmError extends Error {
  constructor(public kind: LlmFailure, public status: number | null, message: string) {
    super(message);
  }
  /** Short label for logs, e.g. "cold" or "http-503". */
  get reason(): string {
    return this.kind === 'http' ? `http-${this.status}` : this.kind;
  }
}

interface StreamChunk {
  choices?: {
    delta?: {
      content?: string | null;
      reasoning?: string | null;
      reasoning_content?: string | null;
      tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[];
    };
    finish_reason?: string | null;
  }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } | null } | null;
}

export interface CompleteOptions {
  messages: Message[];
  /** false: the model must answer in text (the last round of a turn). */
  tools: boolean;
  /** Qwen3's thinking mode. Off for the fast tier. */
  thinking: boolean;
}

export async function complete(cfg: LlmConfig, opts: CompleteOptions): Promise<Completion> {
  const started = Date.now();
  const ctrl = new AbortController();
  let abortedFor: LlmFailure | null = null;
  const abort = (why: LlmFailure) => {
    abortedFor = why;
    ctrl.abort();
  };
  let gotHeaders = false;
  const firstTimer = setTimeout(() => abort(gotHeaders ? 'slow' : 'cold'), cfg.firstTokenMs);
  const totalTimer = setTimeout(() => abort('timeout'), cfg.totalMs);
  const failed = (e: unknown) => (abortedFor ? new LlmError(abortedFor, null, `No answer in time (${abortedFor}).`) : e);

  try {
    let res: Response;
    try {
      res = await fetch(`${cfg.url.replace(/\/+$/, '')}/v1/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: cfg.model,
          messages: opts.messages,
          tools: OPENAI_TOOLS,
          tool_choice: opts.tools ? 'auto' : 'none',
          stream: true,
          stream_options: { include_usage: true },
          // Qwen3's recommended sampling for each mode.
          ...(opts.thinking
            ? { temperature: 0.6, top_p: 0.95, top_k: 20, max_tokens: 4096 }
            : { temperature: 0.7, top_p: 0.8, top_k: 20, max_tokens: 1024 }),
          chat_template_kwargs: { enable_thinking: opts.thinking },
        }),
        signal: ctrl.signal,
      });
    } catch (e) {
      throw abortedFor ? failed(e) : new LlmError('network', null, String(e));
    }
    gotHeaders = true;
    if (!res.ok || !res.body) {
      const detail = (await res.text().catch(() => '')).slice(0, 300);
      throw new LlmError('http', res.status, `vLLM answered ${res.status}: ${detail}`);
    }

    let content = '';
    let finishReason: string | null = null;
    let usage: Completion['usage'] = null;
    let ttftMs = -1;
    const calls: { id: string; name: string; args: string }[] = [];

    const onChunk = (chunk: StreamChunk) => {
      if (chunk.usage) {
        usage = {
          prompt: chunk.usage.prompt_tokens ?? 0,
          completion: chunk.usage.completion_tokens ?? 0,
          cached: chunk.usage.prompt_tokens_details?.cached_tokens ?? 0,
        };
      }
      const choice = chunk.choices?.[0];
      if (!choice) return;
      if (choice.finish_reason) finishReason = choice.finish_reason;
      const d = choice.delta ?? {};
      if (ttftMs < 0 && (d.content || d.reasoning || d.reasoning_content || d.tool_calls?.length)) {
        ttftMs = Date.now() - started;
        clearTimeout(firstTimer);
      }
      if (d.content) content += d.content;
      for (const tc of d.tool_calls ?? []) {
        const i = tc.index ?? calls.length;
        const c = (calls[i] ??= { id: '', name: '', args: '' });
        if (tc.id) c.id = tc.id;
        if (tc.function?.name && !c.name) c.name = tc.function.name;
        if (tc.function?.arguments) c.args += tc.function.arguments;
      }
    };

    // Server-sent events: lines of `data: {json}`, ending with `data: [DONE]`.
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = '';
    let done = false;
    try {
      while (!done) {
        const { value, done: end } = await reader.read();
        if (end) break;
        buf += value;
        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') {
            done = true;
            break;
          }
          try {
            onChunk(JSON.parse(data) as StreamChunk);
          } catch {
            throw new LlmError('bad-stream', null, `Unreadable stream chunk: ${data.slice(0, 200)}`);
          }
        }
      }
    } catch (e) {
      throw e instanceof LlmError ? e : failed(e);
    }

    return {
      content,
      toolCalls: calls
        .filter((c) => c && c.name)
        .map((c, i) => ({ id: c.id || `call_${i}_${crypto.randomUUID().slice(0, 8)}`, type: 'function' as const, function: { name: c.name, arguments: c.args || '{}' } })),
      finishReason,
      ttftMs: ttftMs < 0 ? Date.now() - started : ttftMs,
      totalMs: Date.now() - started,
      usage,
    };
  } finally {
    clearTimeout(firstTimer);
    clearTimeout(totalTimer);
  }
}
