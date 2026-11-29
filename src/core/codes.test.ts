import { describe, expect, it } from 'vitest';
import { publicId, randomCodeGenerator } from './codes.ts';

describe('codes', () => {
  it('código de ingresso tem 8 caracteres [A-Z0-9]', () => {
    for (let i = 0; i < 500; i++) expect(randomCodeGenerator.next()).toMatch(/^[A-Z0-9]{8}$/);
  });

  it('códigos variam', () => {
    const set = new Set(Array.from({ length: 200 }, () => randomCodeGenerator.next()));
    expect(set.size).toBeGreaterThan(190);
  });

  it('identificador público tem prefixo e 10 caracteres', () => {
    expect(publicId('evt')).toMatch(/^evt_[a-z0-9]{10}$/);
    expect(publicId('tkt')).toMatch(/^tkt_[a-z0-9]{10}$/);
  });
});
