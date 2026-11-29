# F01 (contas e acesso): implementação entregue para avaliação
- **De → Para:** engenheiro → avaliador (instância nova, sem memória), via sessão principal
- **O quê:** feature F01 (wave 1) na branch `feat/f01-contas`: módulo `src/modules/accounts/` com cadastro, login e logout, sessão com papel e id em `req.actor`, checagem de Origin, seed das 3 contas e superfície `/internal/accounts`; spec, plano, contrato e evidência em `docs/engenharia/features/F01-contas/`.
- **Por quê:** wave 1 do PRD, em paralelo com F02 e F04; F03, F05 e F06 consomem a sessão e o id.
- **Para quê:** o avaliador verifica F01 contra o contrato; depois a sessão principal integra as três branches da wave.
- **Como:**
  - Contrato (única entrada de verificação): `docs/engenharia/features/F01-contas/contrato.md`; spec e plano na mesma pasta.
  - Commit de código a avaliar: `e6dcc7f` (último commit funcional); os commits seguintes só acrescentam documentação e evidência.
  - Subir isolado: `CATRACA_PROJECT=catraca-f01 CATRACA_PORT=18101 ./catraca up --test` (F01 só se verifica no perfil de teste); gates: `CATRACA_PROJECT=catraca-f01 CATRACA_PORT=18101 CATRACA_GATE_PROJECT=catraca-f01-gate CATRACA_GATE_PORT=18111 ./catraca gates [--full]`; derrubar: `CATRACA_PROJECT=catraca-f01 ./catraca reset`. Em ambiente próprio do avaliador valem os padrões do README (`./catraca up --test`, `18080`).
  - Evidência do implementador (não substitui a avaliação): `docs/engenharia/features/F01-contas/evidencia-implementador.md`.
- **Pendências:**
  1. Partes que dependem de outras features, marcadas no contrato (seção 4): telas `/signup` e `/login` e `Origin` real dos formulários (F06); vínculo do ingresso à conta (F03, XC-F03-F01); lista da área do organizador (F05, XC-F05-F01); "Meus ingressos" (F06, XC-F06-F01).
  2. A checagem de Origin só é exercida no gate (módulo de sonda): F01 não tem rota pública que mude estado.
  3. Arquivos fora da pasta do módulo que esta branch tocou: só `tests/integration/f00-parallel-modules.test.ts` e o arquivo novo `tests/support/accounts-app.ts` (ver decisão 4).

## Decisões e divergências a confirmar
| # | Ponto | O que o PRD/ADR diz | O que F01 fez | Quem confirma |
|---|---|---|---|---|
| 1 | Cadastro e login "pela interface" (F01-A01, A02, A05) | telas são de F06 (contratos §13, c4-codigo §4) | F01 entrega operações, plugin de sessão e `/internal/accounts` (só perfil de teste); critérios verificados por essa superfície e por testes de integração | arquiteto-software (confirmar; atualizar `contratos.md` §12 com as rotas) |
| 2 | Regras de senha e e-mail abertas no PRD | "válidos" sem definição | senha de 8 a 128 caracteres; e-mail `local@dominio.tld` (mais estrito que o CHECK do banco) | product-owner (ciência) |
| 3 | Auxiliares de cookie em `api.ts` e uso do `Clock` | contratos §1 lista só `register`, `login`, `logout`, `resolveSession` | acrescenta `SESSION_COOKIE`, `sessionCookie`, `clearedSessionCookie`, `SESSION_TTL_SECONDS` (F06 e `/internal` usam uma só definição do cookie); criação e conferência de sessão usam o `Clock` injetável (expiração testável) | arquiteto-software (atualizar `contratos.md` §1) |
| 4 | Teste de F00 `f00-parallel-modules.test.ts` | branch de feature só altera a pasta do módulo e arquivos novos de teste | o teste assumia que `src/modules` só tinha os módulos de exemplo; com um módulo real passou a falhar. Mudança mínima: aceita módulos reais (`arrayContaining`) e copia `config/` para o repositório temporário (a seed real lê `config/demo-credentials.json`). F02 e F04 enfrentam o mesmo | governança/sessão principal: aplicar uma só vez na integração; se as branches divergirem, prevalece a versão da main |
| 5 | Imagem `catraca-app:local` com tag única para todos os projetos compose | ADR 0007 não prevê projetos paralelos | rodar F01, F02 e F04 ao mesmo tempo compartilha a tag da imagem construída; cada `up --build` reescreve a tag e pode servir código de outra branch ao container criado logo depois. Não observado nas execuções de F01, mas é um risco do paralelismo | engenheiro de F00 / sessão principal (considerar `image:` por projeto) |
| 6 | Seed falha alto para senha divergente | modelo físico §8: "papel ou hash" | falha na subida se a senha de `config/demo-credentials.json` diverge da conta existente, pedindo `./catraca reset` (o README já diz que alterar o JSON exige reset) | arquiteto-dados (ciência) |

