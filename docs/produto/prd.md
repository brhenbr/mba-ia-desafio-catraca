# PRD: Catraca

Dono: product-owner. As regras do brief são citadas por ID (R01 a R13); o texto do brief não é reproduzido aqui. O PRD descreve **comportamento verificável**; mecanismos (travas, filas, persistência, stack, modelo físico) são decididos na fase 2 e não aparecem aqui.

## 1. Visão
A Catraca vende ingressos para eventos pequenos (shows em bar, workshops, meetups). O MVP precisa funcionar **quando as features se encontram**: lotação respeitada sob compras simultâneas, cancelamento que vale também para respostas tardias do gateway, painel que bate com os ingressos e API de parceiros com contrato fixo. O sucesso é medido pelo fluxo do avaliador (18 passos), cobertos na seção 10.

## 2. Personas
| Persona | Acesso | Faz |
|---|---|---|
| Visitante | sem login | vê a vitrine |
| Participante | cria conta, entra e sai | compra ingresso, vê "Meus ingressos" |
| Organizador | conta vem da seed | cria e opera apenas os próprios eventos |
| Parceiro | chave `X-Api-Key` | lista eventos, compra e consulta ingressos pela API |

## 3. Princípios da divisão em features
Critério da pessoa responsável: coesão alta dentro de cada feature, acoplamento mínimo entre elas.
- Cada feature é dona de **um dado ou de uma superfície**: conta (F01), evento (F02), gateway (F04), ingresso e vagas (F03), página de gestão (F05), vitrine (F06), API de parceiros (F07), check-in (F08), painel (F09), edição (F10).
- **Escritor único:** só F03 grava o estado do ingresso; só F02 grava o estado e os campos do evento; só F01 grava contas. Os demais pedem a operação ao dono.
- O gateway (F04) não conhece ingressos: recebe cartão e devolve resultado. Por isso é independente e roda em paralelo com as bases.
- Check-in, painel e edição só adicionam uma seção à página de gestão (F05); não se conhecem entre si.
- Toda feature consome a infraestrutura de F00 (aplicação, banco, configuração); só as arestas com critério próprio estão desenhadas no grafo.
- Todo outro acoplamento está nas tabelas Provê/Consome e tem critério cross-feature (seção 8).

## 4. Features

| ID | Feature | Regras | Provê | Consome |
|---|---|---|---|---|
| F00 | Base: harness, seed e gates | (ambiente) | comando de subir (só retorna com o produto saudável e semeado), de derrubar (preserva os dados) e de limpar os dados; gates em dois níveis (rápido e completo); perfil de teste; executor de seed idempotente e seguro sob concorrência; fonte única de credenciais e chave de parceiro (usada pela seed e pelo README); convenções que deixam features entrarem sem editar arquivos comuns; AGENTS.md | nada |
| F01 | Contas e acesso | R13 (parte) | cadastro, login e logout do participante; login do organizador; sessão com papel (visitante, participante, organizador) e identificador da pessoa; registros da seed (2 organizadores, 1 participante) | F00: executor de seed |
| F02 | Eventos (domínio) | R01, R02, R03 (preço), R11, R13 (dono) | evento com dono, estado, lotação e preço (em centavos inteiros); criar, editar, publicar, cancelar com **todas** as regras de R01 e R11; operações que alteram exigem o organizador que age e só valem para o dono; leitura de eventos à venda e de um evento; aviso de cancelamento para quem precisar reagir (F03); leitura do evento consistente com a compra | F00: aplicação e banco |
| F03 | Vendas e ingressos | R05 a R09, R11, R12 (valor pago) | compra de 1 ingresso por qualquer canal (resposta imediata, pendente), com validação única do cartão; reserva de vaga sem estouro; código único; vagas ocupadas e disponíveis (por evento e em lote); consulta de ingresso por id; ingressos de um participante; ingresso por código dentro de um evento (distingue inexistente de outro evento); marcação de check-in de uso único com motivo; contagem por status e soma do valor pago; efeito do cancelamento nos ingressos; resolução da resposta do gateway só se o ingresso ainda for pendente e o evento não cancelado | F01: identificador do participante (como dado); F02: evento (estado, lotação, preço) e aviso de cancelamento; F04: autorização do cartão |
| F04 | Gateway simulado | R08 (resultado) | autorização assíncrona do cartão conforme o final do número, com resultado que sobrevive a reinício e sem guardar o número completo; atrasos configuráveis só em perfil de teste | F00: configuração |
| F05 | Área do organizador e página de gestão | R04, R13, R02 | lista dos próprios eventos; criar, publicar e cancelar pela interface; página de gestão com URL própria por evento; **guarda única** de dono para toda seção da gestão; seção de exemplo que prova como uma seção nova entra | F01: sessão e papel; F02: eventos |
| F06 | Vitrine e Meus ingressos | R02, R06, R07, R08, R09 | vitrine pública; compra do participante; "Ingressos esgotados"; "Meus ingressos" | F01: sessão; F02: eventos à venda; F03: compra, vagas disponíveis, ingressos do participante |
| F07 | API de parceiros | R02, R06, R07 | as 3 rotas do contrato fixo; autenticação por chave | F00: chave; F02: eventos à venda; F03: compra, vagas disponíveis em lote, consulta |
| F08 | Check-in | R10 | seção de check-in na gestão com as 5 mensagens na ordem de R10 | F03: ingresso por código no evento e marcação de uso; F05: página e guarda; F02: estado do evento |
| F09 | Painel | R12 | seção de painel na gestão com os 6 números | F02: dono, lotação e estado do evento; F03: contagens, valor pago e vagas disponíveis; F05: página e guarda |
| F10 | Edição de evento (interface) | R01, R03 | seção de edição na gestão; **não contém regra própria**: usa as regras de F02 e o cruzamento R03 com F03 (lotação não inferior às ocupadas) | F02: edição; F03: vagas ocupadas; F05: página e guarda |

### Estados de referência
Evento: `rascunho` -> `publicado` -> `cancelado` (final). Editar vale em rascunho e publicado; cancelar só em publicado; cancelado não aceita nada.

