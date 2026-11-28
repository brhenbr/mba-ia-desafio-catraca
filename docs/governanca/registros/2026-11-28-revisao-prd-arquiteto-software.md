# Revisão do PRD pela arquitetura de software
- **De → Para:** arquiteto-software → product-owner
- **O quê:** 14 achados sobre `docs/produto/prd.md` (fronteiras, Provê/Consome, ciclos escondidos, conflito de merge, estados, cancelamento x gateway, prazos, critérios cross-feature), cada um com proposta de ajuste.
- **Por quê:** a divisão em features só vale se os contratos entre elas forem definíveis e se os critérios cross-feature provarem o encontro. Alguns acoplamentos reais não estão nas tabelas.
- **Para quê:** o PO decide quais ajustes entram no PRD antes da fase 2 (contratos, sequências e ADRs). Nada foi editado no PRD.
- **Como:** lente de arquitetura sobre `docs/produto/prd.md` e `docs/governanca/registros/2026-11-28-prd-divisao-features.md`, conferidos com R01 a R13, a API de parceiros e os 18 passos do enunciado (consultado fora do repositório, sem cópia).
- **Pendências:** decisão do PO sobre os achados A1 a A4 (bloqueiam a fase 2). Os demais podem ser absorvidos pela arquitetura sem mudar o PRD, quando indicado.

Severidade: **Crítico** (o produto falha no fluxo do avaliador ou o PRD é inconsistente), **Alto** (contrato indefinível ou risco forte de retrabalho), **Médio**, **Baixo**.

## Resumo
| # | Sev. | Achado |
|---|---|---|
| A1 | Crítico | Cancelamento: o elo F02→F03 não existe no grafo; ingresso pendente pode terminar `refunded` em vez de `cancelled` |
| A2 | Crítico | R03 entre F10, F02 e F03 é uma checagem seguida de escrita (TOCTOU); a invariante não tem dono |
| A3 | Crítico | Contrato F03↔F04 indefinido; retomada após reinício (F03-A18) conflita com "não guardar o cartão" |
| A4 | Crítico | Prazo de 5 s sem margem: gateway pode responder em 5 s e F03 ainda precisa gravar |
| A5 | Alto | Consome incompleto: faltam vagas disponíveis, "Meus ingressos", identidade do comprador e busca por código |
| A6 | Alto | Wave 3: pontos reais de conflito (registro de seções, rotas, guarda, migrações, bootstrap); F05-A08 não é verificável na wave 2 |
| A7 | Alto | Posse do evento (R13) só na camada de tela; F02 precisa receber o ator |
| A8 | Médio | Base de tempo do prazo de 10 s ambígua; falta gancho de teste para F03-A14 |
| A9 | Médio | F00 não provê executor de tarefas em segundo plano |
| A10 | Médio | Máquinas de estado incompletas (check-in x estornado, publicar com data vencida) |
| A11 | Médio | Lacunas e imprecisões nos critérios cross-feature |
| A12 | Médio | Provê/Consome descrevem capacidades, não contratos; erros e precedência sem dono |
| A13 | Baixo | F10 é fina; F03-A07/A08/A14 têm custo alto nos gates |
| A14 | Baixo | Cartão em log e nas respostas: critério só verificável por teste de segurança |

## Estados de referência (proposta para o PRD citar, sem duplicar)

```mermaid
stateDiagram-v2
  [*] --> rascunho: criar (R01)
  rascunho --> publicado: publicar (dono)
  publicado --> cancelado: cancelar (dono, irreversível, R11)
  rascunho --> rascunho: editar
  publicado --> publicado: editar (R01, R03)
  cancelado --> cancelado: nada é aceito
```

```mermaid
stateDiagram-v2
  [*] --> pending: compra aceita (vaga reservada, R05 R06)
  pending --> confirmed: gateway aprova E evento não cancelado
  pending --> declined: gateway recusa E evento não cancelado (libera vaga)
  pending --> cancelled: evento cancelado
  confirmed --> refunded: evento cancelado
  declined --> [*]
  cancelled --> [*]
  refunded --> [*]
  note right of confirmed: checkedIn: false para true uma única vez, só em confirmed
```
Vagas ocupadas = `pending` + `confirmed`; todos os outros estados são terminais e não ocupam vaga.

---

