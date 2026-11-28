# Revisão do PRD sob a lente de dados
- **De → Para:** arquiteto-dados → product-owner
- **O quê:** 18 achados sobre `docs/produto/prd.md` (propriedade dos dados, integridade, concorrência, receita, idempotência, ordem das transições, código do ingresso, retomada, seed e verificabilidade do painel), cada um com severidade e proposta de ajuste.
- **Por quê:** o PRD deixou ao arquiteto de dados o mecanismo de R07 e da retomada (seção 13); a revisão separa o que a arquitetura resolve sozinha do que precisa mudar ou ganhar critério no PRD.
- **Para quê:** o PO decide quais ajustes entram no PRD antes da fase 2 fechar o modelo lógico/físico (`docs/arquitetura/`). Nenhum ajuste muda o contrato fixo da API nem o enunciado.
- **Como:** lido `docs/produto/prd.md` e `docs/governanca/registros/2026-11-28-prd-divisao-features.md`; conferido contra R01 a R13, API de parceiros e os 18 passos (enunciado lido de fora do repositório, nada copiado). O PRD não foi editado.
- **Pendências:** decisão do PO sobre os achados 1 a 8 (bloqueiam o modelo de dados); 9 a 18 podem ser absorvidos pela arquitetura ou entrar como critério.

Severidade: **Crítico** = pode violar R07/R11/R12 mesmo com todos os critérios atuais passando; **Alto** = lacuna que a implementação resolveria "por sorte"; **Médio** = ambiguidade ou critério não verificável; **Baixo** = refinamento.

## Quem escreve o quê (matriz proposta)
Base para os achados 1 e 2. Hoje o PRD fala em "dono do estado" mas não do dado.

| Dado | Único escritor | Leitores | Observação |
|---|---|---|---|
| usuário, senha (hash), papel, sessão | F01 | F05, F06 | seed insere via executor de F00, com as mesmas constraints |
| evento (todos os campos, inclusive estado e dono) | F02 | F03, F05, F06, F07, F08, F10 | F05 e F10 chamam operações de F02; ninguém escreve a tabela |
| ingresso (status, valor pago, código, checkedIn, vínculo) | F03 | F06, F07, F08, F09 | F08 e F06/F07 chamam operações de F03 |
| tentativa de pagamento (agendamento, resultado, vencimento) | F03 | F04 só recebe pedido | F04 não tem tabela de ingressos |
| chave de parceiro | F00 (configuração) | F07 | comparação em tempo constante; fora do banco ou com hash |

## Achados

### Críticos

**1. R03 x R07: a checagem "lotação >= ocupadas" cruza duas features e não é atômica (F10, F02, F03).**
O PRD põe a regra em F10, que lê ocupadas em F03 e depois pede a F02 para gravar a lotação. Entre a leitura e a gravação uma compra pode entrar (F10-A06 tenta provar, mas não define o mecanismo). Pior: F02 expõe "editar" sem a regra; qualquer consumidor (F05) que chame F02 direto contorna R03.
Ajuste: (a) nova nota no PRD: toda mudança de lotação e toda compra serializam sobre o mesmo ponto, a linha do evento (trava de linha). Edição de lotação, compra e cancelamento rodam em transação curta que começa travando o evento. (b) F02 passa a prover "editar" apenas na forma guardada: recebe a transação e uma lotação mínima, ou F10 é a única porta de edição de lotação e F02-A05/F02-A07 deixam claro que editar fora de F10 não existe. (c) F03 prove "contar ocupadas dentro de uma transação dada" (não só consulta isolada). Critério novo em F10: rejeição de lotação abaixo das ocupadas vale também por chamada direta, não só pela tela. Mecanismo escolhido fica em ADR da fase 2.