Ingresso (valor na API / rótulo): `pending`/pendente, `confirmed`/confirmado, `declined`/recusado, `cancelled`/cancelado, `refunded`/estornado. `checkedIn` é campo à parte.

| De | Para | Quando |
|---|---|---|
| (compra aceita) | pending | vaga reservada |
| pending | confirmed | gateway aprova e evento não cancelado |
| pending | declined | gateway recusa e evento não cancelado; libera a vaga |
| pending | cancelled | evento cancelado |
| confirmed | refunded | evento cancelado |
| declined, cancelled, refunded | (final) | nenhuma transição |

Vagas ocupadas = pending + confirmed. `checkedIn` só passa a verdadeiro uma vez, em ingresso confirmado, e **não é limpo** se o ingresso for estornado depois.

### Notas de coesão
- A ação de cancelar (F05) altera o estado do evento (F02); o efeito nos ingressos é de F03, que reage ao aviso de F02. O encontro é o XC-F03-F02.3.
- R03 (lotação >= ocupadas) cruza F02 e F03 e vale **por qualquer caminho**, não só pela tela; F10 não o implementa sozinha (ver F10-A01). Quem guarda a regra e como ela se mantém sob concorrência é decisão da fase 2.

## 5. Grafo de dependências

```mermaid
graph LR
  F00[F00 Base]
  F01[F01 Contas]
  F02[F02 Eventos]
  F04[F04 Gateway simulado]
  F03[F03 Vendas e ingressos]
  F05[F05 Gestão do organizador]
  F06[F06 Vitrine]
  F07[F07 API de parceiros]
  F08[F08 Check-in]
  F09[F09 Painel]
  F10[F10 Edição]
  F00 --> F01
  F00 --> F02
  F00 --> F04
  F00 --> F07
  F01 --> F03
  F02 --> F03
  F04 --> F03
  F01 --> F05
  F02 --> F05
  F01 --> F06
  F02 --> F06
  F03 --> F06
  F02 --> F07
  F03 --> F07
  F03 --> F08
  F05 --> F08
  F02 --> F08
  F03 --> F09
  F05 --> F09
  F02 --> F09
  F02 --> F10
  F03 --> F10
  F05 --> F10
```
Seta de A para B: B consome o que A provê. Sem ciclos. A seta F02 -> F03 inclui o aviso de cancelamento. Os demais consumos de F00 (F03, F05 etc.) são implícitos.

## 6. Waves
Todas as features são obrigatórias do desafio; a ordem segue o caminho crítico para o fluxo do avaliador. Não há extras.

| Wave | Features | Paralelas? | Gate de saída |
|---|---|---|---|
| 0 | F00 | não | passos 1 e 17 (subir, derrubar, gates) funcionando com aplicação vazia |
| 1 | F01, F02, F04 | sim: 3 branches, sem dependência entre si | cada uma avaliada; XC de F01, F02 e F04 com F00 passam |
| 2 | F03, F05 | sim: 2 branches | idem; XC de F03 e F05 passam |
| 3 | F06, F07, F08, F09, F10 | sim: 5 branches | fluxo do avaliador completo na main |

Cada XC executa no gate de saída da wave da feature **consumidora**. Candidata à prova de paralelismo: wave 1 (conflitos mínimos, desde que as convenções de F00-A08 existam), com as branches abertas juntas antes de qualquer merge. A wave 3 mexe na mesma página de gestão (F08, F09, F10) e é onde o conflito de merge é esperado; F05-A08 garante que cada seção entra sem editar as outras.

## 7. Critérios de aceite
Formato: Dado/Quando/Então. Verificáveis por comando ou efeito observável. "Cartão X" é o final do número de 16 dígitos.

Origem dos prazos: 5 s, 30 s e 45 s contam do instante em que o cliente recebe a resposta da **compra**; 10 s conta do instante em que o cliente recebe a resposta de **cancelar**. Os testes usam um único relógio.

Cada feature de domínio (F02, F03, F04) precisa ser verificável **isoladamente** pelo avaliador, por comando ou efeito observável, sem depender das features seguintes (ver seção 11).

### F00 Base
- **F00-A01** Dado um clone limpo com Docker, Git e Node LTS, quando rodo o comando de subida do README, então ele só retorna com o produto saudável, `$WEB` responde 200 e `GET $API/api/partner/events` responde 401 sem chave, sem outro passo.
- **F00-A02** Dado o produto no ar, quando rodo o comando de derrubar, então nenhuma porta do produto responde, `docker ps` não lista container do projeto e nenhum processo em segundo plano da subida continua.
- **F00-A03** Dado o produto derrubado e um dado criado antes (fixture do teste), quando subo de novo, então não há erro e o dado criado continua existindo (derrubar não apaga os dados).
- **F00-A04** Dado o comando de limpeza de dados, quando o rodo e subo de novo, então o produto sobe sem erro com somente os dados da seed.
- **F00-A05** Dado o executor de seed e um registro de exemplo, quando o rodo duas vezes, e também dois ao mesmo tempo, então não há erro nem duplicidade, e nenhum dado que não seja da seed é apagado ou sobrescrito.
- **F00-A06** Dado a main, quando rodo o comando de gates, então termina com código 0 e a saída mostra testes automatizados executados (número maior que zero). O comando roda por padrão o nível **rápido** (atrasos do gateway e número de rodadas reduzidos, só em perfil de teste); o nível **completo** (tempo real, rodadas cheias) é pedido por opção, tem teto de duração documentado e roda na main e no fluxo final.
- **F00-A07** Dado um ambiente sem nenhuma variável de pagamento, quando o produto sobe sem perfil de teste e uma compra é feita, então ela é processada pelo gateway simulado com os atrasos da tabela do brief; a variável de atraso reduzido, se definida, é ignorada fora do perfil de teste.
- **F00-A08** Dado o repositório, quando abro `AGENTS.md`, então ele traz os comandos de subir, derrubar e gates e o mapa dos artefatos, e o arquivo específico da ferramenta aponta para ele.
- **F00-A09** Dado o README e a seed, quando comparo credenciais e chave de parceiro, então ambos derivam da mesma fonte (alterar a fonte altera os dois); a verificação de que as contas funcionam está em XC-F01-F00 e XC-F07-F00.
- **F00-A10** Dados dois módulos de exemplo adicionados em branches separadas (cada um com rota, dado e seed próprios), quando as duas branches são integradas, então o merge não tem conflito e os dois módulos sobem.

