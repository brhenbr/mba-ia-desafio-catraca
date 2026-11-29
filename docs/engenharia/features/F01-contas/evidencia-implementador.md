# F01: evidência do implementador

Saída de comandos rodados pelo engenheiro em 2026-11-28 (WSL Ubuntu 24.04, Docker Compose), com projeto e portas isolados (`catraca-f01` na 18101; gates em `catraca-f01-gate` na 18111). **Não substitui a avaliação**: quem implementa não avalia. Commit de código: `e6dcc7f`.

## 1. Subida isolada e itens do contrato (V01 a V11)
`CATRACA_PROJECT=catraca-f01 CATRACA_PORT=18101 ./catraca up --test` terminou com `sondagem aprovada (perfil test)`. Trechos da execução dos comandos do contrato:
```text
V01  {"userId":"usr_wfpjk9of08","role":"participant"} -> 201 ; sessão {"role":"participant","id":"usr_wfpjk9of08"}
V02  ANA@Example.com / ' ana@example.com' / 'ana@example.com  ' -> {"error":"email_taken"} 409 (x3)
     nome vazio -> invalid_name 422; e-mail vazio -> invalid_email 422; 'sem-arroba' -> invalid_email 422; senha vazia -> invalid_password 422
     contagem de contas ana/b: 1
V03  (20 simultâneos, 4 variações)   1 201   19 409   ; contagem de c8@example.com: 1
V04  scrypt$|f   (prefixo do algoritmo; senha em texto puro: f)
V06  {"error":"invalid_credentials"} -> 401 (senha errada) ; idêntico para e-mail desconhecido
V07  cadastro com "role":"organizer" -> role participant ; organizer|2
V09  32|7 days   ; clock +604800000 -> sessão {"role":"visitor"} ; relógio reiniciado
V11  md5 das contas da seed antes e depois de 3 seeds simultâneas: 5a6c9e9ffc2b40f1fe195fa795f1a23a (igual)
     3x "seed ok: 0 migrações aplicadas, 1 já existentes, 1 seeds executadas" ; organizer|2 participant|1
Login do organizador A (README): {"userId":"usr_84n3fubgbc","role":"organizer"} ; sessão {"role":"organizer","id":"usr_84n3fubgbc"}
```

## 2. Gate rápido, 3 execuções (`./catraca gates`)
```text
execução 1: TESTES EXECUTADOS: 156 (passaram: 156, falharam: 0, nível: fast) | CICLO DE VIDA: OK | tempo: 193.02s | exit: 0
execução 2: TESTES EXECUTADOS: 156 (passaram: 156, falharam: 0, nível: fast) | CICLO DE VIDA: OK | tempo: 190.47s | exit: 0
execução 3: TESTES EXECUTADOS: 156 (passaram: 156, falharam: 0, nível: fast) | CICLO DE VIDA: OK | tempo: 189.77s | exit: 0
```
Teto de 5 min (300 s) respeitado.

## 3. Gate completo (`./catraca gates --full`)
```text
 Test Files  19 passed (19)
      Tests  156 passed (156)
TESTES EXECUTADOS: 156 (passaram: 156, falharam: 0, nível: full)
nível: full (seeds simultâneas: 8; ciclos extras de down/up: 3)
CICLO DE VIDA: OK | tempo: 281.46s | exit: 0
```
Teto de 25 min respeitado. Dos 156 testes, 38 são de F01 (unidade em `src/modules/accounts/accounts.test.ts`, integração em `tests/integration/f01-accounts.test.ts` e `f01-seed.test.ts`); os demais são de F00, que seguem aprovados com o módulo real presente.

## 4. Correções da avaliação 1 (commit de código `55be663`, com merge da `main`)
As seções 1 a 3 são do commit antigo `e6dcc7f`. O código atual é o de `55be663` (os commits seguintes só mudam documentação). Uma primeira tentativa dos gates finais foi interrompida pelo Claude Code por falta de memória no host (suítes simultâneas), sem resultado; os resultados da seção 4.4 são da repetição, autorizada, com a trava única do host (`flock /tmp/catraca-gates.lock`).

### 4.1 V05 (logout)
Com o `internal.ts` anterior o teste novo falha; com a correção passa:
```text
anterior: × logout encerra a sessão com ou sem content-type, com corpo vazio ou não (V05)
          AssertionError: application/json sem corpo: expected 400 to be 204
corrigido (suíte inteira, nível rápido, tsc): Test Files 26 passed (26) | Tests 240 passed (240)
```

