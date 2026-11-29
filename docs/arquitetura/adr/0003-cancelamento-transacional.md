# ADR 0003: Cancelamento transacional

- **Status:** aceito (2026-11-28). Dono: arquiteto-solucao.
- **Resolve:** divergência "mecanismo do cancelamento".

## Contexto
R11: ao cancelar, confirmados viram estornados e pendentes cancelados em até 10 s, e resposta tardia do gateway não muda nada. F02 é dono do evento, F03 do ingresso, e F02 não pode consumir F03 (o grafo seria cíclico). Propostas: transação única (dados), outbox na mesma transação (software), gancho síncrono (solução).

## Decisão
**Gancho síncrono na mesma transação, sem outbox e sem varredura.**
1. F02 declara a porta `CancellationHandler` (`onEventCancelled(tx, eventId)`); F03 registra o tratador na inicialização (dependência invertida, como em ADR 0002).
2. `cancelEvent` em F02: abre transação; `lockEvent`; recusa se não estiver publicado; marca `cancelado`; chama todos os tratadores com a mesma transação; commit. A resposta ao organizador só sai depois do commit.
3. O tratador de F03 executa **uma instrução**: `UPDATE tickets SET status = CASE status WHEN 'pending' THEN 'cancelled' ELSE 'refunded' END WHERE event_id = $1 AND status IN ('pending','confirmed')`. `checked_in` não é tocado.
4. Se qualquer tratador falhar, a transação inteira é desfeita e o evento continua publicado; o organizador vê erro e pode repetir. Nunca há evento cancelado com ingresso aberto.

**Corridas** (todas resolvidas por trava de evento e pelo `UPDATE` condicional por estado):
- Resposta tardia do gateway: `UPDATE ... SET status='confirmed' WHERE id=$1 AND status='pending'`. Depois do cancelamento não há mais `pending`, então é no-op (F03-A13). Concorrente ao cancelamento, o bloqueio de linha serializa e o READ COMMITTED reavalia o filtro: ganha quem commitar primeiro; o outro enxerga o estado novo (pendente no instante do cancelamento vira `cancelled`; confirmado vira `refunded`; F03-A14).
- Compra concorrente: a compra trava o evento e relê o estado; ou entra antes do cancelamento (e é varrida pelo gancho) ou é recusada como indisponível (F03-A15).
- Check-in concorrente: ver ADR 0002.

**Sem reconciliação periódica.** A varredura prevista no PRD como rede de segurança é dispensada: a atomicidade já impede o estado inválido. A invariante "nenhum `pending` ou `confirmed` em evento cancelado" é verificada pela suíte de integração (ADR 0007), não por um laço em produção.

## Consequências
- O prazo de 10 s é folgado (a janela é de milissegundos); 10 s fica como teto (ADR 0012).
- F02 e F03 só se encontram pela porta; F05 não precisa conhecer F03.
- Um novo consumidor do cancelamento (nenhum previsto) entra registrando outro tratador.
- Cancelar um evento com muitos ingressos faz um `UPDATE` único: aceitável para eventos pequenos.
