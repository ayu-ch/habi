import { addMonths, TODAY_ISO } from '../../logic/clock';
import { useStore } from '../../store/useStore';
import { applyProposals, withdrawProposals } from '../apply';
import { buildState } from '../snapshot';
import type { Proposal } from '../types';

const today = TODAY_ISO;

const task = (over: Partial<Extract<Proposal, { name: 'add_task' }>['input']> = {}): Proposal => ({
  id: 'p1',
  name: 'add_task',
  input: { title: 'Gym', note: '', date: today, slot: 'afternoon', time: '17:00', stat: 'ath', effort: 3, people: [], money: 0, ...over },
});

beforeEach(() => {
  useStore.getState().reset();
});

describe('dates', () => {
  it('accepts tasks in other months', () => {
    const nextMonth = addMonths(TODAY_ISO, 1);
    applyProposals([task({ date: nextMonth })], []);
    expect(useStore.getState().tasks[0].date).toBe(nextMonth);
  });

  it('rejects impossible or non-ISO dates', () => {
    const report = applyProposals([task({ date: '2026-02-31' }), { ...task({ date: 'tomorrow' }), id: 'p2' }], []);
    expect(useStore.getState().tasks).toHaveLength(0);
    expect(report.match(/failed/g)).toHaveLength(2);
  });
});

describe('applyProposals', () => {
  it('adds a task with slot, time and stat', () => {
    applyProposals([task()], []);
    const [t] = useStore.getState().tasks;
    expect(t).toMatchObject({ title: 'Gym', date: TODAY_ISO, slot: 1, time: '17:00', stat: 'ath', amt: 3, done: false });
  });

  it('creates new bonds first so later proposals can reference them', () => {
    const report = applyProposals(
      [
        { id: 'a', name: 'log_memory', input: { people: ['Ren Amamiya'], beat: 'Coffee at Leblanc.', kind: 'hangout' } },
        { id: 'b', name: 'remember_fact', input: { person: 'ren amamiya', fact: 'Hates decaf' } },
        { id: 'c', name: 'add_bond', input: { name: 'Ren Amamiya', role: 'Barista' } },
        task({ people: ['Ren Amamiya'] }),
      ],
      [],
    );
    const s = useStore.getState();
    const ren = s.links[0];
    expect(s.links).toHaveLength(1);
    expect(ren.beats[0].text).toBe('Coffee at Leblanc.');
    expect(ren.pts).toBe(26);
    expect(ren.notes).toEqual(['Hates decaf']);
    expect(s.tasks[0].linkIds).toEqual([ren.id]);
    expect(report).not.toContain('failed');
  });

  it('completes an existing task and writes a journal entry', () => {
    const id = useStore.getState().addTask({ date: TODAY_ISO, slot: 0, title: 'Read', sub: '', stat: 'kno', amt: 2, linkIds: [], yen: 0 });
    applyProposals(
      [
        { id: 'a', name: 'complete_task', input: { task_id: id } },
        { id: 'b', name: 'write_journal', input: { date: today, text: 'Read two chapters.', people: [], task_id: id } },
      ],
      [],
    );
    const s = useStore.getState();
    expect(s.tasks[0].done).toBe(true);
    expect(s.journal).toEqual([expect.objectContaining({ date: TODAY_ISO, text: 'Read two chapters.', taskId: id })]);
  });

  it('records money and reports failures and skips', () => {
    const report = applyProposals(
      [
        { id: 'a', name: 'add_money', input: { label: 'Lunch', amount: -800, category: 'FOOD' } },
        task({ date: 'not-a-date' }),
      ],
      [{ id: 'c', name: 'add_event', input: { title: 'Chem exam', date: today, time: '09:00', kind: 'EXAM', note: '' } }],
    );
    const s = useStore.getState();
    expect(s.wallet).toBe(-800);
    expect(s.tasks).toHaveLength(0);
    expect(s.events).toHaveLength(0);
    expect(report).toContain('applied: add_money');
    expect(report).toContain('failed: add_task');
    expect(report).toContain('skipped by user: add_event');
  });
});

describe('edit_task', () => {
  it('changes only the given fields', () => {
    const s = useStore.getState();
    const ren = s.addBond('Ren', '');
    const id = s.addTask({ date: TODAY_ISO, slot: 1, time: '17:00', title: 'Gym', sub: 'legs', stat: 'ath', amt: 3, linkIds: [], yen: 0 });
    applyProposals([{ id: 'e', name: 'edit_task', input: { task_id: id, slot: 'evening', time: '18:00', people: ['Ren'] } }], []);
    expect(useStore.getState().tasks[0]).toMatchObject({ title: 'Gym', sub: 'legs', slot: 2, time: '18:00', stat: 'ath', amt: 3, linkIds: [ren] });
  });

  it('refuses to edit a completed task', () => {
    const id = useStore.getState().addTask({ date: TODAY_ISO, slot: 0, title: 'Read', sub: '', stat: 'kno', amt: 2, linkIds: [], yen: 0 });
    useStore.setState((st) => ({ tasks: st.tasks.map((t) => ({ ...t, done: true })) }));
    const report = applyProposals([{ id: 'e', name: 'edit_task', input: { task_id: id, time: '09:00' } }], []);
    expect(useStore.getState().tasks[0].time).toBeUndefined();
    expect(report).toContain('failed: edit_task');
  });
});

describe('withdrawProposals', () => {
  const card = {
    role: 'agent' as const,
    text: '',
    status: 'pending' as const,
    proposals: [task(), { ...task({ title: 'Lunch' }), id: 'p2' }],
    picks: [true, false],
  };

  it('drops only the withdrawn proposal and its pick', () => {
    const out = withdrawProposals(card, new Set(['p1']));
    expect(out.proposals!.map((p) => p.id)).toEqual(['p2']);
    expect(out.picks).toEqual([false]);
    expect(out.status).toBe('pending');
  });

  it('marks the group replaced when everything is withdrawn', () => {
    expect(withdrawProposals(card, new Set(['p1', 'p2'])).status).toBe('replaced');
  });

  it('leaves applied cards alone', () => {
    const applied = { ...card, status: 'applied' as const };
    expect(withdrawProposals(applied, new Set(['p1']))).toBe(applied);
  });
});

describe('buildState', () => {
  it('uses ISO dates and bond names', () => {
    const id = useStore.getState().addBond('Mei', 'Classmate');
    useStore.getState().addTask({ date: TODAY_ISO, slot: 2, title: 'Dinner', sub: '', stat: 'cha', amt: 2, linkIds: [id], yen: -1500 });
    const st = buildState(useStore.getState());
    expect(st.today).toBe(today);
    expect(st.tasks[0]).toMatchObject({ date: today, slot: 'evening', people: ['Mei'], money: -1500 });
    expect(st.bonds[0]).toMatchObject({ name: 'Mei', role: 'Classmate', notes: [] });
  });
});
