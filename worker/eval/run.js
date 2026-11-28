// ─────────────────────────────────────────────────────────────
// Tool-call eval for the TALK agent (cases.json).
//
// Each case is one message against a fixed app state. The runner does what
// the Worker does for a turn: the same system prompt, tools and message
// layout, the same vLLM client (src/llm.ts), and the same checks on every
// call (normalize → resolvePeople → check), with invalid calls sent back to
// the model for up to MAX_ROUNDS. Then it compares the valid calls with
// what the case expects.
//
//   npm run eval                                  # vLLM at $LLM_URL (key: $LLM_API_KEY)
//   npm run eval -- --label int4                  # name the results file
//   npm run eval -- --thinking                    # Qwen3 with thinking on
//   npm run eval -- --target gemini               # Gemini (key: $GEMINI_API_KEY), the baseline
//   npm run eval -- --repeat 3 --only exam-friday,auto-fare
//
// Sampling is the Worker's (temperature 0.7), so results move a little
// between runs. --repeat N runs every case N times.
// Results go to eval/results/<label>-<time>.json.
// ─────────────────────────────────────────────────────────────
const fs = require('fs');
const path = require('path');
const { SYSTEM } = require('./.build/prompt');
const { TOOLS, MAX_ROUNDS, QUEUED, check, normalize, resolvePeople, toolName } = require('./.build/tools');
const { buildMessages, userContent } = require('./.build/messages');
const { complete } = require('./.build/llm');
const { fastestThinking, textOf } = require('./.build/gemini');

// ── Command line ──
function parseArgs(argv) {
  const o = { target: 'vllm', repeat: 1, concurrency: 4, thinking: false, only: null, label: null, url: null, model: null, cases: path.join(__dirname, 'cases.json') };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    if (a === '--target') o.target = val();
    else if (a === '--url') o.url = val();
    else if (a === '--model') o.model = val();
    else if (a === '--thinking') o.thinking = true;
    else if (a === '--repeat') o.repeat = Math.max(1, Number(val()));
    else if (a === '--concurrency') o.concurrency = Math.max(1, Number(val()));
    else if (a === '--only') o.only = val().split(',').map((s) => s.trim());
    else if (a === '--label') o.label = val();
    else if (a === '--cases') o.cases = val();
    else throw new Error(`Unknown option ${a}`);
  }
  if (!['vllm', 'gemini'].includes(o.target)) throw new Error('--target is vllm or gemini');
  return o;
}

