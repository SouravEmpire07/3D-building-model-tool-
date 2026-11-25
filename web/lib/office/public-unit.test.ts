import { describe, expect, it } from 'vitest';
import { depositLabel, isEnquiryOpen } from './public-unit';

describe('depositLabel', () => {
  it('shows nothing when no deposit is set', () => expect(depositLabel(null)).toBeNull());
  it('says None for zero months', () => expect(depositLabel(0)).toBe('None'));
  it('uses the singular for one month', () => expect(depositLabel(1)).toBe("1 month's rent"));
  it('uses the plural for several months', () => expect(depositLabel(6)).toBe("6 months' rent"));
});

describe('isEnquiryOpen', () => {
  it('is open for available and notice-given units', () => {
    expect(isEnquiryOpen('available')).toBe(true);
    expect(isEnquiryOpen('notice')).toBe(true);
  });
  it('is closed for reserved, occupied and blocked units', () => {
    expect(isEnquiryOpen('reserved')).toBe(false);
    expect(isEnquiryOpen('occupied')).toBe(false);
    expect(isEnquiryOpen('blocked')).toBe(false);
  });
});
