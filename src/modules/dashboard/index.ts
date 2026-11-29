import type { Module } from '../../core/types.ts';
import { getManageApi } from '../manage/api.ts';
import { configureDashboard } from './domain/runtime.ts';
import { dashboardSection } from './section.ts';

const dashboard: Module = {
  name: 'dashboard',
  // events: dono, lotação e estado; tickets: contagens e vagas; manage: página e guarda.
  dependsOn: ['events', 'tickets', 'manage'],
  register(ctx) {
    configureDashboard({ db: ctx.db });
    const manage = getManageApi(ctx);
    manage.addSection(dashboardSection(manage));
  },
};

export default dashboard;
