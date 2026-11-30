# Contratos entre módulos

Dono: arquiteto-software. Forma: [ADR 0010](../adr/0010-contratos-entre-modulos.md). Mudança de contrato exige registro e atualização deste arquivo no mesmo PR. Os contratos de feature (engenharia) apontam para cá, sem copiar.

## 0. Convenções
```ts
type Result<T, E extends string> = { ok: true; value: T } | { ok: false; error: E };
type Queryable = { query<R>(sql: string, params?: unknown[]): Promise<{ rows: R[]; rowCount: number }> };
type Tx = Queryable;                 // transação aberta por db.tx(fn)
type Actor = { role: 'visitor' } | { role: 'participant' | 'organizer'; id: string };
type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';
type EventState = 'draft' | 'published' | 'cancelled';
```
- Funções são exportadas por `src/modules/<m>/api.ts`. Quem escreve aceita `tx?: Tx` como **último** parâmetro: com `tx` participa da transação do chamador; sem, abre a sua. Leituras aceitam `tx?` também.
- Erro de domínio é valor (`ok:false`); exceção só para falha inesperada (banco, bug).
- Tradução (mensagem em português, status HTTP) é de quem apresenta (F05, F06, F07, F08, F10). Tabelas de mapeamento na seção de cada apresentador.
- "Não encontrado" e "de outro dono" são o **mesmo** erro `not_found` (ADR 0006).
- Ids públicos: `evt_` e `tkt_` + 10 caracteres (ADR 0009). Dinheiro: inteiro em centavos. Datas: `Date` (UTC) no domínio; ISO com `-03:00` só na borda (`core/time`).

Núcleo (`src/core/`, F00), usado por todos:
```ts
interface Db extends Queryable { tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T>; close(): Promise<void> }
interface Clock { now(): Date }                 // injetável em teste
interface CodeGenerator { next(): string }      // 8 chars [A-Z0-9]; injetável para forçar colisão
interface ModuleContext {
  app: FastifyInstance; db: Db /* pool HTTP, 8 conexões (ADR 0002) */; bgDb: Db /* pool próprio de 2, só para laços de fundo (ADR 0002) */; config: Config; clock: Clock; codes: CodeGenerator; logger: FastifyBaseLogger;
  background: { every(name: string, ms: number, fn: (db: Db) => Promise<void>): void };  // laços recebem bgDb; sem sobreposição da mesma tarefa
  manage?: unknown;              // F05 preenche; consumidores usam getManageApi(ctx) (§5)
  overrides?: Readonly<ModuleOverrides>;  // só existe quando a suíte passa overrides ao buildApp (§12)
}
interface Module { name: string; dependsOn: string[]; register(ctx: ModuleContext): void | Promise<void> }
// config: único ponto de leitura de env; ignora variáveis de teste fora de CATRACA_PROFILE=test (ADR 0007)
```
`core/money`: `parseReais(text: string): Result<number, 'invalid_price'>` (ignora espaços nas pontas; regex `^\d+([.,]\d{1,2})?$`; devolve centavos inteiros, maiores que 0 e até 100.000.000, isto é, R$ 1.000.000,00) e `formatReais(cents): string`. `core/time`: `parseLocalDateTime(text, offset?): Date | null` e `toApiIso(date, offset?): string` (deslocamento padrão `-03:00`).

## 1. F01 accounts

### Provê (`accounts/api.ts`)
```ts
register(input: { name: string; email: string; password: string }, tx?): Promise<Result<{ userId: string }, 'invalid_name' | 'invalid_email' | 'invalid_password' | 'email_taken'>>
login(input: { email: string; password: string }, tx?): Promise<Result<{ userId: string; role: 'participant'|'organizer'; sessionToken: string }, 'invalid_credentials'>>
logout(sessionToken: string): Promise<void>
resolveSession(sessionToken: string | undefined): Promise<Actor>   // visitor se ausente, inválido ou expirado

// cookie de sessão: uma só definição, usada pelas telas de F06 e por /internal/accounts
SESSION_COOKIE: 'sid'; SESSION_TTL_SECONDS: number /* 7 dias */
sessionCookie(token: string): string      // valor de Set-Cookie: Max-Age, Path=/, HttpOnly, SameSite=Lax
clearedSessionCookie(): string            // apaga o cookie (Max-Age=0)
```
- `register` sempre cria `participant`; qualquer papel enviado é ignorado (não existe parâmetro). `email_taken` vem da violação do `UNIQUE (email_normalized)`, não de checagem prévia.
- Precedência de validação: nome, e-mail, senha. `login`: um só erro para e-mail desconhecido e senha errada.
- Plugin de F01 (hook global): lê cookie `sid`, chama `resolveSession`, define `req.actor`; aplica a checagem de Origin em requisições não-GET (ADR 0006).
- Validação: senha de 8 a 128 caracteres; e-mail `local@dominio.tld`. Criação e expiração de sessão usam a porta `Clock`; um laço de hora em hora apaga as expiradas.
- A checagem de Origin (403) vale para POST, PUT, PATCH e DELETE, exceto `/api/partner` e `/internal`.
- Seed (`seed.ts`): 2 organizadores e 1 participante de `config/demo-credentials.json`; falha alto se papel ou senha de conta existente divergirem (modelo físico §8).
- `/internal/accounts` (perfil de teste): `POST register` (201, abre sessão; 409 `email_taken`; 422 validação), `POST login` (200; 401), `POST logout` (204, ignora o corpo), `GET session` (o `Actor`), `GET counts` (`{ organizers, participants }`).
- F01 não tem telas: `/signup`, `/login` e `/logout` são de F06.

### Consome
`core`: `Db`, executor de seed.

## 2. F02 events

