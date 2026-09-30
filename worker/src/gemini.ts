// ─────────────────────────────────────────────────────────────
// Shared Gemini bits for the talk agent and transcription.
// ─────────────────────────────────────────────────────────────
import { ApiError, GoogleGenAI } from '@google/genai';

/** Talk-agent models (override with FAST_MODEL / SMART_MODEL in wrangler.jsonc). */
export const DEFAULT_FAST_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_SMART_MODEL = 'gemini-3.8-flash';
/** Transcripts only label the chat bubble, so use the fastest model. */
export const TRANSCRIBE_MODEL = 'gemini-3.5-flash-lite';

/**
 * Lowest thinking level a model supports. Flash-Lite allows 'minimal';
 * gemini-3.8/3.7-flash start at 'low' (https://ai.google.dev/gemini-api/docs/thinking).
 */
export const fastestThinking = (model: string) => (model.includes('flash-lite') ? 'minimal' : 'low');

/** Audio formats the app may send (the app records m4a). */
export const AUDIO_TYPES = ['audio/m4a', 'audio/aac', 'audio/mp4', 'audio/wav', 'audio/webm'];
/** ~90 s at the app's 32 kbps mono AAC, with headroom. */
export const MAX_AUDIO_BASE64 = 1_000_000;

// `create` is overloaded; drop the streaming variant to get the plain interaction.
export type Interaction = Exclude<Awaited<ReturnType<GoogleGenAI['interactions']['create']>>, AsyncIterable<unknown>>;
export type Step = NonNullable<Interaction['steps']>[number];

/** Thrown with an HTTP status + code the Worker passes on to the app. */
export class AgentError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

/**
 * HTTP status of a Gemini SDK error, if it is one. The Interactions API throws
 * its own (unexported) error classes, so check for a numeric `status` too.
 */
export function geminiStatus(e: unknown): number | undefined {
  if (e instanceof ApiError) return e.status;
  const status = (e as { status?: unknown } | null)?.status;
  return typeof status === 'number' ? status : undefined;
}

/** Text the model wrote in this interaction. */
export function textOf(it: Interaction): string {
  const parts: string[] = [];
  for (const step of it.steps ?? []) {
    if (step.type !== 'model_output') continue;
    for (const c of step.content ?? []) if (c.type === 'text' && c.text.trim()) parts.push(c.text.trim());
  }
  return parts.join('\n\n') || it.output_text?.trim() || '';
}

/** Validate an audio payload from the app. */
export function checkAudio(audio: { data?: unknown; mimeType?: unknown }): { data: string; mimeType: string } {
  const data = typeof audio.data === 'string' ? audio.data : '';
  const mimeType = String(audio.mimeType ?? 'audio/m4a');
  if (!data || data.length > MAX_AUDIO_BASE64) throw new AgentError(400, 'invalid-argument', 'Recording is empty or too long.');
  if (!AUDIO_TYPES.includes(mimeType)) throw new AgentError(400, 'invalid-argument', `Unsupported audio type ${mimeType}.`);
  return { data, mimeType };
}