**2. R11: cancelamento atômico com os ingressos, e resposta tardia dentro da janela dos 10 s (F02, F03, F05).**
O PRD descreve cancelar (F05), estado (F02) e efeito (F03) em passos separados, com reconciliação em até 10 s. Se o estado do evento muda antes de os ingressos mudarem, há uma janela em que (i) a resposta do gateway aprova um pendente de evento já cancelado e o ingresso vira `confirmed` e depois `refunded` (R11 manda `cancelled`), e (ii) uma compra que leu o evento como publicado insere um pendente depois da varredura e fica pendente para sempre num evento cancelado. F03-A14 só cobre "nenhum confirmed/declined" ao final e não distingue `refunded` de `cancelled` na corrida.
Ajuste: critério de PRD (e ADR): cancelar é uma única transação que trava o evento, grava o estado e varre os ingressos (`pending` -> `cancelled`, `confirmed` -> `refunded`); a compra trava o mesmo evento e relê o estado dentro da transação. A reconciliação periódica fica só como rede de segurança e deve ser idempotente. Acrescentar a F03: (a) compra concorrente com o cancelamento (rodadas repetidas, como A14): nenhum ingresso `pending` ou `confirmed` em evento cancelado ao final; (b) resposta de gateway aprovada que chega entre o cancelamento e a varredura resulta `cancelled`, não `refunded`.

**3. Retomada após reinício x "cartão não registrado" (F03, F04, seção 11).**
F03-A18 exige que pendentes resolvam após reinício; para isso é preciso persistir algo. O risco da seção 11 proíbe guardar/logar o cartão. O PRD não diz o que a tentativa de pagamento guarda, nem se o atraso original (2 a 5 s, 30 a 40 s) é preservado. Se após o reinício o gateway "recomeça", um 0004 pendente pode ser recusado antes de 30 s ou depois de 45 s e quebrar os passos 7 e 8.
Ajuste: decisão registrada no PRD (seção 13): F03 persiste por ingresso uma tentativa com instante de vencimento (`due_at`) sorteado na compra e o resultado planejado; só os últimos 4 dígitos ou o resultado são necessários ao simulador, nunca o número completo. Após reinício, o que venceu é resolvido já, o que não venceu espera o resto original. F04 fica sem estado de ingressos (recebe um pedido com chave de idempotência = id do ingresso). Critério novo em F03-A18: com cartão 0004, reiniciar aos 10 s; o ingresso continua `pending` até >= 30 s da compra e vira `declined` até 45 s; nenhum registro/coluna contém o PAN.

**4. R12/R03: o valor pago precisa ser lido sob o mesmo travamento da reserva (F03, F02).**
"Preço vigente no momento da compra" é testado em F03-A09 sequencialmente. Sob concorrência, ler o preço fora da transação que reserva a vaga permite pagar o preço antigo depois de a edição ter comitado (R03 diz que a mudança vale para compras feitas depois dela). Além disso, o preço é "em reais" no brief e `priceCents` na API; XC-F07-F02 diz "100 vezes o preço", o que sugere ponto flutuante (19,99 x 100 = 1998,999...).
Ajuste: (a) registrar que o valor pago (em centavos, inteiro) é copiado do evento dentro da transação da compra, com o evento travado, e nunca recalculado; (b) preço armazenado em centavos inteiros, mínimo 1; F02-A02 ganha: preço com mais de 2 casas decimais ou menor que 1 centavo é rejeitado; (c) XC-F07-F02 reescrito para "`priceCents` igual ao preço em centavos" (sem multiplicação); (d) critério F03: edição de preço e compra concorrentes (rodadas repetidas): todo ingresso tem valor igual ao preço antes ou ao preço depois da edição conforme a ordem de commit, nunca um terceiro valor.

**5. Código único do ingresso garantido só por teste estatístico (F03-A02).**
Mil códigos únicos de 8 caracteres não provam unicidade (36^8 ~ 2,8 x 10^12; colisão é improvável, não impossível). A prova tem de ser estrutural.
Ajuste: critério novo em F03: restrição UNIQUE no código (global, não por evento, pois F08 busca por código), gerado com fonte aleatória criptográfica, e colisão tratada com nova tentativa sem perder a reserva (gerar o código antes de travar o evento, ou usar savepoint). Verificável por teste de integração que força colisão (injeta gerador repetido) e vê a compra concluir com outro código e uma única vaga ocupada. Mesmo tratamento para o id do ingresso e do evento (chave primária opaca).

