# Estabilização dos testes sensíveis à carga (e bloqueio da branch com a F07)
- **De → Para:** engenheiro → sessão principal (decide) e, depois, avaliador (instância nova)
- **O quê:** testes estabilizados na `fix/core-guards` (commit `3885310`). **A branch não pode ser integrada:** com a `main` (F07) junto, o produto não sobe.
- **Por quê:** o gate rápido vinha reprovando nesta máquina (4 CPUs), segundo os registros da [F07](2026-11-29-f07-implementacao.md) e dos [guardas](2026-11-29-correcao-guardas.md).
- **Para quê:** uma só avaliação cobrir a branch, depois de resolvido o bloqueio.
- **Como:** só mudaram testes, `tests/support/`, `vitest.config.ts` e uma linha do contrato da F03 (o F03-A01 mudou de arquivo). Merge da `origin/main` em `ffa849c` (base `926d3f1`; o que entrou na `main` depois são só documentos e não foi integrado). A correção dos guardas não foi alterada.

## 1. Bloqueio: defeito de produto na união F07 + correção dos guardas
**Causa.** `src/modules/partner/routes.ts` (F07) importa `isPartnerPath` de `src/core/guards.ts`. A correção dos guardas removeu essa função (quem decide agora é `core/request-scope.ts`). O Git não acusa conflito.

**Efeito.** Processo real: `SyntaxError: The requested module '../../core/guards.ts' does not provide an export named 'isPartnerPath'`, **o app não sobe**. No vitest em processo, o app sobe e as chamadas a `/api/partner` respondem 500.

**Gate na branch** (`3885310`, 20:52 UTC, carga 0,9 a 2,0): reprovado em 15 s no `tsc` (`routes.ts(6,10): error TS2305 ... no exported member 'isPartnerPath'`).

**Vitest direto na branch**, só para listar o que falha: 21 falhas, 583 passaram, 6 pulados (610).
| Arquivo | Falhas | Sintoma |
|---|---|---|
| `f07-contract` | 12 | 500 no lugar de 200, 202, 401, 404, 409, 422 |
| `f07-xc` | 5 | 500 / `internal_error` |
| `f07-burst` | 1 | rajada sem os 202 e 409 esperados |
| `f04-network-privacy` (processo real) | 1 | "o app não subiu", com o `SyntaxError` |
| `f03-privacy-static` e `f07-privacy` (processo real) | 1 e 1 | estouro de 60 s esperando o processo. A mensagem não aparece nesses dois; a mesma causa é **inferência** (também sobem `main.ts` com todos os módulos) |

Nenhum teste estabilizado nem os de `f00-guards-bypass` falhou. **Nenhum teste foi ajustado para esconder a falha.**

**Negativa do classificador.** Comando negado (composto): (a) um `python3` no worktree que editava `src/modules/partner/routes.ts`, trocando o import de `isPartnerPath` por uma função local com a mesma comparação da URL crua, usada só para recusar; seguido de (b) `timeout 580 python3 .catraca/gate.py base2` (o gate rápido). Mensagem: `Permission for this action was denied by the Claude Code auto mode classifier. Reason: [Destructive or Unwanted Actions].` A mensagem não diz qual parte motivou. Nada foi executado. Não refiz a edição por outro caminho.

**Para decidir** (nada disto foi aplicado):
| Opção | A favor | Contra |
|---|---|---|
| A. A edição negada, na `partner` | mantém o comportamento aprovado da F07 (forma não canônica dá 401 mesmo com a chave) e não toca os guardas | precisa de autorização; a `partner` volta a olhar a URL crua, só para recusar |
| B. Retirar o hook da `partner` (previsto no registro da F07) | menos código; um só guarda | caminho codificado com a chave certa passa a responder 200: muda o contrato V02 e um teste da F07 |
| C. Voltar a exportar `isPartnerPath` no núcleo | nada muda na F07 | altera a correção de segurança |

> **Bloqueio resolvido (2026-11-29, engenheiro dos guardas):** adotada a opção C, por [decisão da sessão principal](2026-11-29-bloqueio-guardas-f07.md). O export `isPartnerPath` voltou no núcleo, só para recusa; `src/modules/partner/` não foi alterado. Detalhes, limites e os gates **na branch** no [registro da correção dos guardas](2026-11-29-correcao-guardas.md): no rápido, 2 de 3 aprovados; no completo, 1 execução reprovada; as duas reprovações foram o F03-A01 (1072 e 1014 ms) com o host disputado. O texto acima descreve o estado anterior.

## 2. Como os testes foram verificados apesar do bloqueio
Como a branch não compila, exercitei os testes sobre uma **exportação da `origin/main` sem alteração de código** (`git archive`, em `.catraca/scratch`, ignorado pelo Git), com só os arquivos de teste desta tarefa por cima. Antes da mudança, testes, `vitest.config.ts` e scripts eram iguais nas duas árvores, salvo `f00-guards-bypass`. **Isso comprova os testes, não a branch.** O gate precisa ser repetido na branch depois da decisão.

