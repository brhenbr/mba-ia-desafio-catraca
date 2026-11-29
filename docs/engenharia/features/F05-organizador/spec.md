# F05: Área do organizador e página de gestão: spec

Dono: engenheiro. Origem: [PRD](../../../produto/prd.md) (F05-A01 a A09, XC-F05-F01, XC-F05-F02), ADR [0006](../../../arquitetura/adr/0006-autorizacao-sessao.md), [0008](../../../arquitetura/adr/0008-convencoes-de-modulo.md), [0009](../../../arquitetura/adr/0009-tempo-fuso-e-dinheiro.md), [0013](../../../arquitetura/adr/0013-relogio-de-parede.md). Contrato do módulo, formulários, marcadores e textos: [contratos.md §5, §13, §14 e §15](../../../arquitetura/software/contratos.md).

## 1. Objetivo
Dar ao organizador a interface sobre os próprios eventos (listar, criar, publicar, cancelar), a página de gestão com URL própria, a **guarda única** de dono (R13) e o ponto de extensão por seção que F08, F09 e F10 usam em paralelo na wave 3 sem editar arquivo existente.

## 2. Escopo
Dentro (módulo `src/modules/manage/`, `dependsOn: ['accounts', 'events']`, sem tabelas):
- Rotas `GET /manage`, `GET|POST /manage/events/new`, `GET /manage/events/:eventId`, `POST .../publish` e `.../cancel`.
- Guarda, `ctx.manage` (`addSection`, `renderPage`), `getManageApi` e a seção de exemplo.

Fora: telas de cadastro, login e logout (F06); regras do evento (F02, usadas por `events/api.ts`); edição (F10), check-in (F08) e painel (F09); ingressos (F03). Nenhuma mudança em `src/core/`.

## 3. Acesso
| Quem | `/manage` e `/manage/events/new` | `/manage/events/:eventId` e tudo abaixo |
|---|---|---|
| Visitante | 303 `/login?next=<caminho>` | 303 `/login?next=<caminho>` em GET e HEAD; nos demais métodos, `next` é a página do evento |
| Participante | 404 de `core/not-found` | 404 de `core/not-found` |
| Outro organizador | vê só o que é seu | 404 de `core/not-found`, igual ao de evento inexistente |
| Dono | 200 | 200 |

- A guarda é uma só função, usada como `preHandler` em cada escopo guardado: o das rotas de evento de F05 e o de **cada** seção. O escopo é criado por F05, então a seção não tem como ficar fora dele.
- Rota inexistente sob o prefixo responde o 404 do núcleo para todos.
- Id que não tem o formato de identificador (`[A-Za-z0-9_-]`, até 64) é 404 sem consultar o banco (evita erro 500 com byte nulo).
- A checagem de Origin (403) é de F01 e roda antes da guarda.
- Defesa em profundidade: `publishEvent` e `cancelEvent` recebem `actor.id` e conferem o dono de novo.
- O login em si é de F06 (`/login`), ainda inexistente: até lá o destino do 303 responde 404, e a sessão para verificação vem de `/internal/accounts/login`.

## 4. Páginas
- Cabeçalho comum das páginas de F05: links "Meus eventos" (`/manage`) e "Vitrine" (`/`) e o botão "Sair" (`POST /logout`, rota que F06 entrega). Layout do núcleo, sem JavaScript.
- **Lista** (`/manage`): só os eventos do ator (`listOwnedEvents`), um `event-card` com `data-event-id` por evento (nome com link, estado, data, local) e o link para criar.
- **Criação:** campos `name`, `location` (vira `venue`), `startsAt` (`datetime-local`, `-03:00`), `capacity`, `price`. Sucesso: 303 com `Location: /manage/events/<id>`. Erro: 422 com `form-error` (textos da §15) e os valores enviados. Validação é toda de F02: a rota só converte tipos (texto não inteiro em `capacity` vira `NaN`; data mal formada vira data inválida). Bytes nulos são removidos dos campos na leitura do formulário.
- **Gestão:** nome, local, data (`dd/mm/aaaa hh:mm`, `-03:00`), lotação, preço (`formatReais`), `event-state` (rascunho, publicado, cancelado); `publish-form` só em rascunho; `cancel-form` só em publicado; depois as seções disponíveis, cada uma em `<section data-testid="section" data-section-id="<id>">` com o título.
- **Publicar e cancelar:** 303 para a página; `invalid_state` ou `invalid_start`: 422 com a página atual e `form-error`; `not_found`: 404.
- SQLSTATE `57014` ou `55P03` em criar, publicar ou cancelar: 503 com página "tente de novo" (ADR 0013 item 3).
- Todo dado passa pelo `html` de `core/html` (escape automático); não há `raw` com dado de usuário.

## 5. Ponto de extensão (contrato §5)
- `register()` de F05 atribui `ctx.manage`; quem estende declara `dependsOn: ['manage', ...]` e chama `getManageApi(ctx).addSection(...)` no próprio `register()`.
- `addSection` valida: id `^[a-z][a-z0-9-]{0,39}$`, diferente de `publish` e `cancel` (rotas de F05), não repetido, e chamada antes da aplicação ficar pronta. Violação lança erro e derruba a subida.
- Ordem na página: `order` (padrão 100), empate por id. `isAvailable(evento)` falso esconde a seção (sem invólucro). As **rotas** de uma seção indisponível continuam registradas e guardadas: quem recusa a ação é a seção (e a operação do dono), o que permite à edição responder "Evento cancelado".
- `routes(scope)` recebe um escopo com prefixo `/manage/events/:eventId/<id>`, já com a guarda e o leitor de formulário `application/x-www-form-urlencoded` (corpo vira objeto de textos). `path: '/'` registra a própria raiz da seção (`prefixTrailingSlash: 'no-slash'`).
- Nos manipuladores e em `render`, a requisição é um `ManageRequest` (`req.actor` organizador e `req.managedEvent`).
- `renderPage(req, reply, { status, sectionId, fragment })` relê o evento pelo dono (sumiu: 404), desenha a página inteira com o fragmento no lugar da seção; se a seção está indisponível, o fragmento vai ao topo sem invólucro. `sectionId` desconhecido é erro de programação.
- **Seção de exemplo** (`id example`, ordem 900): mostra um formulário com o campo `note`; `POST .../example` responde 200 via `renderPage` repetindo o texto (`data-testid="example-echo"`) ou 422 (`form-error` "Informe o texto") se vazio. Não grava nada. É o modelo para F08, F09 e F10.

## 6. Decisões de interpretação
1. **Um escopo guardado por seção**, em vez de um único plugin Fastify com o prefixo: o contrato descreve o comportamento (mesmo `preHandler` antes de qualquer manipulador) e este arranjo não depende da ordem em que o Fastify carrega os plugins em relação aos `register()` dos módulos seguintes. A função da guarda é única.
2. **`next` sem query string:** só o caminho local; sempre começa com `/manage`.
3. **Marcadores e texto novos** (só da seção de exemplo): `example-form`, `example-echo`, "Informe o texto". Entram por registro (contrato §14).
4. **Botão "Sair" no cabeçalho** aponta para a rota de F06.

## 7. Critérios
Mapeamento em [contrato.md](contrato.md).
