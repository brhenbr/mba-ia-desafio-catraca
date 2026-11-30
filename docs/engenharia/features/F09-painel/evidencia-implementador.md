# F09: evidência do implementador

Não substitui a avaliação. Horários em UTC de 2026-11-29. Commit exercitado: `a9ae9c2` (código, testes, spec, plano e contrato). Depois dele só entraram esta evidência e o registro.

Ambiente: WSL2 (Ubuntu 24.04), 4 CPUs, `CATRACA_PROJECT=catraca-f09`, porta 18109, gates em `catraca-f09-gate`/18119, sob `flock /tmp/catraca-gates.lock`. Máquina dividida com outros agentes.

## 1. Comandos do contrato no produto
Os blocos `sh` das seções 2 e 3 foram extraídos do próprio [contrato.md](contrato.md) e executados em uma sessão, de 21:35:19 a 21:36:44, a partir de `reset`, com o texto final do contrato. A checagem de relógio da seção 1 não foi rodada à parte (os gates abaixo tiveram monitor de saltos).

Uma execução anterior parou na preparação por erro do roteiro (`--delay 0003=900000`; o produto aceita até 60000). O contrato passou a usar 60000 e a prender os pendentes com `due_at='infinity'`.

| Item | Resultado (c/p/ci/v/receita/e) |
|---|---|
| V01 | `0/0/0/3/R$ 0,00/0`; passo 9 `3/0/0/0/R$ 350,00/0`; seções `dashboard checkin example`; um de cada marcador; nenhum formulário |
| V02 | `3/0/1/0/R$ 350,00/0` na página e em `/dashboard`; POST `404` |
| V03 | `2/1/1/3/R$ 250,00/0`; ingresso a ingresso, SQL, auditoria do núcleo e `summary` concordam |
| V04 | `2/2/1/2/R$ 250,00/0` antes e depois do recusado; com lotação 10, `2/2/1/6/R$ 250,00/0` |
| V05 | `0/0/0/0/R$ 0,00/1` nos dois eventos (um com check-in, `refunded\|t`); E2 `0/0/0/0/R$ 0,00/2` |
| V06 | `0/0/0/7/R$ 0,00/0` e, editado, `0/0/0/9/R$ 0,00/0` |
| V07 | oito `404-IGUAL`, nada do evento na resposta, visitante `303` ao login nos dois endereços |
| V08 | `PAINEL-PARADO`; durante a corrida `1/1/0/3/R$ 100,00/0`; depois `0/0/0/0/R$ 0,00/1` |
| V09 | modo padrão: `0/1/0/3/R$ 0,00/0`, depois `1/0/0/3/R$ 100,00/0`; `/internal` 404 |
| V10 | `AUDITORIA OK`, código 0 |

## 2. Gates
Cada execução com monitor de saltos (relógio de parede x monotônico, limiar de 0,5 s). Nenhum salto.

"Com ajuste" é o mesmo commit com uma linha de `tests/integration/f08-checkin.test.ts` trocada **só na worktree, sem commit** (e desfeita ao fim de cada execução). A asserção da linha 192 fixa a lista de seções da aplicação inteira em `['checkin','example']`; com o painel ela é `['dashboard','checkin','example']`. É teste de outra feature, por isso não foi alterado nesta branch. Troca usada:
```ts
expect(sectionIds(res.payload).filter((id) => id === 'checkin' || id === 'example')).toEqual(['checkin', 'example']);
```

| Execução | Início | Carga (1 min) | Testes (passaram, falharam, pulados) | Resultado |
|---|---|---|---|---|
| rápido, commit puro | 21:38:19 | 10,3 | 579 (572, 1, 6) | **reprovado**: só a asserção da F08; o ciclo de vida não roda |
| rápido, com ajuste | 21:40:55 | 4,9 | 579 (573, 0, 6) | aprovado, 206 s (teto 300) |
| completo 1, com ajuste | 21:50:34 | 9,6 | 579 (578, 1, 0) | **reprovado**: `f03-domain`, "erro em um lote não impede os lotes seguintes" |
| completo 2, com ajuste | 21:58:43 | 10,1 | 579 (578, 1, 0) | **reprovado**: a mesma, única falha |

- O completo foi repetido para ver se a falha se repetia; repetiu. Em nenhum dos dois o ciclo de vida do nível completo chegou a rodar, e não há duração total do completo.
- O teste que falhou é antigo, da F03: dá 5 s para `resolvePending` com lote 2 resolver os ingressos enquanto o laço de fundo disputa as mesmas linhas com `SKIP LOCKED` (`lotes seguintes não resolvidos: confirmed,confirmed,confirmed,pending`). Passou no rápido. A F09 não grava nem registra laço de fundo. Não foi alterado.
- O arquivo `f03-domain.test.ts` isolado, no nível completo, passou 19 de 19 três vezes: com o módulo `dashboard`, sem ele (removido numa cópia dentro do container) e de novo com ele. A suíte completa inteira sem a F09 não foi rodada, então não está provado que a carga acrescentada pela F09 não pesa nessa falha.
- Os 12 testes da F09 passaram em todas as execuções. O arquivo de integração soma cerca de 2,5 s de execução, em paralelo com os demais, mais a criação do banco próprio. A F09 não varia entre os níveis.

Antes dos gates, os testes da F09 e da F08 rodaram sozinhos no container: 22 de 23, com a mesma asserção da F08 como única falha.

## 3. Teste do teste
Fonte alterado só na cópia dentro do container `tests`; a worktree continuou limpa. Só os dois arquivos da F09 rodaram (12 testes).

| Mutação | Resultado |
|---|---|
| Sem o `REPEATABLE READ` (duas leituras soltas) | 1 falha: a corrida do instantâneo |
| Receita pelo preço vigente | 3 falhas: mapeamento, passo 9, todos os status |
| `checkedInConfirmed` de F03 contando qualquer status | 1 falha: todos os status (estornado com check-in) |
| Vagas sem `seatsOf` (lotação menos ocupadas) | 3 falhas: unidade, evento cancelado, corrida |

## 4. O que não foi verificado
- Avaliação independente (quem implementa não avalia).
- Gates aprovados no commit puro: dependem do ajuste da asserção da F08.
- Gate completo inteiro aprovado.
- Telas de login e vitrine (F06): a sessão veio de `/internal/accounts/login` e a compra da vitrine de `/internal/tickets/purchase`.
- Convivência com a seção da F10 e o fluxo completo na main.
