# F10 (Edição de evento, interface): implementação
- **De → Para:** engenheiro → avaliador (instância nova); cópia para sessão principal, arquiteto-software e governança
- **O quê:** F10 implementada na branch `feat/f10-edicao`, com push, sem PR, sem merge e sem avaliação.
- **Por quê:** wave 3.
- **Para quê:** o avaliador exercer o [contrato](../../engenharia/features/F10-edicao/contrato.md) no commit da ponta da branch.
- **Como:** [spec](../../engenharia/features/F10-edicao/spec.md), [plano](../../engenharia/features/F10-edicao/plano.md), [evidência](../../engenharia/features/F10-edicao/evidencia-implementador.md); código em `src/modules/eventedit/`. Código e contrato até o commit `08d2c55`.

## Base e escopo
Criada sobre a `origin/main` com F00 a F05, F07 e F08; a F06 não está na base e a F10 não depende dela. Nada em `src/core/` nem em outro módulo mudou, e o módulo não compara URL. Fora do que é novo, mudou **uma asserção** de `tests/integration/f08-checkin.test.ts` (commit `08d2c55`, separado): exigia que a página de gestão tivesse exatamente as seções `checkin` e `example`, e por isso reprovaria com qualquer seção nova. Passa a conferir a presença e a ordem das duas. É uma exceção à regra de a branch só alterar os próprios arquivos (AGENTS.md). **A F09 esbarra na mesma linha:** se ela também a tiver mudado, o conflito de merge é nesse ponto e qualquer das duas formas que ignore seções alheias serve.

## Decisões de implementação
Na spec §3 (D1 a D9) e no contrato §0 (B1 a B8). Principais: presença do campo decide (omitido mantém, vazio é inválido); `N` das ocupadas lido por `seatsFor` depois da recusa; releitura do evento antes de montar o 422; `GET` da rota em cancelado responde 200 sem `form-error`; 503 próprio para prazo do banco; módulo sem `api.ts`.

## Gates
Rápido aprovado em duas execuções (601 testes, 595 passaram e 6 são só do completo; 265 e 275 s, carga 7,9 e 9,5) e completo aprovado na primeira (601 de 601; 369 s). Nenhuma falha. Detalhe na [evidência](../../engenharia/features/F10-edicao/evidencia-implementador.md) §2.

## Pendências
- **avaliador:** avaliação independente.
- **sessão principal e governança:** o gate rápido está perto do teto (275 de 300 s com a máquina carregada, antes de F09 e F06 entrarem na mesma base).
- **arquiteto-software:** registrar em contratos §10 o comportamento do `GET` em cancelado, o 503 e a origem do `N` (contrato B6 a B8). Nada diverge do texto atual.
- **dono de F05 (opcional):** `manage/api.ts` não exporta a leitura do formulário de evento nem os textos de R01, e a F10 repete os textos de contratos §15; também não há resposta de "serviço ocupado" para seções (mesma pendência da F08).
- **engenharia (README, não editado nesta branch):** registrar a edição (seção "Editar evento" em `/manage/events/<id>`; campos `name`, `location`, `startsAt`, `capacity`, `price`; indisponível em evento cancelado; lotação não fica abaixo das vagas ocupadas; preço novo só nas próximas compras). Continuam desatualizadas a frase de "Status" e a de contas "F01, ainda pendente". O AGENTS.md não precisa mudar.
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
