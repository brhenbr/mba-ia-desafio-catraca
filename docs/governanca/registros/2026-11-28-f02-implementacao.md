# F02 (eventos, domínio): implementação entregue para avaliação
- **De → Para:** engenheiro → avaliador (instância nova, sem memória), via sessão principal
- **O quê:** feature F02 (wave 1) na branch `feat/f02-eventos`: módulo `src/modules/events/` (migração `events`, regras de R01, R02, R03 na parte de F02, R11 e R13, trava `lockEvent`, portas `OccupancyReader` e `CancellationHandler`, `api.ts` do contrato §2 e rotas `/internal/events` do perfil de teste), spec, plano, contrato e testes.
- **Por quê:** wave 1 do PRD, em paralelo com F01 e F04; F03, F05, F06, F07, F08 e F10 consomem F02.
- **Para quê:** o avaliador verifica F02 isolada contra o contrato; depois a wave 2 (F03 implementa as portas; F05 usa a API).
- **Como:**
  - Contrato (única entrada de verificação): `docs/engenharia/features/F02-eventos/contrato.md`; spec e plano na mesma pasta. Os blocos `sh` do contrato rodam em uma sessão só e foram executados verbatim por mim (saída resumida em `evidencia-implementador.md`).
  - Commit de código a avaliar: `9a9d684` (último commit funcional); commits posteriores só acrescentam evidência e este registro. Branch enviada com push; sem PR e sem merge.
  - Subir isolado (sem tocar outros ambientes): `CATRACA_PROJECT=catraca-f02 CATRACA_PORT=18102 ./catraca up --test`; gates com `CATRACA_GATE_PROJECT=catraca-f02-gate CATRACA_GATE_PORT=18112 ./catraca gates` (e `--full`). Os comandos de ambiente e gates são os do `AGENTS.md`. Quem rodar F01, F02 e F04 no mesmo host deve usar, **além** disso, uma imagem por worktree (ver pendência 2).
  - Evidência do implementador (não substitui a avaliação): `docs/engenharia/features/F02-eventos/evidencia-implementador.md`.
- **Pendências:**
  1. Partes de XC que só se fecham com outras features, listadas no contrato §4: efeito real do cancelamento nos ingressos e prazo de 10 s (F03), `capacity_below_occupied` com ocupadas reais, F10-A01/A06 (F03), telas e vitrine (F05, F06, F07, F08, F10), auditoria A9 (exige F01).
  2. **Núcleo/infra a decidir pelo dono do núcleo (não alterei):** (a) `compose.yaml` fixa `image: catraca-app:local` e a imagem embute o código; worktrees paralelos disputam a mesma tag. Contornei com um arquivo de override local (`COMPOSE_FILE`, em `.catraca/`, ignorado pelo Git) que renomeia a imagem; sugestão: `image: ${CATRACA_IMAGE:-catraca-app:local}`. (b) `buildApp` ainda não repassa `overrides.lockEvent` e `overrides.cancellationHandlers` aos módulos (contratos §12): a mutação de protocolo de F02 foi provada instanciando o serviço diretamente (`createEventsService`); F03 precisará dessa passagem. (c) A rota de auditoria do núcleo (`/internal/audit/event/:id`) consulta `tickets`, que ainda não existe: continua 404 até F03.
  3. **Mudança em teste compartilhado, mínima e registrada:** `tests/integration/f00-parallel-modules.test.ts` esperava a lista de módulos **igual** aos dois de exemplo; com `src/modules/events/` real passou a falhar. Troquei `toEqual([a, b])` por `arrayContaining([a, b])` (uma linha). F01 e F04 terão a mesma necessidade: a sessão principal deve ficar com **uma** versão dessa linha ao integrar, para evitar conflito de merge.
  4. **Incidente de isolamento:** na primeira rodada de testes usei `docker compose` sem `-p` e subi o projeto padrão `catraca` (container `catraca-db-1`, volume `catraca_pgdata`), que não é meu. Não consegui derrubá-lo (ação negada pelo ambiente). Pode ser derrubado com `docker compose -p catraca --profile tests down` (sem `-v`, a menos que se queira apagar o volume). Todo o resto rodou em `catraca-f02` e `catraca-f02-gate`.
  5. Decisões de interpretação de F02 (spec §4) a confirmar pelo arquiteto-software no `contratos.md` §2: sucesso de `POST /internal/events` é 201; a lista de à venda vem em `{ "events": [...] }`; criação sem ator responde 422 `invalid_actor`; `startsAt` de entrada aceita ISO com deslocamento ou `AAAA-MM-DDTHH:mm` em `-03:00`.
  7. **Gate completo:** a primeira execução reprovou em `f00-migrate-seed.test.ts` (8 subidas simultâneas, `57014 statement timeout`, host carregado por três engenheiros) e a segunda aprovou sem mudança de código; gate rápido aprovou 3 de 3 (cerca de 3 min cada, teto 5). Detalhe em `evidencia-implementador.md` §3. A estabilidade desse teste de F00 sob carga fica para o dono do núcleo.
  6. **Documentos que preciso que outros atualizem (não editei):** `README.md`: status ("base e eventos de domínio implementados") e, se desejado, uma linha sobre `/internal/events`; `AGENTS.md`: nada obrigatório (mapa de artefatos já cobre `docs/engenharia/features/` e `src/modules/`); acordo de trabalho, seção "Estado atual": registrar F02 implementada e aguardando avaliação, com o branch e este registro.

## Definition of Ready (quem recebe confere)
- [ ] Objetivo e critérios de aceite claros (contrato: V01 a V17, mapa F02-A01 a A10 e XC)
- [ ] Entradas disponíveis por caminho de arquivo (contrato, spec, plano, commit)
- [ ] Dependências resolvidas (Docker, Git e curl; F00 integrada; nenhuma outra feature)

## Definition of Done (quem entrega confere)
- [x] Critério de saída atendido (F02-A01 a A10 por `/internal/events` e testes; XC com F02 divididos entre o que F02 prova e o que depende de F03/F05/F06/F07/F08/F10)
- [x] Artefato no lugar certo, sem duplicar informação (`src/modules/events/`, `tests/integration/f02-*`, `docs/engenharia/features/F02-eventos/`)
- [x] Documentação e testes atualizados (82 testes de F02; gate rápido 3x e completo em `evidencia-implementador.md`)
- [ ] Estado atual do acordo atualizado (não é meu editar nesta wave paralela: pendência 6)
