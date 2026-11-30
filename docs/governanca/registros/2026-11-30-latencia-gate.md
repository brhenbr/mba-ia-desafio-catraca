# Latência da compra no gate rápido (F03-A01) e documentos da F00

- **De → Para:** engenheiro → sessão principal e, depois, avaliador (instância nova)
- **O quê:** diagnóstico da falha intermitente do F03-A01, correção do pool de conexões e correção de documentos, na branch `fix/f00-gate`.
- **Por quê:** a [avaliação 10](../../testes/avaliacoes/F00/2026-11-30-avaliacao-10.md) reprovou o gate rápido (uma compra em 2035 ms) e achou duas incoerências de documentos.
- **Para quê:** nova avaliação da F00.
- **Como:** [contrato da F00](../../engenharia/features/F00-base/contrato.md). Resultado dos gates ao fim deste registro.

## 1. Causa
A resposta da última compra de uma rajada é a soma das anteriores: as compras do mesmo evento andam uma por vez na trava (ADR 0002), e cada uma só solta a trava depois que o `COMMIT` chega ao disco. Duas coisas esticam essa fila.

| # | Causa | Tipo | Certeza |
|---|---|---|---|
| A | O pool HTTP tinha 20 conexões, abertas sob demanda e fechadas após 10 s sem uso (padrão do `pg`). A rajada começava com 1 conexão e abria 19 **com a trava tomada**: 19 processos novos do Postgres, cada um carregando o catálogo na primeira consulta, em 2 núcleos físicos | defeito de produto (vale também em produção, na primeira rajada após 10 s parado) | provada por comparação controlada |
| B | A gravação em disco desta máquina oscila: de cerca de 1 ms a dezenas de ms por gravação, com picos de centenas. Com a trava mantida até o disco, 30 compras pagam 30 gravações em série | limite do desenho (gravação durável e em série) sobre o disco do host | provado que a falha de 2 s coincide com disco lento; **a origem da lentidão não foi provada** |

Não era defeito de teste. Do arranjo do gate: durante a rajada medida não havia outro teste rodando (grupo isolado) nem consulta de outro banco nas amostras do servidor.

## 2. Evidência
Instrumentação temporária, fora do repositório (`/home/bruno/avaliacao/gate-dev-tools/`, registros `diag-*.log` e `disk-ctx*.log`): tempo de cada passo de cada transação, atraso do laço de eventos, amostra de `pg_stat_activity` a cada 15 ms, `/proc/diskstats`, `/proc/pressure` e `pg_stat_wal` (`track_wal_io_timing` ligado só no projeto de diagnóstico).

**Produto sem alteração**, rajada medida (ms):

| Execução | Máximo | Posse da trava, soma | `COMMIT`, soma | Escrita / flush médios no disco do Postgres | Carga de 1 min |
|---|---|---|---|---|---|
| arquivo sozinho, logo após o build | **1141** | 1039 | 579 | 7,7 / 2,6 | 0,9 |
| suíte completa 1 | 893 | 776 | 200 | 1,4 / 1,4 | 5,1 |
| suíte completa 2 | 518 | 469 | 94 | 0,9 / 0,6 | 4,8 |
| suíte completa 3 | **2131** | 2023 | 1237 | **17,5 / 17,9** | 3,0 |
| suíte completa 4 | 517 | 448 | 88 | 0,9 / 0,9 | 4,3 |
| suíte completa 5 | 554 | 479 | 79 | 0,6 / 0,7 | 3,7 |

- **A pior falha teve a menor carga das cinco execuções com a suíte completa:** não é CPU disputada. Na execução 3, de 94 amostras do servidor, 65 pegaram o dono da trava em `IO:WalSync` no `COMMIT`; o soak, antes, viu espera de trava de 2881 ms com o dono em `WALWrite` (na avaliação 10: 1141 ms em `WalSync`).
- **Descartados:** pool esgotado como causa primária (a fila do pool é consequência da trava); nova tentativa (nenhuma transação com erro; 30 compras, 30 transações); laço de resolução (4 a 14 transações na janela, que pulam linha travada); `scrypt`, compilação e subida (a rajada começa com a aplicação no ar; CPU do processo de teste de 0,3 a 0,7 s e laço de eventos parado no máximo 59 ms).
- **A, comparação controlada** (disco normal, aplicação nova a cada rodada; medianas do máximo):

