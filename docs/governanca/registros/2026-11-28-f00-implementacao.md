# F00 (base): implementação entregue para avaliação

> **Registro datado (nota de 2026-11-30).** Descreve a entrega de 2026-11-28. O contrato foi consolidado depois: a lista "V01 a V24" e a seção "Itens que dependem de outras features" não existem mais nele, e as pendências 1, 2, 3 e 5 foram cobertas com a entrada das features. As rodadas de seed concorrente ficaram em 3 (rápido) e 20 (completo), com 3 e 8 subidas simultâneas em cada uma. O que vale hoje está no [contrato](../../engenharia/features/F00-base/contrato.md).

- **De → Para:** engenheiro → avaliador (via sessão principal)
- **O quê:** feature F00 (wave 0) implementada na branch `feat/f00-base`: scaffold TypeScript/Node 24/Fastify, núcleo (`src/core/`), executores de migração (checksum) e seed, perfil de teste, `buildApp`, Docker/compose, wrapper `./catraca`, gates rápido e completo, `AGENTS.md` e `README.md`.
- **Por quê:** wave 0 do PRD; gate de saída: passos 1 e 17 do fluxo (subir, derrubar, gates) com a aplicação vazia.
- **Para quê:** o avaliador verifica a feature contra o contrato; depois a wave 1 (F01, F02, F04) abre branches paralelas sobre esta base.
- **Como:**
  - Contrato (única entrada de verificação): `docs/engenharia/features/F00-base/contrato.md`; spec e plano na mesma pasta.
  - Commit de código a avaliar: `eb94831` (último commit funcional da branch `feat/f00-base`); commits posteriores na branch só acrescentam documentação e evidência.
  - Subir o ambiente: clone limpo, só Docker (Compose v2) e Git; `./catraca reset && ./catraca up`; endereços e credenciais no `README.md`. Gates: `./catraca gates` e `./catraca gates --full`.
  - Evidência do implementador (não substitui a avaliação): `docs/engenharia/features/F00-base/evidencia-implementador.md`.
- **Pendências:**
  1. XC-F01-F00 completo (login das 3 contas, contagem 2+1): depende da seed de contas de F01; F00 entrega só o executor e a fonte única de credenciais.
  2. `./catraca audit` e `GET /internal/audit/event/:id` dependem das tabelas de F02 e F03; hoje o primeiro falha por tabela inexistente e o segundo responde 404 (contrato item V09).
  3. XC-F07-F00 (200 com chave correta) e XC-F04-F00 (faixas de 2,0 a 4,0 s) dependem de F07 e F04.
  4. Uma execução de `./catraca gates` falhou no passo 1 do ciclo de vida e não reproduziu em 3 repetições (ver evidência); causa desconhecida.
  5. O gate completo hoje não difere do rápido em tempo (não há teste de tempo real até F04); a diferença está em `CATRACA_GATE_LEVEL` (rodadas de seed concorrente 3 vs 20).

