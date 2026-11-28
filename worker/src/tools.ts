// ─────────────────────────────────────────────────────────────
// The talk agent's tools. Every tool is a PROPOSAL: nothing here writes
// data. The app shows each call as a card and applies it only after the
// user confirms. `normalize` fills in fields the model left out, and
// `check` validates a call against the app state the client sent, so the
// model hears about bad dates / unknown people right away and can fix
// them in the same turn.
// ─────────────────────────────────────────────────────────────

/** Model calls per user message (more than one only when a call needs fixing). */
export const MAX_ROUNDS = 4;
/** The tool result the model gets for a valid call. */
export const QUEUED = 'Queued for the user to confirm.';

/** What the client sends as `state` (see src/agent/snapshot.ts in the app). */
export interface AppState {
  today: string; // YYYY-MM-DD
  bonds: { name: string }[];
  groups?: { name: string; members: string[] }[];
  tasks: { id: string; done?: boolean }[];
  [k: string]: unknown;
}

interface ToolDef {
  name: string;
  description: string;
  parameters: { type: 'object'; properties: Record<string, { type: string; [k: string]: unknown }>; required: string[] };
}

const STATS = ['kno', 'cha', 'cou', 'dil', 'kin', 'crf', 'ath'];
const SLOTS = ['morning', 'afternoon', 'evening'];
const KINDS = ['EXAM', 'DUE', 'EVENT'];
const CATS = ['WAGE', 'FOOD', 'TRANSIT', 'RENT', 'GEAR', 'GIFT'];
const MEMORY_KINDS = ['hangout', 'message'];

/** Fields that must be one of a fixed set, per tool. */
const ENUMS: Record<string, Record<string, string[]>> = {
  add_task: { slot: SLOTS, stat: STATS },
  edit_task: { slot: SLOTS, stat: STATS },
  add_event: { kind: KINDS },
  add_money: { category: CATS },
  log_memory: { kind: MEMORY_KINDS },
};

const obj = (properties: ToolDef['parameters']['properties']): ToolDef['parameters'] => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
});

const date = { type: 'string', description: 'YYYY-MM-DD.' };
const people = { type: 'array', items: { type: 'string' }, description: 'Exact bond names from app_state (or ones proposed with add_bond this turn). Empty if nobody.' };