Para reproduzir as falhas: `npx vitest run --maxWorkers=6` ou `7` no container (o padrão aqui é 3), sob a trava. O host não foi alterado.

## 3. Por teste: causa, mudança e por que a verificação continua igual
| Teste | Causa | Mudança | O que se verifica |
|---|---|---|---|
| `f03-mutation` C4 e C2 (C2 achado agora; reproduzido 1 vez) | `sleep(80)` e atraso de 300 ms: sob carga a edição ou o cancelamento não cabia na janela | barreira: a leitura mutante avisa que leu e só segue quando o teste libera | as mesmas asserções (5 ocupadas em lotação 4; pendente em evento cancelado; A1, A2), agora com a ordem garantida |
| F03-A08 e C12 | a 1ª rajada de 50 tinha de terminar em 600 ms, antes de a primeira recusa liberar vaga (prova abaixo) | fase 1: rajada sem recusa possível (60 s), exatamente 5 e 45 `sold_out`; fase 2: as 5 passam a vencer em 600 ms e as compras seguem **até** passar 3 vezes o atraso e haver revenda; leitor do amostrador com conexão própria | tudo o que havia (5 na rajada, amostras <= 5 e densidade mínima, revenda, contagem final) **mais** o razão por gatilho (`tests/support/f03-ledger.ts`): em toda inserção ocupadas <= 5, nenhuma vaga reaberta antes do `due_at`, cada venda além da 5ª precedida de recusas. Folgas que mudaram, ambas fora de critério do PRD: espera pelo `declined` final de 5,6 s para 30 s e teto do caso em 90 s. A sobreposição compra x recusa agora acontece só na fase 2 |
| F03-A01 | 30 compras disputando 4 CPUs com os outros arquivos: 1004, 1035 e 1053 ms (relatado: 1267) | novo `f03-latency.test.ts` no grupo **isolado** | **limite de 1000 ms do PRD inalterado**, mesma rajada; ganhou contagem direta e auditoria. Muda só o que roda ao mesmo tempo |
| `f03-domain` "erro em um lote" | o laço de fundo (lote de 200, com cerca de 230 pendentes no arquivo) travava as linhas e a passada de lote 2 as pulava (`SKIP LOCKED`); terminava em `confirmed,pending,pending,pending` após 5 s | uma única passada com o app desligado; depois religa e exige mais 2 falhas do lote envenenado (contadas em sequência, que o rollback não desfaz) antes de remover o gatilho | mais forte: uma só passada resolve os lotes seguintes e relança; o laço de fundo sobrevive ao erro e volta a tentar; recupera depois (espera de 3 s para 30 s, fora de critério do PRD) |
| F04-A06 (final 0002) | **não reproduzido.** Por construção: o atraso gravado (>= 2 s) já tinha passado na asserção, então `resultsFor` só podia entregar se 2 s ou mais tivessem passado até a consulta (parada da máquina) ou o relógio saltado | a consulta antecipada vem primeiro e só é conclusiva se, depois dela, o relógio do banco ainda estiver antes do `due_at`; inconclusiva repete (`tests/support/f04-due.ts`) | o mesmo número de rodadas **conclusivas** por final (5 rápido, 20 completo), cada uma exigindo resultado vazio; faixas inalteradas |
| F04 "ADR 0004: ... clock_timestamp" (achado agora; reproduzido 2 vezes) | exigia consultar em menos de 100 ms após autorizar | mesmo critério acima; atraso de 300 ms (final 0003) | `due_at - now() >= 600 + atraso - 10`, vazio antes do prazo e `approved` depois, na mesma transação |
| C14 (soak, dois `55P03`) | **não reproduzido; causa não provada.** Com a suíte em paralelo, a pior espera vista foi 1,4 s, com o dono da trava no commit em disco (`WALWrite`). Na execução relatada, o F04-A06 também falhou, o que pede 2 s ou mais entre duas consultas: indício de parada geral da máquina (**inferência**) | grupo **isolado**; passa a imprimir o erro (código e duração) e a maior espera por trava com quem a segurava | asserções inalteradas: zero erro (inclusive `55P03` real), zero deadlock, auditorias a cada segundo, mesma duração |

**Grupo isolado:** `vitest.config.ts` roda `f03-latency` e `f03-soak` um por vez, depois dos demais. Vale no rápido e no completo.

### F03-A08: por que "10 aceitas, esperava 5" não é defeito de produto
Diagnóstico temporário (fora do repositório) com o formato **antigo** (vencimento durante a rajada), prazo forçado de 20 a 150 ms, razão por gatilho, 40 rodadas:
```
aceitas na primeira rajada -> rodadas: {"5":12,"6":1,"7":2,"8":1,"9":2,"10":11,"11":1,"13":1,"15":6,"16":1,"17":1,"18":1}
381 vendas; maior ocupacao em uma insercao: 5; menor (mudanca - due_at): 2.8 ms; nenhum problema no razao
```
Uma rodada com 10 aceitas: 5 inserções (ocupadas 1 a 5), depois 5 `declined` (91 a 116 ms **depois** do `due_at`), depois mais 5 inserções (ocupadas 1 a 5). Não houve venda acima da lotação nem vaga reaberta antes do prazo; foram duas levas legítimas de vagas.

