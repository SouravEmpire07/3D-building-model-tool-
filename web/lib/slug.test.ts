import { describe, expect, it } from 'vitest';
import { slugify, slugTyping } from './slug';

describe('slugify (the final address)', () => {
  it('turns a name into a clean address', () => expect(slugify('Demo Office Park')).toBe('demo-office-park'));
  it('never ends in a hyphen', () => expect(slugify('demo-')).toBe('demo'));
});

describe('slugTyping (the address field while someone types)', () => {
  it('keeps a hyphen the person has just typed, so the next word can follow', () => {
    expect(slugTyping('demo-')).toBe('demo-');
    expect(slugTyping('demo-office-')).toBe('demo-office-');
  });
  it('lets a whole hyphenated address be typed one character at a time', () => {
    let v = '';
    for (const ch of 'demo-office-park') v = slugTyping(v + ch);
    expect(v).toBe('demo-office-park');
  });
  it('turns a space or other symbol into a single hyphen', () => {
    expect(slugTyping('demo office')).toBe('demo-office');
    expect(slugTyping('demo  --  ')).toBe('demo-');
  });
  it('never starts with a hyphen, lowercases, and stops at 60 characters', () => {
    expect(slugTyping('-Demo')).toBe('demo');
    expect(slugTyping('a'.repeat(70))).toHaveLength(60);
  });
  it('gives the same result as slugify once the trailing hyphen is dropped', () =>
    expect(slugify(slugTyping('Demo Office Park-'))).toBe('demo-office-park'));
});
