# F06 (vitrine e Meus ingressos): implementação entregue para avaliação
- **De → Para:** engenheiro → avaliador (instância nova, sem memória), via sessão principal
- **O quê:** feature F06 (wave 3, em paralelo com F07) na branch `feat/f06-vitrine`: módulo `src/modules/storefront/` (vitrine, página do evento, compra, "Meus ingressos", cadastro, login e logout), spec, plano, contrato, testes e evidência.
- **Por quê:** wave 3 do PRD; é o canal do participante e entrega as rotas `/login` e `/logout` para as quais a F05 já aponta.
- **Para quê:** o avaliador verifica a F06 contra o contrato.
- **Como:**
  - Contrato (única entrada de verificação): `docs/engenharia/features/F06-vitrine/contrato.md`; spec e plano na mesma pasta. Evidência do implementador (não substitui a avaliação): `evidencia-implementador.md`.
  - Commit a avaliar: o último da branch `feat/f06-vitrine` (o código de produto é o de `87b5098`; os posteriores são testes e documentos).
  - Ambiente isolado: `CATRACA_PROJECT=catraca-f06 CATRACA_PORT=18106 ./catraca up --test` (com `WEB=http://localhost:18106` no contrato). Gates: `CATRACA_GATE_PROJECT=catraca-f06-gate CATRACA_GATE_PORT=18116`, sob `flock /tmp/catraca-gates.lock`.
  - Base: `feat/f03-vendas` (F03 aprovada; contém a F04, ainda não aprovada). A F06 só integra depois dela.
- **Pendências:**
  1. **Contratos de arquitetura** (`contratos.md`, dono arquiteto-software; não editei): (a) §14: acrescentar `organizer-notice` (organizador: 200 com o aviso na página do evento; 403 na compra e em "Meus ingressos"); (b) §6: `next` é mais estrito (só ASCII visível, sem `\`, até 512), porque `/\host` e `/<tab>/host` sairiam do site; (c) §6: o `nonce` é preso a participante e evento, só participante o recebe, há teto de 10 000 pendentes; (d) §6 e §13: `nonce` desconhecido em evento fora de venda responde "Evento indisponível", em página sem dados do evento.
  2. **F03, testes sensíveis à carga** (não editei; dono da F03): `f03-concurrency` "F03-A08 e C12" no nível rápido (janela de 600 ms para a primeira rajada de 50) reprovou 1 de 5 gates rápidos; `f03-domain` "erro em um lote não impede os lotes seguintes" (prazo de 5 s com lotes de 2 sobre mais de 200 pendentes) reprovou 1 de 2 completos. Sem salto de relógio conhecido; causa inferida, não reproduzida isoladamente (evidência §2). Os testes da F06 somam carga em paralelo e podem aumentar a frequência.
  3. **Teto do gate rápido:** 200 a 231 s de 300 s nesta branch, com a máquina compartilhada. Depois do merge com a F07 e as demais da wave 3, conferir a folga.
  4. **Núcleo (F00), opcional:** o leitor de formulário `urlencoded` está duplicado em `manage` e `storefront` (a fronteira de módulos impede o reuso), e F01 publica o nome do cookie, mas não o leitor. Candidatos a `src/core/` e `accounts/api.ts`. Nada foi alterado fora do módulo.
  5. **Documentos que não editei:** `README.md` (status; trecho "seed de contas (F01, ainda pendente)"; endereços da interface: `/` vitrine, `/signup`, `/login`, `/my-tickets`, `/manage`; token `catraca-test-token` do perfil de teste, pedido em registros anteriores); `AGENTS.md` (nada obrigatório); acordo, "Estado atual", e `docs/governanca/estado.json` (F06 em avaliação, branch e commit).
  6. **Testador:** no `fluxo-avaliador.md`, nada diverge do que a F06 entrega nos passos 1, 2, 4, 5, 7 e 13.
  7. **Ambiente:** o monitor de saltos de relógio que rodava em segundo plano foi encerrado pelo sistema por falta de memória durante os gates e não foi reiniciado.
  8. Nenhuma mudança em `src/core/`, em outros módulos, em testes existentes ou em `package.json`.

## Definition of Ready (quem recebe confere)
- [ ] Objetivo e critérios de aceite claros (contrato: V01 a V18, mapa F06-A01 a A09 e XC-F06-F01 a F03)
- [ ] Entradas disponíveis por caminho de arquivo (contrato, spec, plano, commit)
- [ ] Dependências resolvidas (F01, F02 e F05 na main; F03 aprovada na branch base; F04 aguarda avaliação)

## Definition of Done (quem entrega confere)
- [x] Critério de saída atendido (F06-A01 a A09 e XC-F06-F01 a F03; contrato executado no produto)
- [x] Artefato no lugar certo, sem duplicar informação (`src/modules/storefront/`, `tests/integration/f06-*`, `tests/support/f06-storefront.ts`, `docs/engenharia/features/F06-vitrine/`)
- [x] Documentação e testes atualizados (gates rápido e completo aprovados; as reprovações estão em `evidencia-implementador.md`)
- [ ] Estado atual do acordo atualizado (não é meu editar nesta wave paralela: pendência 5)
