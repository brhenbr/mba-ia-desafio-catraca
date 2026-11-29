# ADR 0013: Dependência do relógio de parede nas garantias de prazo

- **Status:** aceito (2026-11-29). Dono: arquiteto-software. Complementa os ADRs [0004](0004-gateway-duravel.md) e [0012](0012-prazos-e-orcamentos.md), sem alterar as decisões deles.

## Contexto
Na máquina de desenvolvimento (WSL2) o relógio de parede salta cerca de 28 s e volta, a cada cerca de 30 s ([registro](../../governanca/registros/2026-11-29-relogio-do-host.md)). Já houve `57014` (statement timeout) em subidas simultâneas.

## Análise
| Garantia | Depende do relógio de parede? | Efeito de um salto |
|---|---|---|
| R07, R03 e I1 (lotação) | Não: trava de linha e contagem | nenhum |
| R11, resposta tardia e cancelamento x gateway ou check-in | Não: trava de linha e `UPDATE ... WHERE status` | nenhum no estado final |
| Cancelamento em até 10 s | Não: o efeito está no commit que precede a resposta (ADR 0003) | só pode falhar inteiro (abaixo) |
| Laço de 250 ms | Não: temporizador do Node (monotônico); cursor por id | nenhum |
| `statement_timeout` e `lock_timeout` | Sim (observado: o salto vence o prazo na hora) | a instrução é cancelada e a transação desfeita: falha espúria, sem dado corrompido |
| `due_at` do gateway (2 a 4 s, 32 a 38 s; confirmado em 5 s; pendente aos 30 s) | **Sim, frágil** | salto à frente resolve pendentes antes da hora; autorização criada durante o desvio vence cerca de 28 s cedo ou tarde |
| Carimbos (`created_at`, `status_changed_at`, `due_at`) | Sim | diferenças entre carimbos podem sair erradas ou negativas |

## Decisão
1. **`due_at` continua no relógio do banco** (ADR 0004). É o que sobrevive a reinício. A fragilidade é do ambiente: com relógio sincronizado não há desvio. Descartado prazo monotônico em memória: criaria segunda fonte de verdade, voltaria ao relógio de parede depois de reinício, mudaria F04 já em avaliação, e o monotônico desta VM também deriva (evidência da F04). Descartado `statement_timeout=0`: perderia a proteção contra instrução presa.
2. **F03: uma nova tentativa em `purchase`.** Se a transação falhar com SQLSTATE `57014` ou `55P03`, `purchase` a repete **uma vez**, inteira (nova trava, nova contagem, nova autorização). É seguro porque o servidor confirmou o aborto. Erro de conexão ou qualquer outro código **não** é repetido (o commit pode ter ocorrido). Segunda falha propaga (503). A tentativa mora em `tickets/domain`, não em `core`.
3. **Demais operações:** o laço repete sozinho na volta seguinte (um erro no lote não pode parar o laço); `cancelEvent` e `markCheckedIn` são atômicos e o usuário repete (erro genérico, 503).
4. **Nada de regra de domínio por comparação de carimbos.** Ordem e paginação por id ou estado; nenhum CHECK ou teste exige `statusChangedAt >= createdAt`. Expiração em memória (nonce de F06) usa `performance.now()`.
5. **Testes de lógica de F03 não dependem do tempo:** atraso fixado em 60000 ms para manter pendente e um utilitário novo em `tests/support/` (`forceDue(authorizationId)`: `UPDATE gateway_authorizations SET due_at = '-infinity'`) para vencer. Coincidências são provocadas por barreira.
6. **Testes que medem prazo real** (F03-A12, A13, A19, XC-F03-F04) comparam o avanço de `Date.now()` com o de `performance.now()` na janela medida. Desvio acima de 5 s (o monotônico desta VM deriva alguns por cento) invalida a medição, que é repetida até 3 vezes; esgotadas, o teste falha com a mensagem "relógio do host instável", nunca passa em silêncio.
7. **Pré-condição de ambiente:** gates completos, avaliação de prazos e UAT exigem a checagem de relógio do contrato de F04 sem saltos. Ninguém altera o relógio ou o ambiente do produto avaliado.

## Consequências
- Risco residual aceito: com relógio saltando, o produto pode confirmar fora dos 5 s ou resolver um cartão lento antes dos 30 s. A correção é sincronizar o relógio do host, pendência da pessoa responsável antes da fase 5.
- Nenhuma invariante de dados depende do relógio.
