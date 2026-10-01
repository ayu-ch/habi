import { TODAY_ISO } from '../../logic/clock';
import type { Link, Task } from '../../types';
import { useStore } from '../useStore';

const makeTask = (over: Partial<Task> = {}): Task => ({
  id: 't1',
  date: TODAY_ISO,
  slot: 0,
  title: 'Study',
  sub: '',
  stat: 'kno',
  amt: 2,
  linkIds: [],
  yen: 0,
  done: false,
  ...over,
});

const makeLink = (id: number): Link => ({
  id,
  name: 'Mei Sakurai',
  role: '',
  rank: 1,
  pts: 0,
  reward: '',
  beats: [],
});

beforeEach(() => {
  useStore.getState().reset();
});

describe('completeTask', () => {
  it('marks done, adds stat points (amt × 7), and moves the wallet', () => {
    const task = makeTask({ yen: 1000 });
    useStore.setState({ tasks: [task], wallet: 0 });

    useStore.getState().completeTask(task);
    const s = useStore.getState();

    expect(s.tasks[0].done).toBe(true);
    expect(s.statOf('kno')!.pts).toBe(14);
    expect(s.wallet).toBe(1000);
    expect(s.ledger).toHaveLength(1);
    expect(s.ledger[0].fromTask).toBe('t1');
  });

  it('feeds every attached bond +14', () => {
    const task = makeTask({ linkIds: [1, 2] });
    useStore.setState({ links: [makeLink(1), makeLink(2)], tasks: [task] });

    useStore.getState().completeTask(task);
    const s = useStore.getState();

    expect(s.links.find((l) => l.id === 1)!.pts).toBe(14);
    expect(s.links.find((l) => l.id === 2)!.pts).toBe(14);
  });

  it('is idempotent — completing an already-done task does nothing', () => {
    const task = makeTask({ yen: 500 });
    useStore.setState({ tasks: [task], wallet: 0 });
    useStore.getState().completeTask(task);
    const doneTask = useStore.getState().tasks[0];
    useStore.getState().completeTask(doneTask);

    expect(useStore.getState().wallet).toBe(500); // not 1000
    expect(useStore.getState().statOf('kno')!.pts).toBe(14); // not 28
  });
});

describe('undoTask', () => {
  it('refunds stat points, wallet and bond points', () => {
    const task = makeTask({ yen: 1000, linkIds: [1] });
    useStore.setState({ links: [makeLink(1)], tasks: [task], wallet: 0 });

    useStore.getState().completeTask(task);
    useStore.getState().undoTask(useStore.getState().tasks[0]);
    const s = useStore.getState();

    expect(s.tasks[0].done).toBe(false);
    expect(s.statOf('kno')!.pts).toBe(0);
    expect(s.wallet).toBe(0);
    expect(s.ledger).toHaveLength(0);
    expect(s.links.find((l) => l.id === 1)!.pts).toBe(0);
  });
});

describe('setSyncStatus loop guard', () => {
  it('does not notify subscribers when the status is unchanged', () => {
    useStore.getState().setSyncStatus('synced');
    let calls = 0;
    const unsub = useStore.subscribe(() => {
      calls++;
    });
    useStore.getState().setSyncStatus('synced'); // no-op → must NOT notify (prevents sync recursion)
    expect(calls).toBe(0);
    useStore.getState().setSyncStatus('offline'); // real change → notifies once
    expect(calls).toBe(1);
    unsub();
  });
});

describe('deleteLink cascade', () => {
  it('removes the bond from tasks and groups', () => {
    useStore.setState({
      links: [makeLink(1), makeLink(2)],
      groups: [{ id: 9, name: 'Crew', memberIds: [1, 2] }],
      tasks: [makeTask({ linkIds: [1, 2] })],
      form: { id: 1 },
    });

    useStore.getState().deleteLink();
    const s = useStore.getState();

    expect(s.links.map((l) => l.id)).toEqual([2]);
    expect(s.groups[0].memberIds).toEqual([2]);
    expect(s.tasks[0].linkIds).toEqual([2]);
  });
});

describe('removeTask / removeEvent', () => {
  it('deletes a task by id and refunds it if it was done', () => {
    const task = makeTask({ yen: 1000 });
    useStore.setState({ tasks: [task, makeTask({ id: 't2' })], wallet: 0 });
    useStore.getState().completeTask(task);
    useStore.getState().removeTask('t1');
    const s = useStore.getState();

    expect(s.tasks.map((t) => t.id)).toEqual(['t2']);
    expect(s.wallet).toBe(0);
    expect(s.statOf('kno')!.pts).toBe(0);
  });

  it('deletes an event by id', () => {
    useStore.setState({ events: [{ id: 'e1', date: TODAY_ISO, time: '—', title: 'Exam', note: '', kind: 'EXAM' }] });
    useStore.getState().removeEvent('e1');
    expect(useStore.getState().events).toEqual([]);
  });
});
