import type { Module } from '../../core/types.ts';
import { setDeps } from './domain/state.ts';
import { registerInternal } from './internal.ts';
import { installSession } from './session-plugin.ts';

const HOUR_MS = 60 * 60 * 1000;

const accounts: Module = {
  name: 'accounts',
  dependsOn: [],
  register(ctx) {
    setDeps({ db: ctx.db, clock: ctx.clock });
    installSession(ctx.app);
    if (ctx.config.profile === 'test') registerInternal(ctx.app, ctx.db);
    // Sessões expiradas já não resolvem (resolveSession confere expires_at); a limpeza só poupa espaço.
    ctx.background.every('purge-expired-sessions', HOUR_MS, async (db) => {
      await db.query('DELETE FROM sessions WHERE expires_at <= $1', [ctx.clock.now()]);
    });
  },
};

export default accounts;
