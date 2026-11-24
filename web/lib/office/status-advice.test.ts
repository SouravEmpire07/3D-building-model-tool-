import { describe, expect, it } from 'vitest';
import { isCurrentLease, statusAdvice } from './status-advice';

const T = '2026-11-24';
const lease = (o: Partial<{ start_date: string | null; end_date: string | null; seats: number | null; notice_given_on: string | null }> = {}) =>
  ({ start_date: '2026-01-01', end_date: null, seats: 10, notice_given_on: null, ...o });

describe('status advice', () => {
  it('knows a current lease', () => {
    expect(isCurrentLease({ start_date: null, end_date: null }, T)).toBe(true);
    expect(isCurrentLease({ start_date: '2026-12-01', end_date: null }, T)).toBe(false);
    expect(isCurrentLease({ start_date: '2025-01-01', end_date: '2026-11-23' }, T)).toBe(false);
  });

  it('suggests notice given when a current lease has given notice', () => {
    expect(statusAdvice('occupied', 10, [lease({ notice_given_on: '2026-11-01' })], T)?.suggest).toBe('notice');
  });

  it('suggests occupied when current leases fill the seats', () => {
    const a = statusAdvice('available', 10, [lease({ seats: 10 })], T);
    expect(a?.suggest).toBe('occupied');
    expect(a?.mismatch).toBe(true);
  });

  it('stays quiet for a partly let unit', () => {
    expect(statusAdvice('available', 10, [lease({ seats: 6 })], T)).toBeNull();
  });

  it('suggests occupied when the unit has no seat capacity', () => {
    expect(statusAdvice('reserved', null, [lease({ seats: 3 })], T)?.suggest).toBe('occupied');
  });

  it('suggests reserved for a signed lease that has not started, without a mismatch', () => {
    const a = statusAdvice('available', 10, [lease({ start_date: '2027-01-01' })], T);
    expect(a?.suggest).toBe('reserved');
    expect(a?.mismatch).toBe(false);
  });

  it('flags an occupied unit with no lease and suggests available', () => {
    const a = statusAdvice('occupied', 10, [], T);
    expect(a?.suggest).toBe('available');
    expect(a?.mismatch).toBe(true);
  });

  it('says nothing about an available unit whose lease has ended', () => {
    expect(statusAdvice('available', 10, [lease({ end_date: '2026-10-31' })], T)).toBeNull();
  });
});
