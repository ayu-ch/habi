import { mentionedBonds } from '../mentions';

const links = [
  { id: 1, name: 'Ren Amamiya' },
  { id: 2, name: 'Ann Takamaki' },
  { id: 3, name: 'Zoë' },
  { id: 4, name: 'J' },
];

describe('mentionedBonds', () => {
  it('matches first names as whole words, case-insensitively', () => {
    expect(mentionedBonds('coffee with ren and ANN', links)).toEqual([1, 2]);
  });

  it('ignores names inside other words and one-letter names', () => {
    expect(mentionedBonds('rent is due, annual review, J-pop', links)).toEqual([]);
  });

  it('handles accented names', () => {
    expect(mentionedBonds('dinner w/ Zoë', links)).toEqual([3]);
  });
});
