# ADR 0002: Concorrência da lotação (R07), da edição (R03) e do check-in

- **Status:** aceito (2026-11-28). Dono: arquiteto-solucao. Modelo físico: arquiteto-dados.
- **Resolve:** divergências "guarda de R03" e "quem marca o check-in".

## Contexto
Três escritas disputam a mesma invariante "ocupadas <= lotação": compra (F03), redução de lotação (F02/F10) e liberação de vaga por recusa. Também há corrida entre check-in e cancelamento (F03-A25). Há um só banco.

## Decisão
**Trava por evento.** Toda operação que cria ou depende de ocupação abre uma transação (READ COMMITTED) e trava a linha do evento com `SELECT ... FOR UPDATE`. F02 expõe `lockEvent(tx, eventId)`, que devolve estado, lotação e preço lidos sob a trava. Ordem de travas, sempre: **evento, depois ingressos**. Nenhuma operação trava dois eventos.

**Compra (F03):** valida o cartão (16 dígitos) antes de qualquer consulta; abre a transação; `lockEvent`; recusa se o evento não está publicado; `COUNT` das vagas ocupadas (pendentes e confirmados, uma única consulta); recusa `sold_out` se ocupadas >= lotação; insere o ingresso `pending` com o preço lido sob a trava (valor pago congelado em centavos, F03-A09) e cria a autorização do gateway na mesma transação (ADR 0004). Resposta só depois do commit.

**Ocupadas são derivadas, não armazenadas.** Contagem sob trava, sobre índice `(event_id, status)`. Descartado o contador armazenado: dois lugares para manter coerentes e risco de desvio (F03-A08 exige batê-lo com a contagem direta). Leituras de listagem (vitrine, API) usam uma consulta única sem trava, com agregação; como a compra só responde após o commit, a leitura seguinte já enxerga a vaga (F03-A24).

**Guarda de R03 (decide a divergência):** a regra mora em **F02**, porque F02 é o único escritor do evento e R03 vale por qualquer caminho. F02 declara a porta `OccupancyReader` (`occupied(tx, eventId): number`); F03 a implementa e a registra na inicialização. A edição em F02 faz: `lockEvent`; recusa se cancelado; valida R01 sobre o estado final; chama a porta; recusa se nova lotação < ocupadas. F10 é só interface e chama a operação de F02. Sem F03 registrada (wave 1), a porta devolve 0, o que é correto porque ingresso ainda não existe. F02 não importa F03: a dependência é invertida.

**Liberação por recusa:** o `UPDATE` condicional para `declined` não precisa da trava do evento (só libera vaga); a próxima compra, que trava o evento e conta, enxerga a vaga.

**Check-in (decide a divergência):** F03 é o único escritor e marca com um `UPDATE` condicional: `SET checked_in = true WHERE id = $1 AND event_id = $2 AND status = 'confirmed' AND NOT checked_in`. Uma linha afetada = "entrada liberada". Zero linhas: F03 relê o ingresso e devolve o motivo (`already_used` ou `not_confirmed`). **F08 aplica a ordem de R10:** ingresso por código no evento; evento cancelado; motivo de F03; e, se o motivo for `not_confirmed`, **F08 relê o evento** e, se estiver cancelado, mostra "Evento cancelado" (cobre a corrida F08-A07 e F03-A25). Não há join entre módulos: como o cancelamento estorna na mesma transação (ADR 0003), "confirmado" já implica evento não cancelado.

**Dimensionamento** (revisto em 2026-11-30; [registro](../../governanca/registros/2026-11-30-latencia-gate.md)): pool principal (HTTP) de 8 conexões, que não são fechadas por ociosidade, e pool próprio de 2 para os laços de fundo, para que uma rajada esperando a trava não deixe o laço de resolução sem conexão; `lock_timeout` de 5 s e `statement_timeout` de 10 s. Não há prazo de aquisição de conexão: quem chega com o pool cheio espera na fila da aplicação. Eram 20 conexões: como as compras de um evento andam uma por vez na trava, as demais conexões não davam vazão e, abertas no meio da rajada (um processo do Postgres cada), mais que dobravam o tempo de resposta. Cada compra mantém a trava até o `COMMIT` chegar ao disco; a última de uma rajada de N espera as N gravações.

## Consequências
- Correto por construção para R07 e R03; prova por rajada com contagem direta e amostragem a cada 100 ms (ADR 0007).
- Compras de um mesmo evento são serializadas; compras de eventos distintos não. Suficiente para o MVP.
- F02 mantém uma porta e um registrador; contrato em `software/contratos.md`.
- Mudança de lotação e compra concorrentes são seguras mesmo por chamada direta, sem passar pela tela.
