# F03 (Vendas e ingressos): implementação
- **De → Para:** engenheiro → avaliador (instância nova); cópia para sessão principal, arquitetos, testador e governança
- **O quê:** F03 implementada na branch `feat/f03-vendas`, com push, sem PR, sem merge e sem avaliação.
- **Por quê:** wave 2, em paralelo com F05.
- **Para quê:** o avaliador exercer o [contrato](../../engenharia/features/F03-vendas/contrato.md) no commit da ponta da branch.
- **Como:** [spec](../../engenharia/features/F03-vendas/spec.md), [plano](../../engenharia/features/F03-vendas/plano.md), [evidência](../../engenharia/features/F03-vendas/evidencia-implementador.md); código em `src/modules/tickets/`.

## Base e dependência não aprovada
A branch nasceu da `main` (F00 a F02) mais o merge de `feat/f04-gateway`, e depois recebeu por merge (sem rebase, sem conflito) a `origin/main` com a F05, em `b450e05`. A F05 não toca os quatro arquivos da exceção abaixo. **A F04 ainda não está aprovada nem integrada:** a avaliação 1 ficou inconclusiva nos cartões lentos por causa do relógio do host, sem defeito de produto. O código da F04 não foi alterado e **não encontrei defeito nela**. Se a F04 mudar, a F03 precisa receber a mudança antes da integração, e a F03 só pode entrar na `main` junto com a F04 ou depois dela.

## Fora do módulo (exceção declarada em contratos §12)
Só `src/core/types.ts`, `src/core/app.ts`, `src/modules/events/index.ts` e `src/modules/events/domain/service.ts` (repasse de `overrides`). Nenhum arquivo de teste existente foi alterado; os utilitários novos são `tests/support/f03-tickets.ts` e `tests/support/f03-clock.ts`. A F05 não deve alterar esses quatro arquivos.

## Decisões de implementação
- `/internal/tickets/purchase` responde 202; os demais formatos e erros que contratos §4 não fixava estão na spec §3.6.
- `api.ts` exporta, além do contrato, `getStampedTicket`, `findStampedByCode` e `listStampedByEvent`, usadas só por `/internal` (c4-codigo §3: rotas chamam `api.ts`).
- `buyerEmail` vazio, com NUL ou acima de 254 caracteres é erro de programação em `purchase`.
- Cada arquivo de teste de F03 usa um banco próprio, porque o laço de um app resolve todos os pendentes do banco.
- Testes: um `57014` ou `55P03` que chega antes de 80% do próprio prazo (pelo relógio monotônico) é impossível sem salto de relógio. Só nesse caso o teste repete a operação e registra a ocorrência. Um estouro real reprova.

## Achado sobre o relógio do host (ADR 0013)
Durante a implementação os saltos continuavam (pares de -27 s e +28 s a cada 30 s). Em uma rodada, `cancelEvent` ou o laço recebeu `57014` num teste que durou 1,6 s, com `statement_timeout` de 10 s. É o comportamento previsto no ADR 0013: `purchase` tenta de novo, o laço repete na volta seguinte, e `cancelEvent` e `markCheckedIn` falham por inteiro, e quem chamou repete. **Para o avaliador:** um `503 busy` isolado no cancelamento por HTTP, com o relógio saltando, é esse efeito; repetir a chamada.

## Gates (detalhe e causas na [evidência](../../engenharia/features/F03-vendas/evidencia-implementador.md))
- Rápido: 3 de 3 aprovados no `b450e05` (478 testes; 167 a 171 s).
- Completo: **aprovado na 3ª execução** (478/478, 337 s). As duas primeiras reprovaram em testes antigos da F02 (duas vezes) e da F05 (uma), que não carregam `tickets`; a causa reproduzida é o salto do relógio vencendo o `statement_timeout`. Nenhum teste da F03 falhou nas três. Com o relógio saltando, o completo pode reprovar de novo.
- `./catraca audit` no produto: código 0, `AUDITORIA OK`.
- Uma leitura do V11 deu 7,0 s para o `0002` (relógio de parede). Não se repetiu em 31 medições (máximo 4,25 s no monotônico); o avaliador deve repetir o item.

## Pendências
- **arquiteto-software:** registrar em contratos §4 os três exports de leitura com carimbos e o 202 de `/internal/tickets/purchase`.
- **arquiteto-software (F07):** o corpo da API de parceiros precisa recusar (422) e-mail acima de 254 caracteres ou com byte NUL; senão `purchase` lança e vira 500.
- **testador e arquiteto-software:** o critério do ADR 0013 item 6 compara o saldo do desvio na janela; um **par** de saltos dentro dela soma cerca de 1 s e a medição conta como válida, embora o relógio tenha saltado no meio. Apliquei a regra como está escrita.
- **donos de F02 e F05 (testes):** `f02-concurrency` e `f05-forms` não toleram o salto de relógio. Opção: aplicar a mesma regra de `tests/support/f03-clock.ts` (repetir só estouro de prazo impossível).
- **engenharia (README e AGENTS.md, não editados nesta branch):** publicar no README o token `catraca-test-token` (contratos §12) e que F03 existe; o AGENTS.md não precisa mudar.
- **dono de `scripts/` (F00):** o comentário do passo 8 de `scripts/gates-lifecycle.sh` está desatualizado: com a tabela `tickets`, `./catraca audit` passa a rodar de fato.
- **governança:** atualizar `estado.json` e o "Estado atual" do acordo (não editados nesta branch).
- **pessoa responsável:** sincronizar o relógio do Windows antes da fase 5 (pendência já aberta no [registro do relógio](2026-11-29-relogio-do-host.md)).

## Definition of Ready (conferida no início)
- [x] Objetivo e critérios de aceite claros
- [x] Entradas disponíveis por caminho de arquivo
- [x] Dependências disponíveis na branch (F04 presente, mas **não aprovada**)

## Definition of Done (quem entrega confere)
- [x] Critério de saída atendido: gates na evidência (completo aprovado na 3ª execução, com a ressalva do relógio)
- [x] Artefato no lugar certo, sem duplicar informação
- [x] Documentação e testes atualizados
- [ ] Estado atual do acordo atualizado (governança; não editado nesta branch)
