# F00: Base: plano

Dono: engenheiro. Spec: [spec.md](spec.md). Verificação: [contrato.md](contrato.md). Cada etapa é um commit pequeno, em português, na branch `feat/f00-base`.

| # | Etapa | Entrega | Verificação da etapa |
|---|---|---|---|
| 1 | Documentos da feature | spec, plano e contrato | revisão do avaliador |
| 2 | Scaffold | `package.json` e lockfile (versões exatas), `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `config/demo-credentials.json` | `tsc --noEmit` |
| 3 | Núcleo sem banco | `config`, `clock`, `codes`, `money`, `time`, `html`, `layout`, `not-found`, `logger` e testes de unidade | `vitest` nas unidades |
| 4 | Banco, descoberta e executores | `db` (pools), `loader`, `migrate` (checksum), `seed`, `background` e testes | integração contra Postgres |
| 5 | Aplicação | `app` (`buildApp`), guardas (token de teste, chave de parceiro), `/healthz`, `/internal/clock` e `/internal/audit`, `main`, `seed-cli` | integração de perfil |
| 6 | Imagem e compose | `Dockerfile` (digest fixo), `compose.yaml` (`app`, `db`, `tests`), healthchecks | `docker compose config` |
| 7 | Wrapper e gates | `catraca`, `scripts/` (gates no container, ciclo de vida, sondagem), `tests/support/` | `./catraca gates` |
| 8 | Testes de integração de F00 | perfil e 404, migrações e seed sob concorrência, módulos em branches paralelas, fronteiras de imports, documentos | `./catraca gates` |
| 9 | Documentação | `AGENTS.md`, `README.md` (credenciais geradas da fonte única) | teste de documentos |
| 10 | Evidência e passagem | `evidencia-implementador.md`, registro de passagem, push | comandos de `up`, `down`, `gates` e `gates --full` |
| 11 | Correções da avaliação 1 | script de credenciais sem dependências com `--check` e teste do ramo negativo; `FALHA` em erro de tipos; casos explícitos de checksum; diferença real entre gate rápido e completo; contrato com dependências marcadas | `./catraca gates` (3x) e `gates --full` |

## Riscos e decisões
- **Sem F01/F07/F06 ainda:** guarda de parceiro e abertura de `/` no núcleo, conforme spec §4; contradição com o PRD registrada em `docs/governanca/registros/2026-11-28-f00-implementacao.md`.
- **Ciclo de vida em projeto isolado** (`catraca-gate`, porta 18181) para que `gates` nunca derrube nem apague o ambiente do produto.
- **Tempo do gate rápido:** suíte do container em segundos; o resto é o ciclo de vida do ambiente (build em cache e várias subidas). Teto de 5 min medido pelo wrapper. Estimativa da entrega original; a suíte cresceu com as features seguintes.
- **Teste de merge paralelo** usa `git` dentro do container `tests` (instalado na imagem) e cópia do `src/` real, para provar que as branches só criam a própria pasta.