**6. Transições de estado do ingresso: a máquina não está no PRD (F03).**
A seção 10 diz "só sai de `pending` uma vez", mas `confirmed` -> `refunded` é outra saída, e nada impede por critério `confirmed` -> `declined` por resposta duplicada ou reentregue, nem `declined` -> `confirmed`.
Ajuste: incluir no PRD a tabela de transições permitidas: `pending` -> `confirmed` | `declined` | `cancelled`; `confirmed` -> `refunded`; os demais estados são finais. Cada transição é um UPDATE condicional (`WHERE status = <esperado>`), nunca "ler, decidir, gravar". Critérios novos em F03: (a) a mesma resposta do gateway entregue duas vezes é idempotente (um único efeito); (b) respostas contraditórias (aprova e depois recusa) mantêm a primeira; (c) tentativa de transição inválida não altera linha alguma. Proteção em profundidade: CHECK de domínio do status e trigger/regra que bloqueie transição inválida (decisão da fase 2).

**7. Check-in x cancelamento e contagem de Check-ins (F08, F09, F03).**
(a) O check-in decide em duas leituras (estado do evento e do ingresso) e grava; um cancelamento no meio pode deixar `checkedIn = true` num ingresso que acaba `refunded`, ou liberar entrada em evento já cancelado. F03-A16/F08-A08 só tratam check-ins duplicados. (b) R12 define Check-ins como "confirmados que passaram pelo check-in"; um ingresso que fez check-in e depois foi estornado por cancelamento continua com `checkedIn = true`, e uma contagem ingênua de `checkedIn` o conta. F09-A04 só testa o caso sem check-in prévio.
Ajuste: (a) a marcação é um único UPDATE condicional (`status = 'confirmed' AND checked_in = false AND evento não cancelado`); a mensagem é decidida pela ordem de R10 sobre o estado lido, e a marcação só ocorre se o UPDATE afetar uma linha. Critério novo em F08: check-in e cancelamento concorrentes (rodadas repetidas): ou entrada liberada e depois estorno, ou "Evento cancelado" sem marca; nunca marca num ingresso estornado sem que a entrada tenha sido liberada antes do cancelamento. (b) F09/F03: Check-ins conta só `status = 'confirmed' AND checked_in`. Critério novo em F09: evento com 1 check-in feito e depois cancelado mostra Check-ins 0, Estornados 1, Receita R$ 0,00 (e `checkedIn` continua visível na API do ingresso, decisão a registrar).

**8. Compra pela API não pode ser "ligada" a participante por e-mail (F07, F06, F03).**
F07-A10 diz que a compra da API não aparece em "Meus ingressos". Se "Meus ingressos" casar por e-mail do comprador, uma compra de parceiro com o e-mail de um participante aparece na conta dele.
Ajuste: o vínculo é a chave estrangeira `participant_id` (nula para canal parceiro), nunca o e-mail. O e-mail do parceiro é só um campo informativo do ingresso. F07-A10 e F06-A07 ganham o caso: compra pela API com `buyerEmail` igual ao e-mail do participante da seed não aparece em "Meus ingressos".

### Altos

**9. Contador de vagas: derivado ou armazenado (F03-A08).**
F03-A08 verifica que "ocupadas = pendentes + confirmados" ao final; se ocupadas é derivado (COUNT), a verificação é tautológica e só o limite da amostragem prova algo; se é um contador armazenado, ele pode divergir do COUNT real.
Ajuste: registrar no PRD que a verdade é a contagem de ingressos `pending` + `confirmed` e que qualquer contador é cache dentro da mesma transação. O critério deve comparar contra uma contagem independente feita no teste (consulta direta ao banco, não pela mesma função da compra) e a amostragem de 100 ms deve ler uma única instrução atômica, não duas leituras.

