// Performance measurements from outside, default profile, monotonic clock (process.hrtime).
import { loadavg } from 'node:os';
const WEB = 'http://localhost:18300';
const KEY = 'catraca-parceiro-demo-2026';
const now = () => Number(process.hrtime.bigint() / 1000n) / 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (s) => console.log(`${new Date().toISOString()} ${s}`);
const load = () => loadavg().map((v) => v.toFixed(2)).join(' ');
const stats = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return `n=${s.length} min=${s[0].toFixed(0)} p50=${s[Math.floor(s.length / 2)].toFixed(0)} p95=${s[Math.ceil(s.length * 0.95) - 1].toFixed(0)} max=${s.at(-1).toFixed(0)} ms`;
};

const login = async (email, password) => {
  const r = await fetch(`${WEB}/login`, { method: 'POST', redirect: 'manual', headers: { origin: WEB }, body: new URLSearchParams({ email, password }) });
  return r.headers.get('set-cookie').split(';')[0];
};
const cookie = await login('organizador.a@catraca.test', 'organizadorA-2026');
const form = (path, data = {}) => fetch(WEB + path, { method: 'POST', redirect: 'manual', headers: { origin: WEB, cookie }, body: new URLSearchParams(data) });
const newEvent = async (name, capacity) => {
  const r = await form('/manage/events/new', { name, location: 'Sala', startsAt: '2027-03-01T21:00', capacity: String(capacity), price: '10,00' });
  const id = r.headers.get('location').split('/').pop();
  await form(`/manage/events/${id}/publish`);
  return id;
};
const buy = async (ev, card, tag) => {
  const s = now();
  const r = await fetch(`${WEB}/api/partner/events/${ev}/purchases`, { method: 'POST', headers: { 'x-api-key': KEY, 'content-type': 'application/json' }, body: JSON.stringify({ buyerEmail: `perf-${tag}@example.com`, cardNumber: `400000000000${card}` }) });
  const body = await r.json();
  const at = now();
  return { card, status: r.status, ms: at - s, at, id: body.ticketId };
};
const ticket = async (id) => (await (await fetch(`${WEB}/api/partner/tickets/${id}`, { headers: { 'x-api-key': KEY } })).json()).status;
// Time from the purchase response to the first poll that sees a final status.
const resolve = async (p, limit = 46000) => {
  for (;;) {
    const st = await ticket(p.id);
    const el = now() - p.at;
    if (st !== 'pending' || el > limit) return { ...p, final: st, after: el };
    await sleep(200);
  }
};

log(`start; load=${load()}`);

// A) gateway bands, one purchase each, default mode
{
  const ev = await newEvent('perf-bands', 30);
  const cards = ['0001', '0001', '0001', '0001', '0001', '0002', '0002', '0002', '0000', '0005', '0003', '0003', '0003', '0004', '0004', '0004'];
  const out = [];
  for (const [i, c] of cards.entries()) {
    const p = await buy(ev, c, `band${i}`);
    out.push(resolve(p));
    await sleep(100);
  }
  for (const r of await Promise.all(out)) log(`bands card=${r.card} http=${r.status} response=${r.ms.toFixed(0)}ms final=${r.final} after_response=${r.after.toFixed(0)}ms`);
  log(`load=${load()}`);
}

// B) F04-A07: 30 simultaneous without serialization; F03-A01: slow card inside a burst of 30; 3 repetitions
for (let round = 1; round <= 3; round++) {
  const ev = await newEvent(`perf-burst30-${round}`, 30);
  const t0 = now();
  const ps = await Promise.all(Array.from({ length: 30 }, (_, i) => buy(ev, i === 17 ? '0003' : '0001', `b30-${round}-${i}`)));
  const wall = now() - t0;
  const fast = await Promise.all(ps.filter((p) => p.card === '0001').map((p) => resolve(p, 15000)));
  const slow = ps.find((p) => p.card === '0003');
  log(`burst30 round=${round} codes=${JSON.stringify(ps.reduce((m, p) => ((m[p.status] = (m[p.status] ?? 0) + 1), m), {}))} wall=${wall.toFixed(0)}ms response ${stats(ps.map((p) => p.ms))}; slow(0003) response=${slow.ms.toFixed(0)}ms; confirmed ${fast.filter((f) => f.final === 'confirmed').length}/29, after_response ${stats(fast.map((f) => f.after))}; all fast resolved ${(Math.max(...fast.map((f) => f.at + f.after)) - t0).toFixed(0)}ms after burst start; load=${load()}`);
}

