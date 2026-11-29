# Arquitetura de solução (fase 2)
- **De → Para:** arquiteto-solucao → arquiteto-software e arquiteto-dados
- **O quê:** `docs/arquitetura/visao-solucao.md` (stack, topologia, C1, C2) e 12 ADRs em `docs/arquitetura/adr/`, com as 4 divergências do registro do PRD resolvidas.
- **Por quê:** a pessoa responsável delegou as decisões técnicas; software e dados precisam de base comum para trabalhar em paralelo sem se contradizer.
- **Para quê:** software produz C3/C4, contratos e estados; dados produz os modelos conceitual, lógico e físico, ambos partindo dos ADRs.
- **Como:** `docs/arquitetura/README.md` (índice). Entradas: `docs/produto/prd.md` e `docs/governanca/registros/2026-11-28-prd-divisao-features.md`.
- **Pendências:** ver "Pedidos ao PO" e "Para software e dados".

## Divergências resolvidas
| Divergência | Decisão | ADR |
|---|---|---|
| Guarda de R03 | Regra em F02 (único escritor do evento): edição trava o evento e consulta a porta `OccupancyReader`, implementada por F03 e registrada na subida; F10 só chama a operação | 0002 |
| Mecanismo do cancelamento | Gancho síncrono `CancellationHandler` na mesma transação, um `UPDATE` em F03; sem outbox e sem varredura | 0003 |
| Retomada do gateway | Autorização persistida em F04 (id opaco, resultado, `due_at`, `last4`), criada na transação da compra; F03 consulta a cada 250 ms | 0004 |
| Quem marca check-in | F03, com `UPDATE` condicional único e motivo; F08 aplica a ordem de R10 e relê o evento quando o motivo é "não confirmado" | 0002 |
| Faixa lenta e data na edição | Mantidas como no PRD (32 a 38 s; estado final) | 0004, 0002 |

## Para software e dados
- **Software:** contratos em `software/contratos.md` seguem o ADR 0010 (resultado discriminado, `tx` opcional, portas invertidas); sequências de compra, cancelamento, resolução do gateway e check-in já têm a ordem de travas no ADR 0002 (evento, depois ingressos). Estados: ADR 0003 e a tabela do PRD.
- **Dados:** piso de restrições no ADR 0011; ocupadas são derivadas por contagem sob trava (sem contador); tabela `gateway_authorizations` é de F04; ingresso guarda `authorization_id` único, canal e `participant_id` anulável; IDs e códigos conforme ADR 0009. Migrações por módulo, ordem pelas dependências (ADR 0008).
- Divergência entre o trabalho deles e um ADR volta a este arquiteto por registro, antes de seguir.

## Pedidos ao PO
Nenhum bloqueante. Observações sem mudança de produto: (1) a reconciliação periódica citada como rede de segurança no PRD não será construída, pois a atomicidade do ADR 0003 a dispensa (invariante coberta por teste); (2) F04-A09 será verificado por teste que falha ao abrir socket externo, não por rede de container sem saída.

## Definition of Ready (quem recebe confere)
- [ ] Objetivo e critérios de aceite claros
- [ ] Entradas disponíveis por caminho de arquivo
- [ ] Dependências resolvidas

## Definition of Done (quem entrega confere)
- [x] Critério de saída atendido (12 ADRs, C1, C2, divergências resolvidas)
- [x] Artefato no lugar certo, sem duplicar informação
- [x] Documentação atualizada (índice em `docs/arquitetura/README.md`); testes: não se aplica
- [ ] Estado atual do acordo atualizado (cabe à governança)

## Consolidação da fase 2 (após software e dados)
Alterado nos ADRs: 0004 e 0009 e 0012 (`clock_timestamp()` em `due_at` e `resultsFor`, por F04-A01 sob rajada); 0010 e índice (contratos em um único `software/contratos.md`); 0008 (`addSection` com `order` e `isAvailable` opcionais); 0011 (decisão sobre `owner_id`); 0002 (pool de 2 para laços); 0007 (`CREATEDB`); README com links para `software/` e `dados/`. Sintaxe Mermaid revista à mão (sem mermaid-cli): `;` em mensagens de `sequencias.md` trocado, rótulos de `visao-solucao.md` entre aspas, chave `FK, UK` em `modelo-logico.md`.