**10. Bloqueio e recursos sob rajada (F03, F07).**
30 compras simultâneas sobre o mesmo evento serializam na trava do evento; se a transação esperar o gateway, o pool de conexões esgota e as respostas passam de 1 s (F03-A01) ou travam (deadlock se ordens de trava diferirem). Resposta tardia do gateway (F04) e cancelamento travam as mesmas linhas.
Ajuste: critério de PRD: nenhuma transação segura trava durante a espera do gateway (a autorização roda fora de transação); ordem de trava única (evento antes de ingressos); tempo máximo de espera de trava configurado. F03-A01 passa a ser medido também sob a rajada (resposta < 1 s sob 30 compras simultâneas, não só em compra isolada).

**11. Unicidade de e-mail sem normalização (F01).**
F01-A02 rejeita e-mail já cadastrado, mas `Ana@x.com` e `ana@x.com` seriam contas diferentes; a seed e o cadastro disputam o mesmo espaço.
Ajuste: critério em F01-A02: unicidade por e-mail normalizado (minúsculas, sem espaços nas pontas), garantida por índice único no banco, não só por verificação prévia; cadastro simultâneo do mesmo e-mail cria uma conta só.

**12. Seed: idempotência sob corrida e semântica do "derrubar" (F00).**
F00-A03 verifica "exatamente 2 organizadores e 1 participante" depois de rodar de novo, mas não cobre execução concorrente (dois processos de seed) nem diz se "derrubar" apaga o volume do banco. Sem isso, "subir de novo" no passo 17 pode ou não reaproveitar dados, e eventos antigos podem colidir com a seed.
Ajuste: critérios novos em F00: (a) a seed é um UPSERT sobre a chave natural (e-mail normalizado), dentro de uma transação, segura para rodar duas vezes ao mesmo tempo (resultado: 2 organizadores, 1 participante, sem erro); (b) a seed nunca apaga nem sobrescreve dados que não são dela; (c) decisão registrada: "derrubar" preserva ou apaga o volume (recomendo preservar por padrão e oferecer limpeza explícita); em ambos os casos as credenciais do README funcionam após subir de novo (XC-F01-F00 já exige). A senha da seed é gravada com o mesmo algoritmo de hash do cadastro.

**13. Idempotência da compra (F06, F07, F03).**
O contrato fixo da API não tem chave de idempotência; um reenvio por timeout, ou duplo clique na vitrine, cria dois ingressos e ocupa duas vagas. Isto não viola R06 (cada compra é um ingresso), mas é a falha de dados mais provável no uso real.
Ajuste: registrar como decisão do PO: aceitar (cada requisição é uma compra) para a API, por ser contrato fixo, e proteger o formulário da vitrine (token de envio único por formulário, ou desabilitar o botão e rejeitar repetição no servidor). Se aceitar, listar em "Riscos" e em fora de escopo.

### Médios

**14. F09-A06 não é verificável na tela (F09).**
"Confirmados + Pendentes + Estornados + recusados + cancelados = total" cita números que o painel não exibe. O avaliador só tem `GET /tickets/{id}` e a interface.
Ajuste: reescrever como duas verificações: (a) pelo avaliador, com os ids guardados nos passos (tickets conhecidos), cada número do painel bate com a contagem de status obtida pela consulta de cada ingresso; (b) pelo gate de integração, cada número do painel é igual a uma contagem direta no banco independente do código de F03. Garantir que o painel lê os seis números em uma única leitura consistente (uma consulta/uma transação), senão `Confirmados + Pendentes` pode somar uma transição duas vezes ou nenhuma vez durante o recarregamento.

