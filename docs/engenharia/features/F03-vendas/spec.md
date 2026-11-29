# F03: Vendas e ingressos: spec

Dono: engenheiro. Origem: [PRD](../../../produto/prd.md) (F03-A01 a A25, XC-F03-*), ADR [0002](../../../arquitetura/adr/0002-concorrencia-lotacao.md), [0003](../../../arquitetura/adr/0003-cancelamento-transacional.md), [0004](../../../arquitetura/adr/0004-gateway-duravel.md), [0005](../../../arquitetura/adr/0005-superficie-de-verificacao.md), [0011](../../../arquitetura/adr/0011-integridade-do-modelo-fisico.md), [0013](../../../arquitetura/adr/0013-relogio-de-parede.md). Contrato do módulo e das rotas: [contratos.md §4 e §12](../../../arquitetura/software/contratos.md). Tabela e SQL: [modelo-fisico.md §2.5 e §4](../../../arquitetura/dados/modelo-fisico.md). Corridas: [integridade-concorrencia.md](../../../arquitetura/dados/integridade-concorrencia.md). Estados e sequências: [estados.md](../../../arquitetura/software/estados.md), [sequencias.md](../../../arquitetura/software/sequencias.md). Esses textos não são repetidos aqui.

## 1. Objetivo
Ser o **único escritor do ingresso**: vender um ingresso por qualquer canal sem estourar a lotação (R07), responder sem esperar o gateway (R06), aplicar a resposta do gateway só em ingresso pendente (R08), reagir ao cancelamento na mesma transação (R11) e dar as leituras de vagas, ingresso, check-in e painel (R05, R09, R10, R12). F03 não tem tela: os canais são de F06 e F07; o avaliador a exerce por `/internal/tickets` (perfil de teste).

## 2. Escopo
Dentro (`src/modules/tickets/`, depende de `accounts`, `events` e `gateway`):
- Migração `tickets` (modelo físico §2.5).
- `api.ts` com as operações de contratos §4 (`purchase`, `seatsFor`, `seatsOf`, `getTicket`, `listByParticipant`, `findByCode`, `markCheckedIn`, `summary`).
- Portas de F02: `OccupancyReader` e `CancellationHandler`, registradas em `register()`.
- Laço `resolve-tickets` (250 ms, pool de fundo).
- `/internal/tickets` no perfil de teste.

Fora do módulo, **só** os quatro arquivos do repasse de `overrides` (contratos §12, exceção declarada): `src/core/types.ts`, `src/core/app.ts`, `src/modules/events/index.ts`, `src/modules/events/domain/service.ts`.

Fora: telas, API de parceiros, mensagens de R10, painel. F04 não é alterada.

## 3. Decisões técnicas

### 3.1 O que sustenta R07
1. A compra trava a linha do evento (`lockEvent`) **antes** de contar; contagem e inserção na mesma transação READ COMMITTED. Cada instrução tira um instantâneo novo, então a contagem de quem esperou a trava já enxerga o que o anterior commitou.
2. Não há contador de vagas: ocupadas são sempre `count(*)` de `pending` e `confirmed`.
3. Só a compra aumenta a ocupação. Recusa, cancelamento e check-in nunca aumentam.
4. A redução de lotação (F02) usa a mesma trava e o leitor de ocupadas de F03.

### 3.2 O que sustenta R11
1. `onEventCancelled` é **uma instrução** com `CASE`, dentro da transação de `cancelEvent`, que já travou o evento. Falha desfaz o cancelamento.
2. O laço só escreve com `WHERE id = $1 AND status = 'pending'`. `FOR UPDATE SKIP LOCKED` só evita trabalho duplicado; a corretude não depende dele.
3. Compra concorrente relê o estado sob a trava.
4. Sem deadlock: o laço nunca espera por trava de linha (só toma o que está livre e só atualiza o que já tomou), não toca o evento, e o `UPDATE` de status não altera coluna de chave estrangeira (não toma trava na linha do evento).

### 3.3 Nova tentativa de `purchase` (ADR 0013 item 2)
SQLSTATE `57014` ou `55P03` repete a transação inteira **uma** vez. Qualquer outro erro, ou a segunda falha, propaga. Mora em `domain/`.

### 3.4 Laço de resolução
Uma passada percorre todos os pendentes em lotes de 200 por cursor de id, uma transação curta por lote. Erro depois de lido o lote não impede os lotes seguintes: o cursor passa por ele e o primeiro erro é relançado no fim (o executor registra e a próxima volta tenta de novo). Erro na própria leitura encerra a passada. Nada vive em memória: reinício recomeça do banco.

### 3.5 Entradas hostis
Texto com byte NUL em id de evento, id de ingresso ou código não chega ao banco: a leitura devolve "não encontrado" (ou `event_not_available`). `buyerEmail` vazio, com NUL ou acima de 254 caracteres e combinação canal x comprador inválida são **erro de programação** em `purchase` (lança); validar o e-mail é de quem apresenta (F07), e `/internal` responde 422 `invalid_request`.

### 3.6 Superfície de verificação (`/internal/tickets`)
Rotas e códigos de contratos §4. Escolhas que o contrato do módulo não fixa:
| Rota | Sucesso | Erros além dos do §4 |
|---|---|---|
| `POST /purchase` | 202 `{ ticketId, code, status }` | 422 `invalid_request` (corpo ou comprador inválido, inclusive `participantId` que não é conta); 503 `busy` |
| `GET ?eventId=` | `{ tickets: [TicketStamped] }` (ordem de criação) | 422 sem `eventId` |
| `GET /:id`, `GET /by-code?eventId=&code=` | `TicketStamped` | 404 `ticket_not_found` |
| `POST /:id/check-in` `{eventId}` | 200 `{ ticketId, checkedIn: true }` | 404, 409 |
| `GET /summary?eventId=` | `TicketSummary` (zeros se não houver ingresso) | 422 sem `eventId` |
| `GET /seats?eventIds=a,b` | `{ seats: { <id>: { occupied, available } } }`; id desconhecido fica de fora | 422 sem `eventIds` |

Nenhuma resposta de erro ecoa o corpo recebido.

## 4. Riscos
| Risco | Tratamento |
|---|---|
| Relógio do host salta (ADR 0013) | Testes de lógica com atraso de 60 s e vencimento forçado; testes de prazo comparam parede e monotônico e invalidam a medição |
| Teste de corrida que passa sempre | Mutações: `lockEvent` sem `FOR UPDATE` automatizada no gate; demais provadas manualmente e registradas na evidência |
| Laços de várias aplicações de teste no mesmo banco resolvendo ingressos alheios | Os testes de F03 usam um banco próprio por arquivo, criado e apagado pelo teste |
