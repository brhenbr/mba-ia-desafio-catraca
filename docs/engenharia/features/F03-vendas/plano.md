# F03: plano de implementação

Spec: [spec.md](spec.md). Cada etapa termina em commit na branch `feat/f03-vendas` (base: main com F00 a F02, mais merge de `feat/f04-gateway`, ainda não aprovada nem integrada).

| Etapa | Entrega | Pronto quando |
|---|---|---|
| 1 | Spec e plano | commit |
| 2 | Repasse de `overrides` nos quatro arquivos declarados (contratos §12) | tipos passam; `cancellationHandlers` injetados são adicionais |
| 3 | Módulo `tickets`: migração, domínio (compra, leituras, check-in, portas, laço), `api.ts`, `/internal` e testes de unidade | tipos e unidade passam |
| 4 | Utilitários novos em `tests/support/` e testes de integração do domínio, das transições e da superfície `/internal` | A01 a A06, A09 a A11, A16 a A18, A20 a A24, XC-F03-F01 e F02 cobertos |
| 5 | Testes de concorrência: rajadas repetidas, amostrador, trava retida, 50 coincidências, soak, mutações | C1 a C7, C9, C11, C12, C14 e mutações cobertos |
| 6 | Prazos em tempo real (gate completo), reinício | A12, A13, A19, XC-F03-F04.1 a .3 |
| 7 | Contrato de verificação, mutações manuais, gates (rápido 3x, completo 1x), `audit.sql` no produto, evidência e registro | push da branch |

Arquivos fora de `src/modules/tickets/` e dos testes: só os quatro da etapa 2. `AGENTS.md`, `README.md` e o acordo não são editados; pendências vão no registro.
