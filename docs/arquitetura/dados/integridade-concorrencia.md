# Integridade e concorrência

Dono: arquiteto-dados. Mecanismos: ADRs [0002](../adr/0002-concorrencia-lotacao.md), [0003](../adr/0003-cancelamento-transacional.md), [0004](../adr/0004-gateway-duravel.md), [0011](../adr/0011-integridade-do-modelo-fisico.md). SQL e ordem de travas: [modelo-fisico.md](modelo-fisico.md) (seções 3 e 4). Critérios do PRD citados por ID. Ferramentas de teste: `tests/support/` (ADR 0005).

## 1. Princípio
O banco é a última defesa. Cada invariante tem **três camadas**: (1) a restrição do banco, quando existe; (2) o protocolo de trava e o `UPDATE` condicional, quando a regra cruza linhas ou tabelas; (3) um teste que a prova e uma **auditoria** (consulta SQL que deve devolver zero linhas) executada depois de cada teste de concorrência. Onde só há (2) e (3), a seção diz.

Modelo de concorrência em uma frase: **tudo que aumenta ocupação ou muda as regras de venda serializa na linha do evento; tudo que muda um ingresso se decide por um `UPDATE` que só vale a partir do estado esperado**. READ COMMITTED: o `UPDATE` que espera uma linha travada reavalia o filtro sobre a versão confirmada da linha quando a trava cai, então o perdedor da corrida enxerga o estado novo.

## 2. Invariantes
| # | Invariante | Como é garantida | Camada | Prova |
|---|---|---|---|---|
| I1 | Ocupadas (pendentes + confirmados) <= lotação, em qualquer instante (R05, R07) | Só a compra aumenta ocupação, e só sob `FOR UPDATE` do evento, contando antes de inserir. Recusa e cancelamento só reduzem | protocolo | C1, C4, C12, C14; auditoria A1; amostrador a cada 100 ms |
| I2 | Evento cancelado não tem ingresso `pending` ou `confirmed` (R11) | Cancelar e varrer ingressos na mesma transação, com o evento travado; compra relê o estado sob a trava; resolução do gateway só atua em `pending` | protocolo | C2, C3, C5; auditoria A2 |
| I3 | Ingresso só muda conforme a tabela de estados; finais não regridem; primeira resposta vale (F03-A21) | Toda mudança é `UPDATE ... WHERE status = <origem>`; CHECK de domínio; nenhum SQL grava estado final para outro | protocolo + CHECK parcial | Teste de matriz (seção 5.1); C3, C11; auditoria A5 |
| I4 | `checkedIn` vira verdadeiro uma só vez, só em confirmado, e nunca é limpo (F03-A17, A18, A25) | `UPDATE` condicional com `NOT checked_in AND status = 'confirmed'`; `CHECK (NOT checked_in OR status IN ('confirmed','refunded'))`; o cancelamento não toca a coluna; nenhum SQL grava falso | CHECK + protocolo | C5, C6; teste estático (5.2) |
| I5 | Valor pago em centavos, positivo, congelado no preço vigente sob a trava (F03-A09) | `paid_cents` copiado do evento lido sob `FOR UPDATE` na mesma transação do `INSERT`; `CHECK > 0`; nenhum `UPDATE` o atribui | CHECK + protocolo | C7; teste estático (5.2) |
| I6 | Código do ingresso único e bem formado (R09, F03-A02) | `UNIQUE (code)` global + `CHECK` de formato; `ON CONFLICT DO NOTHING` com nova tentativa (até 5) mantendo a reserva | UNIQUE | C9 (colisão forçada) |
| I7 | Um ingresso tem uma autorização, e toda autorização tem um ingresso | `authorization_id NOT NULL UNIQUE` com FK; as duas linhas nascem na mesma transação | UNIQUE + FK | auditoria A4; C13 |
| I8 | O número do cartão não existe em nenhum lugar (F03-A22, F04-A08) | Nenhuma coluna capaz de guardá-lo (`last4` com 4 dígitos); redator de logs (ADR 0006) | esquema | Varredura A8 (seção 5.3) |
| I9 | Um e-mail normalizado, uma conta (F01-A02) | Coluna gerada + `UNIQUE`; cadastro por `ON CONFLICT DO NOTHING` | UNIQUE | C8 |
| I10 | Resolução do gateway acontece no máximo uma vez, e só sobre `pending` | `UPDATE ... WHERE status = 'pending'`; duas instâncias do laço: o segundo é no-op | protocolo | C11 |
| I11 | Disponíveis = lotação - ocupadas; 0 em evento cancelado (R05) | Ocupadas derivadas (sem contador); a leitura é uma instrução | derivada | F03-A03, A24; teste de oráculo independente |
| I12 | Lotação >= ocupadas depois de qualquer edição (R03) | A edição trava o evento, conta pela porta e só então grava | protocolo | C4 |
| I13 | Receita = soma de `paid_cents` dos confirmados; estornado e pendente não contam (R12) | Uma instrução de agregação com `FILTER` | derivada | F03-A20, F09-A07; oráculo SQL independente |
| I14 | Migração e seed idempotentes e seguras sob concorrência (F00-A05) | Trava consultiva; `ON CONFLICT DO NOTHING`; transação por arquivo | protocolo | C10 |
| I15 | Estado do evento só anda `draft`, `published`, `cancelled`; cancelado é final | `CHECK` ligando `state` aos carimbos; `UPDATE` de F02 sob a trava confere o estado de origem | CHECK + protocolo | Teste de matriz de F02; C2 |
| I16 | Identificadores públicos opacos (F02-A10) | `CHECK` de formato `^pfx_[a-z0-9]{10}$` | CHECK | teste de formato |

