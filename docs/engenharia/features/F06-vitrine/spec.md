# F06: Vitrine e Meus ingressos: spec

Dono: engenheiro. Origem: [PRD](../../../produto/prd.md) (F06-A01 a A09, XC-F06-F01 a F03), ADR [0006](../../../arquitetura/adr/0006-autorizacao-sessao.md), [0008](../../../arquitetura/adr/0008-convencoes-de-modulo.md), [0009](../../../arquitetura/adr/0009-tempo-fuso-e-dinheiro.md), [0013](../../../arquitetura/adr/0013-relogio-de-parede.md). Rotas, formulários, marcadores e textos: [contratos.md §6 e §13 a §15](../../../arquitetura/software/contratos.md). Esses textos não são repetidos aqui.

## 1. Objetivo
Dar ao visitante a vitrine e ao participante o cadastro, o login, a compra e "Meus ingressos". F06 é só apresentação: não grava dado próprio nem tem regra de domínio.

## 2. Escopo
Dentro (módulo `src/modules/storefront/`, `dependsOn: ['accounts', 'events', 'tickets']`, sem tabela, sem `api.ts`, sem `/internal`):
- `GET /` (assume a abertura do núcleo), `GET /events/:id`, `POST /events/:id/purchase`, `GET /my-tickets`, `GET|POST /signup`, `GET|POST /login`, `POST /logout`.

Fora: gestão (F05, que já aponta para `/login` e `/logout`), API de parceiros (F07), regras de conta, evento e ingresso (usadas só pelas `api.ts` de F01, F02 e F03). Nenhuma mudança em `src/core/`, em outro módulo ou em testes existentes.

## 3. Acesso
| Quem | `/` e `/events/:id` | `POST /events/:id/purchase` | `/my-tickets` |
|---|---|---|---|
| Visitante | 200; o evento publicado com vaga mostra o formulário | 303 `/login?next=/events/<id>` | 303 `/login?next=/my-tickets` |
| Participante | 200 | compra | 200, só os seus |
| Organizador | 200 sem formulário, com `organizer-notice` | 403 com `organizer-notice` | 403 com `organizer-notice` |

- Evento inexistente, rascunho, cancelado ou id fora do formato `[A-Za-z0-9_-]{1,64}`: no GET, o 404 de `core/not-found` para todos (o formato é conferido antes do banco). No POST de visitante ou organizador com id fora do formato, o mesmo 404.
- A checagem de Origin (403) é de F01 e vale para todos os POST de F06.
- Cadastro, login e logout funcionam com ou sem sessão. Login ou cadastro com sessão aberta encerra a sessão anterior.

## 4. Páginas
- Layout do núcleo, sem JavaScript, sempre com `Cache-Control: no-store` (a vitrine e "Meus ingressos" refletem a carga atual; voltar no navegador gera formulário novo).
- Cabeçalho: "Vitrine" sempre; visitante: "Entrar" e "Criar conta"; participante: "Meus ingressos" e "Sair"; organizador: "Meus eventos" e "Sair".
- **Vitrine:** `listOnSale()` mais `seatsFor()`; um `event-card` com `data-event-id` por evento (nome com link, data `dd/mm/aaaa hh:mm`, local, preço) e `sold-out` no esgotado. Não filtra data passada (o domínio não define encerramento de vendas).
- **Evento:** nome, data, local, preço; com vaga, `purchase-form` (`cardNumber`; `nonce` oculto só para participante); sem vaga, `sold-out` sem formulário.
- **Meus ingressos:** um `ticket` com `data-ticket-id` por ingresso, mais recentes primeiro, com `ticket-event`, `ticket-status` (rótulo da §6 do contrato de módulos), `ticket-code`, mais o valor pago.
- **Cadastro e login:** `next` válido vai em campo oculto e no link entre as duas páginas, de modo que quem se cadastra no meio da compra volta ao evento. No 422, nome e e-mail voltam preenchidos; a senha, nunca.
- Todo dado passa pelo `html` de `core/html`. O número do cartão nunca volta em resposta alguma, nem no formulário reexibido.

## 5. Compra e proteção de reenvio (F06-A09)
Ordem no POST, depois de Origin:
1. id fora do formato (404), visitante (303), organizador (403).
2. Consumo do `nonce`, **síncrono**, antes de qualquer `await`: é o que faz dois envios simultâneos criarem no máximo um ingresso.
3. `purchase({ channel: 'storefront', ... })` (F03 valida cartão, evento e vaga). Sucesso: 303 `/my-tickets`.

| Caso | Resposta (422, `form-error`) |
|---|---|
| `nonce` já usado | "Compra já enviada; veja Meus ingressos", com link |
| `nonce` ausente, desconhecido, expirado, de outro participante ou de outro evento, evento fora de venda | "Evento indisponível" |
| o mesmo, evento à venda | "Recarregue a página" |
| erro de `purchase` | texto da §15 |

- A página do 422 é a do evento como está agora (com `nonce` novo se houver vaga, ou `sold-out`). Se o evento não está publicado, é uma página genérica, sem nome nem dado dele (um rascunho não vaza).
- O `nonce` consumido **não** é devolvido, nem quando a compra falha: com erro inesperado o commit pode ter ocorrido. Para tentar de novo, usa-se o formulário que acompanha a resposta.
- SQLSTATE `57014` ou `55P03` que escape de `purchase` (já repetida uma vez por F03): 503 "tente de novo" (ADR 0013 item 3).
- O cartão segue como veio, sem aparar nem retirar espaços: a regra é a de F03, igual nos dois canais.

**Armazém de nonces** (em memória do processo, `domain/nonces.ts`): 128 bits aleatórios, preso a participante e evento; um uso; expira em 10 min por `performance.now()`; consumidos lembrados por mais 10 min; teto de 10 000 pendentes, descartando o mais antigo (o descartado só rende "Recarregue a página"). Só participante recebe `nonce`: visitante anônimo não enche a memória. Reinício perde tudo: o envio é rejeitado, nunca duplicado. Vale para um processo, que é a topologia do produto (ADR 0001).

## 6. `next` (sem redirecionamento aberto)
Aceito só se começar com `/`, o segundo caractere não for `/`, tiver até 512 caracteres, todos ASCII visíveis (0x21 a 0x7E), sem `\`. É mais estrito que o contrato do módulo (§6) porque navegadores tratam `\` como `/` e ignoram tabulação e quebra de linha: `/\evil.example` e `/<tab>/evil.example` sairiam do site. `next` recusado é como ausente.

## 7. Decisões de interpretação
1. **Organizador:** 403 com `organizer-notice` na compra e em "Meus ingressos"; na página do evento, 200 com o aviso e sem formulário.
2. **Textos e marcadores novos** (entram por registro, contratos §14): `organizer-notice` ("Organizadores não compram ingressos. Entre com uma conta de participante.").
3. **Leitor de formulário próprio:** o de F05 não é exportado e a fronteira de módulos proíbe importá-lo. Mesmo comportamento: vale o primeiro valor de campo repetido; bytes nulos são removidos.

## 8. Critérios
Mapeamento em [contrato.md](contrato.md).
