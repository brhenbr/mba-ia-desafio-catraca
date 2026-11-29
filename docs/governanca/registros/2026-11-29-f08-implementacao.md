# F08 (Check-in): implementação
- **De → Para:** engenheiro → avaliador (instância nova); cópia para sessão principal, arquiteto-software e governança
- **O quê:** F08 implementada na branch `feat/f08-checkin`, com push, sem PR, sem merge e sem avaliação.
- **Por quê:** wave 3.
- **Para quê:** o avaliador exercer o [contrato](../../engenharia/features/F08-checkin/contrato.md) no commit da ponta da branch.
- **Como:** [spec](../../engenharia/features/F08-checkin/spec.md), [plano](../../engenharia/features/F08-checkin/plano.md), [evidência](../../engenharia/features/F08-checkin/evidencia-implementador.md); código em `src/modules/checkin/`. Código e contrato no commit `30d02d4`.

## Base e escopo
Criada sobre a `origin/main` com F00 a F05 e F07; a F06 não está na base e a F08 não depende dela. Nenhum arquivo existente foi alterado: a branch só acrescenta o módulo, um arquivo de integração, a documentação e este registro. O módulo não compara URL (não depende de `fix/core-guards` nem conflita com ela).

## Decisões de implementação
Na spec §3 e §4 (D1 a D6) e no contrato §0 (B1 a B8): `GET` na rota da seção; um só `checkin-message` por página; "Check-in encerrado." para resultado diferente de "Evento cancelado" em evento cancelado; 422 de código vazio também em cancelado; 503 com página própria só quando `checkIn` falha por prazo do banco; ingresso já utilizado responde "já utilizado" até o commit do cancelamento.

## Gates
Rápido aprovado em duas execuções (567 testes, 561 passaram e 6 são só do completo; 211 e 193 s) e completo aprovado na primeira (567 de 567; 532 s). Nenhuma falha nem salto de relógio. Detalhe na [evidência](../../engenharia/features/F08-checkin/evidencia-implementador.md) §2.

## Pendências
- **avaliador:** avaliação independente.
- **arquiteto-software:** registrar em contratos §8 o `GET` da rota, o 503 e a regra de um só `checkin-message` (B3, B4, B6, B7). Nada diverge do texto atual.
- **dono de F05 (opcional):** `ManageApi` não oferece resposta de "serviço ocupado" às seções (`renderPage` só aceita 200 e 422); F08 desenha a própria página 503. F09 e F10 podem esbarrar no mesmo.
- **engenharia (README, não editado nesta branch):** registrar que o check-in existe (seção "Check-in" da página de gestão do evento, `/manage/events/<id>`, campo `code`); a frase de "Status" (sem telas nem regras) e a de contas "F01, ainda pendente" estão desatualizadas. O AGENTS.md não precisa mudar.
- **governança:** atualizar `estado.json` e o "Estado atual" do acordo (não editados nesta branch).

## Definition of Ready (conferida no início)
- [x] Objetivo e critérios de aceite claros
- [x] Entradas disponíveis por caminho de arquivo
- [x] Dependências resolvidas (F02, F03 e F05 na base)

## Definition of Done (quem entrega confere)
- [x] Critério de saída atendido: gates na evidência
- [x] Artefato no lugar certo, sem duplicar informação
- [x] Documentação e testes atualizados
- [ ] Estado atual do acordo atualizado (governança; não editado nesta branch)
