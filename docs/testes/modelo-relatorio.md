# Modelo de relatório de avaliação

Dono: testador. O avaliador copia este modelo para `docs/testes/avaliacoes/AAAA-MM-DD-<escopo>-<commit7>.md` (`<escopo>` é `f03`, `wave-2` ou `fluxo-final`), preenche e comita **uma vez**.

## Regras
- **Imutável.** Depois do commit, o arquivo não é editado, renomeado, reescrito (amend, rebase) nem apagado. Erro ou nova rodada: novo arquivo, que cita o anterior. Prova: `git log --format="%h %ad" --date=iso -- <caminho>` mostra um único commit.
- **Instância nova.** O avaliador não é quem implementou, não retoma conversa e recebe só contrato, commit e ambiente.
- **Evidência é texto** literal e datada ([estratégia](estrategia.md), seção 11). Sem screenshot.
- **Veredito por item**, nunca global sem itens. Item sem evidência é "não executado", não "aprovado".
- O relatório mais recente da feature precisa aprovar todos os itens do contrato para a feature ser dada como concluída; o arquivo de estado aponta para ele.

## Modelo (copiar a partir daqui)

```markdown
# Relatório de avaliação: <feature ou escopo>

- **Data (UTC):** AAAA-MM-DDThh:mm:ssZ
- **Commit avaliado:** <hash completo> (branch: <nome>; `git rev-parse HEAD` abaixo)
- **Ferramenta:** <ex.: Claude Code, versão>
- **Modelo:** <identificador exato do modelo>
- **Avaliador:** instância nova, sem memória; entradas recebidas: <caminhos do contrato, commit, instruções de ambiente>
- **Contrato avaliado:** <caminho do contrato> (<hash do arquivo ou commit>)
- **Relatório anterior da mesma feature:** <caminho ou "nenhum">
- **Ambiente:** <SO, Docker, Node; `./catraca up` ou `up --test`; perfil; clone limpo? sim/não>

## Veredito
**APROVADO | REPROVADO** (aprovado só se todos os itens abaixo estão aprovados)
Resumo: <até 3 linhas: itens aprovados/reprovados/não executados>

## Preparação
```
$ git rev-parse HEAD
<saída>
$ ./catraca up
<saída, código de saída>
```

## Itens do contrato
Um bloco por item, na ordem do contrato.

### <ID do item> — critério(s) do PRD: <Fxx-Axx, XC-...>
- **O que foi exercido:** <uma linha>
- **Comando(s):**
```
<comando exato>
```
- **Saída / resposta (literal):**
```
<saída, status HTTP, corpo ou texto extraído da página>
```
- **Instantes (UTC):** <início, fim; prazos medidos com um relógio>
- **Esperado:** <o que o contrato diz>
- **Veredito:** APROVADO | REPROVADO | NÃO EXECUTADO | BLOQUEADO
- **Observação:** <opcional; se reprovado, o desvio objetivo, sem proposta de código>

## Mapeamento critério -> item
| Critério do PRD | Item | Veredito |
|---|---|---|
| F03-A01 | I-03 | APROVADO |

(Todo critério da feature e todo XC em que ela participa precisa aparecer; critério sem item é falha do contrato e entra em "Problemas".)

## Rajadas e invariantes (quando o escopo incluir R07 ou R11)
| Cenário | Rodadas | Resultado por rodada | Maior ocupação amostrada | Amostras | Auditorias A1..A6 |
|---|---|---|---|---|---|

## Problemas encontrados
| # | Item | Descrição objetiva (esperado x obtido) | Severidade |
|---|---|---|---|

## Não executado ou bloqueado
<itens, motivo e o que seria necessário>

## Declaração
Avaliei o commit acima contra o contrato indicado. Não alterei código, contrato nem relatório anterior. Este arquivo é imutável após o commit.
```