## A1 (Crítico) Cancelamento: o elo F02→F03 está fora do grafo e a corrida deixa o ingresso no estado errado
**Evidência.** F02 "decide o estado do evento", F03 "decide o efeito do cancelamento no ingresso", F05 "faz a ação". Nenhuma tabela diz **quem aciona F03** quando F02 cancela: F02 não consome F03 (propositalmente), F05 não consome F03. O XC-F03-F02 testa o encontro, mas a aresta que o executa não existe. É um acoplamento escondido, dos que o princípio da seção 3 diz não haver ("todo acoplamento que restou está nas tabelas").

**Corrida (R11, passos 12 a 14).** Se o cancelamento é só `UPDATE evento` e um varredor atualiza os ingressos depois, um ingresso `pending` cuja resposta do gateway chega **entre** o cancelamento e a varredura vira `confirmed` e depois `refunded`. O esperado é `cancelled`. F03-A14 pede exatamente "conforme o estado no instante do cancelamento", mas nenhum contrato obriga a resolução a olhar o estado do evento. A condição `WHERE status='pending'` sozinha não basta: o ingresso ainda é `pending` nessa janela.

**Proposta.**
1. Cancelar passa a ser **uma transação**: F02 grava `cancelado` e publica um evento de domínio `EventCancelled` por **outbox na mesma transação**. F03 se registra como assinante na raiz de composição (F02 não importa F03: a dependência é invertida e o grafo continua sem ciclo). Documentar a aresta F02 ⇒ F03 como "evento de domínio" na tabela Provê/Consome (F02 provê, F03 consome).
2. Tratamento do evento em F03: um único `UPDATE ... SET status = CASE WHEN status='pending' THEN 'cancelled' ELSE 'refunded' END WHERE event_id=? AND status IN ('pending','confirmed')`, idempotente.
3. **Resolução do gateway verifica o evento no mesmo comando**: `UPDATE ticket SET status=? WHERE id=? AND status='pending' AND NOT EXISTS (evento cancelado)`. Se não casar, não faz nada. Assim a corrida fecha mesmo antes do passo 2 rodar.
4. Compra e cancelamento serializam pela linha do evento (compra lê o evento com trava de leitura; cancelar com trava de escrita). Nenhum ingresso nasce depois do instante do cancelamento.
5. Varredor periódico (reconciliação, já previsto em riscos) fica como rede de segurança, não como mecanismo principal. Tira o prazo de 10 s do caminho feliz (ver A8).

Sequência proposta:
```mermaid
sequenceDiagram
  participant Org as Organizador (F05)
  participant E as F02 Eventos
  participant T as F03 Ingressos
  participant G as F04 Gateway
  Org->>E: cancelar(eventId, ator)
  E->>E: tx: estado=cancelado + outbox EventCancelled
  E-->>Org: ok
  E--)T: EventCancelled (assinante, mesma tx ou worker)
  T->>T: pending→cancelled, confirmed→refunded (idempotente)
  Note over G,T: resposta tardia do gateway
  G--)T: resultado(authId)
  T->>T: UPDATE ... WHERE status='pending' E evento não cancelado (0 linhas: ignora)
```
Acrescentar um XC "F05 cancela pela tela, F03 reflete" (A11).

## A2 (Crítico) R03: checagem e escrita em features diferentes
**Evidência.** A nota de coesão move a regra "lotação não menor que ocupadas" para F10 "para F02 não consumir F03". F10 chama F02 (editar) e lê F03 (ocupadas): duas chamadas, sem transação comum. F10-A06 exige que a redução e a compra simultâneas nunca deixem ocupadas > lotação, o que a composição "ler ocupadas, depois editar" não garante (TOCTOU). Além disso, F02 expõe "editar lotação" sem a regra: qualquer outro chamador (F05, um teste, futura feature) quebra R03 sem erro. A invariante não tem dono.

**Proposta.** A reserva (F03) e a mudança de lotação precisam ler/escrever sob a **mesma trava da linha do evento**. Duas opções; recomendo a primeira:
- (a) F03 provê a operação `changeCapacity(eventId, newCapacity)` (ou um *guard* transacional `assertCapacityAtLeastOccupied(tx, eventId, n)`) executada dentro da transação de F02 via porta injetada; F02 define a porta (`CapacityGuard`) e F03 a implementa. F02 continua sem importar F03 (inversão), mas a regra e a trava ficam juntas e **valem para qualquer chamador**.
- (b) Mover a posse de R03 para F03 (que já é dono de "ocupadas") e F10 só chama F03. Mais simples, mas F03 passa a editar um campo de F02.

