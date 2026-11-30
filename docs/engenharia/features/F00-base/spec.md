# F00: Base (harness, seed e gates): spec

Dono: engenheiro. Origem: [PRD](../../../produto/prd.md) (F00-A01 a A10) e ADR [0001](../../../arquitetura/adr/0001-stack-e-topologia.md), [0005](../../../arquitetura/adr/0005-superficie-de-verificacao.md), [0007](../../../arquitetura/adr/0007-perfil-de-teste-e-gates.md), [0008](../../../arquitetura/adr/0008-convencoes-de-modulo.md), [0009](../../../arquitetura/adr/0009-tempo-fuso-e-dinheiro.md). Estrutura de código: [c4-codigo.md](../../../arquitetura/software/c4-codigo.md). Contratos do núcleo: [contratos.md](../../../arquitetura/software/contratos.md) §0 e §12.

## 1. Objetivo
Entregar a infraestrutura que toda feature consome, com a aplicação ainda vazia: um comando sobe tudo e só retorna saudável; outro derruba preservando dados; outro limpa; gates em dois níveis; perfil de teste; executor de migrações e de seed; convenções que deixam as features de uma wave entrarem em branches paralelas sem editar arquivo comum.

## 2. Escopo
Dentro:
- Scaffold TypeScript sobre Node 24 (sem etapa de build), Fastify 5, `pg`, zod, vitest.
- `src/core/`: configuração (única leitura de env), pools (`db`, `bgDb`), `Clock`, `CodeGenerator`, `money`, `time`, `html`, layout mínimo, logger com redator, descoberta de módulos, executor de migrações com checksum, executor de seed, `/healthz`, página `not-found`, `buildApp({ overrides })`, rotas `/internal` do núcleo (relógio e auditoria por evento), guarda da chave de parceiro.
- `Dockerfile`, `compose.yaml` (`app`, `db`, `tests`), wrapper `./catraca`.
- `config/demo-credentials.json` como fonte única; bloco de credenciais do README gerado e conferido por `scripts/render-credentials.ts` (`--write`, `--check`), que não tem dependências e roda em qualquer Node 24 sem `npm install`.
- `tests/support/` (`burst`, amostrador, contagem direta, relógio e gerador fakes, nível do gate).
- Gates rápido e completo, com testes de unidade, integração e ciclo de vida do ambiente.
- `AGENTS.md` (comandos e mapa) e `README.md`.

Fora (de outras features): contas e seed de contas (F01), eventos (F02), gateway (F04), ingressos (F03), gestão (F05), vitrine, parceiros, check-in, painel e edição (F06 a F10). As rotas `/api/partner/*` e a vitrine existem aqui só como guarda e página de abertura (ver §4, itens 3 e 4).

## 3. Comportamento por superfície

### 3.1 Wrapper `./catraca`
| Comando | Efeito |
|---|---|
| `up [--test] [--delay <final>=<ms>]...` | `docker compose up -d --build --wait`; só retorna com `app` saudável e a sondagem de fumaça aprovada (`GET /` 200, `GET /api/partner/events` 401). `--delay` exige `--test` |
| `down` | `docker compose --profile tests down --remove-orphans`, com o `-p` do projeto (preserva o volume) |
| `reset` | `docker compose --profile tests down -v --remove-orphans`, com o `-p` do projeto (apaga dados) |
| `restart` | reinicia só o `app` e espera ficar saudável, mantendo o perfil |
| `audit [eventId]` | executa `docs/arquitetura/dados/audit.sql` por `psql` no container `db` |
| `gates [--full]` | `tsc --noEmit` + vitest (reporter verbose) no container `tests` (banco `catraca_test` recriado) + ciclo de vida do ambiente em projeto compose isolado; imprime o total de testes; código 0 só se tudo passar e o total for maior que zero; falha sempre com a palavra `FALHA` e código diferente de 0 (tipos, teste ou ciclo de vida); confere o teto de duração (5 min rápido, 25 min completo) |

Diferença entre os níveis: ver [contrato](contrato.md), V20 (na entrega da F00 eram só rodadas e ciclos a mais; o tempo real do gateway entrou com F04 e F03).

Host: só Docker (com Compose) e Git. O perfil escolhido em `up` fica em `.catraca/up.env` (ignorado pelo Git) e é reaproveitado por `restart`.

### 3.2 Aplicação
- Ordem de subida: configuração, migrações (sob `pg_advisory_lock`), seed (sob `pg_advisory_xact_lock`, tudo em uma transação), registro dos módulos, abertura da porta. `GET /healthz` só responde depois.
- Rota desconhecida e `/internal/*` fora do perfil de teste respondem a mesma página 404 (quando passam pela checagem de Origin acrescentada por F01: [contratos](../../../arquitetura/software/contratos.md) §12).
- Perfil de teste (`CATRACA_PROFILE=test`): `/internal/*` exige `X-Test-Token` (ausente ou inválido: 401). No produto, só `config` lê variáveis de ambiente, e as de teste (`GATEWAY_DELAY_MS_<final>`, `CATRACA_GATE_LEVEL`, `CATRACA_TEST_TOKEN`) só valem nesse perfil; o wrapper, os scripts dos gates e o código de teste (`tests/support/gate-level.ts`) leem `CATRACA_GATE_LEVEL` por conta própria.
- `buildApp({ overrides, config, modulesDir })` é a única fábrica; `main.ts` nunca passa `overrides`.

### 3.3 Convenções para features (ADR 0008)
Pasta `src/modules/<nome>/` com `index.ts` (default `{ name, dependsOn, register }`), `migrations/`, `seed.ts`, `internal.ts`. Nenhum arquivo central lista módulos, rotas, migrações ou seeds.

## 4. Decisões de interpretação (detalhe no registro de passagem)
1. **Seed sem F01.** O executor de seed existe e é testado com módulos de exemplo; as contas (2 organizadores, 1 participante) são semeadas por F01 a partir de `config/demo-credentials.json`. F00 não cria tabela de usuários.
2. **Migrações com checksum.** Imutabilidade verificada na subida; divergência derruba a subida citando o arquivo.
3. **Guarda de parceiro no núcleo.** F00-A01 exige 401 em `GET /api/partner/events` antes de F07 existir. O núcleo registra um `onRequest` para o prefixo `/api/partner` que confere `X-Api-Key` (hash e `timingSafeEqual`) com `config.partnerApiKey`. Com chave válida e sem rota, a resposta é o 404 padrão. F07 só acrescenta as rotas; a guarda continua valendo.
4. **Abertura em `/`.** F00-A01 exige 200 em `$WEB`. O núcleo registra uma página de abertura em `GET /` somente se nenhum módulo registrou `GET /`; F06 assume a rota sem editar arquivo comum.
5. **Chaves e prefixos de exemplo** vivem só em `tests/`, nunca em `src/modules/`.

## 5. Critérios
Os de aceite são F00-A01 a A10 do PRD e as arestas de F00 nos XC (XC-F01-F00, XC-F02-F00, XC-F04-F00, XC-F07-F00). O mapeamento para verificações está em [contrato.md](contrato.md).
