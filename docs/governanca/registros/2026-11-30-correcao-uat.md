# Correções do UAT: UAT-02, UAT-03 e UAT-04

- **De → Para:** engenheiro → avaliador (instância nova) e sessão principal
- **O quê:** correção dos três defeitos do [relatório de UAT](../../testes/uat/relatorio-uat.md), branch `fix/uat`, sobre `8cf61fa`.
- **Por quê:** o relatório recomenda corrigir antes da entrega.
- **Para quê:** avaliar pelo [contrato](../../engenharia/features/F00-base/contrato-correcao-uat.md) antes do merge.
- **Como:** `src/core/errors.ts`, `src/core/logger.ts`, `src/core/app.ts`, `src/modules/manage/index.ts`, `docs/testes/fluxo-avaliador.md`, contratos §5, §11.1 e §14.

## Decisões
A pessoa responsável está ausente. D4 é da sessão principal; as demais, do engenheiro. Todas ficam para a revisão dela.

| # | Decisão e motivo | Alternativas descartadas | Como desfazer |
|---|---|---|---|
| D1 | Tratador único no núcleo: 503 para `57014` e `55P03`, 500 genérico no resto. Os tratadores de F07 e do `/internal` de F02 e F03 e os 503 próprios das telas seguem valendo antes dele; 4xx volta ao tratador padrão do framework | `try` em cada tela (foi o que deixou a lacuna); trocar os tratadores dos módulos pelo central (mexe em feature avaliada sem corrigir nada) | remover `setErrorHandler` de `app.ts` e `errors.ts` |
| D2 | JSON em `/api` e, no perfil de teste, em `/internal`; página no resto. No padrão `/internal` não existe e segue como caminho desconhecido (contratos §12) | decidir pelo cabeçalho `Accept` (curl manda `*/*`) | ajustar `wantsJson` |
| D3 | Texto do 503 central neutro ("confira o estado atual"): ele também pega falha **depois** de uma gravação (releitura do check-in e da edição), em que dizer "nada foi salvo" seria falso (F08 B7, F10 B8) | reusar as páginas "ocupado" das features | trocar o texto em `errors.ts` |
| D4 | "Seção de exemplo" só no perfil de teste; no padrão, sem seção e sem rota. Decisão da sessão principal | manter e explicar no README; ocultar a seção mas manter a rota | tirar o `if` em `manage/index.ts` e voltar o caso de `f05-sections` e os contratos §5 e §14 |
| D5 | Log por lista do que entra, no serializador de `err` do logger; vale para o tratador, os avisos das features e o laço de fundo, sem alterar módulo | redigir `err.detail` por caminho (lista de exclusão, deixa passar campo novo) | remover `serializers` em `logger.ts` |
| D6 | Byte nulo em `/internal` fica 500 genérico: o vazamento acabou, a rota só existe no teste e a entrada é inválida de propósito | mapear `22021` para 422; validar em cada rota (altera módulos) | acrescentar o caso em `errors.ts` |
| D7 | Nos testes, o erro do banco vem de uma visão no lugar de `tickets` que levanta o SQLSTATE: erro real nas telas reais, sem esperar os 5 s da trava. A trava real fica no contrato (V1) | `LOCK TABLE` no gate (mais 5 s por rodada, com o teto de 300 s apertado) | trocar a montagem em `f00-errors.test.ts` |

### UAT-04: o que exigia a seção no perfil padrão
Só um caso de teste (`f05-sections`, "um buildApp sem o módulo novo..."), que a usava para mostrar que as aplicações não compartilham seções; foi reescrito. Os contratos de F05 (V09 e V10) e de F08 que citam a seção rodam em `./catraca up --test`; o passo em modo padrão do F08 (V09) não olha seções. O PRD F05-A08 pede que uma seção nova entre sem alterar arquivo existente, o que vale nos dois perfis; `example-section.ts` continua no módulo como modelo. Efeito colateral: no padrão o id `example` fica livre, e um módulo que o usasse só falharia na subida do perfil de teste.

