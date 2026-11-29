# Modelo conceitual de dados

Dono: arquiteto-dados. Parte dos ADRs [0002](../adr/0002-concorrencia-lotacao.md), [0003](../adr/0003-cancelamento-transacional.md), [0004](../adr/0004-gateway-duravel.md), [0009](../adr/0009-tempo-fuso-e-dinheiro.md) e [0011](../adr/0011-integridade-do-modelo-fisico.md). Atributos e chaves: [modelo-logico.md](modelo-logico.md). DDL: [modelo-fisico.md](modelo-fisico.md). Invariantes e corridas: [integridade-concorrencia.md](integridade-concorrencia.md).

## 1. O que o produto guarda
Cinco conceitos persistentes e dois que não são dado de banco.

| Conceito | O que é | Regras que o definem |
|---|---|---|
| Conta | Pessoa que entra no produto: participante (cria a própria conta) ou organizador (vem da seed) | R13, F01 |
| Sessão | Prova de que uma conta entrou; some por expiração ou logout | ADR 0006 |
| Evento | O que se vende: nome, data, local, lotação e preço; pertence a um organizador; nasce rascunho, é publicado, pode ser cancelado (final) | R01 a R04, R11 |
| Ingresso | Uma vaga vendida: tem código único, status, valor pago congelado e a marca de check-in; pertence a um evento e, se comprado na vitrine, a um participante | R05 a R12 |
| Autorização do gateway | O pedido de pagamento do ingresso: resultado decidido, instante em que ele fica visível e os 4 últimos dígitos do cartão; nada mais do cartão | R08, ADR 0004 |
| Chave de parceiro | Credencial do sistema externo | Fora do banco: vem da configuração (ADR 0006, 0007) |
| Vagas | Quantidade derivada (lotação menos ingressos pendentes e confirmados); **não é dado**, é cálculo | R05, ADR 0002 |

Três ideias organizam tudo:
1. **A verdade das vagas está nos ingressos.** Ocupadas = pendentes + confirmados, contados; não há contador guardado que possa divergir.
2. **O evento é o ponto de serialização.** Tudo que aumenta ocupação ou muda a regra da venda (compra, edição de lotação e preço, cancelamento) passa pela trava da linha do evento.
3. **O ingresso só anda para a frente.** Cada mudança de status é uma troca condicional a partir de um estado conhecido; estados finais nunca regridem, e `checkedIn` é uma marca à parte que nunca é desfeita.

## 2. Relacionamentos
```mermaid
erDiagram
  CONTA ||--o{ SESSAO : "abre"
  CONTA ||--o{ EVENTO : "organiza (so organizador)"
  CONTA |o--o{ INGRESSO : "compra pela vitrine (so participante)"
  EVENTO ||--o{ INGRESSO : "vende"
  INGRESSO ||--|| AUTORIZACAO : "e pago por"
```

Leitura:
- Um organizador tem muitos eventos; um evento tem exatamente um organizador. A relação é guardada, mas sem chave estrangeira no banco (justificativa em [modelo-fisico.md](modelo-fisico.md), seção 2).
- Um evento tem muitos ingressos; cada ingresso é de um só evento e nunca muda de evento.
- Um ingresso comprado pela vitrine pertence a **uma conta**; um comprado pela API de parceiros não pertence a conta alguma (o e-mail do parceiro é só informação). O vínculo é a relação, nunca o e-mail (F03-A23, F07-A10).
- Cada ingresso tem uma e só uma autorização, criada junto com ele; nenhuma autorização existe sem ingresso.
- O gateway (autorização) não conhece ingresso nem evento: o vínculo é do lado do ingresso.

## 3. Ciclos de vida
Evento: rascunho, publicado, cancelado (final). Ingresso: pendente, depois confirmado, recusado ou cancelado; confirmado pode virar estornado; os demais são finais (tabela completa no PRD, seção 4). A autorização é imutável depois de criada.

| Conceito | Nasce | Muda | Termina |
|---|---|---|---|
| Conta | cadastro ou seed | nunca nesta versão | nunca |
| Sessão | login | nunca | expira ou logout |
| Evento | criação (rascunho) | edição, publicação, cancelamento | cancelado, que permanece |
| Ingresso | compra aceita (pendente) | status, check-in | status final, que permanece |
| Autorização | compra aceita | nunca | permanece (limpeza opcional, fora do MVP) |

Nada é apagado pelo produto: não há exclusão de evento, de ingresso nem de conta (fora de escopo no PRD).

## 4. Dono de cada conceito
Escritor único por conceito (PRD, seção 3): contas e sessões em F01; evento em F02; autorização em F04; ingresso em F03. Os demais leem por operação do dono. A matriz por coluna está em [modelo-logico.md](modelo-logico.md), seção 3.
