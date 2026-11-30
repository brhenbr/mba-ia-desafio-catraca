# Cobertura das partes bloqueadas por dependência

Dono: testador. Os relatórios mais recentes de F01 a F05 e de F07 deixaram partes de critérios "bloqueadas por dependência": a feature consumidora ainda não existia no commit avaliado, e essas partes ficaram fora do veredito. Aqui se aponta onde cada uma foi verificada depois. Este documento **não é uma avaliação** e não altera veredito: só cita evidência existente.

**Como ler:** `F06:929` é a linha 929 do relatório abreviado abaixo (geralmente a tabela "Mapeamento critério -> item", que remete aos itens com a saída literal). `UAT p05-08:36` é a linha 36 de uma evidência do UAT (commit `343f346`). Cada linha vale no commit avaliado pelo documento citado.

| Sigla | Arquivo |
|---|---|
| F01 | [avaliacoes/F01/2026-11-29-avaliacao-2.md](avaliacoes/F01/2026-11-29-avaliacao-2.md) |
| F02 | [avaliacoes/F02/2026-11-28-avaliacao-1.md](avaliacoes/F02/2026-11-28-avaliacao-1.md) |
| F03 | [avaliacoes/F03/2026-11-29-avaliacao-1.md](avaliacoes/F03/2026-11-29-avaliacao-1.md) |
| F04 | [avaliacoes/F04/2026-11-29-avaliacao-2.md](avaliacoes/F04/2026-11-29-avaliacao-2.md) |
| F05 | [avaliacoes/F05/2026-11-29-avaliacao-1.md](avaliacoes/F05/2026-11-29-avaliacao-1.md) |
| F06 | [avaliacoes/F06/2026-11-29-avaliacao-1.md](avaliacoes/F06/2026-11-29-avaliacao-1.md) |
| F07 | [avaliacoes/F07/2026-11-29-avaliacao-1.md](avaliacoes/F07/2026-11-29-avaliacao-1.md) |
| F08 | [avaliacoes/F08/2026-11-29-avaliacao-1.md](avaliacoes/F08/2026-11-29-avaliacao-1.md) |
| F09 | [avaliacoes/F09/2026-11-30-avaliacao-1.md](avaliacoes/F09/2026-11-30-avaliacao-1.md) |
| F10 | [avaliacoes/F10/2026-11-29-avaliacao-1.md](avaliacoes/F10/2026-11-29-avaliacao-1.md) |
| UAT p05-08, p09-11, p12-14 | [passo-05-08](uat/evidencias/passo-05-08.txt), [passo-09-11](uat/evidencias/passo-09-11.txt), [passo-12-14](uat/evidencias/passo-12-14.txt) |

## Resultado
Quase tudo foi verificado depois. **Duas partes têm verificação incompleta** (marcadas com **parcial**): a rejeição de cadastro repetido pela tela (F01-A02) e a tela do F07-A10 com uma compra feita pela rota pública. **Atualização:** as duas foram verificadas depois, sem falha, no [teste final](uat/resultado-final.md); as marcas **parcial** abaixo descrevem a situação dos relatórios de avaliação.

## F01 (linhas 306 a 310 e 325 a 327 do relatório)
| Parte bloqueada | Onde foi verificada |
|---|---|
| XC-F03-F01: ingresso vinculado à conta | F03:783 `XC-F03-F01 \| V06, V20 \| APROVADO` |
| XC-F05-F01: área do organizador por papel | F05:687 aprovado na parte de F05; o login com volta pelo `next` está na seção F05 abaixo |
| XC-F06-F01: cadastro pela tela, compra e "Meus ingressos" | F06:929 `XC-F06-F01 \| V04, V07, V17 \| APROVADO` |
| F01-A01 pela tela | F06:202 (V04, conta nova pela tela; em seguida usa a sessão para comprar e abrir "Meus ingressos") e F06:692 (papel `participant`) |
| F01-A02 pela tela | **Parcial.** F06:466 `HTTP 422 E-mail já cadastrado` e F06:463 a 465 (V11, nome, e-mail e senha). Pela tela, os relatórios não mostram a contagem de contas depois da recusa nem dois cadastros simultâneos; esses dois pontos foram verificados na operação de domínio (F01, V02 e V03) |
| F01-A05 pela tela | F06:692 `conta com role=organizer enviado -> /manage: 404 \| sessao: {"role":"participant",...}` |

