# F10: Edição de evento (interface): spec

Dono: engenheiro. Fontes: [PRD](../../../produto/prd.md) (F10-A01 a A07, XC-F10-F02, F03 e F05), [contratos.md](../../../arquitetura/software/contratos.md) (§2, §4, §5, §10, §13 a §15), ADRs [0002](../../../arquitetura/adr/0002-concorrencia-lotacao.md), [0006](../../../arquitetura/adr/0006-autorizacao-sessao.md), [0008](../../../arquitetura/adr/0008-convencoes-de-modulo.md) e [0013](../../../arquitetura/adr/0013-relogio-de-parede.md). Aqui só o que esses documentos não dizem.

## 1. Escopo
Seção `eventedit` da página de gestão. Sem regra própria, sem migração, sem rota fora da guarda e sem `api.ts` (o módulo não provê operação). As regras (R01, R03, R11, R13) já estão em `events.updateEvent`, que as aplica sob a trava do evento; a corrida com a compra (A06) é resolvida ali (ADR 0002).

## 2. Fluxo
```mermaid
sequenceDiagram
  participant N as Navegador
  participant S as seção eventedit
  participant E as events.updateEvent
  N->>S: POST (guarda de F05 já aprovada)
  S->>E: patch só com os campos enviados
  E-->>S: ok ou erro de domínio
  alt ok
    S-->>N: 303 para a página do evento
  else not_found
    S-->>N: 404 comum
  else recusa
    S->>S: relê o evento (e as ocupadas, se não cancelado)
    S-->>N: 422 com a página de gestão e form-error
  end
```

## 3. Decisões
| # | Decisão | Motivo |
|---|---|---|
| D1 | Presença do campo decide: omitido mantém; enviado vazio é validado por F02; valor não textual (corpo que não é formulário) vale como vazio, nunca como omitido | contratos §13 ("qualquer subconjunto"); um valor errado não pode virar "salvo" |
| D2 | Só `name`, `location`, `startsAt`, `capacity` e `price` são lidos; o resto é ignorado; byte nulo é removido | o formulário não escolhe dono, estado nem id; o banco não aceita byte nulo |
| D3 | `N` de "vagas ocupadas (N)" vem de `seatsFor` lido depois da recusa, sem transação própria | `updateEvent` não devolve a contagem. Uma compra não muda o sentido da mensagem; só uma recusa do gateway resolvida entre as duas leituras mostraria um `N` já menor, e o reenvio passa. A regra não depende desse número |
| D4 | A seção mostra "Vagas ocupadas: N" como dica; sem `data-testid` novo e sem `min` no campo | contratos §10; a validação do navegador esconderia a mensagem do produto |
| D5 | Depois de uma recusa, a seção relê o evento: se está cancelado, só a mensagem de cancelado, sem formulário | o cancelamento pode ter sido comitado depois da guarda |
| D6 | `GET .../eventedit` responde a página de gestão (200). Em cancelado, o texto de cancelado vai ao topo, sem `form-error` e sem formulário | é o endereço que fica no navegador após um 422; contratos §13: nenhum 200 com `form-error` |
| D7 | `57014` ou `55P03` em `updateEvent`: 503 "A alteração não foi salva", sem nova tentativa | ADR 0013 item 3; o servidor confirmou o aborto. Falha em outra etapa não usa essa página |
| D8 | O preço é preenchido sem separador de milhar (`1000000,00`) | `parseReais` não aceita `1.000,00`; o formulário precisa aceitar de volta o que preencheu |
| D9 | Os textos de R01 são repetidos no módulo (fonte: contratos §15) | `manage/forms.ts` não é importável (fronteira de módulos) |

## 4. Comportamentos que vêm de F02 (não são da interface)
- O estado final é validado inteiro: num evento cuja data já passou, qualquer edição pede uma data futura.
- Reduzir a lotação é a única mudança que consulta as ocupadas.
- Envio sem nenhum campo é uma edição vazia: aceita se o estado atual for válido.
- O formulário envia todos os campos; entre duas edições do mesmo dono, vale a última.
- A data tem precisão de minuto no formulário: um evento criado com segundos (só por `/internal`) os perde ao ser salvo pela tela.