Em qualquer caso: F02-A03/A07 e F10-A01..A06 devem apontar para o mesmo contrato; F10-A06 vira critério do contrato da porta, não só da tela. O ADR do mecanismo de trava fica com o arquiteto de dados, mas o PRD precisa dizer que a trava é por evento e compartilhada por compra, cancelamento e edição de lotação.

## A3 (Crítico) Contrato F03↔F04 indefinido e conflito com a retomada após reinício
**Evidência.**
- F04 "provê autorização assíncrona". Assíncrona como? Callback, promessa em processo, polling? É módulo ou serviço (F04-A07 fala de "chamada para a rede externa")? Não dá para escrever o contrato de F03 nem os testes de XC-F03-F04 sem isso.
- F03-A18 exige que um ingresso pendente chegue a `confirmed/declined` após reinício. Atrasos em memória (timers) morrem com o processo. Para reemitir a autorização depois do reinício seria preciso ter guardado o número do cartão, o que o risco da seção 11 proíbe.
- "F04 não conhece ingressos" e "F04 tem estado próprio" não combinam: sem estado ele não sobrevive a reinício.

**Proposta.**
- F04 provê dois verbos: `authorize(card) -> authorizationId` e `result(authorizationId) -> {pending | approved | declined}`. Em `authorize`, F04 decide o resultado e o instante (`resolveAt`) a partir do final do cartão, grava **só** `{authorizationId, last4Decision, resolveAt, result}` (sem PAN) e devolve o id. F03 guarda o `authorizationId` no ingresso.
- Entrega do resultado por **polling durável do trabalhador de F03** (`resolveAt <= now()`), não por callback em memória: sobrevive a reinício (F03-A18), não exige o PAN e não serializa (F04-A07: cada autorização tem o seu `resolveAt`).
- PAN: validado (16 dígitos) em F03 e passado a F04 uma vez; nunca persistido nem logado (A14).
- Atualizar F04: "recebe cartão e devolve resultado" para "recebe cartão, devolve id; resultado consultável". F04-A07 ganha "inclusive após reinício do processo".

## A4 (Crítico) Prazo de 5 s sem margem
**Evidência.** O gateway responde "entre 2 e 5 s" e o critério (passos 5 e 8, F06-A03, XC-F03-F04) é "confirmado em até 5 s". Se F04 sorteia 5,0 s e F03 ainda tem latência de polling e gravação, o fluxo estoura. O mesmo vale para recusa (F06-A08).
**Proposta.** O PRD fixa que o **padrão de F04 sorteia dentro de uma faixa interna mais estreita** (sugestão 2,0 a 4,0 s, contida em "2 a 5 s" do brief) e que o trabalhador de F03 consulta a cada ≤ 250 ms. Margem alvo: p100 total ≤ 4,5 s. F04-A01/A02/A05 mudam o limite superior de verificação para a faixa interna, mantendo o limite do brief como teto. A medida "a partir da resposta da compra" (seção 7) precisa dizer: o instante de partida é o recebimento da resposta 202 pelo cliente. Os cartões lentos (30 a 40 s) não precisam de margem, mas o passo 12 exige que 0003 ainda esteja pendente aos 30 s: mínimo da faixa lenta deve ser ≥ 30 s sem sobra negativa por polling.

## A5 (Alto) Consome incompleto: dependências reais fora das tabelas
| Quem usa | Precisa | Hoje |
|---|---|---|
| F06, F07 | vagas disponíveis por evento (F07-A01, F06-A05); lista com vários eventos pede versão em lote (evita N+1) | F03 provê, mas F06/F07 consomem só "compra e consulta" |
| F06 | listar ingressos de um participante ("Meus ingressos", R09) | **F03 não provê**; falta a operação e o vínculo ingresso→participante |
| F03 | identidade do comprador: `participantId` (vitrine) ou `buyerEmail` (parceiro) | F03 não consome F01, mas guarda a FK de conta: dependência escondida F03→F01 |
| F08 | busca ingresso por (código, evento) distinguindo "inexistente" de "de outro evento" (R10.1 trata os dois igual) | F03 provê "ingresso por código"; precisa do par e de retorno discriminado |
| F08 | `markCheckIn` devolve motivo (`notConfirmed`, `alreadyUsed`, `ok`) para a mensagem R10 | F03 só diz "marcação de uso único" |
| F03 | preço, lotação, estado do evento lidos **sob trava** na mesma transação da reserva | F02 "provê leitura"; precisa de leitura transacional |

