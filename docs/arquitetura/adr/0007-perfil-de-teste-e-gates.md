# ADR 0007: Perfil de teste, níveis de gate e fonte de credenciais

- **Status:** aceito (2026-11-28). Dono: arquiteto-solucao.

## Contexto
Cartões lentos levam 32 a 38 s; critérios exigem 20 a 50 rodadas. Tudo em tempo real inviabiliza o gate a cada feature, e tudo reduzido não prova os 45 s. O modo padrão não pode ser afetado por variáveis de teste.

## Decisão
- **Perfil:** `CATRACA_PROFILE` = `default` (padrão) ou `test`. Só no `test` valem: variáveis `GATEWAY_DELAY_MS_<final>`, rotas `/internal` (ADR 0005) e o `X-Test-Token`. O código lê essas variáveis por uma única função (`config`) que as ignora fora do perfil de teste (F00-A07, F04-A06), com teste que prova.
- **Gates em dois níveis**, em `./catraca gates [--full]`, ambos dentro do container `tests` (banco `catraca_test`, recriado a cada execução):
  - **Rápido (padrão):** `tsc --noEmit`, unidade e integração com atrasos fixados em 100 a 300 ms e rodadas reduzidas (3 em vez de 20; 10 em vez de 50). Teto: **5 min**.
  - **Completo (`--full`):** mesmos testes com atrasos reais e rodadas cheias, incluindo as medições de 30, 32 a 38 e 45 s. Teto: **25 min**. Roda na main e no fluxo final.
  - A saída imprime o total de testes executados; código de saída 0 só se todos passarem e o total for maior que zero.
- **Faixas do gateway no gate rápido:** o rápido não espera 2,0 a 4,0 s nem 32 a 38 s, mas inclui um teste de unidade do sorteador de atrasos (função pura, 1000 sorteios por cartão dentro de cada faixa), barato e suficiente para pegar regressão de faixa. A medição em tempo real continua no completo e no fluxo final.
- O papel do banco no compose tem `CREATEDB` para o `gates` recriar `catraca_test` (detalhe em `dados/modelo-fisico.md`).
- **Rodadas e atrasos** vêm de `CATRACA_GATE_LEVEL` (`fast` ou `full`), lido só pelo código de teste.
- **Fonte única de credenciais:** `config/demo-credentials.json` (2 organizadores, 1 participante, chave de parceiro, valores de demonstração sem segredo). A seed de F01 e a de F00 leem esse arquivo; o README o cita e um teste do gate falha se o README não contiver os mesmos valores.
- **Executor de seed:** descobre `src/modules/*/seed.ts` e roda sob `pg_advisory_lock`, com `INSERT ... ON CONFLICT DO NOTHING`; nunca apaga nem sobrescreve linha que não seja da seed.

## Consequências
- O avaliador usa `./catraca up` (modo padrão) com tempos reais; testes rápidos usam `up --test`.
- O gate rápido não prova os 45 s; o completo prova. O PRD já aceita essa divisão (F00-A06).
- Credenciais de demonstração ficam no repositório por exigência do brief (README); aceitável por serem fictícias.
