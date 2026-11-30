# Resultado do teste final

**Passou: os 18 passos do roteiro foram executados sobre a `main` (commit `a7ea33d`) e todos foram atendidos; há uma falha na rotina de verificação automática (abaixo), que não mudou o resultado.**

Executado por agente testador em 2026-11-30: clone limpo do GitHub, produto no modo normal, porta 18600 (o README usa 18080), Windows 10 com WSL. Telas e API foram usadas por requisições, sem navegador. Este documento **não é** a validação nem o aceite, que são da pessoa responsável. Provas em texto: [`evidencias-resultado-final/`](evidencias-resultado-final/) (`passos-01-17`, `gates`, `ultima-vaga`, `lacunas`, `suspeita-script`, `passo-18`).

## Os 18 passos
| # | O que testa | Resultado |
|---|---|---|
| 1 | Sobe do zero com um comando, com as contas de demonstração | Passou (24 s, com imagens já na máquina) |
| 2 | Evento em rascunho não aparece ao público nem ao parceiro | Passou |
| 3 | Data de ontem é recusada | Passou |
| 4 | Evento publicado aparece com preço e vagas certos | Passou |
| 5 | Conta nova compra; ingresso fica pendente e depois confirmado | Passou (confirmado visto em 4,5 s; limite 5 s) |
| 6 | Compra de parceiro pendente ocupa a vaga | Passou |
| 7 | Sem vaga, tela e API avisam que esgotou | Passou |
| 8 | Cartão recusado devolve a vaga; nova compra confirma | Passou |
| 9 | Não reduz lotação abaixo do vendido; painel soma o preço de cada compra | Passou (R$ 350,00) |
| 10 | Mensagens da entrada (check-in) e contagem no painel | Passou |
| 11 | Quem não é o dono não vê o evento | Passou |
| 12 | Evento com compra lenta e rápida é cancelado | Passou |
| 13 | Cancelado sai da venda, estorna, cancela pendentes e não se edita | Passou (efeito visto em menos de 0,1 s; limite 10 s) |
| 14 | Resposta atrasada do pagamento não muda nada | Passou |
| 15 | 30 compras ao mesmo tempo para 5 vagas | Passou em 5 eventos: sempre 5 aceitas e 25 recusadas |
| 16 | Erros da API de parceiros | Passou |
| 17 | Gates (testes automáticos), desligar e religar sem perder dados | Passou (tabela abaixo) |
| 18 | Documentos, relatórios, estado e PRs paralelos | Passou na conferência: 11 features com spec, plano e contrato; 143 critérios do PRD mapeados (29 entre features); 26 relatórios, cada um em um único commit; o vigente de cada feature aprova e dá veredito por item; estado confere; AGENTS.md e README completos; PRs #2/#3, #7/#10 e #9/#12 integrados e simultâneos |

| Gate (uma execução de cada) | Duração (teto) | Testes | Carga da máquina, início e fim (1 min) | Maior tempo de compra (limite 1 s) |
|---|---|---|---|---|
| Rápido | 264 s (300 s) | 801 passaram, 6 pulados, 0 falhas | 2,51 e 5,38 | 324 ms |
| Completo | 466 s (1500 s) | 807 passaram, 0 falhas | 4,71 e 8,63 | 302 ms |

A folga do gate rápido foi de 12% (o README fala em cerca de 20% no desenvolvimento): em máquina mais lenta ele pode estourar o teto.

**Extra, última vaga:** 10 eventos novos de 1 vaga, 30 compras simultâneas em cada: sempre 1 aceita e 29 recusadas, 1 ingresso no banco. A auditoria de integridade (`./catraca audit`) terminou sem violação.

**Roteiro x enunciado:** nenhuma ação dos 18 passos falta. O roteiro não manda conferir, e eu conferi com sucesso: no 13, a página sem opção de editar; no 18, critério entre features para cada dependência (23 de 23), regras R01 a R13 citadas, mapeamento no contrato da própria feature, seções do README e repositório público. No 11, peguei o código do evento pela API, como pede o enunciado.

## As 11 features
Todas passaram no que os passos exercitaram (a e b são as lacunas); os contratos **não** foram reavaliados item a item. Cada link é o relatório vigente, anterior a este teste, e aprova a feature.

