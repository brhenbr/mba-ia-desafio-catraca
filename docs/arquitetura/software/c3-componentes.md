# C3: componentes

Dono: arquiteto-software. Parte de [visao-solucao.md](../visao-solucao.md) (C2: container `app`) e dos [ADRs](../adr/). Aqui o container `app` é aberto em módulos, um por feature. Operações, erros e portas: [contratos.md](contratos.md). Pastas e convenções: [c4-codigo.md](c4-codigo.md).

## 1. Módulos por feature
Um diretório por feature em `src/modules/<nome>/` (ADR 0008). F00 é o núcleo `src/core/`, não um módulo descoberto.

| Feature | Módulo | Responsabilidade (um dado ou uma superfície) | Escritor único de |
|---|---|---|---|
| F00 | `core` | Descoberta de módulos, executor de migração e de seed, config e perfil, pool e transação, relógio, gerador de código, HTML com escape, layout, logger com redator, `/healthz`, tipos comuns (`Result`, `Actor`) | `schema_migrations` |
| F01 | `accounts` | Cadastro, login, logout, sessão (cookie `sid`), papel; seed das 3 contas | usuários e sessões |
| F02 | `events` | Evento: regras R01, R02, R03 (preço), R11; guarda de dono nas operações; portas `OccupancyReader` e `CancellationHandler` (declara); `lockEvent` | eventos |
| F03 | `tickets` | Compra, vagas, código, estados do ingresso, check-in (marcação), contagens; resolução do gateway; implementa as duas portas de F02 | ingressos |
| F04 | `gateway` | Autorização simulada durável (resultado e `due_at`, sem cartão) | autorizações |
| F05 | `manage` | Lista do organizador, criar/publicar/cancelar pela tela, página de gestão, guarda única, ponto de extensão `addSection`, seção de exemplo | nada (só chama F02) |
| F06 | `storefront` | Vitrine, compra do participante, "Meus ingressos", cadastro e login (telas) | nada |
| F07 | `partner` | As 3 rotas de `/api/partner`, chave, tradução de erros | nada |
| F08 | `checkin` | Seção de check-in; ordem das mensagens de R10 | nada (pede marcação a F03) |
| F09 | `dashboard` | Seção do painel com 6 números | nada |
| F10 | `eventedit` | Seção de edição; mensagens de erro | nada (chama F02) |

Telas de cadastro e login pertencem a F06 (superfície); a operação é de F01. F05 usa a sessão de F01 para a guarda.

## 2. Dependências entre módulos
Setas são "importa o `api.ts` de". Portas invertidas em tracejado: F02 declara, F03 implementa e registra na subida; F02 não importa F03.

```mermaid
graph LR
  core[core F00]
  accounts[accounts F01]
  events[events F02]
  gateway[gateway F04]
  tickets[tickets F03]
  manage[manage F05]
  storefront[storefront F06]
  partner[partner F07]
  checkin[checkin F08]
  dashboard[dashboard F09]
  eventedit[eventedit F10]
  tickets --> accounts
  tickets --> events
  tickets --> gateway
  manage --> accounts
  manage --> events
  storefront --> accounts
  storefront --> events
  storefront --> tickets
  partner --> events
  partner --> tickets
  checkin --> tickets
  checkin --> manage
  checkin --> events
  dashboard --> tickets
  dashboard --> manage
  eventedit --> events
  eventedit --> tickets
  eventedit --> manage
  tickets -.->|"implementa OccupancyReader e CancellationHandler (registra em events)"| events
```
Todos os módulos importam também `core` (implícito). `tickets -> accounts` é só o tipo do identificador do participante (nenhuma chamada em tempo de execução); `dependsOn` o inclui para a ordem de migração (chave estrangeira do ingresso para a conta).

`dependsOn` de cada módulo = suas setas acima. Wave 1: accounts, events, gateway (independentes). Wave 2: tickets, manage. Wave 3: storefront, partner, checkin, dashboard, eventedit.

## 3. Composição interna por módulo (padrão)
```mermaid
graph TB
  subgraph modulo["src/modules/x"]
    IDX[index.ts<br/>register ctx]
    API[api.ts<br/>operações públicas]
    DOM[domain/ + queries<br/>regras e SQL do módulo]
    WEB[routes.ts<br/>telas e formulários]
    INT[internal.ts<br/>só perfil test]
    MIG[migrations/ e seed.ts]
  end
  IDX --> WEB
  IDX --> INT
  WEB --> API
  INT --> API
  API --> DOM
  DOM --> DB[(PostgreSQL)]
  OUTRO[api.ts de outro módulo] --> API
```
Rotas e `internal.ts` são adaptadores finos sobre `api.ts` (ADR 0005); regra de negócio só em `domain/`.

## 4. Componentes relevantes de cada módulo
```mermaid
graph TB
  subgraph events[F02 events]
    EV_OPS[createEvent / updateEvent / publishEvent / cancelEvent]
    EV_READ[getEvent / getOwnedEvent / listOwned / listOnSale / getEventsByIds]
    EV_LOCK[lockEvent tx]
    EV_PORTS[registro de portas<br/>OccupancyReader, CancellationHandler]
  end
  subgraph tickets[F03 tickets]
    T_BUY[purchase]
    T_SEATS[seatsFor / occupied]
    T_READ[getTicket / findByCode / listByParticipant]
    T_CHK[markCheckedIn]
    T_SUM[summary]
    T_CANCEL[onEventCancelled<br/>implementa CancellationHandler]
    T_OCC[occupied<br/>implementa OccupancyReader]
    T_LOOP[laço 250 ms<br/>resolvePending]
  end
  subgraph gateway[F04 gateway]
    G_AUTH[authorize tx]
    G_RES[resultsFor]
  end
  subgraph manage[F05 manage]
    M_GUARD[guarda /manage/events/:eventId]
    M_EXT[ctx.manage.addSection]
    M_SEC0[seção de exemplo]
  end
  T_BUY --> EV_LOCK
  T_BUY --> G_AUTH
  T_LOOP --> G_RES
  EV_OPS --> EV_PORTS
  EV_PORTS -.-> T_CANCEL
  EV_PORTS -.-> T_OCC
  M_GUARD --> EV_READ
```
