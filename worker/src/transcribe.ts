// ─────────────────────────────────────────────────────────────
// Speech-to-text for voice messages: gives Jev text to route on, the fast
// model its input, and the chat bubble what you said.
// ─────────────────────────────────────────────────────────────
import { GoogleGenAI } from '@google/genai';
import { fastestThinking, geminiStatus, TRANSCRIBE_MODEL, textOf } from './gemini';

const INSTRUCTION =
  'Transcribe the speech in this recording exactly as spoken, in the language spoken. ' +
  'Output only the transcript as plain text — no quotes, labels, timestamps or commentary. ' +
  'If there is no intelligible speech, output nothing.';

/** The transcript, or "" if it fails — a missing transcript never blocks the reply. */
export async function transcribe(ai: GoogleGenAI, audio: { data: string; mimeType: string }): Promise<string> {
  try {
    const it = await ai.interactions.create({
      model: TRANSCRIBE_MODEL,
      store: false, // one-off: nothing to continue later
      input: [
        { type: 'text', text: INSTRUCTION },
        { type: 'audio', data: audio.data, mime_type: audio.mimeType },
      ],
      generation_config: { thinking_level: fastestThinking(TRANSCRIBE_MODEL) },
    }, { maxRetries: 0 }); // a missing transcript is fine; don't stall on retries
    return textOf(it);
  } catch (e) {
    console.error('Gemini transcribe error', geminiStatus(e), String(e));
    return '';
  }
}