### F01 Contas e acesso
- **F01-A01** Dado um visitante, quando cria conta com nome, e-mail e senha válidos, então a conta é de participante e a sessão fica aberta.
- **F01-A02** Dado e-mail já cadastrado (comparado sem diferenciar maiúsculas e sem espaços nas pontas), campo vazio ou e-mail mal formado, quando tenta criar conta, então é rejeitado e nenhuma conta nova existe; dois cadastros simultâneos do mesmo e-mail resultam em uma conta só.
- **F01-A03** Dada uma conta criada, quando inspeciono o armazenamento, então a senha não está em texto puro.
- **F01-A04** Dada uma credencial correta, quando faz login e depois logout, então a sessão abre e fecha; com credencial incorreta, a mensagem não revela qual campo errou.
- **F01-A05** Dado o produto, quando procuro cadastro de organizador pela interface ou envio papel `organizer` no cadastro, então não há rota que o crie e o papel enviado é ignorado (R13).
- **F01-A06** Dada uma requisição, quando consulto a sessão, então ela informa o papel (visitante, participante ou organizador) e, para as pessoas logadas, o identificador.

### F02 Eventos (domínio)
Verificado pelo avaliador pela superfície de verificação de F02 (seção 11); a interface chega em F05.
- **F02-A01** Dados nome, data futura, local, lotação inteira >= 1 e preço em reais com até 2 casas e >= R$ 0,01, quando o organizador cria, então o evento existe em rascunho, com o preço guardado em centavos inteiros (R01, R02).
- **F02-A02** Dado lotação 0 ou fracionária, preço 0, negativo ou com mais de 2 casas, nome ou local vazio, quando cria, então é rejeitado (R01).
- **F02-A03** Dada data de início de ontem ou do instante atual, quando cria ou edita, então é rejeitado; na edição a data do **resultado final** da edição precisa estar no futuro (R01).
- **F02-A04** Dado um rascunho, quando consulto eventos à venda, então ele não aparece; após publicar, aparece (R02).
- **F02-A05** Dado um evento publicado, quando cancelo, então o estado é cancelado, ele sai de eventos à venda e qualquer edição, publicação ou nova ação de cancelar é rejeitada sem efeito (R11).
- **F02-A06** Dado um rascunho, quando tento cancelar, então é rejeitado (R11 só cancela publicado).
- **F02-A07** Dado um evento a R$ 100,00, quando o preço muda para R$ 150,00, então a leitura passa a dar 15000 centavos e a lotação mantém o valor (R03; o efeito nos ingressos é testado em F03-A09).
- **F02-A08** Dado um evento de A, quando B (outro organizador) ou ninguém tenta alterá-lo (editar, publicar ou cancelar), então é rejeitado, nada muda e a resposta é indistinguível da de um evento inexistente (R13).
- **F02-A09** Dado um rascunho cuja data de início já passou, quando tento publicar, então é rejeitado (R01, R02).
- **F02-A10** Dado um evento criado, quando leio o identificador, então é uma string que não é inteiro sequencial.

