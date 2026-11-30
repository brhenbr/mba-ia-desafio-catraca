# ADR 0012: Prazos de resposta e orçamentos de tempo

- **Status:** aceito (2026-11-28). Dono: arquiteto-solucao.

## Contexto
O PRD fixa prazos medidos do instante em que o cliente recebe a resposta: 5 s, 30 s e 45 s para a compra; 10 s para o cancelamento. O brief permite gateway de até 5 s.

## Decisão
| Prazo | Orçamento |
|---|---|
| Compra confirmada em até 5 s (cartão 0001) | Atraso do gateway <= 4,0 s (ADR 0004) + laço <= 0,25 s + commit e resposta HTTP < 0,25 s = cerca de 4,5 s, com 0,5 s de folga |
| Compra respondida em menos de 1 s | Sem espera do gateway; uma transação curta; 30 compras no mesmo evento serializam, cada uma esperando a gravação em disco das anteriores; pool de 8 conexões (ADR 0002) |
| Ainda `pending` aos 30 s (0003 e 0004) | Atraso >= 32 s |
| Resolvido até 45 s | Atraso <= 38 s + 0,25 s + folga de reinício |
| Cancelamento em até 10 s | A resposta de cancelar só sai depois do commit que já estornou e cancelou os ingressos (ADR 0003). Efeito em milissegundos; **10 s é teto, não meta** |
| Retomada após reinício | O laço de 250 ms recomeça ao subir o app; a autorização já está no banco. Reinício de poucos segundos não consome a folga de 0003 e 0004 |

O laço de resolução e o `due_at` usam o relógio do banco, `clock_timestamp()` (ADR 0004 e 0009); testes medem com um único relógio e a partir da resposta da compra ou do cancelamento.

## Consequências
- A janela de 0,5 s depende de o laço de 250 ms não ser atrasado por carga; por isso a consulta é uma só, em lote, com índice em ingressos pendentes.
- Mudar a faixa do gateway ou o intervalo do laço exige revisar esta tabela.