| Pool | Frio (só conexões sob demanda) | Aquecido |
|---|---|---|
| 20 | 535 (400 a 691), n = 8; outra série 553 (429 a 690), n = 12 | 182 depois de uma rajada, n = 8; 279 com conexões e catálogo preparados |
| 8 | **270** (237 a 321), n = 8 | 225 com catálogo preparado |
| 4 | 243 (199 a 367), n = 8 | 234 |

Com `synchronous_commit=off` (só diagnóstico), o pool frio de 20 continuou em 443 a 783 ms: A existe sem o disco.
- **B:** o `pg_test_fsync` com o host ocioso deu 2 ms por `fdatasync`. Durante a suíte, o disco ficou ocupado 32% e 49% do tempo (execuções 5 e 4), e na 4 houve segundos com flush médio acima de 30 ms (um de 460 ms), inclusive com poucas gravações. O volume gravado é pequeno (434 e 491 MB por execução). O disco é um SSD SATA Kingston SA400 (modelo de entrada) sob os discos virtuais do WSL2. **Hipótese, não provada:** a lentidão vem de baixo da máquina virtual (o SSD, o Windows ou o antivírus). Nada foi medido no Windows.
- Os valores anteriores que reprovaram (1267, 1080, 1072, 1014 ms) são compatíveis com A somada a disco um pouco lento, mas não têm medição de disco: é inferência.

## 3. Correção
- `src/core/db.ts` e `app.ts`: pool HTTP de **8** conexões (`HTTP_POOL_SIZE`), **sem fechamento por ociosidade**. O pool dos laços continua com 2. O número é decisão do engenheiro, que fica para revisão.
- `tests/integration/f00-pool.test.ts` (novo): teto de conexões e as mesmas conexões depois de 10,5 s ocioso.
- `f03-latency.test.ts`: o máximo passa a ser impresso **antes** das asserções, para aparecer também na reprovação. Limite, rajada, asserções, grupo isolado e ordem do gate não mudaram. Nenhuma repetição automática.
- ADR 0002 revisto (e 0012, modelo físico, contratos §0, estratégia). O ADR citava um prazo de 10 s para obter conexão que o código nunca teve; o texto passou a dizer o que o código faz.

**Descartado:** manter 20 e abrir todas na subida (mediana de 279 ms na primeira rajada, mais código no núcleo e risco de estourar as 100 conexões do Postgres com a suíte em paralelo); limite maior, percentil ou menos compras (proibido).

**Como desfazer:** reverter o commit de correção desta branch (volta a 20 conexões com fechamento em 10 s; remover `f00-pool.test.ts`).

## 4. O que fica: disco lento ainda pode reprovar
A correção tira a parte de produto (cerca de metade do tempo com disco normal). Não elimina B: com gravações de 20 a 40 ms, 30 gravações em série passam de 1 s com qualquer pool. Nada disto foi aplicado:

| Opção | A favor | Contra |
|---|---|---|
| 1. Aceitar o limite e documentar (estado atual: manual e este registro) | não muda produto nem verificação | o gate pode voltar a reprovar em disco lento; avaliar com o disco quieto não é garantia |
| 2. Agrupar no app as compras do mesmo evento numa só transação (uma gravação por lote) | ataca a causa B sem perder durabilidade | redesenho da compra (F03, ADR 0002 e 0013), com nova avaliação da F03; erro de uma compra afeta o lote |
| 3. `synchronous_commit=off` na transação da compra | mudança pequena; o `COMMIT` deixa de esperar o disco | uma queda do banco pode perder compras já respondidas (ingresso e código entregues somem): enfraquece o produto |
| 4. Banco dos testes em memória ou com `fsync=off` | gate estável e mais rápido | o F03-A01 passaria a medir um cenário mais fácil que o do produto: enfraquece a verificação |
| 5. Rodar a avaliação em máquina com disco melhor | nada muda no repositório | depende de outra máquina; o limite continua sensível em discos como este |

