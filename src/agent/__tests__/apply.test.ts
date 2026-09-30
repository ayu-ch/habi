import { DAYS_IN_MONTH, MONTH0, TODAY, YEAR } from '../../logic/clock';
import { useStore } from '../../store/useStore';
import { applyProposals } from '../apply';
import { buildState, dayOf, isoOf } from '../snapshot';
import type { Proposal } from '../types';

const today = isoOf(TODAY);

const task = (over: Partial<Extract<Proposal, { name: 'add_task' }>['input']> = {}): Proposal => ({
  id: 'p1',
  name: 'add_task',
  input: { title: 'Gym', note: '', date: today, slot: 'afternoon', time: '17:00', stat: 'ath', effort: 3, people: [], money: 0, ...over },
});

beforeEach(() => {
  useStore.getState().reset();
});

describe('dates', () => {
  it('round-trips day-of-month through ISO', () => {
    expect(dayOf(isoOf(TODAY))).toBe(TODAY);
    expect(dayOf(isoOf(DAYS_IN_MONTH))).toBe(DAYS_IN_MONTH);
  });

  it('rejects dates outside the current month', () => {
    expect(dayOf(`${YEAR + 1}-01-01`)).toBeNull();
    expect(dayOf(`${YEAR}-${String(MONTH0 + 1).padStart(2, '0')}-32`)).toBeNull();
    expect(dayOf('tomorrow')).toBeNull();
  });
});

describe('applyProposals', () => {
  it('adds a task with slot, time and stat', () => {
    applyProposals([task()], []);
    const [t] = useStore.getState().tasks;
    expect(t).toMatchObject({ title: 'Gym', day: TODAY, slot: 1, time: '17:00', stat: 'ath', amt: 3, done: false });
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
    const id = useStore.getState().addTask({ day: TODAY, slot: 0, title: 'Read', sub: '', stat: 'kno', amt: 2, linkIds: [], yen: 0 });
    applyProposals(
      [
        { id: 'a', name: 'complete_task', input: { task_id: id } },
        { id: 'b', name: 'write_journal', input: { date: today, text: 'Read two chapters.', people: [], task_id: id } },
      ],
      [],
    );
    const s = useStore.getState();
    expect(s.tasks[0].done).toBe(true);
    expect(s.journal).toEqual([expect.objectContaining({ day: TODAY, text: 'Read two chapters.', taskId: id })]);
  });

  it('records money and reports failures and skips', () => {
    const report = applyProposals(
      [
        { id: 'a', name: 'add_money', input: { label: 'Lunch', amount: -800, category: 'FOOD' } },
        task({ date: `${YEAR + 1}-01-01` }),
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

describe('buildState', () => {
  it('uses ISO dates and bond names', () => {
    const id = useStore.getState().addBond('Mei', 'Classmate');
    useStore.getState().addTask({ day: TODAY, slot: 2, title: 'Dinner', sub: '', stat: 'cha', amt: 2, linkIds: [id], yen: -1500 });
    const st = buildState(useStore.getState());
    expect(st.today).toBe(today);
    expect(st.tasks[0]).toMatchObject({ date: today, slot: 'evening', people: ['Mei'], money: -1500 });
    expect(st.bonds[0]).toMatchObject({ name: 'Mei', role: 'Classmate', notes: [] });
  });
});