### F03 Vendas e ingressos
Verificado pelo avaliador pela superfície de verificação de F03 (seção 11); os canais chegam em F06 e F07.
- **F03-A01** Dado evento à venda com vaga, quando compro com cartão 0003 (resposta de 30 a 40 s), então a resposta chega em menos de 1 s com ingresso `pending`, inclusive durante uma rajada de 30 compras simultâneas (R06).
- **F03-A02** Dada uma compra, quando o gerador de códigos devolve um código já usado (colisão forçada em teste), então a compra termina com outro código, uma única vaga ocupada e nenhum erro ao cliente; os códigos têm 8 caracteres alfanuméricos maiúsculos e são únicos entre todos os eventos (R09).
- **F03-A03** Dada lotação 2 com 1 pendente e 1 confirmado, quando consulto vagas, então ocupadas = 2 e disponíveis = 0 (R05).
- **F03-A04** Dado ingresso pendente, quando o gateway aprova, então fica `confirmed` (R08).
- **F03-A05** Dado ingresso pendente em evento lotado, quando o gateway recusa, então fica `declined` e as vagas disponíveis aumentam em 1 (R05, R08).
- **F03-A06** Dado evento sem vaga, quando compro, então a compra é recusada com motivo esgotado, nenhum ingresso novo é criado e ocupadas continua igual à lotação (R07).
- **F03-A07** Dado um evento novo de lotação 5, quando 30 compras simultâneas são enviadas, então exatamente 5 são aceitas, 25 recusadas por esgotado e ocupadas = 5 (contagem direta dos ingressos, independente da função de compra); repetido em no mínimo 20 rodadas, cada uma em evento novo, sem divergência (R07).
- **F03-A08** Dado evento de lotação 5 com 50 compras simultâneas e cartões que recusam em 2 s, quando amostro as vagas ocupadas a cada 100 ms, com uma leitura única por amostra, durante toda a rajada, então nenhuma amostra excede 5 e, ao final, ocupadas é igual aos pendentes mais confirmados contados diretamente (R05, R07, R08).
- **F03-A09** Dado evento a R$ 100,00 com um ingresso confirmado, quando o preço passa a R$ 150,00 e outro ingresso é comprado e confirmado, então a soma do valor pago é R$ 250,00 (R03, R12). Dados uma edição de preço e uma compra simultâneas, repetidas 50 vezes, então o valor pago do ingresso é sempre o preço de antes ou o de depois da edição, nunca outro, e nunca muda depois.
- **F03-A10** Dado evento rascunho, cancelado ou inexistente, quando compro, então a compra é recusada como evento indisponível e nenhum ingresso é criado (R02, R11).
- **F03-A11** Dado número de cartão com menos ou mais de 16 dígitos ou não numérico, quando compro por qualquer canal, então é rejeitado antes de criar o ingresso, sem consultar vagas, e a lotação não muda (brief, seção do gateway). A regra é a mesma nos dois canais.
- **F03-A12** Dado um evento com 1 confirmado e 1 pendente, quando o evento é cancelado, então em até 10 s (origem: resposta de cancelar) o confirmado fica `refunded` e o pendente `cancelled`, e as vagas disponíveis são 0; depois disso nenhum ingresso do evento está `pending` ou `confirmed` (R05, R11).
- **F03-A13** Dado o evento acima cancelado, quando o gateway responde depois (aprovado com 0003 ou recusado com 0004), então o status de nenhum dos dois muda, medido 45 s após a compra (R11).
- **F03-A14** Dado um pendente cuja aprovação do gateway chega no mesmo instante do cancelamento (50 repetições, coincidência provocada por barreira no teste), quando termino, então o ingresso é `cancelled` se estava pendente no instante do cancelamento ou `refunded` se estava confirmado; nunca `confirmed` nem `declined` em evento cancelado (R11).
- **F03-A15** Dados uma compra e o cancelamento do evento simultâneos (50 repetições), quando termino, então nenhum ingresso do evento está `pending` ou `confirmed` e toda compra aceita aparece como `cancelled` ou `refunded`, ou foi recusada como indisponível (R11).
- **F03-A16** Dado um ingresso, quando consulto por id, então recebo id, código, evento, status e `checkedIn`; id desconhecido dá não encontrado.
- **F03-A17** Dado ingresso confirmado, quando marco check-in duas vezes (inclusive simultâneas), então exatamente uma marcação tem sucesso e `checkedIn` fica verdadeiro; a segunda informa o motivo "já utilizado".
- **F03-A18** Dado ingresso não confirmado, quando marco check-in, então a marcação é recusada com o motivo "não confirmado".
- **F03-A19** Dado ingresso pendente com cartão 0004 e a aplicação reiniciada 10 s após a compra, quando observo, então ele continua `pending` até pelo menos 30 s da compra e fica `declined` até 45 s; com cartão 0001, chega a `confirmed` (nenhum fica pendente para sempre) (R08).
- **F03-A20** Dado evento com ingressos de vários status e canais, quando peço as contagens, então recebo a quantidade por status, quantos confirmados têm check-in e a soma do valor pago dos confirmados, em uma leitura única consistente (R12).
- **F03-A21** Dada a transição de estado, quando a mesma resposta do gateway chega duas vezes, então há um só efeito; quando chegam respostas contraditórias, vale a primeira; quando peço uma transição fora da tabela de estados, então nada muda.
- **F03-A22** Dada uma compra com cartão 4000000000000001, quando inspeciono logs, armazenamento e respostas, então a sequência de 16 dígitos não aparece (no máximo os 4 últimos).
- **F03-A23** Dados ingressos comprados por dois participantes e um comprado por canal sem conta com `buyerEmail` igual ao de um deles, quando listo os ingressos de cada participante, então cada um vê só os seus e o de e-mail igual não aparece (vínculo por conta, não por e-mail).
- **F03-A24** Dado um evento e vários eventos consultados em lote, quando comparo, então as vagas disponíveis de cada um batem com R05, e logo após a resposta de uma compra aceita a leitura já reflete a vaga.
- **F03-A25** Dados um check-in e o cancelamento do mesmo evento simultâneos (50 repetições), quando termino, então ou houve "entrada liberada" antes do cancelamento e depois o estorno, ou nenhuma marcação existe; nunca marca num ingresso estornado sem a entrada ter sido liberada antes do cancelamento.

### F04 Gateway simulado
Faixas efetivas, contidas nas do brief, para dar margem aos prazos de 5 s e de 30 s: rápidos 2,0 a 4,0 s; lentos 32 a 38 s. O resultado é aplicado no máximo 0,5 s depois do instante de resposta.
- **F04-A01** Dado cartão final 0001, quando autorizo, então aprovado entre 2,0 e 4,0 s.
- **F04-A02** Dado cartão final 0002, então recusado entre 2,0 e 4,0 s.
- **F04-A03** Dado cartão final 0003, então aprovado entre 32 e 38 s.
- **F04-A04** Dado cartão final 0004, então recusado entre 32 e 38 s.
- **F04-A05** Dado qualquer outro final (ex.: 0000, 0005, 9999), então recusado entre 2,0 e 4,0 s.
- **F04-A06** Dado o perfil de teste, quando uma variável fixa o atraso (em ms, por final de cartão), então o atraso é o definido; fora do perfil de teste a variável é ignorada e valem as faixas acima.
- **F04-A07** Dadas 30 autorizações simultâneas, quando medidas, então cada uma conclui dentro da sua faixa (sem serialização).
- **F04-A08** Dada uma autorização em andamento e o processo reiniciado, quando o instante de resposta passa, então o resultado continua o mesmo e no instante originalmente sorteado; nenhum registro contém o número completo do cartão.
- **F04-A09** Dado o modo padrão, quando autorizo, então não há chamada à rede externa (verificado com rede sem saída para fora ou com teste que falha ao resolver endereço externo).

### F05 Área do organizador e página de gestão
- **F05-A01** Dado organizador A logado, quando abre a lista, então vê só os eventos que criou (R13).
- **F05-A02** Dado evento de A, quando A abre a página de gestão, então o endereço é próprio do evento, estável após recarregar e o mesmo ao reabrir (R04).
- **F05-A03** Dado o endereço de gestão de E1 (de A), quando B logado o abre, então a resposta não contém nome, números nem ingressos de E1 e é igual à resposta para um evento inexistente (R13).
- **F05-A04** Dado o mesmo endereço, quando um participante logado ou um visitante o abre, então não acessa a página e o visitante é levado ao login (R13).
- **F05-A05** Dado evento de A, quando B envia diretamente a ação de publicar ou cancelar (sem usar a tela), então é negado e o estado do evento não muda (R13).
- **F05-A06** Dado o formulário de criação, quando A informa data de ontem, então é rejeitado com mensagem; com dados válidos o evento nasce em rascunho (R01, R02).
- **F05-A07** Dado rascunho, quando A publica, então passa a publicado; dado publicado, quando A cancela, então vira cancelado e a página não oferece edição (R04, R11).
- **F05-A08** Dada uma seção de exemplo entregue por F05, quando uma nova seção é acrescentada **sem alterar nenhum arquivo existente**, então ela aparece na página de gestão do dono, com rota própria, e é negada a outro organizador e a participante e visitante (a guarda é herdada).
- **F05-A09** Dados um evento de outro organizador e um evento inexistente, quando abro a gestão ou qualquer seção dela, então as respostas são indistinguíveis (R13).

