# Arquitetura de dados (fase 2)
- **De → Para:** arquiteto-dados → engenheiro e testador (cópia: arquiteto-software, arquiteto-solucao)
- **O quê:** modelos conceitual, lógico e físico (DDL Postgres de referência) e o documento de integridade e concorrência, em `docs/arquitetura/dados/`.
- **Por quê:** a lotação, o cancelamento e o painel só se sustentam se cada invariante tiver dono, restrição, trava e prova; o engenheiro precisa do DDL e da ordem de travas, e o testador dos cenários de corrida e das auditorias.
- **Para quê:** o engenheiro escreve as migrações, a seed e as operações de F01 a F04 a partir do físico; o testador monta a suíte de concorrência (C1 a C14), as auditorias A1 a A9 e as mutações a partir de `integridade-concorrencia.md`.
- **Como:** [modelo-conceitual.md](../../arquitetura/dados/modelo-conceitual.md), [modelo-logico.md](../../arquitetura/dados/modelo-logico.md), [modelo-fisico.md](../../arquitetura/dados/modelo-fisico.md), [integridade-concorrencia.md](../../arquitetura/dados/integridade-concorrencia.md). Entradas: `docs/produto/prd.md`, ADRs 0001 a 0012, registros de solução e da revisão do PRD. Sem commit.
- **Pendências:** ver abaixo (pedidos ao arquiteto-solucao, ao arquiteto-software, ao engenheiro e ao testador).

## Resumo das decisões
- 5 tabelas: `users` e `sessions` (F01), `events` (F02), `gateway_authorizations` (F04), `tickets` (F03); mais `schema_migrations` (F00). F05 a F10 não têm tabela.
- Piso do ADR 0011 integral; acréscimos: e-mail normalizado como coluna gerada, CHECK entre `state` e carimbos de publicação e cancelamento, CHECK entre canal, participante e e-mail do parceiro, `checked_in_at` e `status_changed_at` coerentes, limites superiores de lotação e preço.
- Ordem de travas: evento (um só), depois linhas de ingresso; laço de resolução com `SKIP LOCKED` e sem trava de evento; correção vem do `UPDATE` condicional.
- Migrações: pasta por módulo, ordem topológica, aplicação por conjunto "não registrado", checksum que recusa edição de migração integrada, uma transação por arquivo sob trava consultiva.
- Seed: uma transação sob trava consultiva, `ON CONFLICT DO NOTHING`, nunca apaga nem sobrescreve; `down` preserva o volume, `reset` apaga.
- Prova: 14 cenários de corrida, 9 auditorias SQL, matriz de transições, verificação estática e mutação das travas.

## Pedidos ao arquiteto-solucao
1. **ADR 0004, relógio de `due_at`:** o texto diz `now() + atraso`. `now()` é o início da transação; numa rajada a compra espera a trava do evento e o atraso percebido pelo cliente encolhe, podendo ficar abaixo de 2,0 s (F04-A01). Adotei `clock_timestamp()` na criação (já com a trava obtida) e na consulta. Pedido: ajustar o texto do ADR (mudança de redação, sem efeito no restante).
2. **ADR 0011, FK de `events.owner_id`:** o desenho "ingresso para evento para conta" sugere FK de evento para conta, mas o grafo do PRD não tem F01 para F02, e a wave 1 abre F01, F02 e F04 em paralelo e avaliadas isoladas (F02 por `/internal` com `actorId` arbitrário). Decidi **sem FK** e com a auditoria A9 (todo dono é organizador existente) quando F01 e F02 coexistem. Pedido: confirmar. Alternativa se preferirem a FK: acrescentar `dependsOn: F01` em F02, com impacto na paralelização da wave 1.

