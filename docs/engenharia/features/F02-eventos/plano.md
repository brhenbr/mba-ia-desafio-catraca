# F02: Eventos (domínio): plano

Dono: engenheiro. Spec: [spec.md](spec.md). Verificação: [contrato.md](contrato.md). Cada etapa é um commit pequeno, em português, na branch `feat/f02-eventos`. Só se criam a pasta `src/modules/events/`, testes novos em `tests/integration/f02-*` e esta pasta de documentos.

| # | Etapa | Entrega | Verificação da etapa |
|---|---|---|---|
| 1 | Documentos | spec, plano e contrato | revisão do avaliador |
| 2 | Migração | `migrations/20261128120100_create_events.sql` (modelo físico §2.3) | aplica no banco de teste |
| 3 | Domínio | tipos, validação (R01) e serviço (criar, editar, publicar, cancelar, leituras, trava, portas); `api.ts` e `index.ts` | unidade da validação; `tsc` |
| 4 | Rotas `/internal` | `internal.ts` (perfil de teste) | integração HTTP em processo |
| 5 | Testes de integração | A01 a A10, dono, portas, XC-F02-F00 em processo, 404 no perfil padrão | `./catraca gates` |
| 6 | Concorrência e mutações | edição x cancelamento, publicar x publicar, cancelar x cancelar, redução de lotação x compra simulada, trava ausente reprova o teste, tratador que falha desfaz o cancelamento | `./catraca gates` |
| 7 | Evidência e passagem | `evidencia-implementador.md`, registro, push | `gates` 3x e `gates --full` |

## Riscos e decisões
- **Paralelismo com F01 e F04:** nenhum arquivo comum é editado; ambiente isolado por projeto compose (`catraca-f02`, porta 18102; gates em `catraca-f02-gate`, 18112) e imagem própria (`catraca-f02-app:local`, por arquivo de override local em `.catraca/`, ignorado pelo Git), porque a tag `catraca-app:local` do compose é compartilhada entre worktrees e a imagem embute o código.
- **R03 sem F03:** a porta devolve 0 sem leitor; a regra é provada com leitor falso e tabela de apoio criada pelo teste.
- **`events.owner_id` sem FK:** a compensação (auditoria A9) só roda com F01 presente; fora do alcance desta branch.
