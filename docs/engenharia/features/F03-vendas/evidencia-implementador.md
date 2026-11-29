# F03: evidência do implementador

Não substitui a avaliação. Todos os horários são UTC de 2026-11-29. Commit exercitado nos gates e no produto: `b450e05` (merge da `origin/main`, já com a F05). Depois dele só mudaram documentos desta pasta e o registro.

Ambiente: WSL2 (Ubuntu 24.04), `CATRACA_PROJECT=catraca-f03`, porta 18103, gates em `catraca-f03-gate`/18113, sempre sob `flock /tmp/catraca-gates.lock`.

## 1. Relógio do host
Os saltos descritos no [registro do relógio](../../../governanca/registros/2026-11-29-relogio-do-host.md) continuaram durante todo o trabalho. Monitor (parede x monotônico):
```
11:09:42.845 -25.7    11:10:11.453 28.4    11:10:14.026 -27.2    11:10:42.633 28.4
11:10:45.031 -27.4    11:11:13.641 28.4    11:11:15.858 -27.6    11:11:44.469 28.4
```
Efeitos observados, os três previstos no ADR 0013:
1. `statement_timeout` vence na hora. Prova: o Postgres registrou `canceling statement due to statement timeout` às 11:10:42.632 e o monitor marcou o salto de +28,4 s às 11:10:42.633. No produto, `cancelEvent` respondeu `503` depois de 17,5 ms (prazo de 10 s), junto com outras duas instruções canceladas no mesmo milissegundo.
2. Prazo do gateway vence antes ou parece atrasar: no gate completo 3, o XC-F03-F04 "confirmou" em 277 ms (medição descartada pelo desvio de 28341 ms e repetida: 3632 ms).
3. Medidas pelo relógio de parede inflam até cerca de 2,7 s quando atravessam um par de saltos.

## 2. Gates
### Rápido, 3 vezes seguidas
| Rodada | Início e fim | Testes | Duração (teto 300 s) | Código |
|---|---|---|---|---|
| 1 | 10:54:08 a 10:57:00 | 478 (472 passaram, 0 falharam, 6 só do completo) | 171 s | 0 |
| 2 | 10:57:04 a 10:59:52 | 478 (472, 0) | 167 s | 0 |
| 3 | 10:59:56 a 11:02:47 | 478 (472, 0) | 170 s | 0 |

Cada um terminou com `CICLO DE VIDA: OK` e `== gates (fast) aprovados`.

### Completo: três execuções, duas reprovadas
| Execução | Resultado | Falhas |
|---|---|---|
| 1 (11:03 a 11:06) | **reprovado**, 476/478 | `f02-concurrency` "cancelar x cancelar (10 simultâneos)" (700 ms) e `f05-forms` "cancelamentos simultâneos pela tela" (`[303,422,422,503]`, 1124 ms) |
| 2 (11:12 a 11:15) | **reprovado**, 477/478 | `f02-concurrency` "publicar x publicar (10 simultâneos)" (815 ms) |
| 3 (11:16:09 a 11:21:47) | **aprovado**, 478/478, `CICLO DE VIDA: OK`, 337 s (teto 1500 s) | nenhuma |

Em nenhuma das três falhou teste da F03. Causa das falhas, investigada antes de repetir:
- os dois testes da F02 e o da F05 não carregam o módulo `tickets` (sobem só `events`, ou `accounts`, `events` e `manage`);
- duraram de 0,7 a 1,1 s, abaixo dos prazos de 5 e 10 s, e o 503 de `manage` só nasce de `57014` ou `55P03`;
- fora do gate, repetindo os testes de cancelamento, a falha se reproduziu (iterações 6 e 9 de 10 numa série e a iteração 6 de 10 em outra); na segunda, o `statement timeout` coincidiu em 1 ms com um salto (seção 1); nenhum `deadlock detected`.

**Leitura:** são testes antigos sem tolerância ao salto, que não alterei (fora do escopo da branch). O ADR 0013 item 7 pede relógio sem saltos para o gate completo, condição que este host não cumpre: a aprovação da execução 3 dependeu de nenhum salto atingir uma instrução em voo naqueles testes. Uma nova execução pode reprovar pelo mesmo motivo.

## 3. Concorrência no gate completo aprovado (execução 3)
```
F03-A07  30 compras em lotação 5, 20 rodadas em eventos novos: sempre 5 aceitas e 25 sold_out
F03-A01  máximo 154 ms em 30 compras
F03-A08  66 amostras em 6735 ms, máximo 5, 15 compras aceitas
F03-A15  50 rodadas {"todas aceitas":21,"todas recusadas":14,"misto":15}
F03-A14  aprovação, 50 rodadas: 200 ingressos {"refunded":120,"cancelled":80}
F03-A14  recusa, 50 rodadas: 200 ingressos {"declined":126,"cancelled":74}
F03-A25  50 rodadas {"entrada antes":36,"cancelado antes":14}
C4       50 rodadas {"edição antes":35,"compra antes":15}
F03-A09  50 rodadas {"10000":19,"15000":31}
mutação C1 (sem FOR UPDATE): 15 ocupadas em lotação 5
F03 tempo real: efeito do cancelamento em 3 ms; conferência aos 45063 ms (medição válida, desvio 785 ms)
C14      120 s, zero erro, zero deadlock, auditorias limpas a cada segundo
```
As duas ordens de cada corrida apareceram. No C14, um estouro de prazo **impossível** (antes de 80% do prazo pelo relógio monotônico) é contado como "salto de relógio"; um estouro real reprova.

