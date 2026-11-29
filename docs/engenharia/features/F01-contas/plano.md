# F01: Contas e acesso: plano

Dono: engenheiro. Spec: [spec.md](spec.md). Verificação: [contrato.md](contrato.md). Branch `feat/f01-contas`, commits pequenos em português. Só cria a pasta `src/modules/accounts/`, testes novos e um arquivo novo em `tests/support/` (c4-codigo §7).

| # | Etapa | Entrega | Verificação da etapa |
|---|---|---|---|
| 1 | Documentos da feature | spec, plano e contrato | revisão do avaliador |
| 2 | Migração e domínio | `migrations/20261128120000_create_accounts.sql`, `domain/` (validação, `scrypt`, cookie e Origin, SQL de cadastro, login e sessão) | `tsc --noEmit`; unidade |
| 3 | API e módulo | `api.ts`, `index.ts` (registro, plugin de sessão, laço de limpeza), `session-plugin.ts` | integração |
| 4 | Seed | `seed.ts` com verificação pós-seed | `tests/integration/f01-seed.test.ts` (banco próprio) |
| 5 | Superfície de verificação | `internal.ts` (`/internal/accounts`) | integração por HTTP |
| 6 | Testes | unidade (`accounts.test.ts`), integração (`f01-accounts.test.ts`, `f01-seed.test.ts`), `tests/support/accounts-app.ts` | `./catraca gates` (3x) e `gates --full` |
| 7 | Ajuste mínimo em F00 | `f00-parallel-modules.test.ts`: aceita módulos reais além dos de exemplo e copia `config/` | `./catraca gates` |
| 8 | Evidência e passagem | `evidencia-implementador.md`, registro de passagem, push | comandos do contrato |

## Riscos e decisões
- **Sem tela:** F01 só tem a superfície `/internal/accounts`; os critérios "pela interface" completam-se em F06 (contrato, seção "Depende de outra feature").
- **Concorrência do cadastro (C8):** a unicidade é só do `UNIQUE`; o teste dispara 20 cadastros simultâneos com variações de caixa e espaços, 3 rodadas no rápido e 10 no completo, e conta direto por SQL.
- **Seed contável:** o teste da seed roda em um banco próprio, descartado no fim, para contar `users` por inteiro sem interferência dos cadastros dos outros testes (modelo físico §9).
- **Merge com F02 e F04:** nenhuma edição de arquivo comum, exceto o ajuste do teste de F00 (etapa 7), que pode coincidir com o mesmo ajuste nas outras branches; se divergir, prevalece a versão da main.
- **Estado global do módulo:** `api.ts` usa o `db` e o `clock` entregues em `register(ctx)`; em um mesmo processo de teste vale o último app construído.