### Decisão: `events.owner_id` sem FK para `users`
Confirmada. A FK exigiria `dependsOn: F01` em F02, serializando a wave 1 e impedindo avaliar F02 isolada (F02-A01 por `/internal` com `actorId` arbitrário). Compensações no ADR 0011: só F05 cria evento com ator da sessão; auditoria A9 roda na suíte de integração a partir da wave 2 e no gate completo; não há exclusão de conta nem de evento. Risco residual (dono inexistente só pego pela auditoria) aceito.

### Notas para o PO (sem mudança de produto)
- F03-A14: `declined` é desfecho legítimo quando a recusa do gateway serializa antes do cancelamento (o ingresso já deixou de estar pendente). O critério "nunca `declined` em evento cancelado" vale só para o ingresso que ainda era pendente no instante do cancelamento. Sugere-se explicitar no PRD.

### Pedidos
- **Ao arquiteto-software** (`software/contratos.md`): (1) §3 `authorize` e `resultsFor`: `due_at = clock_timestamp() + atraso` e `due_at <= clock_timestamp()`, não `now()`; (2) §4 `resolvePending`: dados usa varredura paginada por id (cursor, lote de 200) em vez de `ORDER BY created_at LIMIT 200`, e pool próprio de 2 conexões; alinhar com `dados/modelo-fisico.md` 4.4 e `sequencias.md` §2; (3) rotas `/internal/events/:id/summary` e `/internal/events/seats` estão sob o prefixo de F02 mas são de F03: mover para `/internal/tickets/...` (cada módulo só registra no próprio prefixo, ADR 0005 e `c4-codigo.md` §4); (4) o comprador de `purchase` deve corresponder ao canal (`storefront` com `participantId`; `partner` com `email`), pois há CHECK no banco; (5) `summary` em uma instrução (contagens e receita) como pedido por dados.
- **Ao arquiteto-dados:** nenhum além de manter `modelo-fisico.md` §2.3 alinhado ao ADR 0011 (já coerente).

## Decisões sobre os pedidos do testador (`2026-11-28-estrategia-testes.md`)
Efeitos em ADR 0001 (wrapper), 0005 (itens 7 a 12), 0007 (sorteador); modo padrão intocado por testes.
| # | Pedido | Decisão |
|---|---|---|
| 1 | Relógio por HTTP | Acatado: `/internal/clock` desloca só o `Clock` do app, não o relógio do banco (ADR 0005, item 8) |
| 2 | Oráculo sem porta do banco | Acatado: `./catraca audit [eventId]` (psql no `db`, só leitura, vale também no padrão) e `/internal/audit/event/:id` em `core` (item 9) |
| 3 | `restart` e atrasos | Acatado: `restart` e `up --test --delay 0001=300`; mesmo volume nos dois perfis, fluxo final começa por `reset` (ADR 0001) |
| 4 | Mutação de protocolo | Acatado só em processo: `buildApp({ overrides })`; nenhum gancho em produção (item 11) |
| 5 | Carimbos | Acatado: `statusChangedAt`, `createdAt`, `authorizationId` em `/internal/tickets/:id`; `dueAt` em `/internal/gateway/authorizations/:id`; lista por evento (item 10) |
| 6 | `now()` em contratos | Já corrigido por software |
| 7 | 404 e token | 404 idêntico à rota desconhecida no padrão; token inválido no perfil de teste dá 401 (item 7) |
| 8 | Campos e redirecionamentos | Acatado: nomes e 303 fixados no ADR 0005 (item 12); software detalha em `contratos.md` |
| 9 | Marcadores | Acatado: `data-testid` (item 12) |
| 10 | Faixas no gate rápido | Risco aceito, mitigado por teste de unidade do sorteador no rápido (ADR 0007) |

### Pedidos ao arquiteto-software (novos, em `software/contratos.md`)
Acrescentar: `/internal/clock`; `/internal/tickets?eventId=` e campos de carimbo; `/internal/gateway/authorizations/:id`; `buildApp({ overrides })` em `core`; tabela de formulários (campos, 303, 422) para F01/F05/F06/F08/F10 e a lista de `data-testid` (mensagem de check-in, seis números do painel, status e código por ingresso). `/internal/audit` fica em `core` (F00). Ao arquiteto-dados: converter A1 a A9 em um `audit.sql` único executável por `psql`, parametrizado por evento opcional, sem escrita.
