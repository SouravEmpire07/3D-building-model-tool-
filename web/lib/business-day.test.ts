import { describe, expect, it } from 'vitest';
import { businessToday } from './business-day';

describe('businessToday (the calendar day in India, where the businesses are)', () => {
  it('is already tomorrow in India late in the UTC evening', () => {
    expect(businessToday(new Date('2026-11-30T20:00:00Z'))).toBe('2026-12-01'); // 01:30 IST
  });
  it('turns over at midnight in India (18:30 UTC)', () => {
    expect(businessToday(new Date('2026-12-01T18:29:00Z'))).toBe('2026-12-01');
    expect(businessToday(new Date('2026-12-01T18:30:00Z'))).toBe('2026-12-02');
  });
  it('is YYYY-MM-DD', () => expect(businessToday(new Date('2026-01-05T00:00:00Z'))).toMatch(/^\d{4}-\d{2}-\d{2}$/));
});
