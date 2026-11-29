# ADR 0005: Superfície de verificação das features de domínio

- **Status:** aceito (2026-11-28). Dono: arquiteto-solucao.

## Contexto
F02, F03 e F04 não têm tela nem rota pública nas waves 1 e 2, mas o avaliador precisa exercê-las isoladamente, por comando ou efeito observável (PRD seção 11).

## Decisão
1. **Rotas `/internal/<feature>/...`**, JSON, registradas somente quando `CATRACA_PROFILE=test`. No modo padrão o prefixo não existe (responde 404 como qualquer rota desconhecida). Cada feature de domínio traz as suas no módulo (`internal.ts`) e as lista no contrato.
2. As rotas são **adaptadores finos**: chamam as mesmas operações de domínio das telas e da API; não duplicam regra. Operações que exigem o ator recebem `actorId` explícito (F02 exige o organizador que age).
3. Acesso: cabeçalho `X-Test-Token` com valor da configuração (existe só no perfil de teste); sem ele, 401.
4. O avaliador sobe com `./catraca up --test` (perfil de teste, atrasos configuráveis) para waves 1 e 2 e com `./catraca up` (modo padrão) no fluxo final.
5. Complemento: a suíte de integração (vitrine, API e `/internal` contra Postgres real) roda em `./catraca gates`. O avaliador a executa, mas o contrato aponta itens por comando/curl, sem depender de ler o código do implementador.
6. Utilitários de teste em `tests/support/` (dono: F00, usados por todos): `burst(n, fn)` com barreira, amostrador do invariante (leitura única a cada 100 ms), contagem direta por SQL, relógio injetável (`Clock`) e gerador de código injetável (`CodeGenerator`) para forçar colisão.
7. **Acesso e 404:** com `CATRACA_PROFILE=test`, `X-Test-Token` ausente ou inválido responde 401. No modo padrão `/internal/*` responde a **mesma** página `core/not-found` de qualquer rota desconhecida (corpo e status idênticos; o teste compara).
8. **Relógio por HTTP:** `POST /internal/clock` (`{offsetMs}` define, `{advanceMs}` soma, `{}` reinicia) e `GET /internal/clock`. Desloca só a porta `Clock` do app (validações de "data futura" e de publicar rascunho vencido, F02-A03 e A09); não altera o relógio do banco, logo não mexe em `due_at` do gateway. O avaliador cria o evento, avança o relógio, tenta publicar e reinicia o deslocamento.
9. **Oráculo independente, sem porta do banco:** (a) `./catraca audit [eventId]` roda as auditorias A1 a A9 e a contagem por status por SQL direto (`psql` no container `db`, só leitura; funciona também no modo padrão, que fica intocado); (b) `GET /internal/audit/event/:id` (perfil de teste, em `core`) devolve a contagem por status feita por SQL direto, sem passar por `purchase` nem pelas operações de F03 (exceção declarada à regra de fronteira, só no perfil de teste).
10. **Carimbos para medir prazos:** `GET /internal/tickets/:id` inclui `createdAt`, `statusChangedAt` e `authorizationId`; `GET /internal/gateway/authorizations/:id` devolve `outcome`, `dueAt` e `createdAt`; `GET /internal/tickets?eventId=` lista os ingressos do evento.
11. **Mutação de protocolo (gate completo):** só em processo. `core` exporta `buildApp({ overrides })` e a suíte injeta um `lockEvent` sem trava e um `CancellationHandler` que falha; `main.ts` nunca passa `overrides`. Não há variável, rota nem gancho em produção para isso.
12. **Marcadores e formulários estáveis:** telas trazem `data-testid` nos elementos que o avaliador lê (mensagem de check-in, cada número do painel, status e código de cada ingresso, erros de formulário). Nomes de campo fixos: `name`, `email`, `password`, `location`, `startsAt`, `capacity`, `price` (reais, texto), `cardNumber`, `code`. Respostas: sucesso de POST de formulário é **303** (cadastro e login para `/` ou para `next`; login de organizador para `/manage`; criar evento para `/manage/events/<id>`; publicar, cancelar e editar de volta para `/manage/events/<id>`; compra para `/my-tickets`; logout para `/`); erro de validação re-renderiza a página com 422 e a mensagem; check-in responde 200 com a página e a mensagem. Lista completa de `data-testid`, rotas e códigos: `software/contratos.md`.

## Consequências
- Quem implementa não escreve a verificação do avaliador: as chamadas ficam no contrato.
- Risco: rotas internas expostas por engano. Mitigação: teste de gate que sobe o modo padrão e exige 404 em `/internal/*`.
- Descartado: CLI no container (menos ergonômica para curl) e suíte separada do avaliador (duplicaria o harness).
