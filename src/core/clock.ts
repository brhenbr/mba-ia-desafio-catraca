import type { Clock } from './types.ts';

export const systemClock: Clock = { now: () => new Date() };

/**
 * Relógio com deslocamento, usado só pelo perfil de teste (`/internal/clock`).
 * Desloca a porta `Clock`; não toca o relógio do banco.
 */
export class OffsetClock implements Clock {
  offsetMs = 0;
  private readonly base: Clock;

  constructor(base: Clock = systemClock) {
    this.base = base;
  }

  now(): Date {
    return new Date(this.base.now().getTime() + this.offsetMs);
  }
}