// C) pool: 50 simultaneous purchases
for (let round = 1; round <= 3; round++) {
  const ev = await newEvent(`perf-burst50-${round}`, 50);
  const t0 = now();
  const psP = Array.from({ length: 50 }, (_, i) => buy(ev, '0001', `b50-${round}-${i}`).then((p) => resolve(p, 15000)));
  const ps = await Promise.all(psP);
  log(`burst50 round=${round} codes=${JSON.stringify(ps.reduce((m, p) => ((m[p.status] = (m[p.status] ?? 0) + 1), m), {}))} response ${stats(ps.map((p) => p.ms))}; confirmed ${ps.filter((f) => f.final === 'confirmed').length}/50 after_response ${stats(ps.map((f) => f.after))}; total=${(now() - t0).toFixed(0)}ms; load=${load()}`);
}

// D) dashboard and public pages with 100 tickets
{
  const ev = await newEvent('perf-panel', 100);
  const all = [];
  for (let b = 0; b < 10; b++) all.push(...(await Promise.all(Array.from({ length: 10 }, (_, i) => buy(ev, '0001', `p${b}-${i}`)))));
  log(`panel: 100 purchases codes=${JSON.stringify(all.reduce((m, p) => ((m[p.status] = (m[p.status] ?? 0) + 1), m), {}))} response ${stats(all.map((p) => p.ms))}`);
  await sleep(5000);
  for (const [label, path, headers] of [['manage page (dashboard)', `/manage/events/${ev}`, { cookie }], ['storefront', '/', {}], ['partner list', '/api/partner/events', { 'x-api-key': KEY }]]) {
    const t = [];
    let body = '';
    for (let i = 0; i < 20; i++) {
      const s = now();
      body = await (await fetch(WEB + path, { headers })).text();
      t.push(now() - s);
    }
    const seats = /data-testid="dashboard-confirmed"[^>]*>([^<]*)</.exec(body)?.[1];
    log(`${label}: ${stats(t)}${seats ? ` confirmed=${seats.trim()}` : ''} load=${load()}`);
  }
  // E) cancellation of an event with 100 confirmed tickets
  const s = now();
  const r = await form(`/manage/events/${ev}/cancel`);
  const c0 = now();
  let left = all.map((p) => p.id);
  while (left.length && now() - c0 < 11000) {
    const st = await Promise.all(left.map(ticket));
    left = left.filter((_, i) => st[i] !== 'refunded');
    if (left.length) await sleep(200);
  }
  log(`cancel(100 tickets): http=${r.status} response=${(c0 - s).toFixed(0)}ms; all refunded observed ${(now() - c0).toFixed(0)}ms after response; not refunded=${left.length}`);
}
for (let round = 1; round <= 5; round++) {
  const ev = await newEvent(`perf-cancel-${round}`, 5);
  const a = await resolve(await buy(ev, '0001', `c${round}a`), 8000);
  const b = await buy(ev, '0003', `c${round}b`);
  const s = now();
  await form(`/manage/events/${ev}/cancel`);
  const c0 = now();
  let x, y;
  do { [x, y] = await Promise.all([ticket(a.id), ticket(b.id)]); if (x === 'refunded' && y === 'cancelled') break; await sleep(100); } while (now() - c0 < 11000);
  log(`cancel round=${round} confirm0001=${a.after.toFixed(0)}ms response=${(c0 - s).toFixed(0)}ms ${x}/${y} observed ${(now() - c0).toFixed(0)}ms after response load=${load()}`);
}
log('end');