Fora do banco, mas declarado: o dono do evento (R13) é guardado por F05 e conferido por F02 (ADR 0006). A auditoria A9 confere o estado resultante.

## 3. Auditorias (cada uma deve devolver **zero linhas**)
Rodam depois de cada teste de concorrência e no gate completo sobre todo o banco de testes. Cada uma é uma instrução (um só instantâneo).
```sql
-- A1: nenhum evento acima da lotação
SELECT e.id, e.capacity, count(*) AS occupied
  FROM events e JOIN tickets t ON t.event_id = e.id
 WHERE t.status IN ('pending', 'confirmed')
 GROUP BY e.id, e.capacity HAVING count(*) > e.capacity;

-- A2: evento cancelado sem ingresso aberto
SELECT t.id FROM tickets t JOIN events e ON e.id = t.event_id
 WHERE e.state = 'cancelled' AND t.status IN ('pending', 'confirmed');

-- A3: rascunho não tem ingresso
SELECT t.id FROM tickets t JOIN events e ON e.id = t.event_id WHERE e.state = 'draft';

-- A4: ingresso sem autorização (a FK impede) ou autorização sem ingresso
SELECT a.id FROM gateway_authorizations a LEFT JOIN tickets t ON t.authorization_id = a.id
 WHERE t.id IS NULL;

-- A5: estados que só existem por cancelamento do evento, e só nele
SELECT t.id FROM tickets t JOIN events e ON e.id = t.event_id
 WHERE t.status IN ('cancelled', 'refunded') AND e.state <> 'cancelled';

-- A6: ingresso resolvido sem carimbo, ou pendente com carimbo (também é CHECK; falha de migração aparece aqui)
SELECT id FROM tickets WHERE (status = 'pending') <> (status_changed_at IS NULL);

-- A9: evento cujo dono não é organizador existente (vale quando F01 e F02 coexistem)
SELECT e.id FROM events e LEFT JOIN users u ON u.id = e.owner_id AND u.role = 'organizer'
 WHERE u.id IS NULL;

-- A7: duplicidade de código ou de e-mail normalizado e id/código fora do formato (o banco impede; confere o que migração errada deixaria passar)
-- A8: sequência de 16 dígitos em qualquer coluna de texto, varrida pelo information_schema
--     (exclui users.password_hash e schema_migrations.checksum, que são hashes); ver audit.sql
```

