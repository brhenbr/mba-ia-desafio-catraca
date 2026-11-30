import type { Module } from '../../core/types.ts';
import { getManageApi } from '../manage/api.ts';
import { eventEditSection } from './section.ts';

// Sem `api.ts`: o módulo não provê operação a ninguém (contratos §10).
const eventedit: Module = {
  name: 'eventedit',
  // events: a edição e suas regras; tickets: vagas ocupadas; manage: página e guarda.
  dependsOn: ['events', 'tickets', 'manage'],
  register(ctx) {
    const manage = getManageApi(ctx);
    manage.addSection(eventEditSection(manage, ctx.config.utcOffset));
  },
};

export default eventedit;
