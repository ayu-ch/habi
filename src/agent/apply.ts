// ─────────────────────────────────────────────────────────────
// Turning confirmed talk-agent proposals into real store writes, plus
// the short card text used to review them.
// ─────────────────────────────────────────────────────────────
import { yen } from '../data/seed';
import { MONTH_ABBR } from '../logic/clock';
import { useStore } from '../store/useStore';
import { dayOf } from './snapshot';
import type { Task } from '../types';
import type { ChatItem, Proposal } from './types';

const SLOTS = ['morning', 'afternoon', 'evening'];
const LINK_PTS = { hangout: 26, message: 8 }; // same as SPEND TIME / MESSAGE

const dateLabel = (iso: string) => {
  const d = dayOf(iso);
  return d ? `${MONTH_ABBR} ${d}` : iso;
};

/** Card text for a proposal: a kind tag, a headline and a meta line. */
export function describe(p: Proposal): { tag: string; title: string; meta: string } {
  switch (p.name) {
    case 'add_task': {
      const i = p.input;
      const stat = useStore.getState().statOf(i.stat)?.name ?? i.stat;
      const when = `${dateLabel(i.date)} · ${i.slot.toUpperCase()}${i.time ? ' ' + i.time : ''}`;
      const extra = [`+${i.effort} ${stat}`, i.people.length ? 'w/ ' + i.people.join(', ') : '', i.money ? yen(i.money) : ''];
      return { tag: 'TASK', title: i.title, meta: [when, ...extra].filter(Boolean).join(' · ') };
    }
    case 'edit_task': {
      const i = p.input;
      const t = useStore.getState().tasks.find((x) => x.id === i.task_id);
      const stat = i.stat ? useStore.getState().statOf(i.stat)?.name ?? i.stat : '';
      const changes = [
        i.title ? `rename → ${i.title}` : '',
        i.date ? `→ ${dateLabel(i.date)}` : '',
        i.slot || i.time ? `→ ${[i.slot?.toUpperCase(), i.time].filter(Boolean).join(' ')}` : '',
        i.people ? `with ${i.people.length ? i.people.join(', ') : 'nobody'}` : '',
        stat ? `feeds ${stat}` : '',
        i.effort ? `worth +${i.effort}` : '',
        i.money ? yen(i.money) : '',
        i.note ? `note: ${i.note}` : '',
      ];
      return { tag: 'EDIT', title: t?.title ?? 'Unknown task', meta: changes.filter(Boolean).join(' · ') || 'No changes' };
    }
    case 'withdraw_proposal':
      return { tag: 'WITHDRAWN', title: 'Earlier proposal', meta: p.input.ref };
    case 'complete_task': {
      const t = useStore.getState().tasks.find((x) => x.id === p.input.task_id);
      return { tag: 'DONE', title: t?.title ?? 'Unknown task', meta: 'Mark complete — grants its rewards' };
    }
    case 'add_event':
      return { tag: p.input.kind === 'DUE' ? 'DEADLINE' : p.input.kind, title: p.input.title, meta: [dateLabel(p.input.date), p.input.time, p.input.note].filter(Boolean).join(' · ') };
    case 'add_money':
      return { tag: '¥', title: p.input.label, meta: `${yen(p.input.amount)} · ${p.input.category}` };
    case 'log_memory':
      return { tag: 'BOND', title: p.input.people.join(', '), meta: p.input.beat };
    case 'remember_fact':
      return { tag: 'NOTE', title: p.input.person, meta: p.input.fact };
    case 'write_journal':
      return { tag: 'JOURNAL', title: dateLabel(p.input.date), meta: p.input.text };
    case 'add_bond':
      return { tag: 'NEW BOND', title: p.input.name, meta: p.input.role || 'New bond' };
  }
}

/**
 * Apply proposals in order (new bonds first, so later ones can reference
 * them by name). Returns a line per proposal for the agent's next turn.
 */
export function applyProposals(chosen: Proposal[], skipped: Proposal[]): string {
  const st = () => useStore.getState();
  const idOf = (name: string) => st().links.find((l) => l.name.toLowerCase() === name.trim().toLowerCase())?.id;
  const ids = (names: string[]) => names.map(idOf).filter((x): x is number => x != null);

  const ordered = [...chosen].sort((a, b) => Number(b.name === 'add_bond') - Number(a.name === 'add_bond'));
  const report: string[] = [];
  let applied = 0;

  for (const p of ordered) {
    const ok = applyOne(p, ids);
    if (ok) applied++;
    report.push(`${ok ? 'applied' : 'failed'}: ${p.name} "${describe(p).title}"`);
  }
  for (const p of skipped) report.push(`skipped by user: ${p.name} "${describe(p).title}"`);

  if (applied) st().flash('✓', `${applied} ${applied === 1 ? 'CHANGE' : 'CHANGES'} APPLIED`);
  return report.join('\n');
}

