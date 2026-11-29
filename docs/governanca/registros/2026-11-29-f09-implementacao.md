# F09 (Painel): implementação

- **De → Para:** engenheiro → sessão principal (resolver a pendência 1) e depois avaliador (instância nova); cópia para arquiteto-software e governança
- **O quê:** F09 implementada na branch `feat/f09-painel`, com push, sem PR, sem merge e sem avaliação.
- **Por quê:** wave 3.
- **Para quê:** o avaliador exercer o [contrato](../../engenharia/features/F09-painel/contrato.md) no commit da ponta da branch.
- **Como:** [spec](../../engenharia/features/F09-painel/spec.md), [plano](../../engenharia/features/F09-painel/plano.md), [evidência](../../engenharia/features/F09-painel/evidencia-implementador.md); código em `src/modules/dashboard/`. Código e contrato no commit `a9ae9c2`.

## Base e escopo
Criada sobre a `origin/main` com F00 a F05, F07 e F08; a F06 não está na base. Nenhum arquivo existente foi alterado: a branch só acrescenta o módulo, um arquivo de integração, a documentação e este registro. O módulo não compara URL.

## Decisões de implementação
Na spec §3 e §4 (D1 a D4) e no contrato §0 (B1 a B5). A principal (D1): evento e `summary` são lidos numa transação `REPEATABLE READ, READ ONLY`. Com leituras soltas, um cancelamento entre elas mostraria "Vagas disponíveis" igual à lotação junto de ingressos já estornados, contra F09-A07. Para desfazer: remover a instrução `SET TRANSACTION` em `src/modules/dashboard/api.ts`.

## Gates
Não há gate aprovado no commit puro. Rápido: reprovado só na asserção da F08; com o ajuste da pendência 1 fora de commit, aprovado (579 testes, 573 passaram, 6 só do completo, 206 s). Completo com o ajuste: reprovado nas duas execuções só no teste antigo de `f03-domain` (578 de 579). Detalhe na [evidência](../../engenharia/features/F09-painel/evidencia-implementador.md) §2.

## Pendências
1. **Sessão principal ou dono da F08 (bloqueia a avaliação):** `tests/integration/f08-checkin.test.ts` linha 192 fixa a lista de seções da aplicação inteira. Qualquer seção nova o quebra, inclusive a da F10. Troca sugerida, que mantém presença e ordem e tolera outras seções: `expect(sectionIds(res.payload).filter((id) => id === 'checkin' || id === 'example')).toEqual(['checkin', 'example']);`. Melhor entrar uma vez só, fora das branches de F09 e F10 (ou com autorização explícita para uma delas).
2. **Dono da correção dos testes sensíveis à carga:** `f03-domain` "erro em um lote não impede os lotes seguintes e é relançado" falhou nos dois gates completos; isolado passa. Confirmar que a outra branch o cobre; se não cobrir, incluir. Repetir o gate completo depois das pendências 1 e 2.
3. **arquiteto-software:** atualizar contratos §9: instantâneo único (some a ressalva sobre edição de lotação entre as leituras); a frase final do mapeamento diz "`seatsAvailable` de `seatsFor`", mas a fonte é `seatsOf` (como o mesmo §9 e o §4 dizem); registrar o `GET` da seção.
4. **engenharia (README, não editado nesta branch):** registrar a seção "Painel" da página de gestão do evento (`/manage/events/<id>`, também em `/manage/events/<id>/dashboard`), com os seis números, atualizados ao recarregar. O AGENTS.md não precisa mudar.
5. **avaliador:** avaliação independente.
6. **governança:** atualizar `estado.json` e o "Estado atual" do acordo (não editados nesta branch).

## Definition of Ready (conferida no início)
- [x] Objetivo e critérios de aceite claros
- [x] Entradas disponíveis por caminho de arquivo
- [x] Dependências resolvidas (F03 e F05 na base)

## Definition of Done (quem entrega confere)
- [ ] Critério de saída atendido: gates dependem das pendências 1 e 2
- [x] Artefato no lugar certo, sem duplicar informação
- [x] Documentação e testes atualizados
- [ ] Estado atual do acordo atualizado (governança; não editado nesta branch)