export const TOOLS: ToolDef[] = [
  {
    name: 'add_task',
    description: 'Propose a planned task on a day and time slot. Use for anything the user intends to do.',
    parameters: obj({
      title: { type: 'string', description: 'Short, imperative. e.g. "Gym — legs".' },
      note: { type: 'string', description: 'Optional detail, "" if none.' },
      date,
      slot: { type: 'string', enum: SLOTS, description: 'morning 06–12, afternoon 12–18, evening 18–24 (before 06 counts as morning).' },
      time: { type: 'string', description: 'Clock time "HH:MM" (24h) if the user gave one, else "".' },
      stat: { type: 'string', enum: STATS, description: 'Stat it feeds: kno knowledge, cha charm, cou courage, dil diligence, kin kindness, crf craft, ath athleticism.' },
      effort: { type: 'integer', description: 'How much it is worth, 1–5. 2 is a normal task.' },
      people,
      money: { type: 'integer', description: 'Yen it moves when completed: negative spends, positive earns, 0 none.' },
    }),
  },
  {
    name: 'edit_task',
    description:
      'Propose changing an existing task in app_state.tasks (reschedule, rename, change people, etc.). ' +
      'Include ONLY the fields that change; leave the others out.',
    parameters: {
      type: 'object',
      properties: {
        task_id: { type: 'string', description: 'id from app_state.tasks.' },
        title: { type: 'string' },
        note: { type: 'string' },
        date,
        slot: { type: 'string', enum: SLOTS, description: 'Change together with time when the time moves to another part of the day.' },
        time: { type: 'string', description: 'New clock time "HH:MM" (24h).' },
        stat: { type: 'string', enum: STATS },
        effort: { type: 'integer', description: '1–5.' },
        people: { type: 'array', items: { type: 'string' }, description: 'The FULL new list of people (exact bond names).' },
        money: { type: 'integer', description: 'New yen amount: negative spends, positive earns.' },
      },
      required: ['task_id'],
    },
  },
  {
    name: 'withdraw_proposal',
    description:
      'Withdraw one of your earlier proposals the user has NOT applied yet (listed under "unreviewed" in <last_suggestions> with a ref), ' +
      'e.g. when they correct it. Then propose the corrected version.',
    parameters: obj({ ref: { type: 'string', description: 'The ref shown in <last_suggestions>.' } }),
  },
  {
    name: 'complete_task',
    description: 'Propose marking an existing, not-yet-done task as done (grants its stat, money and bond points).',
    parameters: obj({ task_id: { type: 'string', description: 'id from app_state.tasks.' } }),
  },
  {
    name: 'add_event',
    description: 'Propose a calendar marker: an exam, a deadline, or a fixed event.',
    parameters: obj({
      title: { type: 'string' },
      date,
      time: { type: 'string', description: '"HH:MM" or "" if unknown.' },
      kind: { type: 'string', enum: KINDS },
      note: { type: 'string', description: '"" if none.' },
    }),
  },
  {
    name: 'add_money',
    description: 'Propose a wallet ledger entry for money already spent or received today (not tied to a task).',
    parameters: obj({
      label: { type: 'string' },
      amount: { type: 'integer', description: 'Yen. Negative = spent, positive = received.' },
      category: { type: 'string', enum: CATS },
    }),
  },
  {
    name: 'log_memory',
    description: 'Propose a moment with one or more people for their bond timeline. Deepens the bond. Use during recall when the user spent time with or messaged someone.',
    parameters: obj({
      people,
      beat: { type: 'string', description: 'One vivid past-tense line, e.g. "Matcha at Kissa Tomo; she told me about the Osaka move."' },
      kind: { type: 'string', enum: MEMORY_KINDS },
    }),
  },
  {
    name: 'remember_fact',
    description: 'Propose saving a lasting fact about a person (preferences, plans, birthdays) so later planning can use it.',
    parameters: obj({
      person: { type: 'string', description: 'Exact bond name.' },
      fact: { type: 'string', description: 'Short and specific, e.g. "Moving to Osaka in December".' },
    }),
  },
  {
    name: 'write_journal',
    description: "Propose a journal entry for a day: what actually happened, in the user's first person, concise.",
    parameters: obj({
      date,
      text: { type: 'string' },
      people,
      task_id: { type: 'string', description: 'Related task id, or "".' },
    }),
  },
  {
    name: 'add_bond',
    description: 'Propose tracking a new person the user clearly wants as a bond.',
    parameters: obj({
      name: { type: 'string' },
      role: { type: 'string', description: 'What they are to the user, e.g. "Climbing partner". "" if unknown.' },
    }),
  },
];

/** UTC ms for a real "YYYY-MM-DD" date, or null (rejects 2026-02-31). */
function realDate(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(t).toISOString().slice(0, 10) === s ? t : null;
}

/** Tool name without a namespace some models add ("default_api:add_task" → "add_task"). */
export const toolName = (name: string) => name.replace(/^.*:/, '');

/** The slot a clock time falls in: morning before 12 (incl. before 06), afternoon 12–18, evening 18+. */
export function slotOf(time: string): string | null {
  const m = /^([01]\d|2[0-3]):[0-5]\d$/.exec(time);
  if (!m) return null;
  const h = Number(m[1]);
  return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening';
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const firstName = (s: string) => norm(s).split(' ')[0];
/** "the Lab group" → "lab" — how people tend to say group names. */
const groupKey = (s: string) => norm(s).replace(/^the /, '').replace(/ (group|crew|gang|squad)$/, '');

/**
 * Map the people the model named to exact bond names: exact name, then a
 * group (expanded to its members), then a unique first-name match in
 * either direction ("Ren" ↔ "Ren Amamiya"). Ambiguous names are reported
 * so the model asks the user instead of guessing; unknown names are left
 * for check() to reject.
 */
export function resolvePeople(
  args: Record<string, unknown>,
  state: AppState,
  newBonds: Set<string>,
): { args: Record<string, unknown>; error: string | null } {
  const bonds = state.bonds.map((b) => b.name);
  const ambiguous: string[] = [];

  const resolveOne = (raw: string): string[] => {
    const n = norm(raw);
    const exact = bonds.find((b) => norm(b) === n);
    if (exact) return [exact];
    if (newBonds.has(n)) return [raw.trim()];
    const group = (state.groups ?? []).find((g) => groupKey(g.name) === groupKey(raw));
    if (group?.members.length) return group.members;
    const byFirst = bonds.filter((b) => (n.includes(' ') ? norm(b) === firstName(n) : firstName(b) === n));
    if (byFirst.length === 1) return byFirst;
    if (byFirst.length > 1) ambiguous.push(`"${raw}" could be ${byFirst.join(' or ')}`);
    return [raw];
  };

  const out = { ...args };
  if (Array.isArray(args.people)) out.people = [...new Set((args.people as string[]).flatMap(resolveOne))];
  if (typeof args.person === 'string' && args.person) {
    const r = resolveOne(args.person);
    if (r.length > 1 && !ambiguous.length) ambiguous.push(`"${args.person}" is a group — facts are about one person`);
    out.person = r[0];
  }
  return { args: out, error: ambiguous.length ? `${ambiguous.join('; ')}. Ask the user which one they mean.` : null };
}

/** Fill in fields the model omitted ("" / 0 / []), so the app always gets complete inputs. */
export function normalize(name: string, args: Record<string, unknown>): Record<string, unknown> {
  const def = TOOLS.find((t) => t.name === name);
  if (!def) return args;
  const out: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(def.parameters.properties)) {
    const v = args[key];
    if (name === 'edit_task' && key !== 'task_id') {
      // Partial update: keep only fields actually being changed. Blank /
      // zero / empty-list values are treated as "unchanged", so a model that
      // fills every field can't wipe a task by accident.
      if (v == null || v === '' || (Array.isArray(v) && !v.length) || (schema.type === 'integer' && !Number(v))) continue;
    }
    if (schema.type === 'array') out[key] = Array.isArray(v) ? v.map(String) : [];
    else if (schema.type === 'integer') out[key] = Number.isFinite(Number(v)) ? Math.round(Number(v)) : 0;
    else out[key] = v == null ? '' : String(v);
  }
  if (name === 'add_task' && !out.effort) out.effort = 2;
  // A clock time decides the slot, whatever the model said (19:00 is evening).
  if ((name === 'add_task' || name === 'edit_task') && typeof out.time === 'string') {
    const slot = slotOf(out.time);
    if (slot) out.slot = slot;
  }
  return out;
}