## F02 (linhas 565 a 572 e 601 do relatório)
| Parte bloqueada | Onde foi verificada |
|---|---|
| XC-F03-F02.1, .2 e .3 | F03:784, F03:785 e F03:786, os três `APROVADO` |
| XC-F05-F02 (telas) | F05:688 `XC-F05-F02 \| V01, V03, V15 \| APROVADO` |
| XC-F06-F02 (vitrine) | F06:930 `APROVADO` (V01, V15) |
| XC-F07-F02 (API) | F07:626 `APROVADO` (V03, V14) |
| XC-F08-F02 (check-in) | F08:699 `APROVADO` (V03, V12) |
| XC-F10-F02 (tela de edição) | F10:332 `APROVADO` (V05, V07, V15) |
| F03-A09 (valor pago e troca de preço) | F03:766 `APROVADO` (V03, V17) |
| F10-A01, A02, A03 e A06 com ocupação real | F10:325, F10:326, F10:327 e F10:330, todos `APROVADO` |
| Negação a outro organizador pela tela (F05-A05, F08-A09, F10-A07) | F05:682, F08:695 e F10:331, todos `APROVADO` |
| Auditoria A9 (depende das contas) | F03:715, `A9 \| dono do evento inexistente ou não organizador \| 0 \| ok` |
| `./catraca audit` com dados | F03:694 em diante, "Auditoria final e verificações globais" |

## F03 (linhas 768 e 790 a 796 do relatório)
| Parte bloqueada | Onde foi verificada |
|---|---|
| F03-A11 (cartão) nos canais reais | Vitrine: F06:925 `F06-A06 \| V06, V17 \| APROVADO`. Parceiro: F07:619 `F07-A06 ... APROVADO` |
| XC-F06-F01 e XC-F06-F03 | F06:929 e F06:931, `APROVADO` |
| XC-F07-F03 | F07:627 `APROVADO` (V04, V10, V14) |
| XC-F08-F03 | F08:697 `APROVADO` (V01, V09, V12) |
| XC-F09-F03 | F09:358 `APROVADO` (V03, V05, V09, V12) |
| XC-F10-F03 | F10:333 `APROVADO` (V06, V15) |
| XC-FLX-01 (fluxo: cancelamento pela gestão) | Passos 12 a 14. UAT p12-14:27 `T6B=refunded T5=cancelled observados a 62 ms da resposta de cancelar`; :52 `Evento cancelado: edição indisponível`; :58 a :63, status inalterados a 46 568 ms |
| XC-FLX-02 (fluxo: dois canais, esgotado e painel) | Passos 6, 7 e 9. UAT p05-08:36 e :37 `sold_out`, `HTTP 409`; :40 `Ingressos esgotados`; UAT p09-11:42 `R$ 350,00` (painel com a compra da vitrine do passo 5 e as da API) |

## F04 (linhas 540 a 544 e 555 do relatório)
| Parte bloqueada (de F03) | Onde foi verificada |
|---|---|
| XC-F03-F04.1, .2 e .3 | F03:787, F03:788 e F03:789, os três `APROVADO` |
| Laço de resolução, F03-A19, A21 e A22 | F03:776, F03:778 e F03:779, todos `APROVADO` |

## F05 (linhas 680 a 692 e 707 do relatório)
| Parte bloqueada | Onde foi verificada |
|---|---|
| F05-A03, "nem ingressos" | UAT p09-11:156 a :160: respostas de B e do participante sem diferença para evento inexistente (passo 11). F09:357 `F09-A08 \| V07, V12, V13 \| APROVADO` |
| F05-A04, chegar à tela de login | F06:600 a 605 (V16): `f06-account.test.ts` com 14 aprovados nos dois níveis. O arquivo tem o caso "o redirecionamento de F05 ao login funciona e volta para a gestão" ([teste](../../tests/integration/f06-account.test.ts)). A evidência é de teste automatizado |
| XC-F05-F01, entrar por `/login` e voltar pelo `next` | Mesma evidência da linha acima (F06, V16) |
| F05-A07, ausência de edição com a seção real | F10:329 `F10-A05 ... APROVADO`; UAT p12-14:52 |
| XC-F08-F05 | F08:698 `APROVADO` (V01, V04, V12) |
| XC-F09-F05 | F09:359 `APROVADO` (V01, V07, V12) |
| XC-F10-F05 | F10:334 `APROVADO` (V01, V08, V15) |
| XC-FLX-01, efeito nos ingressos e edição real | UAT p12-14:27 e :52 |

## F07 (linhas 226 e 659 do relatório)
| Parte bloqueada | Onde foi verificada |
|---|---|
| F07-A10 na tela "Meus ingressos" | **Parcial.** F06:289 a 321 (V07): compra de canal `partner` com o e-mail do participante não aparece em "Meus ingressos", mas foi criada por `/internal/tickets/purchase` (F06:71), não por `/api/partner`. A rota pública está provada só no dado (F07:226 e F07:623). Nenhum relatório nem o UAT junta a rota pública e a tela na mesma execução |

## F00
O relatório [avaliação 2](avaliacoes/F00/2026-11-28-avaliacao-2.md) também separou partes que dependiam de outras features. O [contrato da F00](../engenharia/features/F00-base/contrato.md) atual traz itens próprios para elas (V03, V09 e V25 a V28), para a avaliação final. Enquanto isso, a evidência é: contas da seed, F01:305 (`XC-F01-F00 ... nada pendente`); evento que sobrevive a derrubar e subir, F02:564; atrasos do gateway, F04:538; chave de parceiro com 200, F07:625.