### Tipos
```ts
interface EventView { id: string; ownerId: string; name: string; venue: string; startsAt: Date;
  capacity: number; priceCents: number; state: EventState }
interface EventInput { name: string; venue: string; startsAt: Date; capacity: number; price: string /* reais, texto */ }
type EventValidationError = 'invalid_name' | 'invalid_venue' | 'invalid_start' | 'invalid_capacity' | 'invalid_price';
```

### Provê (`events/api.ts`)
```ts
createEvent(actorId: string, input: EventInput, tx?): Promise<Result<EventView, EventValidationError>>
updateEvent(actorId: string, eventId: string, patch: Partial<EventInput>, tx?):
  Promise<Result<EventView, 'not_found' | 'event_cancelled' | EventValidationError | 'capacity_below_occupied'>>
publishEvent(actorId: string, eventId: string, tx?): Promise<Result<EventView, 'not_found' | 'invalid_state' | 'invalid_start'>>
cancelEvent(actorId: string, eventId: string, tx?): Promise<Result<EventView, 'not_found' | 'invalid_state'>>

getEvent(eventId: string, tx?): Promise<EventView | null>                       // sem checagem de dono (uso interno de módulos)
getEventsByIds(ids: string[], tx?): Promise<Map<string, EventView>>
getOwnedEvent(actorId: string, eventId: string, tx?): Promise<EventView | null> // null = inexistente ou de outro dono
listOwnedEvents(actorId: string): Promise<EventView[]>
listOnSale(): Promise<EventView[]>                                             // state = published, ordenado por startsAt

lockEvent(tx: Tx, eventId: string): Promise<EventView | null>                  // SELECT ... FOR UPDATE; leitura sob trava
registerOccupancyReader(reader: OccupancyReader): void
registerCancellationHandler(handler: CancellationHandler): void
```
- **Dono:** toda operação de escrita exige `actorId`, confere `ownerId` após `lockEvent` e devolve `not_found` se não for dono (indistinguível de inexistente). `actorId` de participante nunca é dono: `not_found`.
- **Precedência `createEvent`:** nome, local (`venue`), data, lotação, preço. Data deve ser > `clock.now()`; lotação inteira >= 1; preço por `parseReais`.
- **Precedência `updateEvent`:** `lockEvent`; `not_found`; `event_cancelled`; validação do estado **final** (mescla de `patch` sobre o evento, incluindo data no futuro mesmo que a data não tenha mudado; ordem como em `createEvent`); porta `OccupancyReader` só se a lotação mudou para menos; `capacity_below_occupied` se `capacity < occupied`. Vale em `draft` e `published`.
- **`publishEvent`:** só `draft`; data de início > agora (`invalid_start`); `invalid_state` caso contrário.
- **`cancelEvent`:** só `published` (`invalid_state` para rascunho e cancelado); chama os tratadores na mesma transação (seção 2.1).
- Preço alterado em evento publicado afeta compras futuras; o valor pago de ingressos existentes não muda (F03).
- `createEvent` com `actorId` fora de 1 a 64 caracteres é erro de programação (lança). `cancelled_at` e `published_at` vêm da porta `Clock`.
- Rotas `/internal/events` (perfil de teste, `X-Test-Token`): `POST /internal/events` (`{actorId, ...EventInput}`), `PATCH /internal/events/:id` (`{actorId, ...patch}`), `POST /internal/events/:id/publish` e `/cancel` (`{actorId}`), `GET /internal/events/:id`, `GET /internal/events/on-sale`. Corpo de erro: `{ "error": "<código>" }`; 404 para `not_found`, 409 para `invalid_state`/`event_cancelled`/`capacity_below_occupied`, 422 para validação. Criação: 201 com o `EventView` (`startsAt` ISO `-03:00`); sem `actorId` válido, 422 `invalid_actor` (código só desta rota); nas demais escritas, ator inválido é `not_found`. `GET on-sale` responde `{ events: [...] }`. `startsAt` de entrada: ISO 8601 com deslocamento ou `AAAA-MM-DDTHH:mm` em `-03:00`. `57014` e `55P03`: 503 `busy`.

### 2.1 Portas (declaradas por F02, ADR 0002 e 0003)
```ts
interface OccupancyReader { occupied(tx: Tx, eventId: string): Promise<number> }        // pending + confirmed
interface CancellationHandler { onEventCancelled(tx: Tx, eventId: string): Promise<void> }  // falha = rollback do cancelamento
```
- `registerOccupancyReader`: aceita um leitor; segundo registro lança erro (programação). Sem leitor registrado, `occupied` vale 0.
- `registerCancellationHandler`: lista; tratadores rodam na ordem de registro, dentro da transação de `cancelEvent`, depois de marcar `cancelled`. Registro só em `register()` do módulo (nunca depois da subida).
- Implementa: F03 (`tickets`). Registro em `tickets.register(ctx)`.

### Consome
`core`: `Db`, `Clock`, `core/money`, gerador de ids.

## 3. F04 gateway

### Provê (`gateway/api.ts`)
```ts
authorize(tx: Tx, cardNumber: string): Promise<Result<{ authorizationId: string }, 'invalid_card'>>
resultsFor(authorizationIds: string[], tx?: Tx): Promise<Map<string, 'approved' | 'declined'>>
```
- `authorize` presume cartão de 16 dígitos (a validação de negócio é de F03); `invalid_card` é rede de segurança. Decide resultado pelo final, sorteia o atraso (faixas do ADR 0004; no perfil de teste `GATEWAY_DELAY_MS_<final>` via `config`), grava a linha na transação do chamador (`outcome`, `due_at = clock_timestamp() + atraso`, `last4`) e descarta o número.
- `resultsFor` devolve só as autorizações com `due_at <= clock_timestamp()` do banco (nunca `now()`: ADR 0004 e 0009); id sem resultado pronto ou desconhecido não entra no mapa. F04 não conhece ingresso.
- `/internal/gateway` (teste): `POST /internal/gateway/authorize` (`{cardNumber}` → `{authorizationId}`, em transação própria) e `GET /internal/gateway/results?ids=a,b` (→ `{ results: { id: outcome } }`). O avaliador mede o atraso consultando `results` até aparecer. `GET /internal/gateway/authorizations/:id` devolve só `{ outcome, dueAt, createdAt }` para conferir faixa de atraso contra os carimbos do ingresso.
- Nenhum acesso à rede no módulo (F04-A09); o número completo nunca é gravado, logado ou devolvido.