### 3.1 Script único: `audit.sql` (`./catraca audit [eventId]`)
As auditorias A1 a A9 estão em [audit.sql](audit.sql), executável por `psql` no container `db` (ADR 0005, item 9). O wrapper `./catraca audit [eventId]` roda, no `db`:

```
docker compose exec -T db psql -U catraca -d catraca -X -q -v ON_ERROR_STOP=1 [-v event=<eventId>] -f - < docs/arquitetura/dados/audit.sql
```
- **Somente leitura:** uma transação `READ ONLY` em `REPEATABLE READ` (um instantâneo para todas as auditorias); nenhuma escrita é possível. Funciona no modo padrão e no perfil de teste.
- **Evento opcional:** sem `event`, audita tudo; com `-v event=evt_xxx`, restringe A1, A2, A3, A5, A6, A9 e as tabelas de resumo ao evento. A4, A7 e A8 são sempre globais (não pertencem a um evento).
- **Saída legível:** tabela com as nove auditorias (`ok` ou `FALHOU`), ingressos por status (com check-ins e soma de `paid_cents`), lotação x ocupadas por evento (50 mais recentes) e, só se houver violação, as linhas culpadas (até 20 por auditoria). Termina com `AUDITORIA OK` ou `AUDITORIA FALHOU`.
- **Código de saída:** 0 sem violação; 3 com violação (um erro proposital no fim, sob `ON_ERROR_STOP`), para o gate e o avaliador usarem `$?`.
- Requer `psql` 12 ou mais (`\if`); o Postgres 17 do compose atende. Verificado contra um Postgres 17 descartável com o DDL do físico: caminho limpo (saída 0, com e sem evento) e violação provocada (saída 3).
- O endpoint `GET /internal/audit/event/:id` (core, perfil de teste) devolve a contagem por status por SQL direto; as consultas de A1 a A9 do teste de integração e deste script devem permanecer as mesmas (este arquivo é a fonte).

Um conjunto adicional (contagens da seed: exatamente 2 organizadores e 1 participante, XC-F01-F00) fica no teste de F01.

**Auditoria de efeito sobre o PRD:** A1 e A2 são a forma SQL de F03-A07/A08 e F03-A12/A15; A5 detecta um ingresso `cancelled` ou `refunded` em evento que nunca foi cancelado.

## 4. Cenários de corrida
Convenções comuns:
- **Oráculo independente:** a contagem do teste é SQL direto em `tickets`, nunca a função de compra (F03-A07).
- **Barreira:** `burst(n, fn)` libera todas as chamadas no mesmo instante; coincidências **não** são provocadas por `sleep`.
- **Rodadas:** 20 (compra) e 50 (coincidências) no nível completo; 3 e 10 no rápido (ADR 0007). Cada rodada usa evento novo.
- **Dois estilos, os dois obrigatórios:** (a) **determinístico por trava retida**: o teste abre uma transação própria que faz o papel de uma operação "no meio do caminho" (por exemplo, segura `FOR UPDATE` no evento ou deixa um `UPDATE` sem commit), dispara a operação concorrente, confere que ela **ficou bloqueada** (não terminou em 300 ms), confirma ou desfaz a transação retida e confere o desfecho. Prova que a trava existe e qual é a ordem. (b) **estocástico por rajada**: milhares de interleavings reais, confere o desfecho e as auditorias. A operação de domínio aceita `tx` do chamador (ADR 0010), o que permite montar (a) sem ganchos dentro do código de produção.
- Todo desfecho legítimo é enumerado abaixo; qualquer outro é falha. Em todos: **zero** erros `40P01` (deadlock) e **zero** `55P03`.

