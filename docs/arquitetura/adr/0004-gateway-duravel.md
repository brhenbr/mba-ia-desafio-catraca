# ADR 0004: Gateway simulado durável, sem guardar o cartão

- **Status:** aceito (2026-11-28). Dono: arquiteto-solucao.
- **Resolve:** divergência "onde persiste a retomada do gateway".

## Contexto
O resultado do gateway depende do final do cartão e chega de 2 a 40 s depois. Se o processo reiniciar, o ingresso não pode ficar pendente para sempre (F03-A19), e o número completo do cartão não pode ser guardado nem registrado (F03-A22, F04-A08). Propostas: tentativa em F03 com `due_at` (dados) ou autorização em F04 consultada por F03 (software e solução).

## Decisão
**A autorização é de F04; a retomada é de F03, por consulta.**
- F04 expõe `authorize(tx, cardNumber): { authorizationId }`. No ato, em memória, decide o resultado pelo final do cartão e sorteia o atraso; grava, **na transação do chamador**, a linha `gateway_authorizations(id, outcome, due_at, last4, created_at)` e descarta o número. `due_at` usa o relógio do banco, **`clock_timestamp() + atraso`** (não `now()`): `now()` é o início da transação e, numa rajada, a compra espera a trava do evento, encurtando o atraso percebido pelo cliente e podendo violar o mínimo de 2,0 s (F04-A01). `clock_timestamp()` é lido já com a trava obtida, a milissegundos do commit. O número completo nunca é gravado, logado nem devolvido; `last4` é o único resquício.
- Atrasos sorteados: 0001 e 0002 e "outros" entre 2,0 e 4,0 s; 0003 e 0004 entre 32 e 38 s. No perfil de teste, `GATEWAY_DELAY_MS_<final>` fixa o atraso; fora dele a variável é ignorada (ADR 0007). Nenhuma chamada de rede externa existe no código do gateway; o teste de F04-A09 falha se o módulo tentar abrir socket para fora do compose.
- F04 expõe `resultsFor(authorizationIds): Map<id, 'approved'|'declined'>`, devolvendo só as autorizações com `due_at <= clock_timestamp()`. F04 não conhece ingresso: o id é opaco.
- F03 guarda `authorization_id` no ingresso (único: uma tentativa de pagamento por ingresso). Um laço de fundo a cada **250 ms** lê os ingressos `pending` com `FOR UPDATE SKIP LOCKED`, pede `resultsFor` em lote e aplica cada resultado com `UPDATE ... WHERE id=$1 AND status='pending'` (aprovado: `confirmed`; recusado: `declined`). Repetição, resposta duplicada ou contraditória: a primeira vence, o resto é no-op (F03-A21). Evento cancelado: nenhum ingresso `pending` existe (ADR 0003).
- Como a autorização nasce na mesma transação do ingresso, não há ingresso sem autorização nem autorização órfã. Reinício: o laço recomeça lendo o banco; nada vive só em memória.
- Pedido ao gateway e ao ingresso têm vida independente: F04 não pergunta a F03, F03 não conhece a regra de atraso.

## Consequências
- A garantia de retomada é de dados e vale para qualquer quantidade de instâncias.
- Custo: uma consulta a cada 250 ms enquanto houver pendentes (nenhuma se não houver). Orçamento em ADR 0012.
- A tabela de autorizações é de F04; o modelo físico fica com o arquiteto-dados. Limpeza de linhas antigas é opcional no MVP.
- Atraso aplicado no máximo 0,25 s depois de `due_at` (mais o commit), dentro do 0,5 s do PRD.