**Sugestão:** 1 agora; 2 se o requisito tiver de valer em disco lento. 3 e 4 não são recomendadas.

## 5. Documentos corrigidos
| # | Documento | Correção |
|---|---|---|
| 1 (I1) | contratos §12 | o repasse de `lockEvent` e `cancellationHandlers` deixou de ser descrito como "a implementar na F03" e "ignorados"; descreve o código; a exceção ao c4-codigo (citada pela spec da F03) segue declarada |
| 2 (achado) | contratos §12 | as provas de mutação estão em `f03-mutation.test.ts` e rodam nos dois níveis, não só no completo |
| 3 (achado) | contratos §0 | `parseReais` ignora espaços nas pontas e tem teto de R$ 1.000.000,00; assinaturas de `core/time` |
| 4 (I2) | spec da F00 §2 | remissão corrigida para a §4, itens 3 e 4 |
| 5 (achado) | spec da F00 §3.1 | `down` e `reset` usam `--profile tests` e o `-p` do projeto |
| 6 (achado) | spec da F00 §3.2 | quem lê `CATRACA_GATE_LEVEL` fora do `config` (wrapper, scripts e código de teste); a 404 igual vale para o que passa pela checagem de Origin |
| 7 | plano da F00 | "quatro subidas" virou "várias subidas"; o trecho é marcado como estimativa da entrega original |
| 8 | evidência do implementador | aviso de que é um retrato datado |
| 9 | registro `2026-11-28-f00-implementacao.md` | nota de que "V01 a V24", a seção de dependências e as pendências não descrevem o contrato atual; rodadas de seed concorrente: 3 (rápido) e 20 (completo), com 3 e 8 subidas simultâneas em cada uma |
| 10 | registro `2026-11-30-correcao-uat.md` | "só mudam este registro" datado (depois veio `4096932`); pendência do acordo marcada como feita depois |
| 11 | contrato da F00, seção 4 | inclui este registro |
| 12 | contrato dos guardas, T2 | o máximo é impresso também na reprovação; aponta o ADR 0002 e `f00-pool.test.ts` |
| 13 | manual, limites conhecidos | o F03-A01 também reprovou com a máquina livre; dependência do disco |
| 14 | ADR 0002, ADR 0012, modelo físico, estratégia, contratos §0, `types.ts` | pool de 8; no ADR 0002, retirado o prazo de aquisição inexistente; no ADR 0012, retirado "serializam em ms" |

**Conferido sem erro:** links relativos, âncoras e caminhos citados nos documentos da seção 4, no `contratos.md`, no `AGENTS.md`, no README e no acordo (script, 0 problemas); os commits citados nos três contratos e nos registros existem e são ancestrais do `HEAD`; os diffs de `da6082e bd514ad` (cinco arquivos em `src`; em `catraca`, só a conferência do daemon) e de `8cf61fa 4413319` (arquivos de `src`, testes antigos alterados e uma linha do roteiro) batem com G7, D2, V8, V11 e V12; `estado.json` aponta o relatório 10, que avaliou `13c1f81`. Não reexecutei os comandos de comportamento dos contratos: isso é do avaliador.

## 6. Gates
Todas as execuções oficiais desta correção, seguidas, sobre o commit `7cc2949` com a árvore limpa, sob `flock /tmp/catraca-gates.lock`, projeto `catraca-f00-gate` (porta 18110), sem outra carga minha. Nenhuma falhou nem foi repetida. Saídas: `/home/bruno/avaliacao/gate-dev-tools/gate-<execução>.log`.

