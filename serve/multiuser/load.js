// Many simulated habi users talking at once, or the 26-case accuracy check.
// Uses the Worker's own prompt, tools, message layout and vLLM client.
//
//   node load.js --mode cascade --llm URL --asr URL --users 1,4,8 --seconds 75 --out DIR --label base
//   node load.js --mode omni    --llm URL --eval 2 --out DIR --label omni
//
// cascade: speech -> Qwen3-ASR -> Qwen3-8B. omni: the model hears the audio itself.
// Each user has their own app state and a chat that grows, waits ~5 s between
// messages, and only speaks again once habi has answered (a closed loop).
const fs = require('fs');
const path = require('path');
const { AsyncLocalStorage } = require('async_hooks');
const EVAL = process.env.HABI_EVAL ?? path.join(__dirname, '../../worker/eval');
const { buildMessages, trimHistory, userContent } = require(`${EVAL}/.build/messages`);
const { complete } = require(`${EVAL}/.build/llm`);
const { QUEUED } = require(`${EVAL}/.build/tools`);
const { runTurn, report } = require(`${EVAL}/run`);

const o = { mode: 'cascade', llm: '', asr: '', users: '', seconds: '75', think: '5', eval: '0', typed: '0', audio: path.join(__dirname, 'audio'), out: '.', label: 'run', stop: '15' };
for (let i = 2; i < process.argv.length; i += 2) {
  const k = process.argv[i].replace(/^--/, '');
  if (!(k in o) || process.argv[i + 1] === undefined) throw new Error(`bad option ${process.argv[i]}`);
  o[k] = process.argv[i + 1];
}
const KEY = process.env.VLLM_API_KEY ?? 'none';
const spec = JSON.parse(fs.readFileSync(`${EVAL}/cases.json`));
const wav = Object.fromEntries(spec.cases.map((c) => [c.id, `data:audio/wav;base64,${fs.readFileSync(`${o.audio}/${c.id}.wav`).toString('base64')}`]));
const cfg = { url: o.llm, key: KEY, model: o.mode === 'omni' ? 'omni' : 'qwen3-8b', firstTokenMs: 90_000, totalMs: 120_000 };

