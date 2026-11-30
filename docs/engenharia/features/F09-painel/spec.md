# F09: Painel: spec

Dono: engenheiro. Origem: [PRD](../../../produto/prd.md) (F09-A01 a A08, XC-F09-F03, XC-F09-F05), ADR [0006](../../../arquitetura/adr/0006-autorizacao-sessao.md), [0008](../../../arquitetura/adr/0008-convencoes-de-modulo.md), [0009](../../../arquitetura/adr/0009-tempo-fuso-e-dinheiro.md), [0010](../../../arquitetura/adr/0010-contratos-entre-modulos.md). Operação, tipo, mapeamento, seção e marcadores: [contratos.md §5, §9 e §14](../../../arquitetura/software/contratos.md), que não se repetem aqui.

## 1. Objetivo
Mostrar ao organizador dono, numa seção da página de gestão, os seis números de R12. F09 não grava nada e não tem regra de ingresso própria: contagens e receita são de F03 (`summary`), vagas pela fórmula de F03 (`seatsOf`).

## 2. Escopo
Módulo `src/modules/dashboard/` (`dependsOn: ['events', 'tickets', 'manage']`), sem tabela, migração, seed nem rota `/internal`.

| Arquivo | Conteúdo |
|---|---|
| `index.ts` | liga o pool do app e registra a seção por `getManageApi(ctx).addSection` |
| `api.ts` | `getDashboard(actorId, eventId)` (contratos §9) |
| `domain/dashboard.ts` | dono e mapeamento dos seis números sobre portas injetáveis (sem banco) |
| `domain/runtime.ts` | pool do app usado por `api.ts` |
| `section.ts` | seção e a rota GET |
| `views/fragment.ts` | rótulos, marcadores e formatação |

Fora: qualquer mudança em `src/core/` ou em outro módulo.

## 3. Comportamento

### 3.1 Um instantâneo
Contratos §9 prevê `getOwnedEvent` e depois uma chamada a `summary`. Em `READ COMMITTED`, cada instrução vê o que estiver comitado naquele momento, e um cancelamento comitado entre as duas daria evento ainda `published` com ingressos já estornados ou cancelados: "Vagas disponíveis" igual à lotação ao lado de "Estornados" maior que zero, estado que nunca existiu (fere F09-A07). `getDashboard` faz as duas leituras na mesma transação `REPEATABLE READ, READ ONLY`. Como o cancelamento é uma só transação (ADR 0003), o painel o vê inteiro ou não o vê. Isso também elimina o deslocamento de vagas por edição de lotação que §9 aceitava. Não há trava de linha, então o painel não espera compra, edição nem cancelamento, e a transação só de leitura não sofre erro de serialização.

### 3.2 Seção
- `order` 10, sem `isAvailable`: aparece em rascunho, publicado e cancelado.
- Só leitura: sem formulário e sem POST. Atualizar é recarregar a página (PRD §13).
- Cada marcador `dashboard-*` envolve só o valor; o rótulo fica fora. Inteiros sem separador de milhar; receita por `formatReais`.
- `GET /manage/events/:eventId/dashboard` responde a página de gestão (200), dentro da guarda. Os números são lidos uma vez por requisição.

### 3.3 Acesso
Guarda de F05. `getDashboard` lê o evento por `getOwnedEvent` e devolve `not_found` sem ler ingressos para quem não é dono.

### 3.4 Falhas
Falha de leitura propaga como erro do servidor, como as demais leituras da página de gestão. Não há página própria de "serviço ocupado": nada foi pedido que possa ter ficado pela metade, e recarregar resolve.

## 4. Decisões menores
| # | Decisão | Motivo |
|---|---|---|
| D1 | Instantâneo único para evento e ingressos | seção 3.1; usa só `db.tx` e o parâmetro `tx` que os contratos já expõem |
| D2 | Seção disponível em todos os estados | F09-A04 pede o painel de evento cancelado; em rascunho os zeros são verdadeiros |
| D3 | Rota GET na seção | contratos §9 ("só leitura (GET)"); mesmo padrão das outras seções |
| D4 | Sem tratamento próprio de `57014`/`55P03` | seção 3.4 |

Limite conhecido: o cabeçalho da página (estado, lotação, preço) é lido por F05 antes e fora do instantâneo do painel. Uma mudança comitada nesse intervalo pode aparecer em um e não no outro até a próxima carga. Os seis números continuam coerentes entre si.

## 5. Critérios
Mapeamento em [contrato.md](contrato.md).
