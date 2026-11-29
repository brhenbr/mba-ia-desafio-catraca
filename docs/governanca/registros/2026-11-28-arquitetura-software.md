# Arquitetura de software (fase 2)
- **De → Para:** arquiteto-software → engenheiro e testador
- **O quê:** `docs/arquitetura/software/`: `c3-componentes.md` (módulos F00-F10 e dependências), `contratos.md` (operações, portas, erros), `estados.md` (evento, ingresso, check-in), `sequencias.md` (compra, resposta do gateway, cancelamento x resposta tardia, check-in, edição de lotação), `c4-codigo.md` (pastas e convenções).
- **Por quê:** dar ao engenheiro assinaturas e regras para programar cada feature em branch paralela, e ao testador os erros, precedências e pontos de verificação.
- **Para quê:** specs e contratos de feature (engenharia) apontam para esses arquivos sem copiar; testes de integração partem dos erros, das sequências e dos invariantes.
- **Como:** partiu do PRD, da visão e dos ADRs 0001 a 0012. Nada contradiz um ADR.

## Decisões deste registro
| Tema | Decisão |
|---|---|
| Vagas em lote | `tickets.seatsFor(events[{id,capacity,state}])`: única fórmula de disponíveis (cancelado = 0); F06, F07 e F09 a usam |
| Painel | `tickets.summary(eventId)` em uma instrução; F09 só mapeia |
| Cartão e retomada | Validação de 16 dígitos em F03 antes de qualquer consulta; `authorize` dentro da transação da compra |
| Check-in | F03 `markCheckedIn` (motivos); F08 aplica R10 e relê o evento em `not_confirmed` |
| Guarda | Plugin único em F05; 404 idêntico; operações de F02 conferem o dono de novo |
| Seções | `ManageSection` com `id`, `title`, `render`, `routes`, mais `order` e `isAvailable` opcionais |
| Reenvio na vitrine | POST-redirect-GET e `nonce` de uso único consumido atomicamente (F06-A09) |
| Pasta dos contratos | Um arquivo `software/contratos.md` (ver pedido 1) |

## Pedidos ao arquiteto-solucao
1. **Caminho dos contratos:** o ADR 0010 manda `docs/arquitetura/contratos/<modulo>.md`; a entrega pedida foi um único `software/contratos.md`. Seguiu-se a entrega; sugere-se atualizar o ADR 0010 e o índice (`README.md`, "A preencher") para este caminho.
2. **ADR 0008, `addSection`:** o contrato ganhou dois campos opcionais (`order`, `isAvailable`) para a seção de edição sumir em evento cancelado (F10-A05) e para ordenar a página. Não muda a regra de não editar arquivo existente; confirmar.
3. **ADR 0004, `authorize`:** devolve só `{authorizationId}`; a medição de atraso no teste é por consulta a `resultsFor` (rota `/internal/gateway/results`). Sem pedido de mudança; registrado para ciência.

## Pendências para dados (arquiteto-dados)
1. (Resolvido) Nomes físicos alinhados a `dados/modelo-fisico.md` (`venue`, `paid_cents`, `buyer_email` etc.).
2. (Resolvido com dados) `buyer_email` guardado só no canal `partner`; `purchase` é união discriminada por canal (CHECK `tickets_buyer_chk`); e-mail nunca vincula conta.
3. Índice parcial para o laço de resolução (`status = 'pending'`, ordem por criação) e índice `(event_id, status)`.
4. Tabela de sessões e política de limpeza de expiradas (F01).

## Pendências para engenharia e testes
- Engenheiro: `ModuleContext.background.every` precisa impedir sobreposição da mesma tarefa; `core/not-found` único; seção de exemplo de F05 como modelo.
- Testador: invariantes do `estados.md` §4 viram testes de integração; o teste de varredura de imports (regra de fronteira) e o de 404 em `/internal` no modo padrão são do gate de F00.
- F09: `summary` é uma só instrução; `seatsAvailable = seatsOf(capacity, state, occupied)` usa a lotação lida de F02 (justificativa em contratos §9).
- Ajustes pós-pedido do arquiteto-solucao: `clock_timestamp()`, laço com cursor e pool `bgDb` de 2, rotas `/internal/tickets/...`, comprador por canal.

## Definition of Ready (quem recebe confere)
- [ ] Contratos, estados e sequências lidos; o PRD e os ADRs são a referência de conflito
- [ ] Pastas e convenções (`c4-codigo.md`) entendidas antes de abrir branch de módulo
- [ ] Dependências da wave resolvidas (`c3-componentes.md` §2)

## Definition of Done (quem entrega confere)
- [x] C3 por feature F00-F10 com dependências, sem ciclo
- [x] Contratos com assinaturas, erros, precedência e portas (`OccupancyReader`, `CancellationHandler`), gancho, `authorize`/`resultsFor`, check-in, vagas em lote, `addSection` e guarda
- [x] Máquinas de estado de evento e ingresso, com dono de cada transição
- [x] Sequências Mermaid pedidas
- [x] C4 enxuto com convenções para branches paralelas
- [x] Nenhum arquivo em `docs/arquitetura/dados/`
- [ ] Revisão cruzada com arquiteto-dados (nomes físicos) e do índice `docs/arquitetura/README.md` (cabe à solução/governança)
- [ ] Estado atual do acordo atualizado (governança)