## Atendido a pedido do arquiteto-solucao (ADR 0005, item 9)
- `docs/arquitetura/dados/audit.sql`: A1 a A9 em um script `psql`, somente leitura, evento opcional (`-v event=`), saída em tabela, código de saída 3 com violação. Uso e wrapper em `integridade-concorrencia.md`, seção 3.1. Testado em Postgres 17 descartável com o DDL do físico.
- Nomes físicos conferidos com `software/contratos.md`: batem (`tickets`, `status_changed_at`, `paid_cents`, `authorization_id`, `due_at`, `last4`, `tickets_buyer_chk`, `users_email_normalized_key`). Única diferença: o contrato cita `ON CONFLICT (code) DO NOTHING`; o físico usa `ON CONFLICT DO NOTHING` sem alvo (cobre também colisão de id). Software deve alinhar ao físico.

## Para o arquiteto-software
- **Contrato de F03 e canal:** o CHECK exige `storefront` com `participant_id` e `partner` sem `participant_id` e com `buyer_email`. O comprador `{participantId}` ou `{email}` do ADR 0010 deve corresponder ao canal (vitrine: participante; parceiro: e-mail).
- **Laço de resolução:** varredura paginada por id (200 por lote) em vez de `LIMIT` fixo; pool próprio de 2 conexões para os laços de fundo; o `lockEvent` exige `tx` (nunca chamado fora de transação).
- **Leitura combinada:** vitrine e API combinam eventos (F02) e ocupadas em lote (F03) em duas leituras; defasagem de milissegundos aceita (físico, seção 6). Operação de F03 sugerida: contagens por status e receita em uma instrução (F03-A20, F09).
- **Limites e tratamento de erro de banco:** F02 valida capacidade 1 a 100000 e preço até 100000000 centavos antes de gravar. `55P03`, `57014` viram falha controlada; `40P01` é defeito.

## Para o engenheiro
- Implementar o executor de migração e seed como descrito no físico, seções 7 e 8, inclusive checksum, trava consultiva e verificação pós-seed. Gate de lint de migração sugerido.
- Em todo SQL de ingresso, usar `UPDATE ... WHERE status = <origem>`; nunca atribuir `paid_cents`, `code`, `event_id` ou `authorization_id` em `SET`; nunca gravar `checked_in = false`. O gate estático (integridade, 5.2) fará cumprir.
- Cadastro e seed de contas por `ON CONFLICT ON CONSTRAINT users_email_normalized_key DO NOTHING`; e-mail aparado antes de inserir; consultas por `lower(btrim($1))` no SQL.
- Seed não sobrescreve: trocar a credencial em volume existente exige `./catraca reset`; a seed avisa no log (documentar no README).
- O papel do banco precisa de `CREATEDB` para o `gates` recriar `catraca_test`.

## Para o testador
- Cenários C1 a C14 com oráculo independente, barreira e os dois estilos (trava retida e rajada); auditorias A1 a A9 depois de cada teste; amostrador com uma instrução; mutações em 5.4.
- **Coincidência com recusa:** em C3, `declined` é um desfecho legítimo quando a recusa serializou antes do cancelamento (o ingresso já não estava pendente); o PRD (F03-A14) fala só de aprovação. O critério de "nunca declined em evento cancelado" vale para o que ainda era pendente no cancelamento e a resposta chegou depois.
- A suíte precisa de injeção de uma `lockEvent` sem trava, no perfil de teste, para a mutação de protocolo (decisão de forma: software e engenheiro).

## Definition of Ready (quem recebe confere)
- [ ] Objetivo e critérios de aceite claros
- [ ] Entradas disponíveis por caminho de arquivo
- [ ] Dependências resolvidas

## Definition of Done (quem entrega confere)
- [x] Critério de saída atendido (conceitual, lógico, físico, integridade e concorrência, com ER em Mermaid)
- [x] Artefato no lugar certo, sem duplicar informação (ADRs apenas referenciados; SQL em um só lugar, o físico)
- [x] Documentação atualizada; testes: não se aplica nesta fase (provas especificadas, a execução é das fases 3 e 4)
- [ ] Estado atual do acordo atualizado (cabe à governança); índice `docs/arquitetura/README.md` ("A preencher: dados") a atualizar pela governança ou pelo arquiteto-solucao para evitar edição concorrente