### C1. Compra x compra (o último ingresso)
| | |
|---|---|
| Cenário | Lotação 1 (e 5), N compras simultâneas por canais misturados (vitrine e parceiro) |
| Interleaving | Todas travam o mesmo evento: uma entra por vez; a primeira que conta `ocupadas < lotação` insere; as seguintes contam já com o insert commitado |
| Desfechos legítimos | Exatamente `lotação` compras aceitas e `N - lotação` `sold_out`; ocupadas = lotação |
| Mecanismo | `FOR UPDATE` no evento antes do `COUNT`; READ COMMITTED: o `COUNT` de cada transação roda depois que a anterior liberou a trava, logo enxerga o commit |
| Prova | (b) 30 compras em lotação 5, 20 rodadas (F03-A07, F07-A11): 5 aceitas, 25 recusadas, contagem direta = 5. (b) lotação 5, 50 compras com recusa em 2 s, amostrador a cada 100 ms com **uma instrução** (A1 agregada): nunca > 5 (F03-A08). (a) retém a trava do evento, dispara 2 compras, confere que ficam bloqueadas, libera: exatamente 1 aceita quando lotação = 1. Resposta < 1 s sob a rajada (F03-A01) |
| Se a trava faltar | Dois `COUNT` leem 4, ambos inserem: 6 ocupadas em lotação 5. C1 falha. |

### C2. Compra x cancelamento
| | |
|---|---|
| Cenário | Evento publicado com vaga; uma compra e o cancelamento do mesmo evento no mesmo instante |
| Ordem 1 | Compra trava primeiro: insere `pending`, commita. O cancelamento trava depois, vê `published`, marca `cancelled` e o gancho varre: o ingresso novo vira `cancelled` |
| Ordem 2 | Cancelamento trava primeiro: marca e varre, commita. A compra, que esperava, relê o estado sob a trava: `cancelled`, devolve `event_not_available`; nenhum ingresso novo |
| Desfechos legítimos | (compra aceita **e** ingresso `cancelled`) ou (compra recusada indisponível). Nunca um ingresso `pending` ou `confirmed` em evento cancelado (A2) |
| Prova | (b) 50 rodadas com barreira (F03-A15); (a) cancelamento retido sem commit + compra: compra bloqueada, depois `event_not_available`; compra retida (inserida, sem commit) + cancelamento: cancelamento bloqueia, depois o ingresso aparece `cancelled`. A2 em toda rodada |
| Se faltar | Sem reler o estado sob a trava, a compra insere `pending` depois da varredura: ingresso pendente para sempre em evento cancelado |

### C3. Resposta tardia do gateway x cancelamento
| | |
|---|---|
| Cenário | Ingresso `pending` cuja autorização venceu; o laço de resolução e o cancelamento disputam o mesmo ingresso (F03-A13, A14) |
| Ordem 1 (laço primeiro) | Laço trava a linha e confirma; o `UPDATE` do cancelamento espera, reavalia sobre a linha confirmada (`status IN ('pending','confirmed')` continua verdadeiro) e o `CASE` escolhe `refunded` |
| Ordem 2 (cancelamento primeiro) | O cancelamento muda a linha para `cancelled`; o laço, que a vê travada, a pula (`SKIP LOCKED`), ou, se chegou depois, o seu `UPDATE ... WHERE status = 'pending'` afeta 0 linhas |
| Resposta depois do cancelamento | Não há mais `pending`: no-op (F03-A13) |
| Desfechos legítimos | Aprovação coincidente: `refunded` (estava confirmado) ou `cancelled` (estava pendente). Nunca `confirmed` em evento cancelado. **Recusa coincidente:** `declined` **ou** `cancelled`; `declined` é legítimo quando a recusa serializou **antes** do cancelamento (o ingresso já não estava pendente quando o evento foi cancelado). O PRD (F03-A14) prova a aprovação; a recusa é coberta por este cenário |
| Prova | (a) laço retido com `UPDATE` sem commit: cancelamento bloqueia, depois o ingresso fica `refunded`; (a) invertido: cancelamento retido: o `UPDATE` do laço bloqueia ou pula, depois o ingresso é `cancelled`. (b) 50 rodadas com barreira entre `resolveDue()` e `cancelEvent()`, para aprovação e para recusa. Final: A2 e A5 |
| Se faltar | Sem `AND status = 'pending'` no `UPDATE` do laço, a resposta tardia sobrescreve `cancelled` por `confirmed` (R11 violada) |

