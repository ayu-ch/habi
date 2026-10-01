import { TODAY_ISO } from '../../logic/clock';
import { useStore } from '../../store/useStore';
import * as api from '../api';
import type { Invite } from '../api';
import { useSocial } from '../useSocial';

jest.mock('../api', () => ({ NAME_MAX: 40, setInviteStatus: jest.fn() }));
const setInviteStatus = api.setInviteStatus as jest.Mock;

const inv = (over: Partial<Invite> = {}): Invite => ({
  id: 'i1',
  fromUid: 'nitin-uid',
  fromName: 'Nitin',
  toUid: 'me',
  status: 'pending',
  task: { title: 'Gym', note: 'legs', date: TODAY_ISO, slot: 2, time: '18:00', stat: 'ath', amt: 3 },
  ...over,
});

beforeEach(() => {
  useStore.getState().reset();
  setInviteStatus.mockReset().mockResolvedValue(undefined);
});

describe('accepting an invite', () => {
  it('marks it accepted, creates a linked bond for the sender, and adds the task', async () => {
    await useSocial.getState().accept(inv());
    const s = useStore.getState();

    expect(setInviteStatus).toHaveBeenCalledWith('i1', 'accepted');
    expect(s.links).toHaveLength(1);
    expect(s.links[0]).toMatchObject({ name: 'Nitin', uid: 'nitin-uid', accountName: 'Nitin' });
    expect(s.tasks[0]).toMatchObject({ title: 'Gym', sub: 'legs', date: TODAY_ISO, slot: 2, time: '18:00', stat: 'ath', amt: 3, linkIds: [s.links[0].id], yen: 0, done: false });
  });

  it('reuses your existing bond linked to the sender', async () => {
    const id = useStore.getState().addBond('Nitin Sharma', 'Gym buddy');
    useStore.getState().setBondAccount(id, { uid: 'nitin-uid', name: 'Nitin' });
    await useSocial.getState().accept(inv());
    const s = useStore.getState();

    expect(s.links).toHaveLength(1);
    expect(s.tasks[0].linkIds).toEqual([id]);
  });

  it('changes nothing locally if marking it accepted fails (so a retry cannot duplicate)', async () => {
    setInviteStatus.mockRejectedValue(new Error('offline'));
    await expect(useSocial.getState().accept(inv())).rejects.toThrow('offline');
    const s = useStore.getState();

    expect(s.tasks).toHaveLength(0);
    expect(s.links).toHaveLength(0);
  });

  it('falls back to a known stat if the invite has an unknown one', async () => {
    await useSocial.getState().accept(inv({ task: { ...inv().task, stat: 'xyz' } }));
    expect(useStore.getState().tasks[0].stat).toBe('kno');
  });
});
