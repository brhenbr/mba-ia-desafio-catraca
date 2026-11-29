# F10: evidência do implementador

Não substitui a avaliação. Horários em UTC de 2026-11-29. Commit exercitado: `08d2c55` (código, testes, spec, plano e contrato). Depois dele só entraram esta evidência e o registro.

Ambiente: WSL2 (Ubuntu 24.04), 4 CPUs, `CATRACA_PROJECT=catraca-f10`, porta 18120, gates em `catraca-f10-gate`/18130, sob `flock /tmp/catraca-gates.lock`. Máquina dividida com outros agentes.

## 1. Comandos do contrato no produto
Os blocos `sh` das seções 2 e 3 foram extraídos do próprio [contrato.md](contrato.md) e executados em uma sessão, a partir de `reset`. A checagem de relógio da seção 1 não foi rodada.

| Item | Resultado (resumo da saída) |
|---|---|
| V01 | rascunho e publicado com `checkin eventedit example` e `edit-form`; preço `1000000,00` e `100,00`; reenvio: `303` e `IGUAL` |
| V02 | `422 ... ocupadas (2)`; operação `409 capacity_below_occupied`; `SEM-MUDANCA`, `5\|2`; 5, 2 e 3 aceitas; `"availableSeats":1` |
| V03 | `422 (2)`, depois `303` e `1\|1` |
| V04 | data de ontem: `A data deve ser futura` com os valores enviados; cada campo com a mensagem esperada; `SEM-MUDANCA` |
| V05 | `priceCents` 15000 em F02 e na API; campos alheios ignorados (`t`); envio completo `Nome novo\|Praça\|2031-01-03 00:30\|8\|9990\|published` |
| V06 | `35000` (também no resumo de F03); redução para 1 recusada com `(3)`; `3\|3` |
| V07 | sem `eventedit` e sem `edit-form`; três envios `422 Evento cancelado: edição indisponível`; operação `409 event_cancelled`; `SEM-MUDANCA` |
| V08 | `404` idêntico (4 linhas `POST 404-IGUAL`), `404 menções=0`, visitante `303` ao login, `403` duas vezes, operação de B `404`, `SEM-MUDANCA` |
| V09 | por barreira, os dois desfechos esperados (`4\|4` e `5\|5`); 50 rodadas livres: 11 com a edição e 39 com a compra, nenhuma outra linha, `0` violações |
| V10 | `cancelar: 200`, `422 Evento cancelado: edição indisponível`, nome e lotação inalterados |
| V11 | `503`, `A alteração não foi salva`, `SEM-MUDANCA`, depois `303` |
| V12 | modo padrão: `200`, `303`, `"availableSeats":3`; `/internal` 404 |
| V13 | `AUDITORIA OK`, código 0 |

## 2. Gates
Três execuções oficiais no commit `08d2c55`, worktree limpa. Nenhuma reprovou e nenhuma foi descartada. Saltos de relógio não foram monitorados.

| Execução | Início | Carga (1 min) no início | Testes (passaram, falharam, pulados) | Duração | Resultado |
|---|---|---|---|---|---|
| rápido 1 | 21:29:06 | 7,9 | 601 (595, 0, 6) | 265 s (teto 300) | aprovado |
| rápido 2 | 21:33:43 | 9,5 | 601 (595, 0, 6) | 275 s | aprovado |
| completo 1 | 21:44:23 | 8,0 | 601 (601, 0, 0) | 369 s (teto 1500) | aprovado |

A repetição do rápido foi para medir estabilidade e folga, não por falha. O completo foi rodado porque a F10 tem corrida e muda o número de rodadas entre os níveis (10 e 50; no completo, a edição venceu 15 e a compra 35). A F10 acrescenta 34 testes (20 de unidade e 14 de integração); o arquivo de integração leva cerca de 6 a 8 s rodando sozinho ou com poucos outros, incluindo a criação do banco próprio, em paralelo com os demais. A diferença que ele causa no tempo total do gate não foi medida isoladamente. **A folga do gate rápido é pequena** (25 s na pior execução).

Antes dos gates, os arquivos da F10 e o de integração da F08 rodaram sozinhos no container (45 de 45).

## 3. Teste do teste
Fonte alterado só na cópia dentro do container `tests`; a worktree continuou limpa. Só os dois arquivos da F10 rodaram.

| Mutação | Testes que falharam |
|---|---|
| Sem a regra R03 em F02 | A01/A02, A03, XC-F10-F03, fila com a compra primeiro, rodadas livres, auditorias |
| Leitura do evento sem `FOR UPDATE` | cancelamento entre a guarda e a edição, as duas ordens da fila, rodadas livres, auditorias |
| Sem a releitura de cancelado depois da recusa | unidade do cancelamento depois da recusa |
| 422 sem reexibir o enviado | unidade de R03, A04, A01/A02 |
| Seção disponível em cancelado | unidade do cancelamento depois da recusa, página de evento cancelado |

## 4. O que não foi verificado
- Avaliação independente (quem implementa não avalia).
- Telas de login (F06): a sessão veio de `/internal/accounts/login`.
- Painel (F09) e o passo 9 completo do fluxo; integração com a F09, a F06 e a `fix/core-guards`, que não estão nesta base.
- Navegador real: os formulários foram enviados como o navegador os envia (urlencoded, cookie e `Origin`).