### C4. Edição de lotação (e de preço) x compra
| | |
|---|---|
| Cenário | Lotação 5 com 4 ocupadas; reduzir para 4 e comprar o 5º ao mesmo tempo (F10-A06, R03 x R07) |
| Ordem 1 | Edição trava primeiro: conta 4, aceita 4, commita. A compra conta 4 >= 4: `sold_out` |
| Ordem 2 | Compra trava primeiro: insere o 5º. A edição conta 5, recusa 4 (`capacity` continua 5) |
| Desfechos legítimos | (lotação 4, compra `sold_out`) ou (lotação 5, compra aceita). **Nunca** lotação 4 com 5 ocupadas (A1) |
| Variantes | Edição x recusa do gateway: a recusa não trava o evento; a edição pode recusar por contar uma ocupada que acabou de ser liberada. É conservador e legítimo; a repetição da edição passa (F10-A03) |
| | Edição x cancelamento: o segundo a travar enxerga o estado; edição em evento cancelado é recusada (F10-A05, R11) |
| Prova | (b) 50 rodadas (F10-A06); (a) retém a trava do evento como se fosse a edição e dispara a compra, e vice-versa; chamada **direta** a F02 (sem a tela) vale o mesmo (F10-A01) |
| Se faltar | Sem trava na edição, as duas leituras convivem e o evento termina com 5 ocupadas e lotação 4 |

### C5. Check-in x cancelamento
| | |
|---|---|
| Cenário | Ingresso confirmado: marcar entrada e cancelar o evento ao mesmo tempo (F03-A25, F08-A07) |
| Ordem 1 | Check-in trava a linha primeiro e commita (`checked_in = true`); o cancelamento reavalia, vê `confirmed`, grava `refunded` e não toca `checked_in`. Resultado: estornado **com** marca (a entrada foi liberada antes do cancelamento) |
| Ordem 2 | Cancelamento primeiro: ingresso `refunded`. O `UPDATE` do check-in reavalia `status = 'confirmed'`: falso, 0 linhas; F03 devolve `not_confirmed` e F08 relê o evento (cancelado), mostrando "Evento cancelado". Nenhuma marca |
| Desfechos legítimos | (refunded e `checkedIn` verdadeiro, mensagem "Entrada liberada") ou (refunded e `checkedIn` falso, mensagem "Evento cancelado"). **Nunca** `checkedIn` verdadeiro com a resposta "Evento cancelado", nem estornado marcado sem que "Entrada liberada" tenha sido devolvida |
| Prova | (b) 50 rodadas com barreira; consistência entre a mensagem devolvida e a marca no banco em **cada** rodada. (a) check-in retido sem commit + cancelamento: o cancelamento bloqueia (espera a linha); depois, estornado com marca |
| Se faltar | Check-in como "ler, decidir, gravar": marca num ingresso já estornado sem ter liberado a entrada. O CHECK `tickets_checkin_status_chk` ainda permite (`refunded` aceita marca), por isso a garantia é do `UPDATE` condicional |

### C6. Check-in x check-in
Duas marcações do mesmo código (F03-A17, F08-A08): o primeiro `UPDATE` afeta 1 linha; o segundo reavalia `NOT checked_in` e afeta 0; F03 informa `already_used`. Prova: barreira de 2 e de 10 chamadas por rodada; exatamente 1 sucesso; `checked_in_at` preenchido uma vez.

### C7. Edição de preço x compra
Preço R$ 100,00 para R$ 150,00 e uma compra simultâneos (F03-A09). Ambos travam o evento; o `paid_cents` é o preço lido sob a trava de quem entrou primeiro em relação ao commit da edição: 10000 ou 15000, **nunca outro valor**, e nunca muda depois. Prova: 50 rodadas; `paid_cents IN (10000, 15000)` e igual ao `price_cents` visto antes ou depois do commit; soma de receita confere com oráculo SQL.