### Consome
`core`: `Db`, `config`.

## 4. F03 tickets

### Tipos
```ts
type Channel = 'storefront' | 'partner';
interface TicketView { id: string; code: string; eventId: string; status: TicketStatus; checkedIn: boolean;
  paidCents: number; channel: Channel; participantId: string | null; createdAt: Date }
interface SeatsView { occupied: number; available: number }
interface TicketSummary { byStatus: Record<TicketStatus, number>; checkedInConfirmed: number;
  confirmedPaidCents: number; occupied: number }
```

### Provê (`tickets/api.ts`)
```ts
purchase(input: ({ channel: 'storefront'; participantId: string } | { channel: 'partner'; buyerEmail: string })
                  & { eventId: string; cardNumber: string }):
  Promise<Result<{ ticketId: string; code: string; status: 'pending' }, 'invalid_card' | 'event_not_available' | 'sold_out'>>

seatsFor(events: Array<{ id: string; capacity: number; state: EventState }>, tx?): Promise<Map<string, SeatsView>>
getTicket(ticketId: string, tx?): Promise<TicketView | null>
listByParticipant(participantId: string): Promise<TicketView[]>                  // mais recentes primeiro
findByCode(eventId: string, code: string, tx?): Promise<TicketView | null>        // null: código inexistente ou de outro evento
markCheckedIn(eventId: string, ticketId: string, tx?):
  Promise<Result<{ ticketId: string }, 'already_used' | 'not_confirmed' | 'ticket_not_found'>>
summary(eventId: string, tx?): Promise<TicketSummary>                             // uma instrução SQL
seatsOf(capacity: number, state: EventState, occupied: number): number            // função pura: única fórmula de vagas
```
- **`purchase`:** sem `tx` (abre a própria). Ordem: (1) cartão com exatamente 16 dígitos numéricos, `invalid_card`, **antes de qualquer consulta**; (2) transação; `lockEvent`; (3) evento nulo ou `state != published` = `event_not_available`; (4) contagem de pending+confirmed, `occupied >= capacity` = `sold_out`; (5) `gateway.authorize(tx, cardNumber)`; (6) `INSERT` do ingresso `pending` com `paid_cents` = preço lido sob a trava, `authorization_id`, canal, `participant_id` (canal `storefront`) ou `buyer_email` (canal `partner`), conforme `tickets_buyer_chk`; o e-mail do comprador **nunca** é vínculo com conta. Canal e comprador formam uma união discriminada: combinação inválida não compila e, em execução, `purchase` lança erro de programação (o CHECK do banco é a última defesa), código por `INSERT ... ON CONFLICT DO NOTHING` (sem alvo, como no modelo físico; cobre também colisão de id) com até 5 tentativas. Commit; só então responde. Cartão 4000000000000001 etc. nunca saem do processo.
- **Nova tentativa ([ADR 0013](../adr/0013-relogio-de-parede.md)):** se a transação de `purchase` falhar com SQLSTATE `57014` ou `55P03`, repetir **uma vez**, inteira; nenhum outro erro é repetido; a segunda falha propaga (o apresentador responde 503). Erro em um lote não para o laço de resolução. Testes de tempo e `forceDue`: ADR 0013 itens 5 e 6.
- **`seatsFor`:** uma consulta agregada sem trava (`GROUP BY event_id`). `available = seatsOf(capacity, state, occupied)` = `state === 'cancelled' ? 0 : max(0, capacity - occupied)`. Única fórmula de vagas; F06 e F07 usam `seatsFor`, F09 usa `seatsOf`. Vazio de ingressos = `occupied: 0`.
- **`markCheckedIn`:** `UPDATE ... SET checked_in = true WHERE id = $1 AND event_id = $2 AND status = 'confirmed' AND NOT checked_in`. 1 linha = ok. 0 linhas: relê por `(id, event_id)`; inexistente = `ticket_not_found`; `checked_in` já verdadeiro e `confirmed` = `already_used`; demais = `not_confirmed`. Ingresso `refunded` com `checked_in` verdadeiro responde `not_confirmed` (F08 reinterpreta, seção 8).
- **`summary`:** uma instrução `SELECT count(*) FILTER (...) ... FROM tickets WHERE event_id = $1` (dados/modelo-fisico.md §6); `COUNT FILTER` por status, `checkedInConfirmed` (status confirmed e checked_in), `confirmedPaidCents = SUM(paid_cents) FILTER (confirmed)`, `occupied = pending + confirmed`; leitura única consistente (F03-A20, F09-A07).
- Valor pago nunca muda depois da inserção; estados só mudam por `UPDATE ... WHERE status = <origem>` (ADR 0011).

### Implementa (portas de F02)
```ts
occupied(tx, eventId): Promise<number>               // OccupancyReader: COUNT em (pending, confirmed)
onEventCancelled(tx, eventId): Promise<void>         // CancellationHandler: um UPDATE (ADR 0003)
```

### Interno (laço de fundo, não é API)
`resolvePending(db)` a cada 250 ms (`ctx.background.every('resolve-tickets', 250, ...)`), no pool `bgDb` de 2 conexões. Varre **todos** os pendentes em lotes paginados por cursor de id, cada lote em transação curta: `SELECT id, authorization_id FROM tickets WHERE status='pending' AND id > $cursor ORDER BY id LIMIT 200 FOR UPDATE SKIP LOCKED`; `gateway.resultsFor(ids, tx)`; para cada resultado, `UPDATE ... SET status=$2, status_changed_at=clock_timestamp() WHERE id=$1 AND status='pending'`; o cursor avança para o maior id lido e repete até o lote vir vazio (pendentes lentos 0003/0004 não escondem os rápidos). Não toca o evento. A corretude vem do `WHERE status='pending'`, não do `SKIP LOCKED`.

