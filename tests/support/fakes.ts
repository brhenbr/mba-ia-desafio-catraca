import type { Clock, CodeGenerator } from '../../src/core/types.ts';

/** Relógio controlado pelo teste (ADR 0005 item 6). */
export class FakeClock implements Clock {
  private ms: number;

  constructor(start: Date | string = '2026-12-01T12:00:00.000Z') {
    this.ms = new Date(start).getTime();
  }

  now(): Date {
    return new Date(this.ms);
  }

  advance(ms: number): void {
    this.ms += ms;
  }

  set(date: Date | string): void {
    this.ms = new Date(date).getTime();
  }
}

/** Gerador de código que devolve uma sequência fixa (para forçar colisão). Repete o último. */
export class SequenceCodeGenerator implements CodeGenerator {
  private readonly codes: string[];
  private i = 0;

  constructor(codes: string[]) {
    if (codes.length === 0) throw new Error('informe ao menos um código');
    this.codes = codes;
  }

  next(): string {
    const code = this.codes[Math.min(this.i, this.codes.length - 1)] as string;
    this.i++;
    return code;
  }
}
