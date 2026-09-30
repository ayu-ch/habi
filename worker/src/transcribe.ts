// ─────────────────────────────────────────────────────────────
// Speech-to-text for the TALK mic button: the app records a short clip
// and sends it here; Gemini returns just the words that were said. The
// text goes into the message box for the user to check before sending.
// ─────────────────────────────────────────────────────────────
import { ApiError, GoogleGenAI } from '@google/genai';
import { AgentError, MODEL, textOf, type Interaction } from './agent';

/** ~90 s at the app's 32 kbps mono AAC, with headroom. */
const MAX_BASE64 = 1_000_000;
const MIME_TYPES = ['audio/m4a', 'audio/aac', 'audio/mp4', 'audio/wav', 'audio/webm'];

const INSTRUCTION =
  'Transcribe the speech in this recording exactly as spoken, in the language spoken. ' +
  'Output only the transcript as plain text — no quotes, labels, timestamps or commentary. ' +
  'If there is no intelligible speech, output nothing.';

export async function transcribe(body: { audio?: unknown; mimeType?: unknown }, apiKey: string): Promise<{ text: string }> {
  const audio = typeof body.audio === 'string' ? body.audio : '';
  const mimeType = String(body.mimeType ?? 'audio/m4a');
  if (!audio || audio.length > MAX_BASE64) throw new AgentError(400, 'invalid-argument', 'Recording is empty or too long.');
  if (!MIME_TYPES.includes(mimeType)) throw new AgentError(400, 'invalid-argument', `Unsupported audio type ${mimeType}.`);

  const ai = new GoogleGenAI({ apiKey });
  let it: Interaction;
  try {
    it = await ai.interactions.create({
      model: MODEL,
      store: false, // one-off: nothing to continue later
      input: [
        { type: 'text', text: INSTRUCTION },
        { type: 'audio', data: audio, mime_type: mimeType },
      ],
      generation_config: { thinking_level: 'minimal' },
    });
  } catch (e) {
    if (e instanceof ApiError) {
      console.error('Gemini transcribe error', e.status, e.message);
      if (e.status === 429) throw new AgentError(429, 'resource-exhausted', 'Busy — try again in a moment.');
      throw new AgentError(503, 'unavailable', 'Could not transcribe. Try again.');
    }
    throw e;
  }
  return { text: textOf(it) };
}