### `/internal/tickets` (teste)
`POST /internal/tickets/purchase` (corpo de `purchase`), `GET /internal/tickets?eventId=` (lista os ingressos do evento), `GET /internal/tickets/:id` (inclui `createdAt`, `statusChangedAt`, `authorizationId`; ver §12), `GET /internal/tickets/by-code?eventId=&code=`, `POST /internal/tickets/:id/check-in` (`{eventId}`), `GET /internal/tickets/summary?eventId=`, `GET /internal/tickets/seats?eventIds=a,b`. Erros: `ticket_not_found` 404, `event_not_available` 404, `sold_out` 409, `invalid_card` 422, `already_used`/`not_confirmed` 409.

### Consome
- F02: `lockEvent`, `registerOccupancyReader`, `registerCancellationHandler`.
- F04: `authorize`.
- F01: só o identificador do participante como dado (sem chamada).
- `core`: `Db`, `CodeGenerator`, `Clock`.

## 5. F05 manage (guarda e pontos de extensão)

### Provê para módulos (`ctx.manage`, `manage/api.ts`)
```ts
interface ManageApi {
  addSection(section: ManageSection): void;
  // para as rotas POST de seção: responde a página de gestão completa, trocando o fragmento de uma seção
  renderPage(req: ManageRequest, reply: FastifyReply,
             opts: { status: 200 | 422; sectionId: string; fragment: SafeHtml }): Promise<FastifyReply>;
}
declare function getManageApi(ctx: ModuleContext): ManageApi;   // lança se manage não registrou (dependsOn)
interface ManageSection {
  id: string;                       // slug; vira o segmento da rota: /manage/events/:eventId/<id>
  title: string;
  order?: number;                   // posição na página; padrão 100; empate por id
  isAvailable?(event: EventView): boolean;   // padrão: sempre; ex.: edição some em evento cancelado
  render(req: ManageRequest): Promise<SafeHtml>;      // fragmento mostrado na página de gestão
  routes?(scope: FastifyInstance): void;              // rotas próprias, relativas a /manage/events/:eventId/<id>
}
interface ManageRequest extends FastifyRequest { actor: { role: 'organizer'; id: string }; managedEvent: EventView }
```
- F05 atribui `ctx.manage` em `register()`; `core` o tipa como `unknown` e **não muda** por causa de F05.
- `renderPage` relê o evento (estado e `isAvailable` atuais) antes de desenhar. Se a seção alvo ficou indisponível (edição de evento cancelado), o `fragment` aparece no topo da página, sem o invólucro `section`.
- Ids e `order` das seções: `dashboard` (10), `checkin` (20), `eventedit` (30), `example` (900, só no perfil de teste). F05 envolve cada uma em `data-testid="section"` com `data-section-id="<id>"`; indisponível fica sem invólucro.
- `addSection` só é válido durante `register()`; id duplicado lança erro na subida. Registrar uma seção **não edita arquivo existente** (F05-A08).
- Páginas de seção e suas rotas (GET e POST) ficam **dentro** do escopo guardado: o `preHandler` da guarda roda antes de qualquer manipulador de seção. Seção nunca implementa sua própria checagem de dono.
- Seção de exemplo (`manage/example-section.ts`): prova o caminho para F05-A08 e é o modelo para F08, F09 e F10. Só é registrada no **perfil de teste**: no padrão não há a seção nem a rota dela (`.../example` responde como caminho desconhecido).

### Guarda de dono
Plugin com prefixo `/manage/events/:eventId`, `preHandler`:
1. `req.actor.role === 'visitor'`: **303** a `/login?next=<caminho local>`. Em GET, `next` é o caminho pedido; nos demais métodos, a página `/manage/events/:eventId` (o POST não é retomado). Vale também para `/manage` e `/manage/events/new` (ali, `next` é o próprio caminho), onde o participante recebe o 404 idêntico. A checagem de Origin de F01 (403) roda antes.
2. Senão `events.getOwnedEvent(actor.id, eventId)` (participante nunca é dono). Nulo: responde **404 com o mesmo corpo** da rota desconhecida (`core` renderiza uma só página `not_found`), sem nome, número nem pista. Evento inexistente, de outro dono e participante logado: respostas idênticas em status, cabeçalhos relevantes e corpo.
3. Define `req.managedEvent` (estado lido na guarda; seções que dependem de estado atual re-lêem sob a operação do dono, nunca confiam só nesse valor).

Defesa em profundidade: as operações de F02 conferem o dono de novo (não dependem da guarda). Chamada direta a uma seção POST ou a `/internal` sem passar pela guarda também é negada para quem não é dono.

### Rotas próprias de F05
`GET /manage` (lista dos próprios eventos), `GET|POST /manage/events/new`, `GET /manage/events/:eventId` (página com seções), `POST /manage/events/:eventId/publish`, `POST /manage/events/:eventId/cancel`. A rota `new` é registrada **antes** do prefixo com parâmetro e protegida só por papel organizador (sem evento ainda).

Mapeamento de erros de F02 em mensagens de formulário: `invalid_name` "Informe o nome", `invalid_venue` "Informe o local", `invalid_start` "A data deve ser futura", `invalid_capacity` "Lotação deve ser um inteiro de 1 ou mais", `invalid_price` "Preço inválido (até 2 casas, maior que zero)", `invalid_state` "Ação não permitida neste estado".

### Consome
F01: `req.actor` (plugin de sessão); F02: `getOwnedEvent`, `listOwnedEvents`, `createEvent`, `publishEvent`, `cancelEvent`.

## 6. F06 storefront