**Proposta.** Acrescentar essas linhas a Provê/Consome (ou delegar a lista completa a `docs/arquitetura/contratos/`, ver A12) e decidir o vínculo ingresso→participante: F03 grava `buyerRef` opaco (`participant:<id>` ou `partner:<email>`) e provê `listByBuyer(ref)`; F01 só valida que a sessão existe, sem F03 importar F01. Atualizar o grafo se for aceita a aresta F01→F03 como dado (id) e não como código.

## A6 (Alto) Wave 3: onde o conflito de merge realmente acontece
O PRD prevê "um ponto de extensão por seção" (F05-A08) mas não o define. Os pontos de colisão, em ordem de probabilidade:
1. **Registro das seções** (lista/array/rotas que F08, F09 e F10 precisam editar no mesmo arquivo). Proposta: F05 define uma convenção por **descoberta de pastas**: `modules/management/sections/<nome>/` com um manifesto (`id`, `ordem`, `rotas`, `render`). Acrescentar seção = acrescentar pasta; ninguém edita arquivo comum. O F05 entrega uma seção de exemplo "vazia" na wave 2 para provar a convenção.
2. **Guarda de dono** (R13). Hoje F08-A09, F09-A07 e F10-A07 repetem a mesma checagem. Proposta: um *middleware* de F05 aplicado a **todas** as rotas sob `/eventos/:id/gestao/*`, que entrega `event` e `organizer` já autorizados ao manipulador da seção. Seção nova herda a guarda e não consegue esquecê-la. Critério único em F05; XC-F08-F05/F09-F05/F10-F05 continuam como prova de herança.
3. **Namespace de rotas por seção** (`.../gestao/checkin`, `.../gestao/painel`, `.../gestao/edicao`): sem rota compartilhada, sem colisão de formulário.
4. **Migrações**: wave 3 não deveria criar tabelas (check-in é coluna de F03). Regra de arquitetura: migração só em F00..F04; wave 3 não adiciona migração. Em caso de necessidade, nome com carimbo de tempo, nunca numeração sequencial.
5. **Bootstrap, router raiz, `package.json`, rótulos/i18n, helpers de teste e seed**: F00 provê auto-registro por módulo (pasta = módulo) e arquivos de rótulos por módulo; F00 fixa a estrutura `modules/<feature>/`.
6. **Layout/navegação da página de gestão**: F05 entrega o layout com menu gerado do manifesto.

Verificabilidade de F05-A08: com F08/F09/F10 ausentes, o critério não é testável na wave 2. Reescrever: "dada uma seção de exemplo com manifesto, quando coloco a pasta sem alterar nenhum arquivo existente, a seção aparece sob a guarda de dono e com a rota própria". Passa na wave 2 e vira regressão para a 3.

Sobre a prova de paralelismo: a wave 1 tem conflito mínimo, como o PO indicou, mas só se F00 já fixar o auto-registro; senão os três PRs batem no bootstrap. É aceitável escolher a wave 3 para a prova (conflito faz parte do jogo), desde que A6.1 a A6.3 existam.

## A7 (Alto) Posse do evento (R13) só na tela
F05-A05, F08-A09, F10-A07 testam "envio direto negado". Se F02 aceita `publish(eventId)` sem ator, a defesa existe só na camada de tela, e cada chamador novo (F07, F10, um job) pode esquecê-la. **Proposta:** as operações mutáveis de F02 recebem `actorOrganizerId` e verificam o dono (erro `not_owner`, sem vazar existência: a tela mostra a mesma resposta de "não encontrado"). A guarda de F05 (A6.2) fica como defesa de leitura e de rota. F02-A08 amplia: "operação com ator que não é o dono é rejeitada e nada muda". F01 provê o identificador do organizador (F01-A06, já existe).

## A8 (Médio) Prazo de 10 s: base de tempo e testabilidade
- A seção 7 diz "tempos medidos a partir da resposta da compra", mas o prazo de 10 s de R11 conta a partir do **cancelamento**. Escrever: "10 s a partir da resposta da ação de cancelar". F03-A12 e XC-F03-F02 devem usar essa base.
- Com A1 o efeito é transacional (milissegundos); o varredor só cobre falha. Manter o prazo como verificação e acrescentar: **depois que o varredor roda, nenhum ingresso do evento está em `pending` ou `confirmed`** (invariante verificável, independente do prazo).
- F03-A14 exige "atraso do gateway ajustado para coincidir". F04-A06 só reduz atrasos por variável. Acrescentar a F04 um gancho de teste: atraso fixo por chamada (ex.: variável com valor em ms por final de cartão) e/ou relógio injetável. Sem isso, A14 não é determinístico. A variável fica ausente no modo padrão (já exigido).

