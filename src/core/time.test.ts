import { describe, expect, it } from 'vitest';
import { parseLocalDateTime, toApiIso } from './time.ts';

describe('time', () => {
  it('interpreta datetime-local em -03:00 e devolve UTC', () => {
    expect(parseLocalDateTime('2026-12-01T20:30')?.toISOString()).toBe('2026-12-01T23:30:00.000Z');
  });

  it('devolve ISO com o deslocamento do produto', () => {
    expect(toApiIso(new Date('2026-12-01T23:30:00.000Z'))).toBe('2026-12-01T20:30:00-03:00');
  });

  it('ida e volta preserva o instante', () => {
    const d = parseLocalDateTime('2027-03-05T00:15') as Date;
    expect(new Date(toApiIso(d)).getTime()).toBe(d.getTime());
  });

  it('respeita outro deslocamento', () => {
    expect(parseLocalDateTime('2026-12-01T20:30', '+01:00')?.toISOString()).toBe('2026-12-01T19:30:00.000Z');
    expect(toApiIso(new Date('2026-12-01T19:30:00.000Z'), '+01:00')).toBe('2026-12-01T20:30:00+01:00');
  });

  it.each(['', '2026-12-01', '2026-02-31T10:00', '2026-12-01T25:00', 'texto'])('rejeita %s', (t) => {
    expect(parseLocalDateTime(t)).toBeNull();
  });
});