### Provê
Telas (sem API de módulo): `GET /` (vitrine), `GET /events/:id`, `POST /events/:id/purchase`, `GET /my-tickets`, `GET|POST /signup`, `GET|POST /login`, `POST /logout`.
- `GET /`: o núcleo serve uma página de abertura só enquanto nenhum módulo registra a rota; F06 a assume.
- Vitrine: `listOnSale()` + `seatsFor(events)`; esgotado mostra "Ingressos esgotados" e não oferece compra.
- Compra: exige `participant`; visitante é redirecionado a `/login?next=<caminho local do evento>` e volta depois. `next` só é aceito se começar com `/` e não com `//` (sem redirecionamento aberto). Organizador logado não compra (mensagem).
- Proteção de reenvio (F06-A09): após `purchase`, resposta `303` para `/my-tickets` (POST-redirect-GET). O formulário leva um `nonce` por renderização; o servidor o consome de forma atômica (`Map.delete` retorna verdadeiro uma só vez; expira em 10 min medidos por `performance.now()`; vive no processo). Reenvio do mesmo `nonce`, inclusive simultâneo, não cria ingresso e mostra "Compra já enviada; veja Meus ingressos". Perder o `Map` num reinício só rejeita o envio com "Recarregue a página".

Mapeamento de erros de F03: `invalid_card` "Cartão inválido: informe 16 dígitos", `event_not_available` "Evento indisponível", `sold_out` "Ingressos esgotados". Rótulos de status: `pending` pendente, `confirmed` confirmado, `declined` recusado, `cancelled` cancelado, `refunded` estornado.

### Consome
F01: `register`, `login`, `logout`; F02: `listOnSale`, `getEvent`, `getEventsByIds`; F03: `purchase`, `seatsFor`, `listByParticipant`.

## 7. F07 partner

### Provê (`/api/partner`, contrato fixo do brief)
| Rota | Sucesso | Erros |
|---|---|---|
| `GET /api/partner/events` | 200 `[{ id, name, startsAt, priceCents, availableSeats }]` | 401 |
| `POST /api/partner/events/:id/purchases` (`{buyerEmail, cardNumber}`) | 202 `{ ticketId, code, status: "pending" }` | 401, 422, 404, 409 |
| `GET /api/partner/tickets/:id` | 200 `{ ticketId, code, eventId, status, checkedIn }` | 401, 404 |

Precedência fixa: **chave, corpo, evento, vaga**. A checagem da chave é um `onRequest` do **núcleo** sobre todo `/api/partner` (entregue por F00, antes de ler o corpo); F07 só adiciona rotas e não a reimplementa. Corpo válido = `buyerEmail` e-mail bem formado e `cardNumber` string com 16 dígitos (a regra do cartão é a de F03; F07 só confere presença e tipo e deixa F03 responder `invalid_card`, que também vira 422).

| Erro de F03 / de F07 | Status | Corpo |
|---|---|---|
| chave ausente ou errada | 401 | `{"error":"unauthorized"}` |
| corpo inválido, `invalid_card` | 422 | `{"error":"invalid_request"}` |
| `event_not_available` | 404 | `{"error":"event_not_available"}` |
| `sold_out` | 409 | `{"error":"sold_out"}` |
| `ticket_not_found` (consulta) | 404 | `{"error":"ticket_not_found"}` |

Detalhes: `startsAt` via `toApiIso` (com `-03:00`); `availableSeats` de `seatsFor`. A compra chama `purchase({ channel: 'partner', buyerEmail, ... })`. Resposta nunca repete `cardNumber`; logger com redator em `cardNumber` e `buyerEmail`. A chave vem de `config.partnerApiKey` (fonte: `config/demo-credentials.json`). Evento id malformado = `event_not_available`; ticket id malformado = `ticket_not_found`.

### Consome
F00: `config`; F02: `listOnSale`, `getEvent`; F03: `purchase`, `seatsFor`, `getTicket`.

## 8. F08 checkin

### Provê (`checkin/api.ts`)
```ts
type CheckInOutcome = 'admitted' | 'invalid_for_event' | 'event_cancelled' | 'not_confirmed' | 'already_used';
checkIn(actorId: string, eventId: string, code: string): Promise<Result<{ outcome: CheckInOutcome }, 'not_found'>>
```
`not_found` = evento inexistente ou de outro dono (a seção é guardada, mas a operação confere de novo). Os cinco resultados são **valores de sucesso** (mensagens de R10), não erros.

Ordem (R10), primeira verdadeira vence:
1. `findByCode(eventId, code.trim().toUpperCase())` nulo: `invalid_for_event`.
2. `events.getEvent(eventId)` relido (não confia na guarda): `state === 'cancelled'`: `event_cancelled`.
3. `markCheckedIn(eventId, ticket.id)`:
   - ok: `admitted`; `already_used`: `already_used`;
   - `not_confirmed`: **relê o evento**; se `cancelled`, `event_cancelled`; senão `not_confirmed`;
   - `ticket_not_found` (corrida improvável): `invalid_for_event`.

Mensagens: `admitted` "Entrada liberada", `invalid_for_event` "Ingresso inválido para este evento", `event_cancelled` "Evento cancelado", `not_confirmed` "Ingresso não confirmado", `already_used` "Ingresso já utilizado". Em evento cancelado a seção mostra "Evento cancelado" no lugar do campo (`isAvailable` permanece verdadeiro; o render decide).

Seção: id `checkin`; rota `POST /manage/events/:eventId/checkin` (campo `code`). 

### Consome
F03: `findByCode`, `markCheckedIn`; F02: `getEvent`, `getOwnedEvent`; F05: `ctx.manage.addSection`.

## 9. F09 dashboard

