import { addDays, addMonths, agoLabel, daysBetween, isValidISO, shortDate } from '../clock';

describe('date helpers', () => {
  it('validates real calendar dates only', () => {
    expect(isValidISO('2026-02-28')).toBe(true);
    expect(isValidISO('2026-02-31')).toBe(false);
    expect(isValidISO('2026-2-3')).toBe(false);
    expect(isValidISO('tomorrow')).toBe(false);
  });

  it('adds days and months across boundaries', () => {
    expect(addDays('2026-10-31', 1)).toBe('2026-11-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28'); // clamped
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
  });

  it('counts days across a DST change', () => {
    expect(daysBetween('2026-03-01', '2026-04-01')).toBe(31);
  });

  it('labels how long ago', () => {
    expect(agoLabel('2026-10-01', '2026-10-01')).toBe('today');
    expect(agoLabel('2026-09-30', '2026-10-01')).toBe('yesterday');
    expect(agoLabel('2026-09-19', '2026-10-01')).toBe('12d ago');
    expect(agoLabel('2026-08-01', '2026-10-01')).toBe('9w ago');
  });

  it('formats short dates', () => {
    expect(shortDate('2026-10-03')).toMatch(/^OCT 3( 2026)?$/);
  });
});
