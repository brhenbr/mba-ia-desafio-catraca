# F00: evidência do implementador

Saída de comandos rodados pelo engenheiro em 2026-11-28 (WSL Ubuntu 24.04, Docker 29.9.3, Compose v5.7.0). **Não substitui a avaliação**: quem implementa não avalia. Commit de código: `eb94831`.

## 1. reset, up, down, up, reset
```text
$ ./catraca reset
 Volume catraca_pgdata Removing 
 Volume catraca_pgdata Removed 
 Network catraca_default Removed 
Catraca derrubada e dados apagados; o próximo ./catraca up recria banco e seed.

$ ./catraca up
(código de saída: 0)
 Container catraca-db-1 Started 
 Container catraca-db-1 Healthy 
 Container catraca-app-1 Started 
 Container catraca-db-1 Healthy 
 Container catraca-app-1 Healthy 
ok   GET /healthz: 200
ok   GET /: 200
ok   GET /api/partner/events sem chave: 401
ok   GET /api/partner/events chave errada: 401
ok   GET rota desconhecida: 404
ok   GET /internal/clock (perfil padrão): 404
ok   /internal/clock tem o mesmo corpo do 404 padrão
sondagem aprovada (perfil default)
Catraca no ar (perfil default):
  WEB e API: http://localhost:18080
  Credenciais e chave de parceiro: README.md

$ curl (host)
GET / -> 200
GET /healthz -> 200
GET /api/partner/events (sem chave) -> 401
GET /api/partner/events (chave do README) -> 404  (404: rota é de F07)
GET /internal/clock (perfil padrão) -> 404
app: Up 4 seconds (healthy)
db: Up 37 seconds (healthy)

$ ./catraca down
 Container catraca-db-1 Removing 
 Container catraca-db-1 Removed 
 Network catraca_default Removing 
 Network catraca_default Removed 
Catraca derrubada; dados preservados (use ./catraca reset para apagar).
(código de saída: 0)
containers do projeto em docker ps: 0
GET / depois do down -> 000

$ ./catraca up   (de novo)
(código de saída: 0)
ok   GET rota desconhecida: 404
ok   GET /internal/clock (perfil padrão): 404
ok   /internal/clock tem o mesmo corpo do 404 padrão
sondagem aprovada (perfil default)
Catraca no ar (perfil default):
  WEB e API: http://localhost:18080
  Credenciais e chave de parceiro: README.md
fixture criada antes do down, linhas agora: 1

$ ./catraca reset; ./catraca up
(código de saída: 0)
f00_fixture existe após reset: f
```

## 2. gates e gates --full
Saída filtrada (linhas de resultado). Nesta sessão a primeira execução de `./catraca gates` terminou com código 1 no passo 1 do ciclo de vida, sem log guardado, e não reproduziu em três execuções seguintes (`gates` 2x e `gates --full` 1x, todas com código 0). Causa não identificada (suspeita de condição transitória na subida do Docker); o avaliador deve repetir. A execução de `gates` abaixo é a que falhou; o log foi sobrescrito.
```text
$ ./catraca gates 
== gates (fast): tipos, unidade e integração no container tests (banco catraca_test)
== tsc --noEmit
== vitest (nível: fast)
 Test Files  14 passed (14)
      Tests  108 passed (108)
TESTES EXECUTADOS: 108 (passaram: 108, falharam: 0, nível: fast)
GATES NO CONTAINER: OK
== gates (fast): ciclo de vida do ambiente (projeto compose isolado)
---- 0. começa limpo (reset)
---- 1. subida limpa (F00-A01, A07)
(código de saída: 1)

$ ./catraca gates --full
== gates (full): tipos, unidade e integração no container tests (banco catraca_test)
== tsc --noEmit
== vitest (nível: full)
 Test Files  14 passed (14)
      Tests  108 passed (108)
TESTES EXECUTADOS: 108 (passaram: 108, falharam: 0, nível: full)
GATES NO CONTAINER: OK
== gates (full): ciclo de vida do ambiente (projeto compose isolado)
---- 0. começa limpo (reset)
---- 1. subida limpa (F00-A01, A07)
ok   app e db saudáveis
ok   $WEB responde 200
ok   chave de parceiro da fonte única é aceita (não 401)
ok   chave errada: 401
ok   /internal/clock no perfil padrão: 404
ok   GATEWAY_DELAY_MS_0001 do host não chegou ao app no perfil padrão
---- 2. fixture e seed (F00-A05, XC-F02-F00)
ok   seed 2x em sequência e 3 simultâneas sem erro
ok   dado alheio à seed intacto
---- 3. derrubar (F00-A02)
ok   docker ps não lista container do projeto
ok   volume de dados preservado
ok   porta do produto não responde
ok   nenhum container publica a porta 18181
---- 4. subir de novo preserva dados (F00-A03, XC-F02-F00)
ok   fixture criada antes do down continua existindo
---- 5. restart mantém o ambiente
ok   dados mantidos após restart
---- 6. limpar dados (F00-A04)
ok   volume removido pelo reset
ok   dados de teste sumiram; sobe só com a seed
ok   schema_migrations recriada
---- 7. perfil de teste e atrasos (ADR 0001, 0007)
ok   --delay vira GATEWAY_DELAY_MS_0001 no app
ok   /internal sem X-Test-Token no perfil de teste: 401
ok   /internal com token: 200
ok   --delay sem --test é recusado
ok   voltar ao padrão remove o atraso
---- 8. audit (F00)
CICLO DE VIDA: OK
== gates (full) aprovados em 248s (teto: 1500s)
(código de saída: 0)

container do produto continua no ar? app:healthy db:healthy 
```
Duração: gate rápido cerca de 110 s (teto 300 s); completo 248 s (teto 1500 s).
