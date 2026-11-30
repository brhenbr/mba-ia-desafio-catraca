import type { Module } from '../../core/types.ts';
import { getManageApi } from '../manage/api.ts';
import { checkinSection } from './section.ts';

const checkin: Module = {
  name: 'checkin',
  // events: dono e estado; tickets: ingresso por código e marcação; manage: página e guarda.
  dependsOn: ['events', 'tickets', 'manage'],
  register(ctx) {
    const manage = getManageApi(ctx);
    manage.addSection(checkinSection(manage));
  },
};

export default checkin;
