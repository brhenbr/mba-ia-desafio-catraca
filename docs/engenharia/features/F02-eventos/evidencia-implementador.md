# F02: evidência do implementador

Saída de comandos rodados pelo engenheiro em 2026-11-28 (WSL Ubuntu 24.04, Docker, Compose), no ambiente isolado `CATRACA_PROJECT=catraca-f02 CATRACA_PORT=18102` e gates em `CATRACA_GATE_PROJECT=catraca-f02-gate CATRACA_GATE_PORT=18112`. **Não substitui a avaliação**: quem implementa não avalia. Commit de código: `9a9d684`. Trechos filtrados das saídas completas (ruído do Docker omitido).

## 1. Blocos `sh` do contrato executados verbatim (V01 a V12)
Saída da execução contínua dos blocos de [contrato.md](contrato.md) contra `./catraca up --test`. As linhas de Docker de V11 e V12 foram silenciadas no contrato depois desta execução; o resultado (`PERSISTIU`, `404`, `MESMO CORPO`, `401`) é o mesmo.
```text
--- V01 criar: 201, state draft, priceCents 10000, startsAt com -03:00
{"id":"evt_3hkpqny824","ownerId":"org_dono_a","name":"Show","venue":"Bar","startsAt":"2030-06-01T20:00:00-03:00","capacity":5,"priceCents":10000,"state":"draft"} [201]
--- V02 rejeições (cada linha: código esperado entre colchetes na saída)
{"error":"invalid_capacity"} [422]
{"error":"invalid_capacity"} [422]
{"error":"invalid_price"} [422]
{"error":"invalid_price"} [422]
{"error":"invalid_price"} [422]
{"error":"invalid_name"} [422]
{"error":"invalid_venue"} [422]
--- V03 data: ontem, instante atual, e a data do resultado final da edição
{"error":"invalid_start"} [422]
{"error":"invalid_start"} [422]
{"id":"evt_3hkpqny824","ownerId":"org_dono_a","name":"Show","venue":"Bar","startsAt":"2030-06-01T20:00:00-03:00","capacity":5,"priceCents":10000,"state":"published"} [200]
{"offsetMs":157680000000,"now":"2031-11-28T02:19:11.830Z"} [200]
{"error":"invalid_start"} [422]
{"id":"evt_3hkpqny824","ownerId":"org_dono_a","name":"Novo nome","venue":"Bar","startsAt":"2035-06-01T20:00:00-03:00","capacity":5,"priceCents":10000,"state":"published"} [200]
{"offsetMs":0,"now":"2026-11-29T02:19:11.893Z"} [200]
--- V04 rascunho fora de à venda; depois de publicar, aparece
0
{"id":"evt_7y1kkhotmj","ownerId":"org_dono_a","name":"Show","venue":"Bar","startsAt":"2030-06-02T20:00:00-03:00","capacity":3,"priceCents":10000,"state":"published"} [200]
1
--- V05 cancelar publicado: sai de à venda; editar, publicar e cancelar de novo são rejeitados sem efeito
{"id":"evt_7y1kkhotmj","ownerId":"org_dono_a","name":"Show","venue":"Bar","startsAt":"2030-06-02T20:00:00-03:00","capacity":3,"priceCents":10000,"state":"cancelled"} [200]
0
{"error":"event_cancelled"} [409]
{"error":"invalid_state"} [409]
{"error":"invalid_state"} [409]
SEM EFEITO
--- V06 rascunho não cancela
{"error":"invalid_state"} [409]
{"id":"evt_krdyc6lv9j","ownerId":"org_dono_a","name":"Show","venue":"Bar","startsAt":"2030-06-03T20:00:00-03:00","capacity":5,"priceCents":10000,"state":"draft"} [200]
--- V07 preço R$ 100,00 para R$ 150,00: 15000 centavos, lotação mantida
{"id":"evt_q99u7zngav","ownerId":"org_dono_a","name":"Show","venue":"Bar","startsAt":"2030-06-04T20:00:00-03:00","capacity":8,"priceCents":15000,"state":"published"} [200]
"id":"evt_q99u7zngav","ownerId":"org_dono_a","name":"Show","venue":"Bar","startsAt":"2030-06-04T20:00:00-03:00","capacity":8,"priceCents":15000,"state":"published"
--- V09 rascunho com data vencida não publica
{"offsetMs":157680000000,"now":"2031-11-28T02:19:12.411Z"} [200]
{"error":"invalid_start"} [422]
{"offsetMs":0,"now":"2026-11-29T02:19:12.437Z"} [200]
{"id":"evt_r3c2kya2ig","ownerId":"org_dono_a","name":"Show","venue":"Bar","startsAt":"2030-06-05T20:00:00-03:00","capacity":5,"priceCents":10000,"state":"draft"} [200]
--- V08 outro dono, ator vazio ou ausente: mesma resposta de evento inexistente, nada muda
{"error":"not_found"} [404]
{"error":"not_found"} [404]
{"error":"not_found"} [404]
{"error":"not_found"} [404]
{"error":"not_found"} [404]
{"error":"not_found"} [404]
{"error":"not_found"} [404]
{"error":"not_found"} [404]
{"error":"not_found"} [404]
{"error":"not_found"} [404]
{"error":"not_found"} [404]
{"error":"not_found"} [404]
SEM EFEITO
--- V10 identificador: string evt_ + 10 caracteres, não inteiro sequencial
3
--- V11 o evento persiste a derrubar e subir
Catraca derrubada; dados preservados (use ./catraca reset para apagar).
PERSISTIU
--- V12 modo padrão: /internal/events não existe (404 igual a qualquer rota desconhecida)
404
MESMO CORPO
--- sem token no perfil de teste
401
```

