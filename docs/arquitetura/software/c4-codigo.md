# C4: código (enxuto)

Dono: arquiteto-software. Concretiza o [ADR 0008](../adr/0008-convencoes-de-modulo.md) para que branches paralelas não colidam. Contratos: [contratos.md](contratos.md).

## 1. Estrutura de pastas
```
src/
  main.ts                      sobe: config, migra, semeia, abre a porta (F00)
  core/                        F00: app (buildApp), db, config, clock, codes, money, time, html,
                               layout, logger, loader (descoberta), migrate, seed, background,
                               guards (token de teste e chave de parceiro), internal, not-found, types
  seed-cli.ts                  migra e semeia uma vez (gates)
  modules/
    accounts/    events/    gateway/    tickets/    manage/
    storefront/  partner/   checkin/    dashboard/  eventedit/
      index.ts            export default { name, dependsOn, register(ctx) }
      api.ts              única superfície importável por outros módulos
      domain/             regras e consultas SQL do módulo (privado)
      routes.ts           telas e formulários (adaptador fino)
      internal.ts         rotas /internal (só perfil test)
      views/              templates HTML do módulo
      migrations/         <AAAAMMDDHHMMSS>_<descricao>.sql
      seed.ts             opcional
      *.test.ts           testes ao lado do código
tests/
  support/                burst, amostrador do invariante, contagem direta, relógio e gerador fakes (F00)
  integration/            cenários que cruzam módulos (XC-*), um arquivo por XC ou fluxo
config/demo-credentials.json   fonte única de credenciais e chave de parceiro
docs/                          documentação (fora do código)
```
Pasta de módulo = nome do módulo no `index.ts` = valor usado em `dependsOn`. Um módulo é de **uma** branch por vez (tabela de donos em `docs/engenharia/`).

## 2. Regras de fronteira
1. Importar de outro módulo só `src/modules/<x>/api.ts` (e tipos exportados dele). Proibido importar `domain/`, `views/`, tabelas ou arquivos internos. O gate varre os imports e falha.
2. SQL não cruza módulos: cada módulo consulta só as próprias tabelas. Dados de outro módulo vêm pela API dele (ou pela porta, nos casos de F02 e F03).
3. Chave estrangeira só para módulo do qual se depende (ADR 0011). Ordem de migração = ordem topológica de `dependsOn`.
4. `core` não importa módulos. Módulo importa `core` livremente.
5. Nenhum arquivo central lista módulos, rotas, migrações ou seeds: tudo é descoberto por varredura (`src/modules/*/index.ts`).
6. Sem JavaScript no navegador; HTML sempre pelo `html` tagged template de `core/html` (escape automático); dado de usuário nunca em `raw`.

## 3. Convenções de módulo
- **Registro:** `register(ctx)` faz, nesta ordem: registrar portas e tratadores, registrar rotas (`ctx.app.register(plugin, { prefix })`), registrar seções (`ctx.manage.addSection`), registrar laços (`ctx.background.every`). Não abre porta, não consulta o banco.
- **Operações:** async, retornam `Result`, aceitam `tx?` por último (contratos §0). Rotas e `/internal` só chamam `api.ts`.
- **Nomes:** arquivos `kebab-case.ts`; funções e variáveis em inglês e `camelCase`; erros de domínio `snake_case` (strings); rótulos e mensagens ao usuário em português, só nas camadas de apresentação (`routes.ts`, `views/`).
- **Sintaxe apagável (ADR 0001):** sem `enum` nem parâmetros de propriedade; imports relativos com extensão `.ts`.
- **Validação de entrada:** zod nas rotas (corpo e formulário); regra de negócio no domínio, nunca duplicada na rota.
- **Logs:** sem `cardNumber` nem `buyerEmail` (redator do logger em `core`).

## 4. Convenções de rota
| Superfície | Prefixo | Dono |
|---|---|---|
| Vitrine, compra, Meus ingressos, cadastro e login | `/`, `/events/:id`, `/my-tickets`, `/signup`, `/login`, `/logout` | storefront (F06), operações de accounts |
| Gestão do organizador | `/manage`, `/manage/events/new`, `/manage/events/:eventId` | manage (F05) |
| Seção da gestão | `/manage/events/:eventId/<sectionId>` | módulo da seção (checkin, dashboard, eventedit, exemplo) |
| API de parceiros | `/api/partner/...` | partner (F07) |
| Verificação (só `CATRACA_PROFILE=test`) | `/internal/<modulo>/...` | cada módulo de domínio |
| Saúde | `/healthz` | core |

- Cada módulo registra só dentro do próprio prefixo; duas branches não disputam o mesmo caminho. Seção nova tem `id` único (colisão derruba a subida, não o merge).
- Rotas POST sem cookie de sessão válido (partner) não passam pela checagem de Origin; as demais passam (ADR 0006).
- Rotas `/internal/clock` e `/internal/audit` são de `core`; as demais, do módulo de domínio (contratos §12). `buildApp({ overrides })` mora em `src/core/app.ts`; `main.ts` nunca passa `overrides`. Formulários e `data-testid`: contratos §13 e §14.
- 404 de rota desconhecida e 404 da guarda usam a mesma página (`core/not-found`).

## 5. Convenções de migração e seed
- Arquivo: `src/modules/<m>/migrations/<AAAAMMDDHHMMSS>_<descricao_snake>.sql`; um assunto por arquivo; SQL puro; sem `DROP` de objeto de outro módulo. Imutável depois de mesclada: correção vira novo arquivo.
- Tabelas, colunas e índices de um módulo ficam nas migrações dele; nomes definidos pelo arquiteto-dados em `docs/arquitetura/dados/`.
- Executor aplica por módulo em ordem topológica e, dentro do módulo, por timestamp, sob `pg_advisory_lock`, registrando `(module, version)`. Duas branches nunca editam o mesmo arquivo de migração.
- Seed: `seed.ts` exporta `seed(db)`, idempotente (`ON CONFLICT DO NOTHING`), nunca apaga nem sobrescreve linha alheia; dados de `config/demo-credentials.json`.

## 6. Testes
- Unidade ao lado do código (`*.test.ts`); integração com Postgres real em `tests/integration/`. Um arquivo de teste por XC; cada branch acrescenta arquivos e não edita os existentes.
- `tests/support/` é de F00 e só se acrescenta; extensões entram em arquivos novos.
- Casos de concorrência usam `burst`, amostrador e contagem direta (ADR 0005); sem `sleep` para provocar coincidência.

## 7. Como evitar conflito entre branches
| Wave | Branches paralelas | Arquivos compartilhados |
|---|---|---|
| 1 | accounts, events, gateway | nenhum (cada uma só cria a própria pasta) |
| 2 | tickets, manage | nenhum; tickets lê apenas `api.ts` de events e gateway |
| 3 | storefront, partner, checkin, dashboard, eventedit | só `package-lock.json`; seções entram por `addSection`, sem tocar `manage/` |

Regras: a branch de uma feature só altera a pasta do seu módulo, seus testes de integração e, se necessário, um arquivo **novo** em `tests/support/`. Mudança em `core/` ou em contrato de outro módulo sai da branch: abre-se uma branch curta própria ou pede-se ao dono. Exceção só quando o contrato a declara, arquivo por arquivo (hoje: repasse de `overrides` na F03, contratos §12). Dependência nova de pacote é rara e, havendo conflito de lockfile, regenera-se com `npm install` e não se resolve à mão.