/** Validate one (normalized) call. Returns an error message for the model, or null if OK. */
export function check(name: string, input: Record<string, unknown>, state: AppState, newBonds: Set<string>): string | null {
  if (!TOOLS.some((t) => t.name === name)) return `Unknown tool "${name}".`;

  for (const [key, allowed] of Object.entries(ENUMS[name] ?? {})) {
    if (key in input && !allowed.includes(String(input[key]))) return `"${key}" must be one of: ${allowed.join(', ')}.`;
  }
  if ((name === 'add_task' || name === 'edit_task') && 'effort' in input && (Number(input.effort) < 1 || Number(input.effort) > 5)) {
    return 'effort must be 1–5.';
  }
  if (name === 'withdraw_proposal' && !String(input.ref).trim()) return '"ref" can\'t be empty.';

  const known = new Set([...state.bonds.map((b) => b.name.toLowerCase()), ...newBonds]);
  const unknownPeople = (list: unknown) =>
    (Array.isArray(list) ? list : [list]).filter((p) => typeof p === 'string' && !known.has(p.toLowerCase()));

  if ('date' in input) {
    const d = String(input.date);
    const t = realDate(d);
    if (t === null) return `Bad date "${d}"; use a real YYYY-MM-DD date.`;
    const span = (t - (realDate(state.today) ?? t)) / 86_400_000;
    if (span < -366 || span > 731) return `${d} is too far from today (${state.today}); ask the user to confirm the date.`;
  }
  if ('time' in input && input.time !== '' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(input.time))) {
    return `Bad time "${String(input.time)}"; use 24h "HH:MM" or "".`;
  }
  const missing = unknownPeople(input.people ?? input.person ?? []);
  if (missing.length) {
    return `Unknown people: ${missing.join(', ')}. Use exact names from app_state.bonds, propose add_bond first, or ask the user who they mean.`;
  }
  if (name === 'complete_task' || name === 'edit_task' || (name === 'write_journal' && input.task_id)) {
    const task = state.tasks.find((t) => t.id === input.task_id);
    if (!task) return `No task with id "${String(input.task_id)}" in app_state.tasks.`;
    if (name === 'edit_task') {
      if (task.done) return 'That task is already done — it can\'t be edited. Ask the user to undo it first.';
      if (Object.keys(input).length === 1) return 'Nothing to change: include the fields that change.';
    }
  }
  const required = { add_task: 'title', add_event: 'title', add_money: 'label', log_memory: 'beat', remember_fact: 'fact', write_journal: 'text', add_bond: 'name' }[name];
  if (required && !String(input[required]).trim()) return `"${required}" can't be empty.`;
  if (name === 'add_money' && !input.amount) return 'Amount must be non-zero.';
  return null;
}