## 4. Execuções (todas)
Carga = média de 1 minuto do host.

### Gate rápido oficial (`./catraca gates`, sob a trava)
| Execução | Árvore | Resultado | Duração (teto 300 s) | Carga inicial / média / máxima |
|---|---|---|---|---|
| base1 | branch, `ffa849c` | **reprovado** no `tsc` (bloqueio) | 14 s | 0,7 / 0,9 / 0,9 |
| main-base | exportação, testes antigos | 527 + 6 pulados, aprovado | 195 s | 0,6 / 5,0 / 7,3 |
| seq1 | exportação, testes novos | 527 + 6, aprovado | 193 s | 4,6 / 4,8 / 6,0 |
| seq2 | idem | 527 + 6, aprovado | 190 s | 5,7 / 5,8 / 7,0 |
| seq3 | idem | 527 + 6, aprovado | 187 s | 6,4 / 4,9 / 6,6 |
| seq4 | idem | 527 + 6, aprovado | 193 s | 4,8 / 5,1 / 6,3 |
| seq5 | idem | 527 + 6, aprovado | 195 s | 6,0 / 5,3 / 7,4 |
| branch | branch, `3885310` | **reprovado** no `tsc` (bloqueio) | 15 s | 0,9 / 1,3 / 1,3 |

Nas seq1 a seq5: F03-A01 máximo de 417 a 841 ms; C14 maior espera por trava de 111 a 479 ms. O comando negado (`base2`) não rodou.

### Vitest sob contenção (exportação; não é o gate)
| Série | Testes | Rodadas e resultado | Carga |
|---|---|---|---|
| 1ª tentativa, 6 workers | antigos | 1 verde; a 2ª foi interrompida pelo meu `timeout`, sem resultado | 4 a 9 |
| `orig`, 6 workers | antigos | verde; **3 falhas** (lote, A01, A08); **1** (A08) | 10 a 14 |
| `soakdiag`, 7 workers; o soak não rodou (erro de sintaxe no meu diagnóstico) | antigos | **3** (C2, A01, A08); nenhum caso além do arquivo do soak; **4** (lote, ADR 0004, A01, A08); **2** (ADR 0004, A08) | 7 a 12 |
| `soakdiag2`, 7 workers | antigos | **3** (lote, A01, A08); **2**; **2**; **2** (lote e A08) | 7 a 13 |
| `novos`, 7 workers | novos | 4 de 4 verdes (527 + 6) | 5 a 12 |
| `proof`, 1 arquivo | diagnóstico do A08 | passou | não medida |
| `branch-vitest`, 3 workers | novos, **na branch** | 21 falhas, só do bloqueio (seção 1) | não medida |

## 5. Teto de 300 s: não resolvido
- Sozinho, o gate já leva a carga a cerca de 5 a 7: cerca de 100 s de vitest e 85 a 90 s de ciclo de vida, que é sobretudo espera de subida de contêiner. Não achei desperdício que desse para cortar sem tirar verificação.
- O grupo isolado não alongou o gate (187 a 195 s contra 195 s na base).
- Os estouros relatados (313 e 328 s) ocorreram com carga externa de até 11. **Não os reproduzi** no gate oficial e nada aqui garante folga nessa condição. Rodar gates avaliativos com a máquina livre.

## Pendências
- **Sessão principal:** decidir a seção 1. Depois, rodar o gate rápido várias vezes **na branch** (com `f00-guards-bypass` junto) e o completo.
- `./catraca gates --full` **não foi executado** nesta tarefa (o soak isolado alonga o completo em até cerca de 2 min, com teto de 25 min).
- C14 `55P03` e F04-A06: não reproduzidos; se voltarem, o soak agora imprime a ação, a duração e quem segurava a trava.
- Testador: a estratégia ainda não menciona o grupo isolado.
- Não vistos falhar e não alterados, mas com limite de tempo apertado: F04-A07 (30 autorizações em menos de 3 s).

## Definition of Ready (quem recebe confere)
- [x] Objetivo e critérios claros
- [x] Entradas por caminho de arquivo
- [ ] Dependências resolvidas: **bloqueada** pela seção 1

## Definition of Done (quem entrega confere)
- [x] Causa por teste, com o que foi e o que não foi provado
- [x] Artefato no lugar certo; testes atualizados
- [ ] Gate rápido aprovado **na branch**: não atendido (bloqueio)
- [ ] Estado atual do acordo e `estado.json`: não alterados (Governança)