// ── Targets: each starts a turn and returns { first(), next(results, tools) } ──
const parseJson = (raw) => {
  try {
    const v = JSON.parse(raw || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
};

/** Qwen3 on vLLM, through the Worker's own client. */
function vllmTarget(cfg, thinking) {
  return {
    name: `vllm ${cfg.model}${thinking ? ' (thinking)' : ''}`,
    start(latest, stats) {
      const messages = buildMessages([], latest);
      const ask = async (tools) => {
        const c = await complete(cfg, { messages, tools, thinking });
        if (stats.ttftMs === null) stats.ttftMs = c.ttftMs;
        stats.prompt += c.usage?.prompt ?? 0;
        stats.cached += c.usage?.cached ?? 0;
        stats.completion += c.usage?.completion ?? 0;
        messages.push({ role: 'assistant', content: c.content || null, ...(c.toolCalls.length ? { tool_calls: c.toolCalls } : {}) });
        return {
          text: c.content.trim(),
          calls: c.toolCalls.map((t) => ({ id: t.id, name: t.function.name, raw: t.function.arguments, args: parseJson(t.function.arguments) })),
        };
      };
      return {
        first: () => ask(true),
        next: (results, tools) => {
          for (const r of results) messages.push({ role: 'tool', tool_call_id: r.call.id, content: r.result });
          return ask(tools);
        },
      };
    },
  };
}

/** Gemini through the Interactions API, called the way the Worker's fallback calls it. */
function geminiTarget(ai, model) {
  const toolDefs = TOOLS.map((t) => ({ type: 'function', ...t }));
  return {
    name: `gemini ${model}`,
    start(latest, stats) {
      let previous;
      const ask = async (input, tools) => {
        const t0 = Date.now();
        const it = await ai.interactions.create(
          {
            model,
            system_instruction: SYSTEM,
            tools: toolDefs,
            input,
            previous_interaction_id: previous,
            generation_config: { thinking_level: fastestThinking(model), tool_choice: tools ? 'auto' : 'none' },
          },
          { maxRetries: 2, timeout: 60_000 },
        );
        // Not streamed, so this is the time to the whole first answer.
        if (stats.ttftMs === null) stats.ttftMs = Date.now() - t0;
        if (it.status === 'failed' || it.status === 'cancelled') throw new Error(`interaction ${it.status}`);
        previous = it.id;
        const calls = (it.steps ?? [])
          .filter((s) => s.type === 'function_call')
          .map((c) => ({ id: c.id, name: c.name, args: c.arguments ?? {}, raw: JSON.stringify(c.arguments ?? {}) }));
        return { text: textOf(it), calls };
      };
      return {
        first: () => ask([{ type: 'user_input', content: [{ type: 'text', text: latest }] }], true),
        next: (results, tools) =>
          ask(
            results.map((r) => ({ type: 'function_result', call_id: r.call.id, name: r.call.name, result: r.result, ...(r.isError ? { is_error: true } : {}) })),
            tools,
          ),
      };
    },
  };
}

// ── One turn, the way selfhosted.ts runs it ──
async function runTurn(target, state, c) {
  const stats = { ttftMs: null, prompt: 0, cached: 0, completion: 0 };
  const t0 = Date.now();
  const proposals = [];
  const rejected = [];
  const replies = [];
  const newBonds = new Set();
  let rounds = 0;
  let note = null;

  const judge = (call) => {
    const reject = (why) => {
      rejected.push({ name: call.name, raw: call.raw.slice(0, 300), why });
      return { call, result: why, isError: true };
    };
    if (!call.args) return reject('The arguments were not a valid JSON object. Call the tool again with valid JSON.');
    const name = toolName(call.name);
    const resolved = resolvePeople(normalize(name, call.args), state, newBonds);
    const err = resolved.error ?? check(name, resolved.args, state, newBonds);
    if (err) return reject(err);
    if (name === 'add_bond') newBonds.add(String(resolved.args.name).toLowerCase());
    proposals.push({ name, input: resolved.args });
    return { call, result: QUEUED, isError: false };
  };

  const base = { id: c.id, lang: c.lang };
  let turn;
  let answer;
  try {
    turn = target.start(userContent(state, c.text, c.last_suggestions ?? null), stats);
    answer = await turn.first();
  } catch (e) {
    return { ...base, ok: false, error: e.reason ?? e.message ?? String(e), problems: [], proposals, rejected, rounds, reply: '', ms: Date.now() - t0, ...stats };
  }
  for (let round = 0; ; round++) {
    rounds = round + 1;
    if (answer.text) replies.push(answer.text);
    if (!answer.calls.length) break;
    const results = answer.calls.map(judge);
    if (!results.some((r) => r.isError) || round + 1 >= MAX_ROUNDS) break;
    try {
      answer = await turn.next(results, round + 2 < MAX_ROUNDS);
    } catch (e) {
      note = `retry failed: ${e.reason ?? e.message ?? e}`; // the Worker keeps what it has, so do the same
      break;
    }
  }
  const problems = score(c, proposals);
  return { ...base, ok: !problems.length, error: null, note, problems, proposals, rejected, rounds, reply: replies.join('\n\n'), ms: Date.now() - t0, ...stats };
}

// ── Scoring ──
const low = (v) => (typeof v === 'string' ? v.trim().toLowerCase() : v);

/** Strings ignore case, lists compare as sets, a key ending in ~ means "contains". */
function argsMatch(want, got) {
  for (const [rawKey, w] of Object.entries(want ?? {})) {
    const contains = rawKey.endsWith('~');
    const key = contains ? rawKey.slice(0, -1) : rawKey;
    const g = got[key];
    if (contains) {
      if (!String(g ?? '').toLowerCase().includes(String(w).toLowerCase())) return false;
    } else if (Array.isArray(w)) {
      if (!Array.isArray(g)) return false;
      const a = new Set(w.map(low));
      const b = new Set(g.map(low));
      if (a.size !== b.size || [...a].some((x) => !b.has(x))) return false;
    } else if (typeof w === 'number') {
      if (Number(g) !== w) return false;
    } else if (low(w) !== low(g)) return false;
  }
  return true;
}

const shown = (want, got) =>
  Object.keys(want ?? {})
    .map((k) => k.replace(/~$/, ''))
    .map((k) => `${k}=${JSON.stringify(got[k])}`)
    .join(' ');

/** Problems with a turn's valid calls, or [] if it passes. */
function score(c, proposals) {
  const left = [...proposals];
  const problems = [];
  for (const e of c.expect) {
    const i = left.findIndex((p) => p.name === e.name && argsMatch(e.args, p.input));
    if (i >= 0) {
      left.splice(i, 1);
      continue;
    }
    const near = left.find((p) => p.name === e.name);
    problems.push(near ? `wrong ${e.name}: got ${shown(e.args, near.input)}, want ${JSON.stringify(e.args)}` : `missing ${e.name} ${JSON.stringify(e.args ?? {})}`);
    if (near) left.splice(left.indexOf(near), 1);
  }
  const forbidden = (p) => (c.forbid ?? []).some((f) => p.name === f.name && argsMatch(f.args, p.input));
  for (const p of proposals) if (forbidden(p)) problems.push(`forbidden ${p.name} ${JSON.stringify(p.input)}`);
  for (const p of left) if (!forbidden(p) && !(c.allow_extra ?? []).includes(p.name)) problems.push(`extra ${p.name} ${JSON.stringify(p.input)}`);
  return problems;
}

// ── Running and reporting ──
async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
        process.stderr.write(out[i].ok ? '.' : out[i].error ? 'E' : 'x');
      }
    }),
  );
  process.stderr.write('\n');
  return out;
}