Antes disso, um `57014` derrubou o F03-A14 numa rodada de caça (o teste inteiro durou 1,6 s). Foi o que motivou essa regra nos testes (`tests/support/f03-clock.ts`).

## 4. Teste do teste
Automatizadas no gate (`f03-mutation`, `f03-codes`): sem `FOR UPDATE` (rajada estoura, trava retida vende 2 em lotação 1, redução termina com 5 em 4, pendente em evento cancelado) e sem `UNIQUE (code)`.

Manuais (fonte alterado, `f03-concurrency`, `f03-domain` e `f03-privacy-static` rodados no nível rápido, fonte restaurado):
| Mutação | Falharam | Quem acusou (amostra) |
|---|---|---|
| `UPDATE` do laço sem `AND status = 'pending'` | 17 de 56 | matriz, A21, trava retida do cancelamento, A14 (aprovação e recusa), C11, verificação estática |
| Check-in sem `NOT checked_in` | 3 de 56 | A17, C6 (2 e 10 simultâneos), verificação estática |
| Check-in sem `status = 'confirmed'` | 2 de 56 | matriz do check-in, trava retida check-in x cancelamento |
| Cancelamento sem o gancho | 22 de 56 | A12, A13, A14, A15, C2, matriz |

Nas mutações do laço e do gancho há falhas em cascata: a auditoria depois de cada teste continua acusando as linhas já corrompidas.

## 5. Comandos do contrato no produto (conferência de que funcionam como escritos)
`./catraca up --test`, blocos extraídos do próprio [contrato.md](contrato.md).
- **V01 a V06:** respostas conforme o esperado. No V04, dez check-ins simultâneos: um `200` e nove `409 already_used`.
- **V07:** 20 rodadas, todas `5 202` e `25 409`, `ocupadas=5`, `codigos=5`, tempo máximo entre 0,095 e 0,373 s.
- **V08:** `amostras=80 maximo=5`; no fim `occupied:0` e 41 a 46 recusados. (A primeira redação usava `psql -c` com `\watch` e colhia zero amostras; corrigida.)
- **V09:** a primeira série teve uma rodada com `abertos=9` (o comando escondia a resposta do `cancel`). Investigado: `503` por salto, evento ainda `published`, sem `cancelled_at`. Com o comando corrigido: rodada 1 `cancel=[503] evento=published abertos=9`; rodadas 2 a 20 `cancel=[200] evento=cancelled abertos=0`, com as duas ordens de check-in (`refunded true` e `refunded false` com `409 not_confirmed`).
- **V10:** `0` no dump, `0` nos logs.
- **V11 (11:30:52):** `0001` confirmado em 2754 ms. `0002` **lido como 7024 ms**, acima do limite; `status_changed_at - due_at` = 3,19 s contra cerca de 0,2 s nas outras amostras. Para separar defeito de relógio, 31 medições do mesmo caminho com os dois relógios e monitor de saltos:
```
total=31 sem_salto=23 max_mono_sem_salto=4.25s max_mono_todas=4.25s
tkt_9mfwjk43gp declined mono=2.51s parede=5.23s saltos_na_janela=[-25.7, 28.4]
tkt_6v8yfp9gf4 declined mono=1.52s parede=2.59s saltos_na_janela=[-27.3, 28.4]
```
  Nas 31, o produto ficou em no máximo 4,25 s (faixa de 4,0 s mais 0,25 s do laço). A inflação do relógio de parede explica um valor como o de 7,0 s; **essa amostra específica não foi reproduzida nem provada** a posteriori. A repetir pelo avaliador.
- **V12:** logo após cancelar `refunded`, `cancelled`, `cancelled`, `available:0`; iguais aos 46 s; `occupied:0`.
- **V13:** aos 29 s `pending` e o `0001` `confirmed`, com `./catraca restart` aos 10 s; aos 45 s `declined`.
- **V14:** `404` no modo padrão.

## 6. Auditoria no produto
`./catraca audit` às 11:35:33, depois de todos os itens acima: código 0.
```
A1..A9: violacoes 0, situacao ok
cancelled 100 | confirmed 11 (1 com check-in) | declined 119 | refunded 20 (16 com check-in)
AUDITORIA OK
```
Uma auditoria anterior, logo após as 20 rajadas do V07, também terminou em `AUDITORIA OK`.

## 7. O que não foi verificado
- Avaliação independente: não feita (quem implementa não avalia).
- Canais reais (vitrine e API de parceiros), telas e mensagens: F06 a F10. O cancelamento pela tela de F05 não foi exercitado junto com ingressos (XC-FLX-01 é do fluxo final).
- Gate completo com relógio estável.
- F04 segue sem aprovação.