### F06 Vitrine e Meus ingressos
- **F06-A01** Dados um rascunho, um publicado e um cancelado, quando um visitante abre a vitrine, então só o publicado aparece (R02).
- **F06-A02** Dado um visitante, quando tenta comprar, então é levado a entrar e, depois de entrar, volta ao evento.
- **F06-A03** Dado participante logado, evento com vaga e cartão 0001, quando compra, então a resposta mostra o ingresso pendente e, recarregando em até 5 s, "Meus ingressos" mostra confirmado (R06, R08, R09).
- **F06-A04** Dado ingresso comprado, quando abro "Meus ingressos", então vejo para cada ingresso o evento, o rótulo do status (pendente, confirmado, recusado, cancelado ou estornado) e o código (R09).
- **F06-A05** Dado evento sem vaga, quando o participante abre o evento ou tenta comprar, então vê "Ingressos esgotados" e nenhum ingresso é criado (R07).
- **F06-A06** Dado cartão com menos de 16 dígitos, quando compra, então é rejeitado e "Meus ingressos" não ganha ingresso.
- **F06-A07** Dados participantes P1 e P2, quando P2 abre "Meus ingressos", então não vê ingressos de P1.
- **F06-A08** Dado que o cartão recusa (0002), quando recarrego "Meus ingressos" em até 5 s, então o status é recusado (R08).
- **F06-A09** Dado o formulário de compra, quando o participante o envia duas vezes (duplo clique ou reenvio), então no máximo um ingresso é criado por envio do formulário.

### F07 API de parceiros
- **F07-A01** Dada a chave correta, quando faço `GET /api/partner/events`, então 200 com lista; cada item tem exatamente `id` (string), `name`, `startsAt` (ISO 8601 com deslocamento), `priceCents` (inteiro) e `availableSeats` (inteiro igual a R05); só publicados não cancelados (R02, R05). Logo após a resposta 202 de uma compra, a listagem já reflete a vaga.
- **F07-A02** Dado evento com vaga, quando `POST .../purchases` com corpo válido, então 202 com `ticketId`, `code` e `status` igual a `pending`, sem eco do cartão (R06).
- **F07-A03** Dado ingresso existente (comprado por qualquer canal), quando `GET /api/partner/tickets/{id}`, então 200 com `ticketId`, `code`, `eventId`, `status` e `checkedIn` booleano.
- **F07-A04** Dado id inexistente, quando consulto o ingresso, então 404 e `{"error":"ticket_not_found"}`.
- **F07-A05** Dado sem cabeçalho ou chave inválida, quando chamo cada uma das 3 rotas, então 401 e `{"error":"unauthorized"}`, antes de qualquer outra verificação.
- **F07-A06** Dada chave válida, quando o corpo da compra tem campo faltando, e-mail mal formado ou cartão sem 16 dígitos, então 422 e `{"error":"invalid_request"}`.
- **F07-A07** Dada chave válida, quando o evento é inexistente, rascunho ou cancelado, então 404 e `{"error":"event_not_available"}`.
- **F07-A08** Dado evento sem vaga, quando compro, então 409 e `{"error":"sold_out"}`.
- **F07-A09** Dada chave válida, quando envio (a) corpo inválido para evento inexistente, (b) corpo válido para evento inexistente, (c) corpo válido para evento lotado, então as respostas são 422, 404 e 409 (precedência: chave, corpo, evento, vaga).
- **F07-A10** Dada uma compra pela API com `buyerEmail` igual ao e-mail de um participante, quando esse participante abre "Meus ingressos", então a compra não aparece (compras da API não têm vínculo com conta).
- **F07-A11** Dado um evento novo com lotação 5, quando 30 compras simultâneas (`xargs -P 30`) são enviadas, então a saída tem exatamente 5 respostas 202 e 25 respostas 409; repetido em um segundo evento novo, e em no mínimo 20 rodadas no teste automatizado (R07).

### F08 Check-in
Em todos os casos o organizador é o dono do evento. A mensagem é a primeira verdadeira da lista de R10.
- **F08-A01** Dado código inexistente ou de outro evento, quando informado, então "Ingresso inválido para este evento" (R10.1).
- **F08-A02** Dado evento cancelado e o campo disponível, quando informo o código de um ingresso do evento, então "Evento cancelado" (R10.2); se o campo não for exibido, a página exibe "Evento cancelado" no lugar.
- **F08-A03** Dado ingresso pendente, recusado, cancelado ou estornado em evento não cancelado, quando informado, então "Ingresso não confirmado" (R10.3).
- **F08-A04** Dado ingresso confirmado que já passou, quando informado de novo, então "Ingresso já utilizado" (R10.4).
- **F08-A05** Dado ingresso confirmado sem check-in em evento não cancelado, quando informado, então "Entrada liberada" e `checkedIn` fica verdadeiro (R10.5).
- **F08-A06** Dado código de ingresso de outro evento E2 que também está cancelado, quando informado em E1, então "Ingresso inválido para este evento" (a regra 1 precede a 2).
- **F08-A07** Dado ingresso confirmado de evento cancelado (já estornado), quando informado, então "Evento cancelado" (a regra 2 precede a 3), inclusive se o cancelamento ocorrer entre o início e o fim da checagem.
- **F08-A08** Dados dois check-ins simultâneos do mesmo código, quando executados, então uma resposta é "Entrada liberada" e a outra "Ingresso já utilizado".
- **F08-A09** Dado organizador B, quando envia diretamente um check-in no evento de A, então é negado e nada muda (R13).
- **F08-A10** Dado ingresso que passou pelo check-in e o evento depois cancelado, quando informo o código, então "Evento cancelado" e `checkedIn` continua verdadeiro na consulta do ingresso.

