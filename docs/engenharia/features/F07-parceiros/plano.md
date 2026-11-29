# F07: API de parceiros: plano

Dono: engenheiro. Spec: [spec.md](spec.md). Verificação: [contrato.md](contrato.md). Branch `feat/f07-parceiros`, criada sobre `feat/f03-vendas` (F03 aprovada; a base contém a F04, ainda não aprovada). Criam-se a pasta `src/modules/partner/`, testes novos (`tests/integration/f07-*`, `tests/support/f07-partner.ts`), esta pasta e o registro.

| # | Etapa | Entrega | Verificação da etapa |
|---|---|---|---|
| 1 | Documentos | spec e plano | revisão do avaliador |
| 2 | Partes puras | validação do corpo, formatos, erros, listagem | unidade; `tsc` |
| 3 | Rotas e módulo | `routes.ts`, `index.ts` | `tsc` |
| 4 | Testes de integração | contrato, precedência, autenticação, privacidade, XC-F07-F00, F02 e F03, rajada por HTTP real | `./catraca gates` |
| 5 | Contrato | itens executados como escritos | execução em ambiente isolado |
| 6 | Evidência e passagem | `evidencia-implementador.md`, registro, push | `gates` repetido e `gates --full` |

## Riscos e decisões
- **Paralelismo com F06:** nenhum arquivo comum é editado. Ambiente `catraca-f07` (porta 18107), gates em `catraca-f07-gate` (18117), todo gate sob `flock /tmp/catraca-gates.lock`.
- **F00:** uma asserção antiga supõe que a rota de parceiros não existe (spec D8).
- **Núcleo:** o contorno da guarda por URL codificada (spec 3.1) é corrigido em F07 só por falha fechada; a correção na origem fica para o dono de `src/core/`.
- **Relógio do host:** falha atravessada por salto é conferida pelo horário e repetida (ADR 0013); nenhum teste é afrouxado.