### C8. Cadastro simultâneo do mesmo e-mail
`INSERT ... ON CONFLICT ON CONSTRAINT users_email_normalized_key DO NOTHING`: uma linha insere, as outras recebem zero linhas e viram "e-mail já cadastrado". Prova: 20 requisições simultâneas com variações de caixa e espaços (`Ana@x.com`, ` ana@x.com`): exatamente 1 conta; nenhuma resposta 500 (F01-A02).

### C9. Colisão de código sob compra simultânea
Duas transações de eventos **diferentes** geram o mesmo código: a segunda inserção espera a primeira terminar, depois recebe conflito e sorteia outro código sem perder a reserva. Não há ciclo de espera: quem espera só travou o seu próprio evento, e quem é esperado nunca pede esse evento. Prova: `CodeGenerator` injetável devolve primeiro um código existente (F03-A02); depois, duas compras simultâneas em eventos distintos com o mesmo código forçado: ambas concluem com códigos diferentes, 1 vaga cada, zero erro ao cliente. Esgotadas 5 tentativas, a compra falha inteira e nenhuma linha fica (teste com gerador que só repete).

### C10. Subida concorrente: migração e seed
Duas subidas (ou o gate e o app) ao mesmo tempo: a trava consultiva serializa o executor; cada migração é uma transação com o registro. Prova: dois executores simultâneos sobre banco vazio terminam sem erro, com `schema_migrations` sem duplicata e as tabelas criadas uma vez; três seeds simultâneas deixam 2 organizadores e 1 participante, sem erro e sem tocar uma linha de evento criada antes (F00-A05, XC-F01-F00). **Dois módulos de exemplo em branches separadas** (F00-A10) fazem merge sem conflito porque as migrações vivem em pastas distintas.

### C11. Duas instâncias do laço de resolução
Duas instâncias leem os mesmos pendentes: `FOR UPDATE SKIP LOCKED` as separa; mesmo que não separasse, só um `UPDATE ... WHERE status = 'pending'` afeta uma linha. Prova: dois laços em paralelo sobre 200 pendentes vencidos: cada ingresso muda uma vez, soma de efeitos = 200, nenhum ingresso fora de confirmed ou declined conforme o `outcome`.

### C12. Compra x liberação de vaga por recusa
Evento lotado, uma recusa e uma compra no mesmo instante. A recusa não trava o evento: ou a compra conta antes (vê lotado, `sold_out`) ou depois (vê vaga, aceita). Ambos legítimos; I1 não é afetada porque a liberação só **reduz** ocupadas. Prova: amostrador de I1 durante rajadas de compra com recusa em 2 s (F03-A08).

### C13. Reinício no meio do caminho
Processo morto entre o `COMMIT` da compra e o próximo ciclo do laço, ou no meio da transação. Atomicidade: ou ingresso e autorização existem juntos (e o laço os resolve após subir), ou nenhum existe. Prova: com `due_at` conhecido, reiniciar o container 10 s depois de uma compra com 0004: continua `pending` até 30 s e `declined` até 45 s; com 0001, `confirmed` (F03-A19). `SIGKILL` durante a rajada de compras: A1, A4 e A6 vazias ao reabrir (nenhuma linha meia-feita).

### C14. Soak misto (rede de segurança contra deadlock e combinações não previstas)
Durante 30 s (rápido) ou 120 s (completo), N clientes executam ao acaso, sobre 3 eventos, compras (vitrine e parceiro), edições de lotação e preço, check-ins, recusas e aprovações forçadas, e, uma vez por evento ao longo da execução, um cancelamento. No fim e a cada segundo (amostrador): A1 a A6 vazias; zero `40P01` e `55P03`; todos os ingressos em estado permitido. É o único teste que acha uma combinação de travas que ninguém desenhou.

## 5. Como provar (técnicas transversais)
### 5.1 Matriz de transições (I3, I15)
Para cada estado de origem de ingresso (5) e cada operação que o altera (`resolve approved`, `resolve declined`, `cancel hook`, `check-in`), executa-se a operação sobre uma linha nesse estado e confere-se o novo estado contra a tabela do PRD. As combinações fora da tabela devem **deixar a linha intacta** e devolver 0 linhas afetadas. Igual para eventos (publicar, editar, cancelar sobre rascunho, publicado e cancelado). Resposta repetida e resposta contraditória (F03-A21) fazem parte da matriz.