### Provê (`dashboard/api.ts`)
```ts
interface DashboardView { confirmed: number; pending: number; checkedIn: number; seatsAvailable: number;
  revenueCents: number; refunded: number }
getDashboard(actorId: string, eventId: string): Promise<Result<DashboardView, 'not_found'>>
```
Fonte: `events.getOwnedEvent`, depois **uma** chamada `tickets.summary(eventId)`; `seatsAvailable = seatsOf(evento.capacity, evento.state, summary.occupied)`. Os seis números vêm de uma só instrução SQL; só lotação e estado vêm da leitura anterior do evento, e uma edição de lotação entre as duas leituras apenas desloca `seatsAvailable` (os demais cinco não dependem dela). Mapeamento: `confirmed = byStatus.confirmed` (inclui os que passaram pelo check-in); `pending = byStatus.pending`; `checkedIn = checkedInConfirmed`; `refunded = byStatus.refunded`; `revenueCents = confirmedPaidCents`; `seatsAvailable` de `seatsFor`. Seção: id `dashboard`, só leitura (GET). Receita formatada com `formatReais`.

### Consome
F03: `summary`, `seatsOf`; F02: `getOwnedEvent`; F05: `addSection`.

## 10. F10 eventedit

### Provê
Seção id `eventedit`; rotas `GET` (formulário com valores atuais; mostra as ocupadas como dica) e `POST /manage/events/:eventId/eventedit`. Sem regra própria: converte o formulário em `EventInput` parcial e chama `events.updateEvent(actor.id, eventId, patch)`. `isAvailable = (e) => e.state !== 'cancelled'`; envio direto a evento cancelado devolve `event_cancelled` e a página mostra "Evento cancelado: edição indisponível".

Mapeamento: erros de F05 (validação) mais `event_cancelled` "Evento cancelado", `capacity_below_occupied` "A lotação não pode ser menor que as vagas ocupadas (N)", `not_found` (404 idêntico).

### Consome
F02: `updateEvent`, `getOwnedEvent`; F03: `seatsFor` (só para exibir ocupadas); F05: `addSection`.

## 11. Erros: catálogo
| Código | Origem | Significado |
|---|---|---|
| `not_found` | F02, F08, F09 | inexistente ou de outro dono (indistinguíveis) |
| `invalid_state` | F02 | transição fora da máquina de estados do evento |
| `event_cancelled` | F02 | edição de evento cancelado |
| `capacity_below_occupied` | F02 | R03 |
| `invalid_name/venue/start/capacity/price` | F02 | R01 |
| `invalid_card` | F03 | cartão não tem 16 dígitos numéricos |
| `event_not_available` | F03 | evento inexistente, rascunho ou cancelado |
| `sold_out` | F03 | ocupadas >= lotação |
| `ticket_not_found` | F03 | id (ou código no evento) desconhecido |
| `already_used` / `not_confirmed` | F03 | check-in recusado |
| `email_taken`, `invalid_credentials` | F01 | cadastro e login |

### 11.1 Erro não tratado (`core/errors.ts`)
O que nenhum módulo trata chega a um tratador único do núcleo. Respostas 503 próprias das features e os tratadores de escopo de F07 e do `/internal` de F02 e F03 vêm antes e não mudam.

| Erro | Status | JSON | Página (`<h1>`) |
|---|---|---|---|
| `57014` ou `55P03` | 503 | `{"error":"busy"}` | Serviço ocupado |
| qualquer outro que não seja 4xx | 500 | `{"error":"internal_error"}` | Erro inesperado |
| 4xx do framework | o do erro | resposta padrão do framework, inalterada | idem |

- **Formato:** JSON em `/api` e, só no perfil de teste, em `/internal`; página nos demais caminhos (inclusive `/internal` no padrão, que não existe).
- **Nenhuma resposta 5xx**, nos dois perfis, traz código, mensagem, consulta, pilha ou dado do erro.
- **Log:** o serializador de `err` grava só tipo, mensagem mascarada, quadros da pilha e os campos `code`, `severity`, `schema`, `table`, `column`, `constraint`, `routine` e `statusCode`. `detail`, `where`, consulta e parâmetros não entram. A máscara cobre sequências de 12 ou mais dígitos, e-mails e o valor citado pelo banco. Vale para todo `err` registrado.

## 12. Superfície de teste do núcleo (perfil `test`, ADR 0005 itens 7 a 11)
Todas as rotas `/internal/*` exigem `X-Test-Token` (ausente ou inválido: 401). No modo padrão não existem: respondem a **mesma** página `core/not-found` de qualquer rota desconhecida (status e corpo idênticos; o gate compara).

A igualdade vale para a requisição que passa pela checagem de Origin (§1): GET, HEAD ou método que altera estado com o `Origin` do produto. Essa checagem vem antes da 404 e isenta o prefixo `/internal`. Por isso, **sem** `Origin`, um POST, PUT, PATCH ou DELETE recebe a 404 acima em qualquer caminho de `/internal/*` (o mesmo, quer a rota exista ou não no perfil de teste) e **403** em outra rota desconhecida.

Limite conhecido: no perfil de teste, parâmetro de caminho com mais de 100 caracteres numa rota paramétrica (ex.: `/internal/events/<id longo>`) recebe `414` do roteador **antes** das guardas, mesmo sem token; nenhum manipulador roda.

