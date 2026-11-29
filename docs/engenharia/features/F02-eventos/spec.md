# F02: Eventos (domínio): spec

Dono: engenheiro. Origem: [PRD](../../../produto/prd.md) (F02-A01 a A10, XC com F02), ADR [0002](../../../arquitetura/adr/0002-concorrencia-lotacao.md), [0003](../../../arquitetura/adr/0003-cancelamento-transacional.md), [0005](../../../arquitetura/adr/0005-superficie-de-verificacao.md), [0006](../../../arquitetura/adr/0006-autorizacao-sessao.md), [0009](../../../arquitetura/adr/0009-tempo-fuso-e-dinheiro.md), [0011](../../../arquitetura/adr/0011-integridade-do-modelo-fisico.md). Contrato do módulo: [contratos.md §2](../../../arquitetura/software/contratos.md). Tabela: [modelo-fisico.md §2.3](../../../arquitetura/dados/modelo-fisico.md).

## 1. Objetivo
Ser o **único escritor do evento** (estado e campos): criar, editar, publicar e cancelar com todas as regras de R01, R02, R03 (preço e a guarda da lotação) e R11, só para o dono (R13), e ler eventos à venda e um evento de forma consistente com a compra. F02 não tem tela: a interface é de F05 e F10; o avaliador exerce F02 pelas rotas `/internal/events` (perfil de teste).

## 2. Escopo
Dentro (módulo `src/modules/events/`):
- Migração `events` (modelo físico §2.3), sem chave estrangeira para contas (ADR 0011).
- `api.ts` com as operações do contrato §2: `createEvent`, `updateEvent`, `publishEvent`, `cancelEvent`, leituras (`getEvent`, `getEventsByIds`, `getOwnedEvent`, `listOwnedEvents`, `listOnSale`), `lockEvent` e as portas `OccupancyReader` e `CancellationHandler` com seus registradores.
- Rotas `/internal/events` só no perfil de teste.

Fora: ingressos, vagas e o efeito do cancelamento nos ingressos (F03 implementa as portas); telas e guarda de página (F05, F10); papéis e sessão (F01). F02 não importa nenhum outro módulo.

## 3. Comportamento
### 3.1 Estados
`draft` -> `published` -> `cancelled` (final). Editar vale em `draft` e `published`; publicar só em `draft`; cancelar só em `published`; `cancelled` não aceita nada.

### 3.2 Validação (R01), nesta ordem
| Campo | Regra | Erro |
|---|---|---|
| `name` | texto, sem espaços nas pontas, 1 a 200 caracteres | `invalid_name` |
| `venue` | idem (formulários chamam de `location`) | `invalid_venue` |
| `startsAt` | instante válido e **estritamente depois** de `clock.now()` | `invalid_start` |
| `capacity` | inteiro de 1 a 100000 | `invalid_capacity` |
| `price` | texto em reais por `parseReais` (até 2 casas, > 0, até R$ 1.000.000,00), guardado em centavos inteiros | `invalid_price` |

Os limites superiores são os do CHECK do banco: F02 devolve erro de domínio antes de chegar nele.

### 3.3 Operações (precedência de erros)
- **`createEvent(actorId, input)`:** valida na ordem acima; cria em `draft` com id `evt_` + 10 caracteres aleatórios (não sequencial).
- **`updateEvent(actorId, eventId, patch)`:** `lockEvent`; `not_found` (inexistente **ou** de outro dono); `event_cancelled`; valida o **estado final** (patch sobre o evento atual, incluindo a data no futuro mesmo que ela não tenha mudado); se a lotação diminuiu, consulta `OccupancyReader.occupied` e devolve `capacity_below_occupied` quando `capacity < occupied`. Campo omitido (ou `undefined`) mantém o valor.
- **`publishEvent`:** `not_found`; `invalid_state` se não for `draft`; `invalid_start` se a data não for futura.
- **`cancelEvent`:** `not_found`; `invalid_state` se não for `published`; marca `cancelled`, chama os `CancellationHandler` na ordem de registro **na mesma transação**; falha de tratador desfaz tudo (o evento continua publicado).
- **Dono (R13):** toda escrita confere `ownerId` depois da trava; outro organizador, participante ou ator vazio recebem `not_found`, igual a evento inexistente. F02 não conhece papéis (não depende de F01): quem garante que o ator é organizador é F05; a auditoria A9 confere `owner_id` quando F01 e F02 coexistem (ADR 0011).
- **Leituras:** `getEvent` e `getEventsByIds` sem checagem de dono (uso interno); `getOwnedEvent` devolve `null` para inexistente ou de outro dono; `listOwnedEvents` do mais novo ao mais antigo; `listOnSale` só `published`, por `startsAt`.
- **`lockEvent(tx, id)`:** `SELECT ... FOR UPDATE` (ADR 0002). É a trava que serializa edição, publicação, cancelamento e, em F03, a compra; por isso a leitura de preço e lotação sob a trava é consistente com a compra.

### 3.4 Portas (ADR 0002 e 0003)
`registerOccupancyReader(reader)`: um só; o segundo lança erro. Sem leitor, ocupadas vale 0. `registerCancellationHandler(handler)`: lista, ordem de registro. Ambos só em `register()` do módulo que implementa (F03). O estado das portas pertence à instância criada em `events.register(ctx)`, de modo que cada `buildApp` começa limpo.

### 3.5 Superfície de verificação (`/internal/events`, perfil de teste, `X-Test-Token`)
Rotas e códigos como em contratos §2: `POST /internal/events`, `PATCH /internal/events/:id`, `POST /internal/events/:id/publish` e `/cancel`, `GET /internal/events/:id`, `GET /internal/events/on-sale`. Corpo de erro `{ "error": "<código>" }`; 404 `not_found`, 409 `invalid_state`/`event_cancelled`/`capacity_below_occupied`, 422 validação (e `invalid_actor` na criação sem ator). Respostas de sucesso: o evento (`id`, `ownerId`, `name`, `venue`, `startsAt` ISO com `-03:00`, `capacity`, `priceCents`, `state`); a criação responde 201; a lista de eventos à venda vem em `{ "events": [...] }`. `startsAt` de entrada: ISO com deslocamento ou `AAAA-MM-DDTHH:mm` (interpretado em `-03:00`). Sem `actorId` válido, as operações de escrita sobre evento existente respondem como `not_found`. Fora do perfil de teste o prefixo não existe (404 padrão do núcleo).

## 4. Decisões de interpretação
1. **Portas e instância por `buildApp`:** o `api.ts` delega a uma instância de serviço criada em `register()`; evita estado vazado entre apps na mesma suíte e permite instanciar o serviço com dependências substitutas nos testes (mutação de trava e tratador que falha), sem tocar o núcleo.
2. **`overrides` de `buildApp`:** o núcleo ainda não repassa `overrides.lockEvent` e `overrides.cancellationHandlers` aos módulos (contratos §12). F02 não edita o núcleo; a mutação de protocolo de F02 é provada instanciando o serviço diretamente. Pendência registrada para o dono do núcleo.
3. **Carimbos:** `published_at` e `cancelled_at` usam o relógio da porta `Clock`; `created_at` e `updated_at` usam o relógio do banco (ordem de criação estável mesmo com relógio fixo nos testes).
4. **Sem listagem por dono em `/internal`:** `listOwnedEvents` existe na API para F05; o avaliador de F02 não precisa dela.

## 5. Critérios
F02-A01 a A10 e as arestas de F02 nos XC do PRD. O mapeamento para verificações está em [contrato.md](contrato.md).
