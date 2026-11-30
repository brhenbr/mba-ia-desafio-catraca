# Contrato da F00 atualizado para a avaliação final
- **De → Para:** engenheiro → avaliador (instância nova), via sessão principal
- **O quê:** [contrato da F00](../../engenharia/features/F00-base/contrato.md) passa a ser o contrato completo e atual da F00, composto também pelos contratos das duas correções.
- **Por quê:** o texto era o da entrega da base (aplicação vazia) e os relatórios mais recentes avaliaram só as correções.
- **Para quê:** uma avaliação final que aprove todos os itens da F00 na `main`.
- **Como:** cada item foi confrontado com o código de `0c47c6f`. Nenhum produto, teste ou script mudou. As causas das mudanças são entregas já avaliadas e aprovadas (F01 a F10, PR #11 e PR #13).

## Mudanças no contrato base e motivo
| Item | Antes | Agora | Causa |
|---|---|---|---|
| Geral | um documento; portas e projeto fixos | seção 0 (três documentos, execução na `main`); funções com `CATRACA_PROJECT` e `CATRACA_PORT` | correções com contrato próprio; avaliações em paralelo |
| V03 | com a chave, qualquer coisa menos 401 (era 404) | `200` com lista | F07 integrada |
| V05, V07 | comando por extenso | mesmo efeito, com a função `sql` | redação |
| V09 | `audit` falhava por falta de tabelas | código 0 e `AUDITORIA OK`, com dados | F02 e F03 integradas |
| V12 | variáveis com o valor 100 | o mesmo, sem fixar o valor (o teste usa outro) e apontando o arquivo | redação |
| V16 | nome abreviado de um caso | nomes como estão no teste (a exigência de citar o arquivo não mudou) | redação |
| V17 | tabela sem linhas | uma linha por migração | features com migração |
| V18 | `src/modules` só com `.gitkeep` | uma pasta por módulo; `core` sem importar módulo | features integradas |
| V20 | tempo real e mutações "ainda não diferem" | diferença atual; as mutações rodam nos dois níveis, como no código | F03 e F04 integradas |
| V21 | no clone avaliado | em clone descartável | não sujar o clone avaliado |
| V25, V26, V28 (novos) | partes "verificadas no contrato de outra feature" e fora do veredito | login das 3 contas e contagem; evento que persiste; compra real no padrão e com atraso fixado | as dependências existem; sem isso F00-A07 e os XC de F00 não fechariam no contrato da F00 |
| Seções 3 a 5 | tabelas de pendências | mapeamento critério para item; passo 18 com os três contratos; novo "fora do contrato" | idem |

Nenhum item ficou mais fraco: os três novos acrescentam exigência.

## Contratos das correções
Só redação, sem mudar o que se verifica: os `git diff` contra `da6082e` e `8cf61fa` comparavam com `HEAD`, que na `main` inclui entregas posteriores. Passam a usar `da6082e bd514ad` (PR #11) e `8cf61fa 4413319` (PR #13). Em D2, os tetos são lidos no commit avaliado. Saiu de "Fora deste contrato" a menção a features "ainda não integradas". Os `git checkout` de arquivos antigos nas provas por quebra (G6, UAT-V10) continuam como estavam.

Na spec da F00, a frase sobre a diferença entre os gates passou a apontar para o V20.

## Divergência conhecida
`docs/testes/estrategia.md` diz que as mutações ficam fora do gate rápido; no código, `f03-mutation` roda nos dois níveis. O contrato descreve o código.

## Conferência do engenheiro
**Não é avaliação** e não vale como veredito. Feita em clone limpo da branch (`dfaacad`, código igual ao de `0c47c6f`), projeto `catraca-docs`, porta 18400, em 2026-11-30.

| Conferido | Resultado |
|---|---|
| V01 a V11, V14, V17, V18, V23 (Node 24.22.3), V25, V26, V28 | como o contrato descreve. V28: padrão, atraso gravado 3,455 s e aplicação 0,123 s depois; teste, 8,000 s e 0,245 s |
| G1 a G4, G6, G6a, G7, D1, D2, T4a | como descrito (G6: 47 casos reprovam; G6a: 8; T4a: "pending" após 30000 ms) |
| UAT-V1 a UAT-V8 e UAT-V10 | como descrito (V10: 4 casos reprovam) |
| Intervalos fixos de G7, D2, UAT-V8, V11 e V12 | listam o que os contratos dizem |
| V12, V13, V15, V16 e G5 (casos no log) | casos citados aprovados no único gate rápido |
| V19, G8 e UAT-V9 (rápido) | **não aprovados nesta conferência**: ver abaixo |
| V20, G9, UAT-V9 (completo) e V21 | **não executados** (esta tarefa permitia só um gate rápido); V20 e V21 conferidos por leitura de `catraca`, dos testes e dos scripts |
| V22, V24, passo 18 e leitura de testes (G5, V15, T1 a T7, C1, C2, UAT-V11 e V12) | cobertos só em parte (caminhos, `CLAUDE.md`, contagens e diffs); a leitura é do avaliador |

Nos itens executados, fora o gate, o produto se comportou como o contrato descreve.

**Gate rápido (uma execução, sobre `efeccd2`, com `flock`, 08:38:39Z a 08:41:04Z, carga de 1 min 3,6 antes e 5,3 depois): REPROVADO.** 806 testes: 799 passaram, 1 falhou, 6 pulados; 68 arquivos de teste, igual a `git ls-files`. A falha foi `f00-docs` (F00-A09), causada por esta branch: o README repetia a chave de parceiro no exemplo de `curl`, fora do bloco gerado. Corrigido o README (o teste não mudou). O ciclo de vida não chegou a rodar. A tarefa permitia um gate, então **ele não foi repetido**; depois da correção rodei só `f00-docs` e `f00-credentials-script`, no contêiner de testes. **Pendência:** gate rápido completo, com o ciclo de vida, antes do merge.

## Definition of Done
- [x] Contrato completo, com mapeamento de F00-A01 a A10 e dos quatro XC
- [ ] Avaliação final por instância nova
- [ ] Estado atual do acordo e `estado.json`: não alterados (Governança)

## Nova avaliação final autorizada
A avaliação 8 reprovou por um item não verificado: o classificador negou ao avaliador a leitura de `spec.md` e `plano.md` da F00, exigida pela seção 4 do contrato. Causa provável (inferência): o texto de passagem excluía spec e plano sem deixar clara a exceção. Em 2026-11-30 a pessoa responsável escolheu a opção A: avaliador novo, com a leitura desses arquivos expressamente autorizada. Se houver nova negativa, ele para e relata.

A avaliação 9 leu os arquivos autorizados, sem negativa, e reprovou só na seção 4: o contrato dos guardas atribuía ao intervalo uma mudança que já estava na base (08d2c55); o "Estado atual" não citava o registro de entrega da F00; e ainda dizia que a decisão estava pendente. Corrigidos os três documentos e uma linha em branco na tabela do plano. Nenhum item de produto mudou. Segue nova avaliação.