const pct = (xs, q) => {
  const a = xs.filter((x) => x !== null && x >= 0).sort((p, r) => p - r);
  return a.length ? a[Math.min(a.length - 1, Math.floor(q * a.length))] : null;
};
const ms = (x) => (x === null ? '-' : x >= 1000 ? `${(x / 1000).toFixed(1)} s` : `${Math.round(x)} ms`);

function report(target, cases, trials, repeat) {
  const lines = [`TALK tool-call eval · ${target.name} · ${cases.length} cases × ${repeat}`, ''];
  for (const c of cases) {
    const ts = trials.filter((t) => t.id === c.id);
    const passed = ts.filter((t) => t.ok).length;
    const mark = passed === ts.length ? 'PASS' : passed ? 'SOME' : 'FAIL';
    lines.push(`${mark}  ${c.id.padEnd(20)} ${c.lang}  ${repeat > 1 ? `${passed}/${ts.length}  ` : ''}${ms(pct(ts.map((t) => t.ms), 0.5)).padStart(7)}`);
    const bad = ts.find((t) => !t.ok);
    if (bad) {
      for (const p of bad.error ? [`error: ${bad.error}`] : bad.problems) lines.push(`        ${p}`);
      for (const r of bad.rejected) lines.push(`        rejected ${r.name}: ${r.why}`);
      if (bad.reply) lines.push(`        reply: ${bad.reply.replace(/\s+/g, ' ').slice(0, 140)}`);
    }
  }
  const rate = (ts) => `${ts.filter((t) => t.ok).length}/${ts.length}`;
  const byLang = [...new Set(cases.map((c) => c.lang))].map((l) => `${l} ${rate(trials.filter((t) => t.lang === l))}`);
  const ok = trials.filter((t) => t.ok).length;
  const fine = trials.filter((t) => !t.error);
  const sum = (k) => fine.reduce((s, t) => s + t[k], 0);
  lines.push(
    '',
    `passed ${ok}/${trials.length} (${((100 * ok) / trials.length).toFixed(1)}%)   ${byLang.join('   ')}`,
    `turn latency p50 ${ms(pct(fine.map((t) => t.ms), 0.5))}, p95 ${ms(pct(fine.map((t) => t.ms), 0.95))}   first token p50 ${ms(pct(fine.map((t) => t.ttftMs), 0.5))}`,
    `invalid calls ${fine.reduce((s, t) => s + t.rejected.length, 0)} in ${fine.filter((t) => t.rejected.length).length} turns (sent back to the model)   errors ${trials.length - fine.length}`,
  );
  if (sum('prompt')) {
    const n = fine.length;
    lines.push(`tokens per turn: prompt ${Math.round(sum('prompt') / n)} (cached ${Math.round(sum('cached') / n)}), completion ${Math.round(sum('completion') / n)}`);
  }
  return lines.join('\n');
}