## Limites que ficam
- Os `req.log.error({ reason: err.message })` de F07 e do `/internal/tickets` não passam pelo serializador. São anteriores, gravam só código e mensagem, e o cartão não chega ao banco.
- 4xx do framework nas telas continua em JSON (UAT-08 a UAT-10).
- O erro que derruba a subida do processo é impresso pelo Node, fora do logger; não é resposta HTTP.

## Pendências
- Avaliação independente pelo contrato; depois, refazer o passo 18 e o fluxo.
- README (UAT-01): fase 6.

## Definition of Done
- [x] Testes novos falham em `8cf61fa` (4 casos) e passam com a correção
- [x] Gates rápido e completo aprovados (resultado abaixo)
- [x] Contratos atualizados no mesmo ramo
- [ ] Estado atual do acordo: a atualizar na integração (feito depois: ver o [registro da integração](2026-11-30-uat-correcoes-integradas.md) e o acordo)

## Gates
Todas as execuções desta correção, com `flock`, no projeto `catraca-f00-gate` (porta 18110); nenhuma falhou nem foi repetida.

| Execução | Sobre | Testes | Duração e teto | Carga de 1 min, antes e depois |
|---|---|---|---|---|
| rápido | código de `e92bc60`, com `contratos.md` ainda sem commit | 806 executados, 800 passaram, 0 falhas (6 pulados) | 226 s de 300 s | 2,7 e 6,6 |
| completo | `08504a9` | 806 de 806 | 430 s de 1500 s | 3,5 e 6,7 |

Os 7 testes a mais que os 799 do UAT são os novos; o caso real no processo (o mais caro) leva cerca de 6 s, em paralelo com os outros arquivos. Quando esta tabela foi escrita, os commits posteriores a `08504a9` só mudavam este registro; depois veio `4096932` (nota ao fim).

Também rodei, no modo padrão e no de teste, os blocos V1 a V8 do contrato como escritos (V1 com a trava real). A primeira passada acusou `vaza=1` em duas páginas por um filtro do próprio contrato, que casava com o link `/my-tickets`; corrigido o filtro, a segunda passada deu o esperado. Isso não substitui a avaliação.

## Nota: reprovação do V9 na avaliação 6
A [avaliação 6](../../testes/avaliacoes/F00/2026-11-30-avaliacao-6.md) reprovou o V9: `src/core/errors.test.ts` era intermitente (4 de 30), porque `400000000000` casava com os decimais de `responseTime`. Defeito do teste, não do produto; a frase "nenhuma falhou" da seção Gates valia só para as minhas duas execuções.

- **Correção (`4096932`):** as buscas no log passam por `withoutTimings` (`tests/support/log-timings.ts`, sem mudança), que zera só o número de `responseTime`. Mesmo padrão corrigido em `f00-errors.test.ts` (cartão inteiro) e `f04-network-privacy.test.ts` (prefixo); `f03-privacy-static` e `f07-privacy` já usavam; `logger.test.ts` não tem esse campo. Contrato: só o V12 mudou, porque agora um segundo teste antigo difere de `8cf61fa`.
- **Quebra temporária** (cópias descartáveis, `errors.test.ts`): sem a máscara de dígitos, os 2 casos de 5xx reprovam acusando `4000000000000001`; sem a de e-mail, reprovam acusando `segredo@example.com`.
- **Repetições:** 100 execuções isoladas (um processo `vitest` cada), 0 falhas; `tsc` com código 0.

| Execução sobre `4096932` | Testes | Duração e teto | Carga de 1 min, antes e depois |
|---|---|---|---|
| rápido 1 | 806 executados, 800 passaram, 0 falhas (6 pulados) | 228 s de 300 s | 1,7 e 5,4 |
| rápido 2 | idem | 218 s de 300 s | 4,6 e 6,4 |
| completo | 806 de 806 | 448 s de 1500 s | 5,5 e 7,3 |

**Para quê:** nova avaliação, por instância nova, pelo mesmo contrato. As observações O1 a O3 da avaliação 6 não reprovam e não foram tratadas.