| Feature | Passos | Relatório | Feature | Passos | Relatório |
|---|---|---|---|---|---|
| F00 Base | 1, 17 | [aval. 13](../avaliacoes/F00/2026-11-30-avaliacao-13.md) | F06 Vitrine | 2, 4, 5, 7, 13, lacuna b | [aval. 1](../avaliacoes/F06/2026-11-29-avaliacao-1.md) |
| F01 Contas | 1, 5, 11, lacuna a | [aval. 2](../avaliacoes/F01/2026-11-29-avaliacao-2.md) | F07 API de parceiros | 4, 6 a 9, 15, 16, lacuna b | [aval. 1](../avaliacoes/F07/2026-11-29-avaliacao-1.md) |
| F02 Eventos | 2 a 4, 13 | [aval. 1](../avaliacoes/F02/2026-11-28-avaliacao-1.md) | F08 Check-in | 10, 11, 14 | [aval. 1](../avaliacoes/F08/2026-11-29-avaliacao-1.md) |
| F03 Vendas | 5 a 9, 12 a 15 | [aval. 1](../avaliacoes/F03/2026-11-29-avaliacao-1.md) | F09 Painel | 9, 10, 14, 15 | [aval. 2](../avaliacoes/F09/2026-11-30-avaliacao-2.md) |
| F04 Pagamento simulado | 5, 8, 12, 14 | [aval. 2](../avaliacoes/F04/2026-11-29-avaliacao-2.md) | F10 Edição | 9, 13 | [aval. 1](../avaliacoes/F10/2026-11-29-avaliacao-1.md) |
| F05 Área do organizador | 2 a 4, 11, 12 | [aval. 1](../avaliacoes/F05/2026-11-29-avaliacao-1.md) |  |  |  |

O contrato da F03 teve uma linha da tabela de testes automáticos alterada depois do commit avaliado (passou a citar mais um arquivo de teste); o relatório não mudou. Relatórios antigos de F01 a F04 e F07 deixam partes "bloqueadas por dependência", fora do veredito deles.

## As duas lacunas (verificadas agora, sem falha)
- **E-mail repetido no cadastro pela tela:** recusado com "E-mail já cadastrado" (igual, em maiúsculas, com espaços, de participante e de organizador da demonstração); a quantidade de contas não mudou. Em 10 rodadas de dois cadastros simultâneos (metade variando maiúsculas), sempre um aceito, um recusado e **uma** conta criada.
- **Compra de parceiro com o e-mail do participante:** pela rota pública com a chave, duas compras (e-mail igual e em maiúsculas) foram confirmadas e **não apareceram** em "Meus ingressos"; na mesma execução, a compra feita pela vitrine apareceu. É o que o PRD exige (F07-A10).

## Suspeita sobre `scripts/gates-lifecycle.sh`: é real
- **O quê:** no último bloco ("8. audit"), se a auditoria falha, o script só escreve uma nota ("falhou como esperado sem as tabelas de F02/F03") e nunca marca reprovação. A justificativa venceu: essas tabelas já existem.
- **Prova:** em clone descartável, forcei uma violação (a auditoria sozinha saiu com código 3); o script imprimiu a nota, `CICLO DE VIDA: OK` e saiu com **código 0**. Rodei só esse script, que é o trecho do gate que decide esse ponto.
- **Impacto:** o gate pode ficar verde com a auditoria ou o comando `audit` quebrados. Não afeta este resultado: nos meus dois gates a auditoria passou e as auditorias diretas também. Os testes automáticos têm uma cópia das consultas de integridade (não comparei as duas).
- **Correção (não feita):** reprovar quando `./catraca audit` falhar e atualizar o comentário. Ali o banco está sem vendas; para cobrir dados, seria preciso auditar também depois de gerá-las.

## Defeitos novos
Nenhum no produto, no que foi exercitado. Além da falha acima, de baixa gravidade: no roteiro, `E1` e os demais códigos não são exportados, então os comandos `ev bash -c` copiados ao pé da letra não os enxergariam (visto por leitura; usei funções equivalentes); e o gate completo roda 8 cargas iniciais simultâneas, mas a mensagem do script diz 3.

## O que não foi testado
- **Linux nativo** (impossível nesta máquina, que só tem Docker via WSL) e **macOS**.
- Navegador real, cliques e aparência (a página "deixada aberta" do passo 12 foi só baixada; o cancelamento foi por requisição).
- Subida sem imagens em cache. Para ler as páginas usei o Node do contêiner, não o da máquina.
- À mão, o bloco "perfil de teste" do roteiro, fora dos 18 passos.
- Repetição dos gates (instabilidade), carga de grande volume e segurança além do roteiro.
- Nos relatórios, as provas não foram refeitas: conferi campos, veredito por item e histórico. PRs: só pela API pública do GitHub.