// The Worker's client sends no session header, so add it here for the router.
const session = new AsyncLocalStorage();
const realFetch = globalThis.fetch;
globalThis.fetch = (url, init = {}) => {
  const id = session.getStore();
  return realFetch(url, id ? { ...init, headers: { ...init.headers, 'X-Session-ID': id } } : init);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Seeded, so every setup sees the same users saying the same things. */
const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const pct = (xs, q) => {
  const a = [...xs].sort((x, y) => x - y);
  return a.length ? a[Math.max(0, Math.ceil(q * a.length) - 1)] : null;
};

async function hear(id) {
  const r = await fetch(`${o.asr}/v1/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: 'asr', temperature: 0, max_tokens: 200, messages: [{ role: 'user', content: [{ type: 'audio_url', audio_url: { url: wav[id] } }] }] }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!r.ok) throw new Error(`asr ${r.status}: ${(await r.text()).slice(0, 200)}`);
  // Qwen3-ASR answers "language English<asr_text>the words".
  return (await r.json()).choices[0].message.content.split('<asr_text>').pop().trim();
}
/** The newest user turn: the transcript, or the audio itself for omni. */
function latest(state, id, words, last) {
  if (o.mode === 'cascade') return userContent(state, words, last, 'transcribed');
  return [{ type: 'text', text: userContent(state, '', last, 'attached') }, { type: 'audio_url', audio_url: { url: wav[id] } }];
}

/** Each user gets their own state: same shape, different content. */
function stateFor(u, rand) {
  const s = structuredClone(spec.state);
  s.wallet = 1000 + Math.floor(rand() * 90_000);
  for (const b of s.bonds) b.notes = [...(b.notes ?? []), `Note ${u}-${Math.floor(rand() * 1e6)}`];
  return s;
}

async function user(u, n, until, rows) {
  const rand = rng(1000 * n + u);
  const state = stateFor(u, rand);
  let history = [];
  await sleep(rand() * Number(o.think) * 1000);
  while (Date.now() < until) {
    const c = spec.cases[Math.floor(rand() * spec.cases.length)];
    const row = { u, id: c.id, t: Date.now(), history: history.length };
    try {
      const words = o.mode === 'cascade' ? await hear(c.id) : c.text;
      row.asrMs = Date.now() - row.t;
      const a = await complete(cfg, { messages: buildMessages(trimHistory(history), latest(state, c.id, words, null)), tools: true, thinking: false });
      row.ms = Date.now() - row.t; // speech sent -> tool calls complete
      Object.assign(row, { ttftMs: row.asrMs + a.ttftMs, usage: a.usage, calls: a.toolCalls.map((x) => x.function.name) });
      history.push({ role: 'user', content: words }, { role: 'assistant', content: a.content || (a.toolCalls.length ? null : '...'), ...(a.toolCalls.length ? { tool_calls: a.toolCalls } : {}) });
      for (const x of a.toolCalls) history.push({ role: 'tool', tool_call_id: x.id, content: QUEUED });
    } catch (e) {
      row.error = String(e.message ?? e).slice(0, 300);
    }
    rows.push(row);
    await sleep(Number(o.think) * 1000 * (0.5 + rand()));
  }
}

async function level(n) {
  const rows = [];
  const t0 = Date.now();
  await Promise.all(Array.from({ length: n }, (_, u) => session.run(`${o.label}-${n}-${u}`, () => user(u, n, t0 + Number(o.seconds) * 1000, rows))));
  const ok = rows.filter((r) => !r.error);
  const sum = (k) => ok.reduce((s, r) => s + (r.usage?.[k] ?? 0), 0);
  const s = {
    label: o.label, users: n, start: t0, end: Date.now(), turns: rows.length, errors: rows.length - ok.length,
    p50: pct(ok.map((r) => r.ms), 0.5), p95: pct(ok.map((r) => r.ms), 0.95), asrP95: pct(ok.map((r) => r.asrMs), 0.95), ttftP95: pct(ok.map((r) => r.ttftMs), 0.95),
    turnsPerMin: +(ok.length / ((Date.now() - t0) / 60_000)).toFixed(1), promptTok: Math.round(sum('prompt') / (ok.length || 1)), cachedShare: +(sum('cached') / (sum('prompt') || 1)).toFixed(3),
  };
  console.log(JSON.stringify(s));
  const err = rows.find((r) => r.error);
  if (err) console.log('first error:', err.error);
  return { ...s, rows };
}

async function accuracy(repeat, typed) {
  const target = {
    name: `${o.label} (${typed ? 'typed' : 'from speech'})`,
    start(_text, stats) {
      const c = stats.c;
      const messages = [];
      const ask = async (tools) => {
        const a = await complete(cfg, { messages, tools, thinking: false });
        stats.ttftMs ??= a.ttftMs;
        for (const [k, u] of [['prompt', 'prompt'], ['cached', 'cached'], ['completion', 'completion']]) stats[k] += a.usage?.[u] ?? 0;
        messages.push({ role: 'assistant', content: a.content || null, ...(a.toolCalls.length ? { tool_calls: a.toolCalls } : {}) });
        const parse = (raw) => { try { const v = JSON.parse(raw || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; } };
        return { text: a.content.trim(), calls: a.toolCalls.map((t) => ({ id: t.id, name: t.function.name, raw: t.function.arguments, args: parse(t.function.arguments) })) };
      };
      return {
        first: async () => {
          const words = typed ? c.text : o.mode === 'cascade' ? await hear(c.id) : '';
          heard[c.id] = words;
          const last = c.last_suggestions ?? null;
          messages.push(...buildMessages([], typed ? userContent(c.state ?? spec.state, words, last) : latest(c.state ?? spec.state, c.id, words, last)));
          return ask(true);
        },
        next: (results, tools) => {
          for (const r of results) messages.push({ role: 'tool', tool_call_id: r.call.id, content: r.result });
          return ask(tools);
        },
      };
    },
  };
  const heard = {};
  const jobs = Array.from({ length: repeat }, () => spec.cases).flat();
  const trials = [];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let c; (c = jobs.shift()); ) {
      const t = { ...target, start: (text, stats) => target.start(text, Object.assign(stats, { c })) };
      const { c: _drop, ...r } = await runTurn(t, c.state ?? spec.state, c);
      trials.push(r);
    }
  }));
  console.log(report(target, spec.cases, trials, repeat));
  return { heard, trials };
}

(async () => {
  const out = { options: { ...o }, levels: [] };
  const save = () => fs.writeFileSync(`${o.out}/${o.label}.json`, JSON.stringify(out));
  if (Number(o.eval)) { out.accuracy = await accuracy(Number(o.eval), false); save(); }
  if (Number(o.typed)) { out.typed = await accuracy(Number(o.typed), true); save(); }
  for (const n of o.users.split(',').filter(Boolean).map(Number)) {
    const s = await level(n);
    out.levels.push(s); save();
    // Already far too slow, or failing: more users would only cost money.
    if (s.p95 === null || s.p95 > Number(o.stop) * 1000 || s.errors > s.turns * 0.1) { console.log(`stopping the ramp at ${n} users`); break; }
  }
  save();
})().catch((e) => { console.error(e); process.exit(1); });