### F09 Painel
- **F09-A01** Dado o cenário do passo 9 (lotação 3; dois ingressos confirmados a R$ 100,00 e um a R$ 150,00, preço vigente em cada compra), quando abro o painel, então Confirmados 3, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita R$ 350,00, Estornados 0 (R05, R12).
- **F09-A02** Dado um confirmado que passou pelo check-in, quando abro o painel, então Confirmados continua contando-o e Check-ins mostra 1 (R12).
- **F09-A03** Dado ingresso pendente, recusado ou cancelado, quando abro o painel, então só o pendente entra em Pendentes e nenhum entra em Receita (R12).
- **F09-A04** Dado evento cancelado com 1 estornado, quando abro o painel, então Confirmados 0, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita R$ 0,00 e Estornados 1 (R05, R11, R12).
- **F09-A05** Dado um ingresso que passou pelo check-in e foi estornado pelo cancelamento do evento, quando abro o painel, então Check-ins mostra 0, Estornados 1 e Receita R$ 0,00 (Check-ins só conta confirmados) (R12).
- **F09-A06** Dados ingressos de canais diferentes (vitrine e parceiro, distinguidos pelo canal registrado em F03), quando abro o painel, então os dois são somados (R12).
- **F09-A07** Dados os ingressos conhecidos do teste e suas consultas individuais, quando recarrego o painel, então cada número bate com a contagem feita ingresso a ingresso e com uma contagem direta independente; os seis números vêm de uma leitura única consistente (R12).
- **F09-A08** Dado o painel de E1, quando B tenta abri-lo, então não vê números de E1 (R13).

### F10 Edição de evento (interface)
As regras R01 e R11 de edição pertencem a F02 (F02-A03, F02-A05); aqui se verifica que a interface as exibe e que R03 vale com F03.
- **F10-A01** Dado evento com 2 ocupadas (confirmado + pendente), quando A reduz a lotação para 1, pela tela ou por chamada direta à operação de edição, então é rejeitado e a lotação permanece 2; reduzir para 2 é aceito (R03).
- **F10-A02** Dado o mesmo evento, quando A aumenta a lotação para 3, então é aceito e as vagas disponíveis passam a 1 (R03, R05).
- **F10-A03** Dado evento com pendente cujo gateway recusará, quando a recusa libera a vaga, então reduzir a lotação para o novo valor de ocupadas passa a ser aceito (R03, R08).
- **F10-A04** Dada a tela de edição, quando A informa data de ontem, então a mensagem de erro de F02-A03 é exibida e nada muda (R01).
- **F10-A05** Dado evento cancelado, quando A abre a gestão ou envia uma edição direta, então a tela não oferece edição e o envio é rejeitado sem mudança (R11).
- **F10-A06** Dado evento com lotação 5 e 4 ocupadas, quando a redução para 4 e uma compra ocorrem simultaneamente, repetido 50 vezes, então em nenhuma rodada ocupadas excede a lotação final (R03, R07).
- **F10-A07** Dado evento de A, quando B envia uma edição direta, então é negada (R13).

## 8. Critérios cross-feature
Um ou mais por dependência do grafo (as arestas de F00 são agrupadas por consumidor). Cada um aparece no contrato de pelo menos uma das features envolvidas, principalmente da **consumidora**, e executa no gate da wave da consumidora. Cada XC usa só as arestas do grafo: o que exigir duas features irmãs (por exemplo vitrine e API juntas) fica nos XC de fluxo ao final.