## A9 (Médio) F00 sem executor de tarefas em segundo plano
F03 precisa de um *worker* (trabalhador) durável e F00 não o provê. Sem ele F03 inventa um e a derrubada (F00-A02) pode deixar processo vivo. **Proposta:** F00 provê (1) o modelo de processos (uma aplicação + um trabalhador no mesmo contêiner ou contêiner separado, decisão do ADR de solução), (2) um registro de tarefas periódicas/pollers por módulo, (3) desligamento ordenado coberto por F00-A02. Adicionar a F00 critério de "trabalhador sobe e desce com o produto" e a F03 "retoma pendentes ao subir".

## A10 (Médio) Máquinas de estado: lacunas
- **Check-in x estornado.** Ingresso confirmado e usado, depois evento cancelado: vira `refunded` e `checkedIn` permanece `true`? O painel deve mostrar Check-ins 0 (definição: confirmados com check-in) e a API devolver o valor real. Escrever no PRD: `checkedIn` não é limpo; contagem de Check-ins filtra `status = confirmed` (F09 e F03-A19 já sugerem, mas não afirmam).
- **Corrida entre check-in e cancelamento.** F08 lê o estado, depois chama `markCheckIn`; se o cancelamento intervém, o retorno será `notConfirmed`. F08 deve, nesse caso, reler o evento e exibir "Evento cancelado" (R10.2 antes de R10.3). Acrescentar a F08-A07 a variante simultânea.
- **Publicar com data já vencida.** R01 só valida criar e editar. Rascunho antigo com data passada pode ser publicado? Decidir: publicar revalida a data (recomendado, pois a data futura é invariante de "à venda"). Se sim, F02-A03 e F02-A04 precisam disso.
- **Editar evento publicado com data já passada** (só o preço): R01 "ao editar" rejeita? Decidir: valida a data apenas se ela foi alterada. O fluxo só usa datas distantes, mas o contrato precisa estar escrito.
- **Cancelar rascunho** já está bem coberto (F02-A06). Cancelar duas vezes: rejeita sem efeito (F02-A05).

## A11 (Médio) Critérios cross-feature: o que falta e o que não é verificável
Faltantes ou frágeis:
1. **Falta XC "F05 cancela pela tela, F03 reflete"** (passo 13): o caminho completo hoje não tem aresta, logo não tem XC. Com A1 ele fica entre F05 e F03 via F02.
2. **Falta XC de F03→F06 e F03→F07 para vagas disponíveis em lote** (A5) e para `listByBuyer`.
3. **XC-F03-F02** mistura 3 coisas (leitura de preço/lotação, recusa após cancelar, efeito em 10 s, rascunho). Separar em XCs atômicos; hoje uma falha não aponta o elo. O mesmo em XC-F03-F04 (mistura F04, F02 e cancelamento).
4. **XC-F06-F02** "some em segundos": trocar por "na próxima carga da página, após a resposta de cancelar" (o cancelamento é transacional, A1).
5. **XC-F10-F02** testa vitrine e API, que são F06 e F07: a aresta F10→F06/F07 não existe. Ou o critério sai (F02 já entrega a leitura nova) ou ganha uma aresta de verificação. Recomendo mover a parte da vitrine/API para XC-F06-F02/XC-F07-F02 ("preço editado aparece").
6. **XC-F08-F05 e XC-F09-F05** verificam presença da seção; o essencial (herança da guarda) fica melhor como critério de F05 (A6.2) e XC por seção.
7. **Passo 18** sem critério de produto: ok, mas o contrato de F00 deve ser dono explícito (já dito).
8. **Responsável pelo contrato** "a feature consumidora": quando a consumidora está na wave seguinte (F03 consome F02, mas XC-F03-F02 só roda na wave 2), o XC fica sem execução na wave 1. Dizer em que wave cada XC é executado (no gate de saída da wave da consumidora).
9. **F03-A18** (reinício) precisa de procedimento de teste: matar o processo, subir e aguardar `resolveAt`. Especificar.

