// ─────────────────────────────────────────────────────────────
// Jev routes each TALK message to the right Gemini model: quick,
// single-change messages to the fast model, anything that needs
// planning or judgement to the smart one. Jev answers in ~0.2 s with a
// calibrated confidence; when it isn't sure, we pick the smart model.
// (TypeSafe's "intent routing" pattern: docs.typesafe.ai/patterns/intent-routing)
// ─────────────────────────────────────────────────────────────
import { askJev, type ChoiceAnswer } from './jev';

export type Tier = 'fast' | 'smart';

export interface Route {
  tier: Tier;
  /** Jev's confidence in its choice (0–1); null when Jev wasn't used. */
  confidence: number | null;
  /** Jev round trip in ms; null when Jev wasn't used. */
  ms: number | null;
  /** Why this tier, for logs. */
  reason: 'jev' | 'unsure' | 'no-key' | 'jev-error' | 'no-text';
}

/** Below this, Jev's pick isn't trusted and the smart model is used. */
const MIN_CONFIDENCE = 0.4;

const CRITERIA = {
  fast:
    'A quick, concrete request about one or two things: add, move, rename, complete or cancel a task, event or expense; ' +
    'a short correction to what was just proposed ("no, make it 6pm"); a yes/no; a greeting or thanks.',
  smart:
    'Needs planning, judgement or several steps: plan a day or week, a daily recall describing how a day went, ' +
    'a debrief or review, advice, many changes or people at once, or a vague or open-ended request.',
};

export async function route(text: string, jevKey: string | undefined): Promise<Route> {
  if (!text.trim()) return { tier: 'smart', confidence: null, ms: null, reason: 'no-text' };
  if (!jevKey) return { tier: 'smart', confidence: null, ms: null, reason: 'no-key' };
  try {
    const { answers, ms } = await askJev<{ tier: ChoiceAnswer }>(
      { message: text.slice(0, 2000) },
      {
        tier: {
          type: 'choice',
          instructions: 'A user said `message` to the assistant in their life-tracker app. How much thinking does answering it need?',
          criteria: CRITERIA,
        },
      },
      jevKey,
    );
    const { choice, confidence } = answers.tier;
    if (confidence < MIN_CONFIDENCE) return { tier: 'smart', confidence, ms, reason: 'unsure' };
    return { tier: choice === 'fast' ? 'fast' : 'smart', confidence, ms, reason: 'jev' };
  } catch (e) {
    console.warn('Jev routing failed; using smart model', String(e));
    return { tier: 'smart', confidence: null, ms: null, reason: 'jev-error' };
  }
}