function applyOne(p: Proposal, ids: (names: string[]) => number[]): boolean {
  const s = useStore.getState();
  switch (p.name) {
    case 'add_task': {
      const i = p.input;
      const day = dayOf(i.date);
      const slot = SLOTS.indexOf(i.slot);
      if (!day || slot < 0 || !i.title.trim()) return false;
      s.addTask({
        day,
        slot,
        time: i.time || undefined,
        title: i.title.trim(),
        sub: i.note.trim(),
        stat: s.statOf(i.stat) ? i.stat : 'kno',
        amt: Math.min(5, Math.max(1, Math.round(i.effort) || 2)),
        linkIds: ids(i.people),
        yen: Math.round(i.money) || 0,
      });
      return true;
    }
    case 'edit_task': {
      const i = p.input;
      const t = s.tasks.find((x) => x.id === i.task_id);
      if (!t || t.done) return false;
      const patch: Partial<Omit<Task, 'id' | 'done'>> = {};
      if (i.title?.trim()) patch.title = i.title.trim();
      if (i.note?.trim()) patch.sub = i.note.trim();
      if (i.date) {
        const day = dayOf(i.date);
        if (!day) return false;
        patch.day = day;
      }
      if (i.slot && SLOTS.includes(i.slot)) patch.slot = SLOTS.indexOf(i.slot);
      if (i.time) patch.time = i.time;
      if (i.stat && s.statOf(i.stat)) patch.stat = i.stat;
      if (i.effort) patch.amt = Math.min(5, Math.max(1, Math.round(i.effort)));
      if (i.people) patch.linkIds = ids(i.people);
      if (i.money) patch.yen = Math.round(i.money);
      if (!Object.keys(patch).length) return false;
      s.updateTask(t.id, patch);
      return true;
    }
    case 'withdraw_proposal':
      return false; // handled when the reply arrives (useAgent), never applied
    case 'complete_task': {
      const t = s.tasks.find((x) => x.id === p.input.task_id);
      if (!t || t.done) return false;
      s.completeTask(t);
      return !!useStore.getState().tasks.find((x) => x.id === t.id)?.done; // slot lock may refuse
    }
    case 'add_event': {
      const day = dayOf(p.input.date);
      if (!day || !p.input.title.trim()) return false;
      s.addEvent({ day, time: p.input.time || '—', kind: p.input.kind, title: p.input.title.trim(), note: p.input.note.trim() });
      return true;
    }
    case 'add_money': {
      const amount = Math.round(p.input.amount);
      if (!amount || !p.input.label.trim()) return false;
      s.addLedger(p.input.label.trim(), amount, p.input.category);
      return true;
    }
    case 'log_memory': {
      const who = ids(p.input.people);
      if (!who.length || !p.input.beat.trim()) return false;
      for (const id of who) s.addBeat(id, p.input.beat.trim(), LINK_PTS[p.input.kind] ?? LINK_PTS.message);
      return true;
    }
    case 'remember_fact': {
      const [id] = ids([p.input.person]);
      if (id == null || !p.input.fact.trim()) return false;
      s.addNote(id, p.input.fact.trim());
      return true;
    }
    case 'write_journal': {
      const day = dayOf(p.input.date);
      if (!day || !p.input.text.trim()) return false;
      s.addJournal({ day, text: p.input.text.trim(), linkIds: ids(p.input.people), taskId: p.input.task_id || undefined });
      return true;
    }
    case 'add_bond': {
      const name = p.input.name.trim();
      if (!name) return false;
      const exists = s.links.some((l) => l.name.toLowerCase() === name.toLowerCase());
      if (!exists) s.addBond(name, p.input.role.trim());
      return true;
    }
  }
}

/** Remove withdrawn (superseded) proposals from a still-pending card group. */
export function withdrawProposals(it: ChatItem, refs: Set<string>): ChatItem {
  if (it.status !== 'pending' || !it.proposals || !refs.size) return it;
  const keep = it.proposals.map((p) => !refs.has(p.id));
  if (keep.every(Boolean)) return it;
  const proposals = it.proposals.filter((_, k) => keep[k]);
  const picks = it.picks?.filter((_, k) => keep[k]);
  return proposals.length ? { ...it, proposals, picks } : { ...it, status: 'replaced' };
}
