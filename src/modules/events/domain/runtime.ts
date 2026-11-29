import type { EventsService } from './service.ts';

let current: EventsService | null = null;

/** Chamado por `events.register(ctx)`: cada `buildApp` instala uma instância nova. */
export function setEventsService(service: EventsService): void {
  current = service;
}

export function eventsService(): EventsService {
  if (!current) throw new Error('módulo events ainda não registrado (register não rodou)');
  return current;
}