### 4.2 V16 (57014): causa raiz
Reproduzido na suíte em nível completo, com `log_lock_waits` e `log_min_duration_statement` no Postgres e um monitor que compara `time.time()` com `time.monotonic()`.
```text
instrução cancelada (todas as vezes): SELECT pg_advisory_xact_lock(hashtext($1))
  03:27:36.195 [1006] e 03:27:36.197 [1007]  canceling statement due to statement timeout  (sem o aviso "still waiting" de 1 s)
  03:31:44.995 [2219]                          canceling statement due to statement timeout
monitor do relógio de parede (a cada ~30 s):
  t+ 36.5s salto -27.048s (03:31:16Z)
  t+ 36.7s salto +28.187s (03:31:45Z)   <- instante do cancelamento 03:31:44.995
efeito no banco: "duration: 28199.742 ms  statement: COMMIT" (mesmo tamanho do salto)
dmesg: "systemd-journald: Time jumped backwards, rotating." a cada ~31 s
timedatectl: systemd-timesyncd ativo, poll de 32 s
```
- **Observado:** o relógio de parede deste WSL2 recua cerca de 27 s e avança cerca de 28 s uns 0,2 s depois, a cada ~30 s. Os cancelamentos coincidem com o avanço.
- **Inferência:** o PostgreSQL vence prazos pela hora de parede; uma espera iniciada na janela recuada é dada como estourada no primeiro alarme após o avanço (o de `deadlock_timeout`, 1 s). Isso explica a falta do aviso "still waiting". Só esperas de cerca de 1 s ou mais ficam expostas, e as filas na trava das seeds chegavam a 3 s. A origem dos saltos (provável disputa entre `systemd-timesyncd` e a sincronização do Hyper-V) **não foi verificada**.
- **Defeito do código, independente do relógio:** `runSeeds` pedia espera de até 60 s (`lock_timeout`), mas o `statement_timeout` de 10 s da sessão também conta a espera e cortava a fila antes.
- **Correção:** em `src/core/seed.ts`, `statement_timeout = 0` só durante a espera da trava (limitada por `lock_timeout = 60s`, maior que o salto), e `TO DEFAULT` em seguida. Na seed de contas, o `scrypt` passou a rodar em paralelo, para segurar menos a trava.
- **Teste determinístico** (`f01-seed-lock.test.ts`; trava retida por 3 vezes o limite de instrução): sem a correção, `× ... canceling statement due to statement timeout`; com ela passa e confirma que a seed volta a rodar com `10s`.
- **Sob os saltos:** os 5 gates da seção 4.4 passaram sem nenhum 57014, com 3 a 7 saltos para a frente durante cada um.

### 4.3 V15 (teto do gate rápido)
Medição com carimbo monotônico por linha, após V05 e V16 e **antes** da otimização (outro projeto rodando; carga 7,4 no início): exit 0, `aprovados em 204s` (201 s monotônicos no total).
```text
suíte (build, tsc, vitest 240 testes)   ~53 s
ciclo de vida                           ~142 s
  passo 2: 5 x "compose run" da seed    ~24 s  (cada run cria um contêiner, ~7 s)
  5 subidas e 1 restart                  9 a 19 s cada (build em cache ~4 s + espera de healthcheck)
```
Mudanças: as seeds do ciclo de vida usam `compose exec` (processos e conexões próprios, mesmas 3 ou 8 simultâneas) e o healthcheck ganhou `start_interval: 500ms` (db com `pg_isready -h 127.0.0.1`, para o servidor temporário do `initdb` não contar como pronto). O ganho está na seção 4.4. O relógio com saltos também pode distorcer em ~28 s a duração que o wrapper mede com `date +%s`, se uma das duas leituras cair na janela de 0,2 s; o wrapper não foi alterado.

### 4.4 Gates finais (código de `55be663`, HEAD `a60413f`), um por vez sob a trava do host
```text
CATRACA_PROJECT=catraca-f01 CATRACA_PORT=18101 CATRACA_GATE_PROJECT=catraca-f01-gate CATRACA_GATE_PORT=18111
flock /tmp/catraca-gates.lock ./catraca gates [--full]

execução    exit  testes   ciclo de vida  duração do wrapper  teto    saltos do relógio
rápido 1    0     240/240  OK             112 s               300 s   3
rápido 2    0     240/240  OK             114 s               300 s   3
rápido 3    0     240/240  OK             105 s               300 s   3
completo 1  0     240/240  OK             164 s               1500 s  5
completo 2  0     240/240  OK             218 s               1500 s  7
```
- **V15 com as otimizações:** gate rápido de 105 a 114 s (folga de 186 s ou mais), contra 204 s antes delas na seção 4.3. No rápido 1 o ciclo de vida levou cerca de 72 s (antes, 142 s), e o passo da seed 4,5 s (antes, cerca de 24 s). O ciclo de vida passou nas 5 execuções com as mudanças.
- **Ressalva da comparação:** a medição de 204 s teve outro projeto rodando (carga 7,4 no início); as finais rodaram sem outro gate ao mesmo tempo, por causa da trava (carga de 3,0 a 5,9 no início). Parte do ganho pode vir disso. A duração não inclui a espera na fila da trava.

### 4.5 V05 no produto, com o comando literal do contrato (`content-type` JSON, sem corpo), sob a trava
```text
HTTP/1.1 204 No Content
set-cookie: sid=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax
sessão depois: {"role":"visitor"} -> 200
cookie antigo: {"role":"visitor"}
```
Ambiente `catraca-f01` e `catraca-f01-gate` derrubados ao final.

## 5. Limites (os três primeiros são das seções 1 a 3)
- A checagem de Origin só é exercida no gate (módulo de sonda), pois F01 não tem rota pública que mude estado.
- Nenhuma mutação de F01 foi aplicada (a estratégia de mutações do banco não cobre contas além de `ALTER TABLE users DROP CONSTRAINT users_email_normalized_key` / C8, a rodar no gate completo de F03).
- Ambiente derrubado ao final (`./catraca reset` dos dois projetos isolados).
- A origem dos saltos do relógio não foi verificada; o host continua com eles (seção 4.2).