## Decisões e divergências a confirmar (registradas em vez de improvisadas)
| # | Ponto | O que o PRD/ADR diz | O que F00 fez | Quem confirma |
|---|---|---|---|---|
| 1 | F00-A01 pede `GET /api/partner/events` = 401 sem chave, mas a rota é de F07 (wave 3) | ADR 0006: F07 checa a chave como primeiro passo | O **núcleo** aplica um `onRequest` ao prefixo `/api/partner` (chave por hash e `timingSafeEqual` contra `config.partnerApiKey`). F07 só adiciona rotas e herda a guarda; não precisa reimplementar a chave | arquiteto-software (atualizar `contratos.md` §F07) |
| 2 | F00-A01 pede `$WEB` = 200, mas `/` é da vitrine (F06) | c4-codigo: `/` pertence a storefront | O núcleo registra uma página de abertura em `GET /` **só se nenhum módulo registrou** `GET /` (`hasRoute`). F06 assume a rota sem editar arquivo comum | arquiteto-software |
| 3 | Seed de F00 sem F01 | PRD F00: "executor de seed"; contas são de F01 | F00 não cria tabela de usuários; o executor é provado com módulos de exemplo em `tests/` (nunca em `src/modules/`) | PO (sem ação, só ciência) |
| 4 | `buildApp` | contratos §12: `buildApp({ overrides, config }) => { app, close }` | Acrescenta opções `env`, `modulesDir`, `migrate`, `logger` e devolve também `config`, `modules`, `clock`; `main.ts` continua sem `overrides`. Também migra e semeia antes de registrar módulos | arquiteto-software (refletir no contrato) |
| 5 | Ciclo de vida nos gates | ADR 0007 lista `tsc`, unidade e integração | Os gates também rodam `scripts/gates-lifecycle.sh` (subir, derrubar, subir, reset, perfil de teste) num projeto compose isolado `catraca-gate` na porta 18181, para provar F00-A01 a A04 sem tocar o ambiente do produto | arquiteto-solucao (ciência; ADR 0007 não exclui) |
| 6 | Imagem única para app e gates | ADR 0001: perfil `tests` | Mesma imagem (`catraca-app:local`) com dependências de desenvolvimento e `git` (necessário ao teste F00-A10) | arquiteto-solucao (ciência) |
| 7 | Fonte única do README | ADR 0007: teste falha se o README não tiver os valores | Bloco do README **gerado** por `node scripts/render-credentials.ts --write` e comparado por teste; mudar a fonte sem regenerar reprova os gates | testador (revisar cobertura) |
| 8 | TypeScript 7 (`tsc` nativo) | ADR 0001: `tsc --noEmit` como gate | Versões exatas no `package.json` e lockfile; `erasableSyntaxOnly` e imports com `.ts` | arquiteto-solucao (ciência) |

Nenhuma contradição bloqueante: as divergências 1, 2 e 4 completam lacunas de contrato sem alterar ADR.

## Definition of Ready (quem recebe confere)
- [ ] Objetivo e critérios de aceite claros (contrato lista V01 a V24 e o mapeamento F00-A01 a A10 e XC)
- [ ] Entradas disponíveis por caminho de arquivo (contrato, spec, plano, commit)
- [ ] Dependências resolvidas (Docker e Git; sem outra feature)

## Definition of Done (quem entrega confere)
- [x] Critério de saída atendido (subir, derrubar e gates funcionando com aplicação vazia; evidência em arquivo)
- [x] Artefato no lugar certo, sem duplicar informação (`docs/engenharia/features/F00-base/`, `AGENTS.md`, `README.md`)
- [x] Documentação e testes atualizados (108 testes no gate rápido; ver evidência)
- [x] Estado atual do acordo atualizado

## Nova entrega (reavaliação por avaliador NOVO)
- **De → Para:** engenheiro → avaliador (instância nova, sem memória), via sessão principal
- **O quê:** correções da avaliação 1 (`docs/testes/avaliacoes/F00/2026-11-28-avaliacao-1.md`, reprovou ad2eb67; relatório não alterado). Commit final: ver `git log -1` da branch `feat/f00-base` (commit de correções que contém esta seção).
- **Correções:**
  - P1 (V23): `scripts/render-credentials.ts` sem dependências (roda em Node 24 sem `npm install`), com `--write` e `--check`; ramo negativo provado por teste em cópia isolada do script (`f00-credentials-script.test.ts`); README explica como.
  - P2 (V21): erro de tipos agora imprime `FALHA` e sai com código 1; o wrapper também prefixa `FALHA`.
  - P3 (V16): cinco casos `checksum:` explícitos (`f00-checksum.test.ts`) e reporter verbose, que os lista na saída.
  - P4 (V20): diferença real entre os níveis (seeds simultâneas 8 contra 3, rodadas 20 contra 3, 3 ciclos extras de down/up no completo); o contrato diz o que ainda não difere (tempo real do gateway e mutações, de F04 e F03).
  - Contrato: seção "Itens que dependem de outras features" com cada parte marcada como verificada no contrato de F01, F02, F03, F04 ou F07, sem contar para F00.
  - Passo 18: spec, plano, contrato, README e estado do acordo ajustados para o mesmo comportamento (gates, script, estado de F00).
- **Como:** contrato `docs/engenharia/features/F00-base/contrato.md`; evidência na seção 3 de `evidencia-implementador.md`; subir com `./catraca reset && ./catraca up`; gates `./catraca gates` e `./catraca gates --full`. 118 testes em ambos os níveis.
- **Pendências:** as mesmas partes dependentes de F01, F02, F03, F04 e F07 (ver contrato); a primeira subida a frio continua sem medição.