## A12 (Médio) Provê/Consome são capacidades, não contratos
Para cada linha "provê: X" é preciso assinatura, entrada, saída, erros e invariantes. Hoje F07-A09 define a precedência dos erros mas **não diz quem a implementa**: F07 valida chave e corpo, F03 valida cartão (F03-A11) e e-mail (?), evento e vaga. O resultado é validação duplicada e precedência partida em duas features.
**Proposta.**
- Criar `docs/arquitetura/contratos/` com um arquivo por porta (F02, F03, F04, F01, F05-seção), em português, com TypeScript/Mermaid só como notação. O PRD referencia, não duplica.
- Em F03 `purchase(eventId, buyerRef, cardNumber)` devolve união discriminada `{ok: ticket} | invalid_card | event_not_available | sold_out`, com precedência **evento → cartão → vaga** definida dentro de F03. F07 valida chave (1º) e corpo/e-mail (2º, 422) e apenas **traduz** os códigos; F06 traduz para telas. Assim cada canal não reimplementa regra.
- Cartão: a validação "16 dígitos" fica em F03 (cobre os dois canais), e F07 só garante que o campo existe, evitando divergência entre o 422 da API e a recusa da vitrine.
- Códigos e IDs: `ticketId` e `eventId` strings opacas com prefixo (`tkt_`, `evt_`), geradas por F03/F02; código de 8 caracteres único por restrição de unicidade no banco e geração com nova tentativa (F03-A02).

## A13 (Baixo) Cohesão de F10 e custo dos critérios de concorrência
- F10 é uma seção de tela sobre regras que moram em F02/F03. Com A2 ela fica ainda mais fina (formulário + chamada à porta). Pode permanecer feature própria pela paralelização, mas o PRD deve dizer que **não contém regra de negócio**; F10-A01..A06 viram critérios do contrato da porta (F02/F03) e F10 testa só a tela e a guarda.
- F03-A07 (20 rodadas), F03-A08 (50 compras com amostra a 100 ms), F10-A06 (50 vezes) e F07-A11 rodam em gates. Se cartões lentos forem usados, a duração explode. Recomendo no PRD: rajadas dos gates usam o gancho de atraso curto (A8) e pelo menos uma execução completa com o modo padrão fica no fluxo final, não nos gates.
- Wave 3 com 5 branches: não há mais de 3 ou 4 revisores úteis ao mesmo tempo. Aceitável, mas F06 e F07 poderiam começar na wave 2 com uma implementação falsa (*fake*) de F03 gerada do contrato, se a wave 2 atrasar.

## A14 (Baixo) Cartão em log e em respostas
A mitigação é "sem registro em log (a verificar nos testes de segurança)". Tornar verificável pelo critério: "dada uma compra com cartão 4000000000000001, quando inspeciono logs da aplicação e as tabelas, então a cadeia de 16 dígitos não aparece (aparecem no máximo os 4 últimos)". Entra em F03 (cada canal) e em F04 (A3). Respostas da API também não ecoam o cartão (F07-A02 já fixa os campos, basta citar).

---

## Contratos mínimos sugeridos (resumo; o detalhe vai para a fase 2)
| Porta | Dono | Operações principais | Erros |
|---|---|---|---|
| `EventPort` | F02 | `create`, `edit(actor)`, `publish(actor)`, `cancel(actor)`, `get`, `listOnSale`; leitura sob trava em transação; publica `EventCancelled` | `not_owner`, `invalid_date`, `invalid_capacity`, `invalid_price`, `not_editable`, `capacity_below_occupied` |
| `TicketPort` | F03 | `purchase`, `getById`, `findByCodeInEvent`, `listByBuyer`, `seatsFor(eventIds[])`, `counts(eventId)`, `markCheckIn`, `guardCapacity` | `invalid_card`, `event_not_available`, `sold_out`, `not_found`, `not_confirmed`, `already_used` |
| `GatewayPort` | F04 | `authorize(card) -> id`, `result(id)` | `invalid_card` |
| `SessionPort` | F01 | `current() -> {role, id?}`, `returnTo` | n/a |
| `SectionManifest` | F05 | `id`, `order`, `routes`, `render(ctx{event, organizer})` | `not_found` (guarda) |

## Definition of Ready (quem recebe confere)
- [x] Objetivo e critérios de aceite claros
- [x] Entradas disponíveis por caminho de arquivo
- [ ] Dependências resolvidas (decisões A1 a A4 pendentes do PO)

## Definition of Done (quem entrega confere)
- [x] Critério de saída atendido (achados numerados por severidade, com proposta)
- [x] Artefato no lugar certo, sem duplicar informação
- [ ] Documentação e testes atualizados (PRD não editado; cabe ao PO)
- [ ] Estado atual do acordo atualizado (cabe à governança)
