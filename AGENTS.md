# AGENTS.md

Porta de entrada dos agentes do projeto Catraca: MVP de venda de ingressos para eventos pequenos, construído em modo agente.

## Comece por aqui
1. Leia o [acordo de trabalho](docs/governanca/acordo-de-trabalho.md).
2. Veja a seção "Estado atual" do acordo e continue do próximo passo.

## Regras do projeto
- Documentação em português e em Markdown. Código e identificadores em inglês. Commits em português.
- Cada informação tem um só lugar; os demais documentos apontam para ele.
- O enunciado do curso não entra no repositório.
- Quem implementa não avalia.
- Relatório de avaliação commitado nunca é alterado (sem amend, rebase ou edição).
- Sem force push.

## Comandos
Host: só Docker (Compose v2) e Git. Tudo roda por `./catraca`; detalhes e endereços no [README](README.md).

| Comando | Efeito |
|---|---|
| `./catraca up` | Sobe o produto; só retorna saudável e semeado (modo padrão, tempos reais) |
| `./catraca up --test [--delay <final>=<ms>]...` | Perfil de teste: `/internal` com `X-Test-Token` e atrasos do gateway fixados (`--delay` exige `--test`) |
| `./catraca down` | Derruba; preserva os dados |
| `./catraca reset` | Derruba e apaga os dados |
| `./catraca restart` | Reinicia só o app e espera ficar saudável |
| `./catraca audit [eventId]` | Auditorias de integridade (SQL, somente leitura) |
| `./catraca gates` | Gate rápido: tipos, unidade, integração e ciclo de vida do ambiente; teto de 5 min; imprime o total de testes |
| `./catraca gates --full` | Gate completo (tempo real, rodadas cheias); teto de 25 min; roda na main e no fluxo final |

Rodar a suíte direto no container (sem o ciclo de vida): `docker compose --profile tests run --rm --build tests`.

Outros ambientes na mesma máquina: `CATRACA_PROJECT` e `CATRACA_PORT` (produto), `CATRACA_GATE_PROJECT` e `CATRACA_GATE_PORT` (gates); com `docker compose` direto, passe `-p`.

## Convenções para entrar sem conflito
- Uma feature é uma pasta `src/modules/<nome>/` (`index.ts`, `api.ts`, `migrations/`, `seed.ts`, `internal.ts`); nenhum arquivo central lista módulos, rotas, migrações ou seeds. Regras: [c4-codigo](docs/arquitetura/software/c4-codigo.md) e [ADR 0008](docs/arquitetura/adr/0008-convencoes-de-modulo.md).
- A branch de uma feature só altera a pasta do seu módulo, os testes dela e arquivos **novos** em `tests/support/`. Mudança em `src/core/` sai da branch.
- Migração aplicada é imutável (checksum): correção é um novo arquivo.
- Variáveis de teste só valem com `CATRACA_PROFILE=test`; o código lê tudo por `src/core/config.ts`.

## Mapa dos artefatos
| Artefato | Caminho |
|---|---|
| Acordo de trabalho | `docs/governanca/acordo-de-trabalho.md` |
| Protocolo de passagem | `docs/governanca/protocolo-de-passagem.md` |
| Registros de decisão e passagem | `docs/governanca/registros/` |
| Estado do projeto (status das features) | `docs/governanca/estado.json`, explicado em `docs/governanca/estado.md` |
| Agentes | `.claude/agents/` |
| Skills | `.claude/skills/` |
| PRD | `docs/produto/prd.md` |
| ADRs, C4, contratos e dados | `docs/arquitetura/` |
| Estratégia de testes e fluxo do avaliador | `docs/testes/` |
| Relatórios de avaliação, um diretório por feature | `docs/testes/avaliacoes/` |
| Relatório de UAT | `docs/testes/uat/relatorio-uat.md` |
| Cobertura cross-feature das partes bloqueadas | `docs/testes/cobertura-cross-feature.md` |
| Manual de uso e limites conhecidos | `docs/produto/manual.md` |
| Engenharia por feature (spec, plano, contrato) | `docs/engenharia/features/` |
| Contrato de F00 (inclui os dois contratos de correção) | `docs/engenharia/features/F00-base/contrato.md` |
| Wrapper de comandos | `catraca` |
| Compose e imagem | `compose.yaml`, `Dockerfile` |
| Núcleo (F00) | `src/core/` |
| Módulos de feature | `src/modules/` |
| Utilitários de teste | `tests/support/` |
| Credenciais e chave de parceiro (fonte única) | `config/demo-credentials.json` |
| Scripts dos gates | `scripts/` |