async function waitForHealth(url, maxMs = 15 * 60_000) {
  const t0 = Date.now();
  let tries = 0;
  while (Date.now() - t0 < maxMs) {
    try {
      const r = await fetch(`${url.replace(/\/+$/, '')}/health`, { signal: AbortSignal.timeout(60_000) });
      if (r.ok) {
        if (tries) process.stderr.write(` up after ${ms(Date.now() - t0)}\n`);
        return;
      }
    } catch {
      // still starting
    }
    if (!tries++) process.stderr.write('waiting for the server (a cold start takes a few minutes) ');
    process.stderr.write('.');
    await new Promise((r) => setTimeout(r, 5000));
  }
  throw new Error(`${url}/health did not answer within ${maxMs / 60_000} min`);
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const file = JSON.parse(fs.readFileSync(o.cases, 'utf8'));
  const cases = o.only ? file.cases.filter((c) => o.only.includes(c.id)) : file.cases;
  if (!cases.length) throw new Error('No cases selected.');

  let target;
  if (o.target === 'vllm') {
    const url = o.url ?? process.env.LLM_URL;
    const key = process.env.LLM_API_KEY;
    if (!url || !key) throw new Error('Set LLM_URL and LLM_API_KEY (the Modal URL and the habi-llm secret), or pass --url.');
    await waitForHealth(url);
    // Long timeouts: the eval waits out a slow answer instead of falling back.
    target = vllmTarget({ url, key, model: o.model ?? process.env.LLM_MODEL ?? 'qwen3-8b', firstTokenMs: 120_000, totalMs: 300_000 }, o.thinking);
  } else {
    const key = process.env.GEMINI_API_KEY;
    if (!key) throw new Error('Set GEMINI_API_KEY.');
    const { GoogleGenAI } = require('@google/genai');
    target = geminiTarget(new GoogleGenAI({ apiKey: key }), o.model ?? 'gemini-3.5-flash-lite');
  }

  const jobs = cases.flatMap((c) => Array.from({ length: o.repeat }, () => c));
  const trials = await pool(jobs, o.concurrency, (c) => runTurn(target, file.state, c));
  console.log(report(target, cases, trials, o.repeat));

  const dir = path.join(__dirname, 'results');
  fs.mkdirSync(dir, { recursive: true });
  const label = (o.label ?? target.name).replace(/[^a-z0-9.]+/gi, '-').toLowerCase();
  const out = path.join(dir, `${label}-${new Date().toISOString().slice(0, 16).replace(/:/g, '')}.json`);
  fs.writeFileSync(out, JSON.stringify({ target: target.name, options: o, when: new Date().toISOString(), trials }, null, 2));
  console.log(`\nsaved ${path.relative(process.cwd(), out)}`);
  if (trials.every((t) => t.error)) process.exitCode = 1;
}

module.exports = { argsMatch, score, runTurn, vllmTarget, geminiTarget, report };
if (require.main === module) {
  main().catch((e) => {
    console.error(e.message ?? e);
    process.exit(1);
  });
}