| ID | Aresta | Critério |
|---|---|---|
| XC-F01-F00 | F00 -> F01 | Dado um clone limpo, quando subo e tento login com as credenciais do organizador A, do organizador B e do participante do README, então os três entram, existem exatamente 2 organizadores e 1 participante, e rodar a seed de novo mantém tudo igual (passos 1, 17). |
| XC-F02-F00 | F00 -> F02 | Dada a subida do produto, quando crio um evento, derrubo e subo de novo, então o evento persiste. |
| XC-F04-F00 | F00 -> F04 | Dado o modo padrão sem configuração, quando autorizo o cartão 0001, então a resposta cai em 2,0 a 4,0 s; no perfil de teste com atraso fixado, cai no atraso definido. |
| XC-F03-F01 | F01 -> F03 | Dada a conta de um participante criada em F01, quando F03 registra uma compra em seu nome, então o ingresso fica vinculado a essa conta e só ela o lista; uma compra de canal sem conta com o mesmo e-mail não é listada nela (R09). |
| XC-F03-F02.1 | F02 -> F03 | Dado um evento publicado, quando F03 vende, então o preço (em centavos) e a lotação usados são os de F02; dado rascunho, a compra é recusada (R02). |
| XC-F03-F02.2 | F02 -> F03 | Dado um evento cancelado em F02, quando F03 recebe uma compra, então ela é recusada como indisponível (R11). |
| XC-F03-F02.3 | F02 -> F03 | Dado um evento com 1 confirmado e 1 pendente, quando F02 cancela, então em até 10 s F03 mostra o confirmado `refunded` e o pendente `cancelled`, as vagas disponíveis são 0 e nenhum ingresso está `pending` ou `confirmed` (R05, R11). |
| XC-F03-F04.1 | F04 -> F03 | Dada uma compra com cartão 0001, quando F04 aprova, então o ingresso fica `confirmed` em até 5 s (R08). |
| XC-F03-F04.2 | F04 -> F03 | Dada uma compra com 0002 em evento lotado, quando F04 recusa, então o ingresso fica `declined` em até 5 s e a vaga é liberada (R08). |
| XC-F03-F04.3 | F04 -> F03 | Dada uma compra com 0003 e o evento cancelado antes de 30 s, quando o gateway responde, então o ingresso continua `cancelled` aos 45 s (R11). |
| XC-F05-F01 | F01 -> F05 | Dado organizador logado, quando acesso a lista da área, então vejo meus eventos; dado participante ou visitante, então sou negado (R13). |
| XC-F05-F02 | F02 -> F05 | Dado A, quando crio, publico e cancelo pela tela, então o estado em F02 muda a cada ação, o publicado aparece em eventos à venda e o cancelado deixa de aparecer (R02, R11). |
| XC-F06-F01 | F01 -> F06 | Dada a conta criada pela interface (passo 5), quando compro e abro "Meus ingressos", então vejo só os meus ingressos. |
| XC-F06-F02 | F02 -> F06 | Dado A publica E1, quando o visitante abre a vitrine, então E1 aparece; dado E1 cancelado, na carga seguinte à resposta de cancelar ele não aparece (R02, R11). Preço alterado em F02 aparece na vitrine. |
| XC-F06-F03 | F03 -> F06 | Dado evento com lotação 2, com 1 ingresso confirmado e 1 pendente criados por F03, quando o participante abre o evento, então a vitrine exibe "Ingressos esgotados"; após a recusa do pendente, volta a permitir a compra (R05, R07). |
| XC-F07-F00 | F00 -> F07 | Dada a chave de parceiro do README, quando chamo `GET /api/partner/events`, então 200; com chave errada, 401 (passos 2, 16). |
| XC-F07-F02 | F02 -> F07 | Dado evento publicado por A, quando listo pela API, então aparece com `availableSeats` igual à lotação e `priceCents` igual ao preço em centavos de F02; após cancelar, some e a compra dá 404 `event_not_available` (R02, R11). Preço alterado em F02 aparece em `priceCents`. |
| XC-F07-F03 | F03 -> F07 | Dada uma compra pela API (passo 6), quando listo, então `availableSeats` cai em 1 de imediato; a consulta do ingresso reflete `pending`, depois `confirmed` ou `declined` conforme o cartão, com a vaga liberada na recusa (R05, R08). |
| XC-F08-F03 | F03 -> F08 | Dados C1 confirmado, C2 pendente e `ZZZZZZZZ`, quando faço check-in, então "Entrada liberada", "Ingresso não confirmado" e "Ingresso inválido para este evento"; depois, `checkedIn` é verdadeiro na consulta do ingresso em F03 (passo 10). |
| XC-F08-F05 | F05 -> F08 | Dado o endereço de gestão de E1, quando A abre, então a seção de check-in está presente; para B, ausente; a guarda é a de F05 (R04, R13). |
| XC-F08-F02 | F02 -> F08 | Dado E3 cancelado, quando A informa C6 (estornado), então "Evento cancelado" ou o campo de check-in não aparece e a mensagem está no lugar (R10, R11). |
| XC-F09-F02 | F02 -> F09 | Dado um evento de A criado em F02, quando A abre ou recarrega o painel em rascunho, depois de publicar, depois de alterar a lotação em F02 e depois de cancelar em F02, então Vagas disponíveis segue a lotação e o estado atuais de F02: em rascunho ou publicado, a lotação vigente menos as ocupadas; em cancelado, 0, mesmo que a lotação seja maior que as ocupadas; para outro organizador, que não é o dono registrado em F02, não há número nenhum do evento (R05, R11, R13). |
| XC-F09-F03 | F03 -> F09 | Dados ingressos em vários status criados por F03, quando recarrego o painel, então cada número bate com as contagens de F03 e a receita soma o valor pago, não o preço atual (passos 9, 14). |
| XC-F09-F05 | F05 -> F09 | Dado o endereço de gestão do evento de A, quando o abro, então o painel está na página; para B, não há números do evento (R12, R13). |
| XC-F10-F02 | F02 -> F10 | Dada a edição pela tela, quando A altera o preço para R$ 150,00, então F02 reflete o valor; em evento cancelado, a edição é rejeitada (R03, R11). |
| XC-F10-F03 | F03 -> F10 | Dado evento com 2 confirmados a R$ 100,00, quando o preço passa a R$ 150,00 e a lotação a 3, e um novo ingresso é confirmado, então a soma do valor pago em F03 é R$ 350,00 e reduzir a lotação para 1 é rejeitado (passo 9). |
| XC-F10-F05 | F05 -> F10 | Dada a página de gestão, quando abro como dono, então a seção de edição está presente com os valores atuais; para outro organizador, ausente (R13). |

### XC de fluxo (sem aresta nova; executam no fluxo final da main)
- **XC-FLX-01** Dado E3 com T5 pendente (0003) e T6 confirmado, quando A cancela E3 pela tela de gestão, então em até 10 s T6 está `refunded` e T5 `cancelled`, e a gestão não oferece edição (passos 12 a 14).
- **XC-FLX-02** Dados ingressos da vitrine e da API no mesmo evento, quando a lotação se esgota e o painel é aberto, então a vitrine exibe "Ingressos esgotados", a API responde 409 e o painel soma os dois canais (passos 6, 7, 9, 15).

## 9. Revisões incorporadas
Os achados das revisões dos arquitetos estão tratados no registro `docs/governanca/registros/2026-11-28-prd-divisao-features.md` (acatados, remetidos à fase 2 e rejeitados).

## 10. Cobertura das regras e do fluxo do avaliador

### Regras (cada uma em pelo menos um critério)
| Regra | Critérios |
|---|---|
| R01 | F02-A01, F02-A02, F02-A03, F02-A09, F05-A06, F10-A04 |
| R02 | F02-A04, F03-A10, F06-A01, F07-A01, XC-F05-F02 |
| R03 | F02-A07, F03-A09, F10-A01, F10-A02, XC-F10-F03 |
| R04 | F05-A02, F05-A07, XC-F08-F05 |
| R05 | F03-A03, F03-A05, F03-A12, F07-A01, F09-A01 |
| R06 | F03-A01, F06-A03, F07-A02 |
| R07 | F03-A06, F03-A07, F03-A08, F06-A05, F07-A08, F07-A11, F10-A06 |
| R08 | F03-A04, F03-A05, F03-A19, F04-A01, F06-A08, XC-F03-F04.1 |
| R09 | F03-A02, F06-A03, F06-A04, XC-F03-F01 |
| R10 | F08-A01 a F08-A07, F08-A10 |
| R11 | F02-A05, F03-A12, F03-A13, F03-A14, F03-A15, F05-A07, F10-A05, XC-F03-F02.3 |
| R12 | F03-A20, F09-A01 a F09-A07, XC-F09-F03 |
| R13 | F01-A05, F02-A08, F05-A01, F05-A03, F05-A04, F05-A05, F05-A09, F08-A09, F09-A08, F10-A07 |