**15. Lista de eventos da API: N consultas e leitura inconsistente (F07, F03).**
`availableSeats` por evento exige uma contagem de ocupadas por evento; se feita item a item fora de transação, a lista pode mostrar uma vaga ocupada e uma liberada em momentos diferentes. Não viola R07, mas pode confundir o passo 6 (`availableSeats 0` logo após a compra).
Ajuste: critério em F07-A01/XC-F07-F03: `availableSeats` calculado em uma única consulta agregada; logo após a resposta 202 da compra, a listagem já reflete a vaga (leitura após escrita; sem cache na API).

**16. Janela de tempo dos critérios (seção 7).**
"Tempos medidos a partir da resposta da compra" não serve para o cancelamento (10 s é a partir do cancelamento) nem para "45 s" (a partir da compra de T5). Em F03-A12/A13 a origem do relógio é ambígua.
Ajuste: dizer em cada critério com prazo a origem: compra (5 s, 30 s, 45 s) ou ação (10 s do cancelamento). Usar o relógio do banco ou um único relógio no teste, não o relógio de cada processo.

**17. Edição de data de evento já iniciado (F02-A03, F10-A04).**
R01 exige data futura "ao criar e ao editar". Editar apenas o preço de um evento cuja data já passou (por exemplo, evento criado e editado após o início) seria rejeitado por inteiro. O PRD não diz se a validação é sobre o campo alterado ou sobre o estado final.
Ajuste: decisão do PO: validar a data só quando ela for alterada, ou validar sempre o estado final? Sugiro a segunda (mais fiel a R01) e registrar em F02-A03 e F10-A04; armazenar data com fuso (`timestamptz`) e renderizar com deslocamento na API (o exemplo usa -03:00).

**18. Guarda de dono dispersa (R13: F05, F08, F09, F10).**
Cada feature repete a verificação de dono (F05-A03/A05, F08-A09, F09-A07, F10-A07). Quatro implementações = quatro chances de uma ficar de fora, e ids inexistentes e de outro dono devem ser indistinguíveis (o passo 11 só exige que nada de E1 apareça).
Ajuste: critério único em F05: leitura e escrita de gestão passam por uma única operação "obter evento do dono" (consulta com `owner_id` na cláusula), que F08, F09 e F10 consomem; evento de outro dono e evento inexistente respondem da mesma forma (não encontrado). F08/F09/F10 mantêm os critérios por envio direto (A09, A07, A07), agora como prova de que a operação compartilhada é usada.

## Restrições de integridade que o modelo físico deve ter (para o PO conferir se algum critério falta)
| Dado | Restrição | Critério do PRD que a exerce hoje |
|---|---|---|
| evento | lotação >= 1 (CHECK); preço em centavos >= 1 (CHECK); dono obrigatório (FK); estado em {rascunho, publicado, cancelado} | F02-A01, A02 (parcial: falta centavos) |
| ingresso | status em domínio fechado; código UNIQUE; valor pago >= 1 e imutável; FK evento obrigatória; `participant_id` nulo só no canal parceiro | F03-A02 (parcial), falta achado 5, 6, 8 |
| ingresso | `checked_in` só verdadeiro para quem foi `confirmed`; marca de uma única vez | F03-A16, A17 |
| tentativa de pagamento | uma por ingresso (UNIQUE); vencimento persistido; sem PAN | falta (achado 3) |
| usuário | e-mail normalizado UNIQUE; papel de domínio fechado | F01-A02 (parcial: falta normalização) |
| evento x ingresso | transição de estado só por UPDATE condicional; ocupadas <= lotação em qualquer instante, garantido pela trava do evento | F03-A07, A08, A14, F10-A06 |

## Definition of Ready (quem recebe confere)
- [ ] Objetivo e critérios de aceite claros
- [ ] Entradas disponíveis por caminho de arquivo
- [ ] Dependências resolvidas

## Definition of Done (quem entrega confere)
- [x] Critério de saída atendido (achados numerados, com severidade e proposta)
- [x] Artefato no lugar certo, sem duplicar informação (o PRD não foi editado)
- [ ] Documentação e testes atualizados (aguarda decisão do PO sobre os ajustes)
- [ ] Estado atual do acordo atualizado (cabe à governança)
