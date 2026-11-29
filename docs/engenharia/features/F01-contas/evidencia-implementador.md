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

## 4. Limites
- A checagem de Origin só é exercida no gate (módulo de sonda), pois F01 não tem rota pública que mude estado.
- Nenhuma mutação de F01 foi aplicada (a estratégia de mutações do banco não cobre contas além de `ALTER TABLE users DROP CONSTRAINT users_email_normalized_key` / C8, a rodar no gate completo de F03).
- Ambiente derrubado ao final (`./catraca reset` dos dois projetos isolados).
