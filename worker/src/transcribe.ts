// ─────────────────────────────────────────────────────────────
// Speech-to-text for the chat bubble of a voice message. The agent hears
// the audio itself; this runs alongside it only so the chat can show
// what you said, so it adds no waiting.
// ─────────────────────────────────────────────────────────────
import { GoogleGenAI } from '@google/genai';
import { geminiStatus, MODEL, textOf } from './gemini';

const INSTRUCTION =
  'Transcribe the speech in this recording exactly as spoken, in the language spoken. ' +
  'Output only the transcript as plain text — no quotes, labels, timestamps or commentary. ' +
  'If there is no intelligible speech, output nothing.';

/** The transcript, or "" if it fails — a missing transcript never blocks the reply. */
export async function transcribe(ai: GoogleGenAI, audio: { data: string; mimeType: string }): Promise<string> {
  try {
    const it = await ai.interactions.create({
      model: MODEL,
      store: false, // one-off: nothing to continue later
      input: [
        { type: 'text', text: INSTRUCTION },
        { type: 'audio', data: audio.data, mime_type: audio.mimeType },
      ],
      // gemini-3.8-flash supports low/medium/high thinking (no 'minimal').
      generation_config: { thinking_level: 'low' },
    });
    return textOf(it);
  } catch (e) {
    console.error('Gemini transcribe error', geminiStatus(e), String(e));
    return '';
  }
}
