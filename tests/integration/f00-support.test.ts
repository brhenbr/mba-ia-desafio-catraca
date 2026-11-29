import { describe, expect, it } from 'vitest';
import { burst, fulfilled, rejected } from '../support/burst.ts';
import { FakeClock, SequenceCodeGenerator } from '../support/fakes.ts';
import { gateLevel, rounds } from '../support/gate-level.ts';
import { startSampler } from '../support/sampler.ts';

describe('utilitários de teste de F00 (ADR 0005 item 6)', () => {
  it('burst: executa as n chamadas, cada uma com o próprio índice', async () => {
    const results = await burst(30, async (i) => i);
    expect(fulfilled(results)).toHaveLength(30);
    expect(new Set(fulfilled(results)).size).toBe(30);
  });

  it('burst: separa sucessos e falhas', async () => {
    const results = await burst(4, async (i) => {
      if (i % 2) throw new Error(`falha ${i}`);
      return i;
    });
    expect(fulfilled(results)).toEqual([0, 2]);
    expect(rejected(results)).toHaveLength(2);
  });

  it('burst: as chamadas realmente se sobrepõem no tempo', async () => {
    let inFlight = 0;
    let peak = 0;
    await burst(20, async () => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 20));
      inFlight--;
    });
    expect(peak).toBe(20);
  });

  it('amostrador: colhe várias leituras durante a execução e para limpo', async () => {
    let n = 0;
    const sampler = startSampler(async () => ++n, 10);
    await new Promise((r) => setTimeout(r, 120));
    const { samples, errors } = await sampler.stop();
    expect(samples.length).toBeGreaterThan(3);
    expect(errors).toEqual([]);
    const after = n;
    await new Promise((r) => setTimeout(r, 40));
    expect(n).toBe(after);
  });

  it('FakeClock avança e define o instante', () => {
    const c = new FakeClock('2026-12-01T12:00:00.000Z');
    c.advance(1500);
    expect(c.now().toISOString()).toBe('2026-12-01T12:00:01.500Z');
    c.set('2027-01-01T00:00:00.000Z');
    expect(c.now().getUTCFullYear()).toBe(2027);
  });

  it('SequenceCodeGenerator força colisão repetindo o último código', () => {
    const g = new SequenceCodeGenerator(['AAAAAAAA', 'BBBBBBBB']);
    expect([g.next(), g.next(), g.next()]).toEqual(['AAAAAAAA', 'BBBBBBBB', 'BBBBBBBB']);
  });

  it('nível do gate: rápido reduz rodadas, completo usa as cheias', () => {
    expect(gateLevel({ CATRACA_GATE_LEVEL: 'fast' })).toBe('fast');
    expect(gateLevel({ CATRACA_GATE_LEVEL: 'full' })).toBe('full');
    expect(gateLevel({})).toBe('full');
    expect(rounds({ fast: 3, full: 20 })).toBe(process.env.CATRACA_GATE_LEVEL === 'fast' ? 3 : 20);
  });
});
