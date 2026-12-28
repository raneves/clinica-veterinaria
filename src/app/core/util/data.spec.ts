import { hojeIso } from './data';

describe('hojeIso', () => {
  it('usa o dia local, mesmo tarde da noite', () => {
    expect(hojeIso(new Date(2026, 11, 27, 23, 59))).toBe('2026-12-27');
    expect(hojeIso(new Date(2027, 0, 5, 0, 1))).toBe('2027-01-05');
  });
});