| Rota | Dono | Corpo / resposta |
|---|---|---|
| `GET /internal/clock` | core | `{ offsetMs, now }` (`now` = hora da porta `Clock`) |
| `POST /internal/clock` | core | `{ offsetMs }` define; `{ advanceMs }` soma; `{}` reinicia. Devolve o mesmo que o GET. Desloca **só** a porta `Clock` (data futura, publicar rascunho vencido); o relógio do banco e o `due_at` do gateway não mudam |
| `GET /internal/audit/event/:id` | core | `{ byStatus: Record<TicketStatus, number>, checkedIn: number, paidCents: number, occupied: number }` por SQL direto sobre as tabelas, **sem** chamar `purchase` nem operações de F03 (exceção declarada à regra de fronteira, só neste arquivo e só no perfil de teste); 404 se o evento não existir |
| `GET /internal/tickets?eventId=` | tickets | `{ tickets: TicketStamped[] }` |
| `GET /internal/tickets/:id` | tickets | `TicketStamped` |
| `GET /internal/gateway/authorizations/:id` | gateway | `{ outcome, dueAt, createdAt }` (ISO UTC); 404 se desconhecida |
| `/internal/events` (criar, ler, `on-sale`, editar, publicar, cancelar, com `actorId`) | events | existem; formato na §2 |
| `/internal/accounts/*` | accounts | formato na §1 |
| `POST /internal/gateway/authorize`, `GET /internal/gateway/results` | gateway | formato na §3 |
| demais `/internal/tickets/*` | tickets | formato na §4 |

```ts
interface TicketStamped extends Omit<TicketView, 'createdAt'> { createdAt: string; statusChangedAt: string | null; authorizationId: string }  // ISO UTC
```
`./catraca audit [eventId]` (psql no container `db`, só leitura, também no modo padrão) é de F00 e não é rota; executa [`dados/audit.sql`](../dados/audit.sql). Sem violação: código **0** e a linha `AUDITORIA OK` (a saída **traz** tabelas de resultado e contagem; não é vazia). Com violação: código **3**, linhas culpadas e `AUDITORIA FALHOU`.

**Token:** `X-Test-Token: catraca-test-token`, valor fixo de demonstração (não é segredo) quando se sobe por `./catraca up --test`. `config.testToken` só difere se `CATRACA_TEST_TOKEN` chegar ao ambiente do processo (a suíte). O README o publica na seção de testes.

### `buildApp` e mutação de protocolo (ADR 0005 item 11)
```ts
// src/core/types.ts (core não importa módulos: por isso o retorno é unknown)
interface ModuleOverrides {
  lockEvent?: (tx: Tx, eventId: string) => Promise<unknown>;   // na prática, LockEventFn de events
  cancellationHandlers?: Array<{ onEventCancelled(tx: Tx, eventId: string): Promise<void> }>;  // ADICIONAIS
}
// src/core/app.ts
interface AppOverrides extends ModuleOverrides { clock?: Clock; codes?: CodeGenerator }
interface BuildAppOptions { overrides?: AppOverrides; config?: Partial<Config>; env?: Env;
  modulesDir?: string; migrate?: boolean /* padrão true: migra e semeia antes de registrar */; logger?: boolean }
declare function buildApp(opts?: BuildAppOptions):
  Promise<{ app: FastifyInstance; config: Config; modules: LoadedModule[]; clock: Clock; close(): Promise<void> }>;
```
- `main.ts` chama `buildApp()` **sem** `overrides`; não há variável de ambiente, rota nem gancho que os injete em produção.
- `clock` e `codes` entram no `ModuleContext` como hoje.

**Repasse aos módulos (entregue na F03).** Foi a exceção declarada ao c4-codigo §7: a branch da F03 tocou, fora do próprio módulo, só os quatro arquivos abaixo, por este motivo.
1. `src/core/types.ts` declara `ModuleOverrides` e `ModuleContext.overrides?`.
2. `src/core/app.ts`: `AppOverrides extends ModuleOverrides`; define `ctx.overrides = { lockEvent, cancellationHandlers }` antes do laço de `register`, **somente** se ao menos um foi passado (senão `undefined`).
3. `src/modules/events/index.ts` passa a `createEventsService` `lockEvent: ctx.overrides?.lockEvent as LockEventFn | undefined` e `extraCancellationHandlers: ctx.overrides?.cancellationHandlers ?? []`.
4. `src/modules/events/domain/service.ts`: o `lockEvent` das dependências é o usado por F02 e o exposto por `api.lockEvent`, então F03 recebe a mesma versão. `cancelEvent` roda os tratadores registrados e **depois** os adicionais, na mesma transação. `registerCancellationHandler` não mudou.

Os tratadores injetados são **adicionais**, não substitutos. Assim o teste de falha prova que o efeito já aplicado pelo tratador real de F03 é desfeito: `cancelEvent` lança, o evento segue `published` e os ingressos ficam como antes.

Provas em `tests/integration/f03-mutation.test.ts`, nos dois níveis do gate, via `buildApp`, sem instanciar o serviço à mão: (a) com `lockEvent` sem `FOR UPDATE` (pode esperar após o `SELECT` para abrir a janela), a rajada de compras estoura a lotação em ao menos uma rodada, e o teste só passa se o estouro aparecer; (b) o tratador adicional que falha, como acima; (c) um `buildApp` seguinte sem `overrides` não herda nada.

## 13. Formulários (HTML, sem JavaScript)
Campos fixos (ADR 0005 item 12): `name`, `email`, `password`, `location` (mapeia para `venue` do domínio), `startsAt` (`datetime-local`, deslocamento `-03:00`), `capacity`, `price` (reais, texto), `cardNumber`, `code`, mais `nonce` na compra. Todo POST exige Origin do produto (ADR 0006). Sucesso = **303**; erro de validação = **422** re-renderizando a página com `data-testid="form-error"`; nenhum formulário responde 200 com erro.

