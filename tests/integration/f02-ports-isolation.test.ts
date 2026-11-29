import { describe, expect, it } from 'vitest';
import {
  registerCancellationHandler,
  registerOccupancyReader,
} from '../../src/modules/events/api.ts';
import { buildEventsApp } from '../support/f02-events.ts';

describe('F02: as portas pertencem à instância criada em register()', () => {
  it('cada buildApp começa sem leitor nem tratadores (nenhum estado vaza entre aplicações)', async () => {
    const reader = { occupied: async () => 0 };
    const first = await buildEventsApp();
    try {
      registerOccupancyReader(reader);
      registerCancellationHandler({ onEventCancelled: async () => {} });
      expect(() => registerOccupancyReader(reader)).toThrow(/já registrado/);
    } finally {
      await first.close();
    }
    const second = await buildEventsApp();
    try {
      expect(() => registerOccupancyReader(reader)).not.toThrow();
    } finally {
      await second.close();
    }
  });
});
