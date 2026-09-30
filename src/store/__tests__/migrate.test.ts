import { addDays, daysInMonth, MONTH0, TODAY, TODAY_ISO, YEAR } from '../../logic/clock';
import { migrateData } from '../migrate';

// Month offsets computed the same way as the migration, so these tests
// hold on any date they run.
const prevMonth = new Date(YEAR, MONTH0 - 1, 1);

describe('migrateData (v1 day-of-month → v2 ISO dates)', () => {
  it('puts old task and event days in the current month', () => {
    const out = migrateData({ tasks: [{ id: 't', day: TODAY }], events: [{ id: 'e', day: 1 }] });
    expect(out.tasks).toEqual([{ id: 't', date: TODAY_ISO }]);
    expect((out.events as { date: string }[])[0].date).toBe(TODAY_ISO.slice(0, 8) + '01');
  });

  it('puts past records dated after today in the previous month, clamped to its length', () => {
    if (TODAY === daysInMonth(YEAR, MONTH0)) return; // no day after today exists this month
    const out = migrateData({ journal: [{ id: 'j', day: 31 }], ledger: [{ id: 'm', day: TODAY }] });
    const lastOfPrev = daysInMonth(prevMonth.getFullYear(), prevMonth.getMonth());
    const expected = `${prevMonth.getFullYear()}-${String(prevMonth.getMonth() + 1).padStart(2, '0')}-${String(Math.min(31, lastOfPrev)).padStart(2, '0')}`;
    expect((out.journal as { date: string }[])[0].date).toBe(expected);
    expect((out.ledger as { date: string }[])[0].date).toBe(TODAY_ISO);
  });

  it('turns free-text "seen" into a lastSeen date', () => {
    const out = migrateData({
      links: [
        { id: 1, seen: 'today' },
        { id: 2, seen: '12d ago' },
        { id: 3, seen: 'new' },
      ],
    });
    expect(out.links).toEqual([
      { id: 1, lastSeen: TODAY_ISO },
      { id: 2, lastSeen: addDays(TODAY_ISO, -12) },
      { id: 3 },
    ]);
  });

  it('is idempotent', () => {
    const once = migrateData({ tasks: [{ id: 't', day: 3 }], links: [{ id: 1, seen: 'today' }] });
    expect(migrateData(once)).toEqual(once);
  });
});