### Fluxo do avaliador (18 passos)
| Passo | Critérios |
|---|---|
| 1 | F00-A01, XC-F01-F00 |
| 2 | F06-A01, F07-A01, F02-A04 |
| 3 | F02-A03, F05-A06 |
| 4 | F02-A04, F07-A01, F06-A01 |
| 5 | F01-A01, F06-A03, F06-A04 |
| 6 | F07-A02, XC-F07-F03, F03-A03 |
| 7 | F07-A08, F06-A05, XC-F06-F03 |
| 8 | F03-A05, F07-A03, XC-F03-F04.1, XC-F03-F04.2 |
| 9 | F10-A01, F10-A02, F09-A01, XC-F10-F03 |
| 10 | F08-A01, F08-A03, F08-A04, F08-A05, F09-A02, XC-F08-F03 |
| 11 | F05-A01, F05-A03, F05-A04, F08-A06, XC-F08-F05 |
| 12 | F03-A01, F03-A12, F05-A07, XC-FLX-01 |
| 13 | F06-A01, F07-A07, F03-A12, F10-A05, XC-FLX-01 |
| 14 | F03-A13, F08-A02, F08-A07, F09-A04, XC-F03-F04.3 |
| 15 | F07-A11, F03-A07, XC-FLX-02 |
| 16 | F07-A04, F07-A05, F07-A06 |
| 17 | F00-A02, F00-A03, F00-A05, F00-A06, XC-F01-F00 |
| 18 | verificação documental (spec, plano, contrato, relatórios, estado, README e PRs): entregável de governança, coberto pelo contrato de F00 e pelo fechamento da fase 6, não por critério de produto |

## 11. Revisão por testes e dados (feita no PRD)
- **Verificabilidade:** todo critério tem entrada, ação e saída observável por comando, HTTP ou conteúdo de página. Cada prazo declara sua origem (seção 7).
- **Superfície de verificação:** F02, F03 e F04 não têm tela nem rota pública nas waves 1 e 2. Cada uma deve poder ser exercida pelo avaliador por comando ou efeito observável, sem as features seguintes; como (rota só em perfil de teste, comando no container ou suíte separada do avaliador) é decisão da fase 2. O contrato de cada uma lista as chamadas.
- **Concorrência (R07):** um teste de uma execução não prova nada. F03-A07, F03-A08, F07-A11 e F10-A06 exigem repetição (20 a 50 rodadas) com eventos novos, contagem direta e amostragem do invariante durante a rajada, não só no final. Coincidências (F03-A14, F03-A15, F03-A25) são provocadas por barreira no teste, não por espera.
- **Dois níveis de gate:** o rápido roda a cada feature; o completo (tempo real, rodadas cheias) roda na main e no fluxo final (F00-A06).
- **Integridade dos dados:** ocupadas <= lotação em qualquer instante; o ingresso só muda conforme a tabela de estados; resposta do gateway nunca altera ingresso fora de `pending`; `checkedIn` vira verdadeiro uma só vez; valor pago congelado em centavos.
- **Seed:** idempotente e segura sob concorrência; credenciais na fonte única.
- **Rótulos:** na interface os rótulos em português; na API, os valores em inglês.

## 12. Riscos
| Risco | Mitigação |
|---|---|
| R07: compras simultâneas estouram a lotação | Critérios repetidos, com contagem direta e amostragem (F03-A07/A08, F07-A11, F10-A06); mecanismo em ADR da fase 2 |
| R03 x R07: reduzir lotação durante compras | F10-A01 vale por qualquer caminho e F10-A06 prova a corrida |
| R11: resposta tardia do gateway sobrescreve cancelamento; corrida entre cancelar e responder ou comprar | F03-A13, A14, A15; cartões 0003 e 0004 no fluxo |
| R11: efeito do cancelamento em 10 s depende de processo que pode falhar | Prazo verificado (F03-A12) e invariante final de "nenhum pendente ou confirmado" |
| Compra pendente perdida em reinício da aplicação | F03-A19 e F04-A08 exigem retomada sem guardar o cartão |
| API de parceiros com contrato fixo quebrada por mudança posterior | F07-A01 a A09 testam campo, status e erro; o gate roda toda mudança |
| Harness, seed e gates tratados como "depois" | F00 é a wave 0 (F00-A01 a A10) |
| Conflito de merge na página de gestão (wave 3) e em arquivos comuns | F05-A08 e F00-A10 |
| Teste lento pelos cartões de 30 a 40 s | Gate em dois níveis (F00-A06) e atraso fixável só em perfil de teste (F04-A06) |
| Número de cartão guardado ou registrado em log | F03-A22, F04-A08 |
| Reenvio de compra pela API cria dois ingressos | Aceito: o contrato fixo não tem chave de idempotência e cada requisição é uma compra (R06); a vitrine se protege em F06-A09 |
| Regressão entre features | Fluxo do avaliador completo na main, clone limpo, ao final |

## 13. Fora de escopo
Deploy e qualquer ambiente além do local; gateway real, e-mail e notificações; app mobile e qualidade visual; cadastro de organizador pelo produto; mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência de ingresso pelo participante; atualização em tempo real (recarregar a página basta); tratamento de fuso horário (usa-se datas com pelo menos um dia de folga); recuperação de senha; paginação e busca da vitrine; exclusão de evento; idempotência de compra na API de parceiros (contrato fixo).

## 14. Entregáveis de governança (sem feature)
README (com "Decisões" e PRs da wave), arquivo de estado e relatórios de avaliação são entregáveis da governança e do fechamento (passo 18), não de produto. Os ADRs da fase 2 alimentam a seção "Decisões" do README. Épicos e histórias não foram criados: cada feature já é uma unidade de entrega com critérios no PRD.
