# ADR 0011: Restrições de integridade obrigatórias no modelo físico

- **Status:** aceito (2026-11-28). Dono: arquiteto-solucao (piso); modelo completo: arquiteto-dados.

## Contexto
O banco é a última linha de defesa das invariantes; o código tem bugs, a restrição não.

## Decisão
O arquiteto-dados pode acrescentar, nunca remover, estas restrições:
- **Ingresso:** `code` `UNIQUE` global; `status` em domínio fechado (`pending`, `confirmed`, `declined`, `cancelled`, `refunded`); `authorization_id` `UNIQUE` (uma tentativa de pagamento por ingresso); `paid_cents > 0`; `CHECK (NOT checked_in OR status IN ('confirmed','refunded'))`; `channel` em (`storefront`, `partner`); `participant_id` anulável (nulo para canal sem conta); índice `(event_id, status)`.
- **Evento:** `state` em (`draft`, `published`, `cancelled`); `capacity >= 1`; `price_cents > 0`; `owner_id` obrigatório.
- **Conta:** `email_normalized` (minúsculas, sem espaços nas pontas) `UNIQUE`; `role` em (`participant`, `organizer`); senha só como hash.
- **Autorização do gateway:** `outcome` em (`approved`, `declined`); `last4` com 4 dígitos; nenhuma coluna capaz de guardar 16 dígitos.
- **Transições:** feitas só por `UPDATE ... WHERE status = <origem>` e verificando as linhas afetadas; estados finais nunca regridem. Sem gatilhos.
- **Geração de código:** `INSERT ... ON CONFLICT DO NOTHING` (sem alvo) com nova tentativa (até 5) e `CodeGenerator` injetável para forçar colisão.
- **Chaves estrangeiras** apenas na direção das dependências do grafo: ingresso -> evento, ingresso -> conta, ingresso -> autorização, sessão -> conta.
- **`events.owner_id` sem FK para `users` (decisão confirmada, D2 de dados).** F02 não depende de F01 no grafo, e a wave 1 abre F01, F02 e F04 em paralelo, com F02 avaliada isoladamente por `/internal` com `actorId` arbitrário; uma FK obrigaria `dependsOn: F01` em F02 e quebraria as duas coisas. Compensações obrigatórias: (a) só F05 cria evento com `actorId` vindo da sessão de organizador e F02 confere papel e dono; (b) a auditoria A9 (todo `owner_id` é organizador existente) roda na suíte de integração a partir da wave 2 (quando F01 e F02 coexistem com F05) e no gate completo; (c) não existe exclusão de conta nem de evento no produto, então o dono nunca "some" depois de existir. Risco residual: dono inexistente só é detectado pela auditoria, não pelo banco; aceitável no MVP.

## Consequências
- Bugs de aplicação viram erro de banco em vez de dado corrompido.
- A unicidade de e-mail resolve o cadastro simultâneo (F01-A02): o segundo `INSERT` falha e vira "e-mail já cadastrado".