| Execução | Testes | Duração e teto | Carga de 1 min, início e fim | Maior compra (F03-A01) | C14, maior espera por trava |
|---|---|---|---|---|---|
| rápido 1 | 807: 801 passaram, 6 pulados | 250 s de 300 s | 1,43 e 5,87 | 371 ms | 186 ms |
| rápido 2 | idem | 231 s de 300 s | 5,87 e 7,54 | 291 ms | 101 ms |
| rápido 3 | idem | 244 s de 300 s | 7,54 e 5,70 | 323 ms | 94 ms |
| rápido 4 | idem | 236 s de 300 s | 5,70 e 5,51 | 396 ms | 93 ms |
| rápido 5 | idem | 233 s de 300 s | 5,51 e 6,04 | 392 ms | 56 ms |
| completo | 807 de 807 | 461 s de 1500 s | 6,04 e 6,34 | 402 ms | 195 ms |

**Limite desta comprovação:** o C14 mostra esperas de 56 a 195 ms, contra 111 a 2881 ms vistas antes: o disco esteve bem nas seis execuções. Elas mostram a folga com disco normal (máximo de 291 a 402 ms; antes, quando passava, cerca de 450 a 900 ms) e **não** mostram o comportamento com disco lento (seção 4).

**Outras execuções, de diagnóstico** (não são o gate): as da seção 2; mais uma suíte parcial com a correção (`tsc`, `f00-pool`, `f03-latency`, `f03-concurrency`, `f03-mutation` e `f03-timing`: aprovada, F03-A01 em 390 ms). Na suíte completa de diagnóstico 3, com o produto sem alteração e o disco lento, além do F03-A01 reprovou um caso de `f06-realtime` (recusado em até 5 s: ainda "pendente"). Não o investiguei; está nas pendências.

## Pendências
- Avaliação independente da F00 por instância nova.
- Decidir a seção 4.
- `f06-realtime`: uma reprovação no diagnóstico com disco lento (seção 6), sem causa investigada.
- Acordo ("Estado atual") e `estado.json`: não alterados.
- Comentários de código desatualizados, apontados pela avaliação 10 e não alterados: passo 8 de `scripts/gates-lifecycle.sh` (auditoria "pendente até F03") e `src/modules/partner/routes.ts` ("o guarda do núcleo olha a URL crua").

## Definition of Done
- [x] Gates aprovados (seção 6), com a ressalva do limite da comprovação
- [x] Artefatos no lugar certo; documentação e testes atualizados
- [ ] Estado atual do acordo: não alterado (Governança)

## Decisão da sessão principal
Opção 1 (aceitar e documentar o limite com disco lento). As opções 3 e 4 trocam durabilidade ou verificação por tempo; a 2 exige redesenhar a F03 e reavaliá-la. Para mudar: abrir a opção 2 como nova correção. A branch passa por avaliação da F00 por instância nova antes do merge.

Nota (2026-11-30): depois da entrega do engenheiro, a sessão principal alterou a seção "Estado atual" do acordo; as frases deste registro sobre o acordo e o `estado.json` (inclusive a de que ele aponta o relatório 10 e a caixa da Definition of Done sobre o "Estado atual") descrevem o momento da entrega do engenheiro. O estado vigente está no `estado.json` e no acordo. A avaliação 11 apontou o erro das rodadas de seed neste registro e no de 28/11, corrigido em seguida.

## Avaliação 12 e autorização (2026-11-30)
A avaliação 12 não executou UAT-V1 a V3: o classificador negou ("Destructive or Unwanted Actions") a criação do script que os continha, com trava de tabela, encerramento da sessão que travou, renomeação de tabela e `rm -rf` de arquivos de teste; a mensagem não diz qual trecho motivou. A pessoa responsável escolheu a opção A: avaliador novo, autorizado a executá-los como o contrato descreve, só no ambiente descartável dele, em uma única tentativa. Havendo nova negativa, ele para e relata. Nenhuma permissão da ferramenta foi alterada.
