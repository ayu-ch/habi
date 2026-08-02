import { need, statNeed } from '../progression';

describe('statNeed (stat leveling curve)', () => {
  it('matches the known value at level 1', () => {
    expect(statNeed(1)).toBe(62); // 40 + 22 * 1^1.25
  });

  it('is strictly increasing', () => {
    for (let lvl = 1; lvl < 20; lvl++) {
      expect(statNeed(lvl + 1)).toBeGreaterThan(statNeed(lvl));
    }
  });
});

describe('need (bond rank curve)', () => {
  const curve = 1.35;

  it('matches the known value at rank 1', () => {
    expect(need(1, curve)).toBe(88); // 60 + 28 * 1^1.35
  });

  it('is strictly increasing with rank', () => {
    for (let r = 1; r < 20; r++) {
      expect(need(r + 1, curve)).toBeGreaterThan(need(r, curve));
    }
  });

  it('gets steeper as the curve increases', () => {
    expect(need(5, 1.6)).toBeGreaterThan(need(5, 1.35));
  });
});