## 2. Gate rápido, 3 execuções seguidas (`./catraca gates`)

### Execução 1
```text
testes de F02 aprovados: 82   reprovados: 0
 Test Files  22 passed (22)
      Tests  200 passed (200)
TESTES EXECUTADOS: 200 (passaram: 200, falharam: 0, nível: fast)
GATES NO CONTAINER: OK
CICLO DE VIDA: OK
== gates (fast) aprovados em 178s (teto: 300s)
exit=0 tempo=182s
```

### Execução 2
```text
testes de F02 aprovados: 82   reprovados: 0
 Test Files  22 passed (22)
      Tests  200 passed (200)
TESTES EXECUTADOS: 200 (passaram: 200, falharam: 0, nível: fast)
GATES NO CONTAINER: OK
CICLO DE VIDA: OK
== gates (fast) aprovados em 184s (teto: 300s)
exit=0 tempo=186s
```

### Execução 3
```text
testes de F02 aprovados: 82   reprovados: 0
 Test Files  22 passed (22)
      Tests  200 passed (200)
TESTES EXECUTADOS: 200 (passaram: 200, falharam: 0, nível: fast)
GATES NO CONTAINER: OK
CICLO DE VIDA: OK
== gates (fast) aprovados em 185s (teto: 300s)
exit=0 tempo=188s
```

## 3. Gate completo (`./catraca gates --full`)
Duas execuções. A **primeira reprovou** por um teste de F00 que não é de F02 (`f00-migrate-seed.test.ts`, "várias subidas ao mesmo tempo", rodada 11 de 20: `57014 canceling statement due to statement timeout` em uma das 8 subidas simultâneas, com o host carregado por três engenheiros em paralelo); os testes de F02 passaram nela. A **segunda aprovou**, sem mudança de código. Não investiguei o teste de F00 (o núcleo é de outro dono); fica como pendência de estabilidade sob carga (o registro de F00 já cita uma falha intermitente semelhante).

### Execução 1 (reprovada por F00)
```text
testes de F02 aprovados: 82   reprovados: 0
 × tests/integration/f00-migrate-seed.test.ts > F00-A05: migrações e seed idempotentes e seguras sob concorrência > várias subidas ao mesmo tempo (buildApp completo) convergem para o mesmo estado
   → rodada 11: expected [ …(1) ] to deeply equal []
 ✓ tests/integration/f00-credentials-script.test.ts > F00-A09 / V23: render-credentials roda sem dependências e o ramo negativo falha > ramo negativo: alterar o JSON sem regenerar o README reprova (--check sai com 1 e diz FALHA
 FAIL  tests/integration/f00-migrate-seed.test.ts > F00-A05: migrações e seed idempotentes e seguras sob concorrência > várias subidas ao mesmo tempo (buildApp completo) convergem para o mesmo estado
AssertionError: rodada 11: expected [ …(1) ] to deeply equal []
+     "message": "canceling statement due to statement timeout",
TESTES EXECUTADOS: 200 (passaram: 199, falharam: 1, nível: full)
FALHA: vitest terminou com código 1
catraca: FALHA: gates reprovados na suíte do container (código 1)
exit=1 tempo=53s
```

### Execução 2 (aprovada)
```text
== vitest (nível: full)
 Test Files  22 passed (22)
      Tests  200 passed (200)
TESTES EXECUTADOS: 200 (passaram: 200, falharam: 0, nível: full)
GATES NO CONTAINER: OK
nível: full (seeds simultâneas: 8; ciclos extras de down/up: 3)
CICLO DE VIDA: OK
== gates (full) aprovados em 261s (teto: 1500s)
real	4m23.336s

testes de F02 (vitest verbose):
```