## O que muda nos documentos que esta branch não edita (a sessão principal consolida)
- `README.md`: a linha "As contas são criadas pela seed de contas (F01, ainda pendente)" passa a "criadas pela seed de F01 ao subir"; status inclui F01; o fluxo do avaliador usa `./catraca up --test` para verificar F01 sem telas.
- `AGENTS.md`: mapa de artefatos ganha "Contrato de F01: `docs/engenharia/features/F01-contas/contrato.md`" e o módulo `src/modules/accounts/`.
- `docs/governanca/acordo-de-trabalho.md` (Estado atual): F01 implementada e entregue ao avaliador (commit acima), aguardando avaliação; wave 1 em andamento com F02 e F04.
- `docs/arquitetura/software/contratos.md`: itens 1 e 3 da tabela acima.

## Definition of Ready (quem recebe confere)
- [ ] Objetivo e critérios de aceite claros (contrato lista V01 a V16 e o mapa F01-A01 a A06 e XC)
- [ ] Entradas disponíveis por caminho de arquivo (contrato, spec, plano, commit)
- [ ] Dependências resolvidas (Docker e Git; F00 integrada; sem outra feature)

## Definition of Done (quem entrega confere)
- [x] Critério de saída atendido (F01-A01 a A06 e XC-F01-F00 cobertos por itens verificáveis e por testes; evidência em arquivo)
- [x] Artefato no lugar certo, sem duplicar informação (`docs/engenharia/features/F01-contas/`, `src/modules/accounts/`)
- [x] Documentação e testes atualizados (unidade e integração; ver evidência)
- [ ] Estado atual do acordo atualizado (a sessão principal consolida; ver "O que muda" acima)

## Nova entrega após a avaliação 1 (reavaliação por avaliador NOVO)
- **De → Para:** engenheiro → avaliador (instância nova, sem memória), via sessão principal
- **O quê:** correções de `docs/testes/avaliacoes/F01/2026-11-28-avaliacao-1.md` (reprovou eee390e; relatório não alterado), após merge de `origin/main` sem rebase (F02 e imagem por projeto). Commit de código a avaliar: `55be663` (os commits seguintes só mudam documentação).
- **Como:** contrato `docs/engenharia/features/F01-contas/contrato.md` (ajustado em V05, V16 e pré-requisitos); evidência na seção 4 de `evidencia-implementador.md`; subida isolada como acima. Gates um por vez: `flock /tmp/catraca-gates.lock ./catraca gates [--full]`. Resultado do implementador: rápido 3/3 (105 a 114 s) e completo 2/2 (164 e 218 s), 240 testes cada.
  - V05: o logout aceita qualquer content-type e corpo vazio (204), com teste.
  - V16: causa raiz e correção na seção 4.2.
  - V15: seções 4.3 e 4.4.
  - Conflito em `f00-parallel-modules.test.ts`: ficou a versão da `main`; a branch só acrescenta a cópia de `config/`.
  - A decisão 5 (imagem com tag única) foi resolvida pela `main` (e50d001).
- **Arquivos compartilhados alterados (registrar na integração):** `src/core/seed.ts` (espera da trava sem `statement_timeout`), `compose.yaml` (healthchecks), `scripts/gates-lifecycle.sh` (seeds por `exec`).
- **Pendências:**
  1. As partes que dependem de F03, F05 e F06 continuam como antes (contrato, seção 4).
  2. Host: os saltos de ~28 s do relógio do WSL2 continuam. Outras esperas de 1 s ou mais (`lock_timeout` 5 s, `statement_timeout` 10 s da aplicação) seguem expostas neste host. Corrigir o relógio (por exemplo, rever o `systemd-timesyncd` da distro) altera a máquina e cabe à pessoa responsável.
- **Definition of Done desta entrega:**
  - [x] V05 e V16 corrigidos, com testes que falham sem a correção
  - [x] Gates rápido 3x e completo 2x verdes e dentro do teto
  - [x] Evidência e registro atualizados
