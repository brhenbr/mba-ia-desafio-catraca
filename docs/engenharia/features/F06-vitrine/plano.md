# F06: plano de implementação

Spec: [spec.md](spec.md). Cada etapa termina em commit na branch `feat/f06-vitrine` (base: `feat/f03-vendas`, aprovada; contém a F04, ainda não aprovada).

| Etapa | Entrega | Pronto quando |
|---|---|---|
| 1 | Spec e plano | commit |
| 2 | Módulo `storefront`: `next`, armazém de nonces, formulários, telas e rotas, com testes de unidade | tipos e unidade passam |
| 3 | `tests/support/f06-storefront.ts` e integração: vitrine e página do evento, conta e sessão, compra e "Meus ingressos", XC, prazo real | F06-A01 a A09 e XC-F06-F01 a F03 cobertos |
| 4 | Contrato de verificação, executado de ponta a ponta no produto | saída conferida |
| 5 | Gates rápido (repetido) e completo, evidência e registro | push da branch |

Arquivos fora de `src/modules/storefront/`: só testes novos, um utilitário novo em `tests/support/`, esta pasta e o registro. `README.md`, `AGENTS.md`, o acordo, os contratos de arquitetura e `estado.json` não são editados; pendências vão no registro.
