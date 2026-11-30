# F10: Edição de evento (interface): plano

Dono: engenheiro. [Spec](spec.md).

| Passo | Entrega |
|---|---|
| 1 | `src/modules/eventedit/domain/form.ts`: leitura do formulário, conversão para o `patch` e valores atuais |
| 2 | `views/fragment.ts`, `section.ts` e `index.ts` (`dependsOn: ['events', 'tickets', 'manage']`) |
| 3 | `eventedit.test.ts`: conversão e rotas com as operações trocadas (503, 500, 404, 422, cancelamento após a recusa) |
| 4 | `tests/integration/f10-edit.test.ts` e `tests/support/f10-edit.ts`: aplicação inteira e banco próprio |
| 5 | Contrato, gates, evidência e registro de passagem |

## Concorrência nos testes
Nada é ordenado por tempo. A06 usa a trava do evento retida pelo teste: o segundo envio só parte quando o banco mostra o primeiro parado, e a fila da trava dá os dois desfechos. As rodadas livres (10 no gate rápido, 50 no completo; metade pela tela, metade pela operação) conferem o desfecho e amostram o invariante durante a execução. O cancelamento entre a guarda e a edição usa o `cancelEvent` real retido sem commit.

## Fora da pasta do módulo
Uma linha de `tests/integration/f08-checkin.test.ts`: exigia que a página tivesse exatamente as seções `checkin` e `example`, o que falha com qualquer seção nova (F09 ou F10). Passa a conferir só essas duas e a ordem entre elas. Mudança em commit separado.
