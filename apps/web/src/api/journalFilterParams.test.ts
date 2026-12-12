import { describe, expect, it } from 'vitest';
import { journalFilterDatetimeToUtcIso, journalFilterParams } from './journalFilterParams';

describe('journalFilterDatetimeToUtcIso', () => {
  it('returns undefined for empty and whitespace values', () => {
    expect(journalFilterDatetimeToUtcIso(undefined)).toBeUndefined();
    expect(journalFilterDatetimeToUtcIso('')).toBeUndefined();
    expect(journalFilterDatetimeToUtcIso('   ')).toBeUndefined();
  });

  it('converts a datetime-local value to ISO UTC', () => {
    const iso = journalFilterDatetimeToUtcIso('2026-06-15T12:30');
    expect(iso).toBe(new Date('2026-06-15T12:30').toISOString());
    expect(iso).toMatch(/Z$/);
  });

  it('returns undefined for an invalid datetime', () => {
    expect(journalFilterDatetimeToUtcIso('not-a-date')).toBeUndefined();
  });
});

describe('journalFilterParams', () => {
  it('omits blank from and to and converts populated datetimes', () => {
    expect(journalFilterParams({ action: ' auth.login ', from: '', to: '  ' })).toEqual({
      action: 'auth.login',
      actor: undefined,
      objectType: undefined,
      from: undefined,
      to: undefined,
    });

    const fromLocal = '2026-01-01T00:00';
    expect(journalFilterParams({ from: fromLocal }).from).toBe(new Date(fromLocal).toISOString());
  });
});