| Formulário (feature) | Rota POST | Campos | 303 para | 422 quando |
|---|---|---|---|---|
| Cadastro (F01 via F06) | `/signup` | `name`, `email`, `password`, `next?` | `next` (local) ou `/` | nome, e-mail ou senha inválidos; e-mail já cadastrado |
| Login (F01 via F06) | `/login` | `email`, `password`, `next?` | `next`; senão `/` (participante) ou `/manage` (organizador) | credenciais inválidas (mensagem genérica) |
| Logout (F01 via F06) | `/logout` | nenhum | `/` | nunca |
| Criar evento (F05) | `/manage/events/new` | `name`, `location`, `startsAt`, `capacity`, `price` | `/manage/events/<id>` | erro de R01 |
| Publicar (F05) | `/manage/events/:eventId/publish` | nenhum | `/manage/events/<id>` | `invalid_state`, `invalid_start` |
| Cancelar (F05) | `/manage/events/:eventId/cancel` | nenhum | `/manage/events/<id>` | `invalid_state` |
| Editar (F10) | `/manage/events/:eventId/eventedit` | `name`, `location`, `startsAt`, `capacity`, `price` (qualquer subconjunto; omitido mantém o valor) | `/manage/events/<id>` | R01, `capacity_below_occupied`, `event_cancelled` |
| Check-in (F08) | `/manage/events/:eventId/checkin` | `code` | **200** com a página e a mensagem (não é 303) | código vazio |
| Compra (F06) | `/events/:id/purchase` | `cardNumber`, `nonce` | `/my-tickets` | `invalid_card`, `sold_out`, `event_not_available`, nonce já usado |

**Edição e releitura:** no GET da página de gestão, o formulário de edição vem preenchido com os valores **atuais** (`name`; `location`; `startsAt` como `AAAA-MM-DDTHH:mm` em `-03:00`; `capacity` inteiro; `price` como `100,00`). No 422, a página reexibe os valores **enviados**; para ler os atuais, faça novo GET. O 200 e o 422 de seção usam `renderPage` (§5).

**Id do evento criado:** vem do cabeçalho `Location: /manage/events/<id>` do 303 de criação, igual para rascunho e publicado (a API de parceiros só lista publicados).

**Página do evento:** `GET /events/:id` de evento inexistente, rascunho ou cancelado responde o 404 de `core/not-found`. Publicado com vaga: traz `purchase-form` (também para visitante, cujo POST dá 303 ao login; não para organizador). Publicado sem vaga: `sold-out`, sem `purchase-form`. POST de compra em evento não publicado: 422 com `form-error`. Esta rota é de F06.

Rotas de GET correspondentes: `/signup`, `/login`, `/manage/events/new`, `/events/:id` (formulário de compra), seção de edição e de check-in na página `/manage/events/:eventId`. Dono inválido ou inexistente: 404 idêntico (não 422). Compra por visitante: 303 para `/login?next=<caminho do evento>`.

## 14. Marcadores `data-testid`
Estáveis; o avaliador lê o texto do elemento (`curl` + extração do atributo). Nomes em inglês, `kebab-case`.

| `data-testid` | Onde (feature) | Conteúdo |
|---|---|---|
| `form-error` | todo formulário com 422 | mensagem de erro em português |
| `checkin-message` | seção de check-in (F08) | uma das 5 mensagens de R10; em evento cancelado, "Evento cancelado" no lugar do campo |
| `dashboard-confirmed`, `dashboard-pending`, `dashboard-checkins`, `dashboard-seats`, `dashboard-revenue`, `dashboard-refunded` | seção de painel (F09) | os seis números: Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita (`R$ 350,00`), Estornados |
| `ticket` (um por ingresso, atributo `data-ticket-id`) | "Meus ingressos" (F06) | contêiner |
| `ticket-status` | dentro de `ticket` | rótulo em português (pendente, confirmado, recusado, cancelado, estornado) |
| `ticket-code` | dentro de `ticket` | código de 8 caracteres |
| `ticket-event` | dentro de `ticket` | nome do evento |
| `sold-out` | página do evento e vitrine (F06) | "Ingressos esgotados" |
| `event-card` (atributo `data-event-id`) | vitrine e lista de gestão | contêiner de evento |
| `event-state` | página de gestão (F05) | rótulo do estado (rascunho, publicado, cancelado) |
| `purchase-form` | página do evento (F06) | o `<form>` de compra; presença e ausência conforme §13 |
| `publish-form`, `cancel-form` | página de gestão (F05) | presentes só quando a ação é permitida (publicar: rascunho; cancelar: publicado) |
| `edit-form` | seção `eventedit` (F10) | o `<form>` de edição; ausente em evento cancelado |
| `checkin-form` | seção `checkin` (F08) | o `<form>` de check-in; ausente em evento cancelado |
| `section` (atributo `data-section-id`) | página de gestão | contêiner de cada seção disponível; ids na §5 (`dashboard`, `checkin`, `eventedit` e, só no perfil de teste, `example`). Edição ausente: não há `section` com `data-section-id="eventedit"` |

Convenção: o `render` de uma seção emite `data-testid` próprios e não repete os de outra; a lista acima é o piso e só cresce por registro.

## 15. Mensagens de `form-error` (textos exatos e estáveis)
| Código ou caso | Texto |
|---|---|
| `invalid_name` | Informe o nome |
| `invalid_venue` | Informe o local |
| `invalid_start` | A data deve ser futura |
| `invalid_capacity` | Lotação deve ser um inteiro de 1 ou mais |
| `invalid_price` | Preço inválido (até 2 casas, maior que zero) |
| `invalid_state` | Ação não permitida neste estado |
| `event_cancelled` | Evento cancelado: edição indisponível |
| `capacity_below_occupied` | A lotação não pode ser menor que as vagas ocupadas (N) |
| `invalid_email` | E-mail inválido |
| `invalid_password` | A senha deve ter de 8 a 128 caracteres |
| `email_taken` | E-mail já cadastrado |
| `invalid_credentials` | E-mail ou senha incorretos |
| `invalid_card` | Cartão inválido: informe 16 dígitos |
| `event_not_available` | Evento indisponível |
| `sold_out` | Ingressos esgotados |
| nonce já usado | Compra já enviada; veja Meus ingressos |
| nonce desconhecido ou expirado | Recarregue a página |
| código vazio no check-in | Informe o código |

Data ausente, mal formada, passada ou igual ao instante atual dá `invalid_start`. N é o número de vagas ocupadas. Com vários campos inválidos, aparece o primeiro da precedência.
