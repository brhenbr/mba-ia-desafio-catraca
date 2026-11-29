# F05: Área do organizador e página de gestão: plano

Dono: engenheiro. Spec: [spec.md](spec.md). Verificação: [contrato.md](contrato.md). Commits pequenos, em português, na branch `feat/f05-organizador`. Só se criam a pasta `src/modules/manage/`, testes novos (`tests/integration/f05-*`, `tests/support/f05-manage.ts`), esta pasta e o registro.

| # | Etapa | Entrega | Verificação da etapa |
|---|---|---|---|
| 1 | Documentos | spec e plano | revisão do avaliador |
| 2 | Núcleo do módulo | `api.ts`, registro de seções, leitura de formulário, conversões e mensagens | unidade; `tsc` |
| 3 | Guarda, páginas e rotas | `guard.ts`, `views/`, `routes.ts`, `index.ts`, `example-section.ts` | `tsc` |
| 4 | Testes de integração | acesso (R13), formulários, escape, Origin, seções e `renderPage`, seção nova sem editar arquivo, XC-F05-F01 e F02 | `./catraca gates` |
| 5 | Contrato | itens verificáveis executados como escritos | execução em ambiente isolado |
| 6 | Evidência e passagem | `evidencia-implementador.md`, registro, push | `gates` 3x e `gates --full` |

## Riscos e decisões
- **Paralelismo com F03:** nenhum arquivo comum é editado. Os testes de F05 sobem uma pasta de módulos temporária com `accounts`, `events` e `manage`, para não depender de `tickets`. Ambiente `catraca-f05` (porta 18105), gates em `catraca-f05-gate` (18115), todo gate sob `flock /tmp/catraca-gates.lock`.
- **Wave 3 em paralelo:** o ponto de extensão precisa bastar sem editar `manage/`; a seção de exemplo e um teste com módulo criado em tempo de teste exercem GET, POST com 200 e 422, `isAvailable`, ordem e guarda herdada.
- **Login:** F06 não existe; testes e contrato abrem sessão por `/internal/accounts/login`.
