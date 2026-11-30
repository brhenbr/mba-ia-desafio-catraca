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
Ver a seção abaixo. **Não é avaliação.**

## Definition of Done
- [x] Contrato completo, com mapeamento de F00-A01 a A10 e dos quatro XC
- [ ] Avaliação final por instância nova
- [ ] Estado atual do acordo e `estado.json`: não alterados (Governança)
