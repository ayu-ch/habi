// ─────────────────────────────────────────────────────────────
// Task auto-fill powered by Jev (TypeSafe's System One model). Given a
// task title, Jev picks which stat it feeds (a Choice) and how much
// effort it is (a Score), each with a calibrated confidence. The app
// only applies answers above a confidence bar.
//
// API: https://docs.typesafe.ai/api.md
// ─────────────────────────────────────────────────────────────

const ENDPOINT = 'https://api.typesafe.ai/v1/systemone';
const MODEL = 'jev-latest';
export const MAX_TEXT = 300;

// Option keys are the app's stat ids (src/data/seed.ts SEED_STATS).
const STATS: Record<string, string> = {
  kno: 'Knowledge: studying, reading, learning, research, exams, courses',
  cha: 'Charm: social confidence, style and appearance, presenting, networking, dates',
  cou: 'Courage: facing fears, hard conversations, trying something new or risky',
  dil: 'Diligence: chores, admin, errands, work shifts, routines, discipline',
  kin: 'Kindness: helping, caring for or supporting others, volunteering, gifts',
  crf: 'Craft: making things — coding, art, music, cooking, building, repairs',
  ath: 'Athleticism: exercise, sport, gym, running, physical training',
};

const EFFORT = [
  'A token effort: a few minutes',
  'Short and easy: under half an hour',
  'A normal task: about an hour',
  'Demanding: a few hours, or real effort',
  'A whole afternoon or more that really cost something',
];

export interface ChoiceAnswer { type: 'choice'; choice: string; confidence: number }
export interface ScoreAnswer { type: 'score'; score: number; confidence: number }

export interface Classification {
  stat: string;
  statConfidence: number;
  effort: number;
  effortConfidence: number;
  model: string;
  ms: number;
}

/** Thrown with an HTTP status the Worker passes on to the app. */
export class JevError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function ask(body: object, key: string): Promise<Response> {
  const send = () =>
    fetch(ENDPOINT, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
  const res = await send();
  // Rate limited / overloaded: one retry after a short backoff (per the docs).
  if (res.status === 429 || res.status === 529) {
    const after = Number(res.headers.get('retry-after')) || 0.3;
    await new Promise((r) => setTimeout(r, Math.min(after, 2) * 1000));
    return send();
  }
  return res;
}

/**
 * One Jev call: `state` plus named typed questions → typed answers (see
 * https://docs.typesafe.ai/api.md). `ms` is Jev's round trip.
 */
export async function askJev<A>(state: unknown, questions: object, key: string): Promise<{ answers: A; model: string; ms: number }> {
  const started = Date.now();
  let res: Response;
  try {
    res = await ask({ model: MODEL, state, questions }, key);
  } catch (e) {
    console.warn('Jev request failed', String(e));
    throw new JevError(503, 'Jev did not answer.');
  }
  const ms = Date.now() - started;

  if (!res.ok) {
    console.error('Jev error', res.status, (await res.text()).slice(0, 500));
    if (res.status === 429 || res.status === 529) throw new JevError(429, 'Jev is busy.');
    throw new JevError(502, 'Jev request was rejected.');
  }
  const data = (await res.json()) as { model: string; answers: A };
  return { answers: data.answers, model: data.model, ms };
}

export async function classifyTask(title: string, detail: string, key: string): Promise<Classification> {
  const { answers, model, ms } = await askJev<{ stat: ChoiceAnswer; effort: ScoreAnswer }>(
    { task: title, detail },
    {
      stat: {
        type: 'choice',
        instructions: 'This is a task from a personal life tracker. Which personal attribute does doing `task` mainly build?',
        criteria: STATS,
      },
      effort: {
        type: 'score',
        instructions: 'How much time and effort does `task` take?',
        criteria: EFFORT,
      },
    },
    key,
  );
  const { stat, effort } = answers;
  return {
    stat: stat.choice,
    statConfidence: stat.confidence,
    // Score levels are 0-based; the app's effort runs 1–5.
    effort: Math.min(5, Math.max(1, Math.round(effort.score) + 1)),
    effortConfidence: effort.confidence,
    model,
    ms,
  };
}
