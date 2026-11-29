import { describe, expect, it } from 'vitest';
import { createEvent, getEvent, publishEvent } from '../../src/modules/events/api.ts';
import { buildEventsApp, newActor, validInput } from '../support/f02-events.ts';

describe('XC-F02-F00: o evento sobrevive a derrubar e subir (em processo)', () => {
  it('evento criado e publicado continua igual depois de fechar e abrir a aplicação de novo', async () => {
    const actor = newActor();
    const first = await buildEventsApp();
    let id = '';
    try {
      const r = await createEvent(actor, validInput({ price: '100,00' }));
      if (!r.ok) throw new Error(r.error);
      id = r.value.id;
      await publishEvent(actor, id);
    } finally {
      await first.close();
    }

    const second = await buildEventsApp(); // migrações de novo: nada a aplicar, nada se perde
    try {
      expect(await getEvent(id)).toMatchObject({
        id,
        ownerId: actor,
        priceCents: 10000,
        capacity: 5,
        state: 'published',
      });
    } finally {
      await second.close();
    }
  });
});
