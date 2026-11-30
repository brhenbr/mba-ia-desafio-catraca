// Framework-semantics probe (no product code): does a preHandler guard added to a prefixed scope
// cover wildcard routes and child plugins registered inside it, as manage/index.ts mountGuarded does?
import Fastify from 'fastify';

const app = Fastify();
const guard = async (req, reply) => reply.code(404).send(`guard saw eventId=${req.params.eventId}`);
app.register(
  async (scope) => {
    scope.addHook('preHandler', guard);
    const section = (s) => {
      s.get('/*', async () => 'HANDLER wildcard');
      s.post('/direct', async () => 'HANDLER direct');
      s.register(async (child) => child.get('/', async () => 'HANDLER child'), { prefix: '/child' });
      s.register(async (child) => {
        child.register(async (grand) => grand.all('/*', async () => 'HANDLER grandchild-wildcard'), { prefix: '/g' });
      }, { prefix: '/deep' });
      s.register(async (child) => {
        child.addHook('onRequest', async (req, reply) => reply.send('CHILD onRequest answered BEFORE guard'));
        child.get('/x', async () => 'HANDLER x');
      }, { prefix: '/early-hook' });
      s.get('/dup/:eventId', async () => 'HANDLER dup');
    };
    section(scope);
  },
  { prefix: '/manage/events/:eventId/sec' },
);
await app.ready();
for (const [method, url] of [
  ['GET', '/manage/events/A/sec/any/deep/path'], ['HEAD', '/manage/events/A/sec/zzz'],
  ['POST', '/manage/events/A/sec/direct'], ['GET', '/manage/events/A/sec/child'],
  ['PUT', '/manage/events/A/sec/deep/g/q/w'], ['GET', '/manage/events/A/sec/early-hook/x'],
  ['GET', '/manage/events/A/sec/dup/B'],
]) {
  const r = await app.inject({ method, url });
  console.log(method, url, '->', r.statusCode, r.body);
}
await app.close();