### 5.2 Verificação estática (I4, I5)
Teste de gate que lê os `.sql` e `.ts` de produção e falha se: algum `SET` atribui `paid_cents`, `code`, `event_id` ou `authorization_id` fora de um `INSERT`; algum SQL contém `checked_in = false` ou `checked_in = FALSE`; algum `UPDATE tickets` altera `status` sem `WHERE ... status = `; qualquer `DELETE` ou `TRUNCATE` em tabela de domínio fora da seed de teste.

### 5.3 Varredura de esquema e de dados (I8)
(a) Pelo `information_schema`, toda coluna de texto do banco do produto precisa estar em uma lista aprovada (as que não podem conter 16 dígitos: nomes, ids, códigos e `last4`); coluna nova de texto exige entrada na lista. (b) Depois de uma compra com `4000000000000001`, procura-se a sequência de 16 dígitos em **todas** as colunas de texto de todas as tabelas, nos logs do container e nas respostas HTTP; só `0001` pode aparecer (F03-A22).

### 5.4 Teste do teste (mutação)
Um teste de concorrência que passa sempre não prova nada. Para cada trava crítica há uma **mutação** que o teste correspondente deve detectar. Execução no gate completo, contra um banco descartável:

| Mutação | Teste que deve falhar |
|---|---|
| `lockEvent` sem `FOR UPDATE` (SELECT simples) | C1 e C4 |
| Compra relê o evento sem a trava | C2 |
| `UPDATE` do laço sem `AND status = 'pending'` | C3, C11, matriz |
| Check-in sem `NOT checked_in` | C6 |
| Check-in sem `status = 'confirmed'` | C5 e matriz |
| Cancelamento só marca o evento (sem o gancho) | A2 |
| `ALTER TABLE tickets DROP CONSTRAINT tickets_code_key` | C9 |
| `ALTER TABLE users DROP CONSTRAINT users_email_normalized_key` | C8 |

As mutações de constraint são SQL no banco descartável (baratas e sem alterar o código). As de protocolo exigem uma implementação alternativa injetável no perfil de teste (por exemplo, `lockEvent` substituído por um que não trava, via a mesma injeção do `Clock` e do `CodeGenerator`); a decisão de como injetar é do arquiteto-software e do engenheiro.

### 5.5 Medidas e limites
- **Amostragem do invariante**: leitura **única** por amostra (A1 como instrução agregada), a cada 100 ms, durante toda a rajada, não só no fim (F03-A08). Duas leituras separadas poderiam enxergar estados que nunca coexistiram.
- **Um só relógio**: prazos medidos no relógio do teste a partir da resposta da compra ou da ação (PRD, seção 7); `due_at` e o laço usam o relógio do banco (`clock_timestamp()`).
- **O que a prova não cobre**: um único processo da aplicação e um único Postgres. Várias instâncias da aplicação são cobertas por C10 e C11, mas não há teste de falha do próprio Postgres.

## 6. Resumo de risco residual
| Risco | Situação |
|---|---|
| Quem escrever novo SQL de ingresso esquece a trava ou a condição | Mitigado por verificação estática (5.2), mutação (5.4) e soak (C14); não há proteção do banco, pois gatilhos são vetados |
| `declined` em evento cancelado | Legítimo quando a recusa serializou antes do cancelamento; testadores devem aceitar `declined` ou `cancelled` na coincidência de **recusa** (C3) |
| `owner_id` sem FK | Mitigado pela auditoria A9 e por F02 só receber `actorId` vindo da sessão do organizador; aberto como pedido ao arquiteto-solucao |
| Troca de credencial da seed em volume existente | Não sobrescreve; aviso no log e `reset` (modelo-fisico.md, seção 8) |
| Leitura em duas etapas (eventos em F02, contagens em F03) | Aceita: milissegundos de defasagem sem estado impossível |
