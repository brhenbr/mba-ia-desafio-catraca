# F08: evidência do implementador

Não substitui a avaliação. Horários em UTC de 2026-11-29. Commit exercitado: `30d02d4` (código, testes, spec, plano e contrato). Depois dele só entraram esta evidência e o registro.

Ambiente: WSL2 (Ubuntu 24.04), 4 CPUs, `CATRACA_PROJECT=catraca-f08`, porta 18108, gates em `catraca-f08-gate`/18118, sob `flock /tmp/catraca-gates.lock`. Máquina dividida com outros agentes.

## 1. Comandos do contrato no produto
Os blocos `sh` das seções 2 e 3 foram extraídos do próprio [contrato.md](contrato.md) e executados em uma sessão, de 17:03:15 a 17:05:05, a partir de `reset`. A checagem de relógio da seção 1 não foi rodada à parte (os gates abaixo tiveram monitor de saltos).

| Item | Resultado (resumo da saída) |
|---|---|
| V01 | seções `checkin example`; `Entrada liberada`, `checkedIn:true`; `Ingresso já utilizado` e `MARCA-IGUAL`; duas vezes `Ingresso não confirmado` (`pending\|f\|-`, `declined\|f\|-`); três vezes `Ingresso inválido para este evento` |
| V02 | `Ingresso inválido para este evento` antes e depois de cancelar E2 (`refunded\|f\|-`), em E5 cancelado (`campo=0`) e no rascunho (`campo=1`) |
| V03 | `Evento cancelado` com `campo=0`; marca de T5 com o mesmo instante `17:04:04.313651` antes e depois do estorno; T6 `refunded\|f\|-`, T7 `cancelled\|f\|-` |
| V04 | `404` idêntico (4 linhas `POST 404-IGUAL`), seção ausente, `404` no GET, visitante `303` ao login, `403` duas vezes, `confirmed\|f\|-` |
| V05 | `422 Informe o código` (ativo e cancelado); código em minúsculas e com espaços: `Entrada liberada` |
| V06 | n=2: 1 liberada e 1 já utilizada; n=10: 1 liberada e 9 já utilizadas |
| V07 | `cancelar: 200`, `Evento cancelado`, `refunded\|f\|-` |
| V08 | `503`, `A entrada não foi registrada`, `confirmed\|f\|-`, depois `Entrada liberada` |
| V09 | modo padrão: `Ingresso não confirmado`, depois `Entrada liberada`, `checkedIn:true`; `/internal` 404 |
| V10 | `AUDITORIA OK`, código 0 |

## 2. Gates
Três execuções oficiais no commit `30d02d4`, worktree limpa, cada uma com monitor de saltos (relógio de parede x monotônico, limiar de 0,5 s). Nenhum salto nas três. Nenhuma execução reprovou e nenhuma foi descartada.

| Execução | Início | Carga (1 min) no início | Testes (passaram, falharam, pulados) | Duração | Resultado |
|---|---|---|---|---|---|
| rápido 1 | 17:13:09 | 11,5 | 567 (561, 0, 6) | 211 s (teto 300) | aprovado |
| rápido 2 | 17:22:16 | 12,4 | 567 (561, 0, 6) | 193 s | aprovado |
| completo 1 | 17:25:38 | 7,1 | 567 (567, 0, 0) | 532 s (teto 1500) | aprovado |

A repetição do rápido foi para ver estabilidade, não por falha. O motivo do completo é a corrida e o encontro com cancelamento (estratégia §3.2). F08 acrescenta 34 testes e não tem variação entre os níveis; o arquivo de integração soma cerca de 3 s de execução, em paralelo com os demais, mais a criação do banco próprio.

Antes dos gates, os dois arquivos da F08 rodaram sozinhos no container (34 de 34).

## 3. Teste do teste
Fonte alterado só na cópia dentro do container `tests`; a worktree continuou limpa. Só os dois arquivos da F08 rodaram.

| Mutação | Resultado |
|---|---|
| Sem a releitura do evento depois de `not_confirmed` | 3 falhas: duas de unidade da ordem e a corrida A07 por barreira |
| Marcação de F03 sem `NOT checked_in` | 4 falhas: cinco mensagens, A08 com 2 e com 8 envios, ingresso já utilizado |
| Marcação de F03 sem `status = 'confirmed'` | 3 falhas: cinco mensagens, A03 forçado e a corrida A07 |

## 4. O que não foi verificado
- Avaliação independente (quem implementa não avalia).
- Telas de login (F06): a sessão veio de `/internal/accounts/login`.
- Painel (F09-A02, A05) e o passo 10 do fluxo completo.
- Integração com `fix/core-guards` e com a F06, que não estão na `main` desta base.
