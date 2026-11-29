# ADR 0009: Tempo, fuso e dinheiro

- **Status:** aceito (2026-11-28). Dono: arquiteto-solucao.

## Contexto
A API devolve `startsAt` com deslocamento (F07-A01); o fuso está fora do escopo do produto; preço é em reais com 2 casas e valor pago não pode mudar depois.

## Decisão
- **Armazenamento:** `timestamptz` em UTC; processos com `TZ=UTC`.
- **Fuso de entrada e saída:** fixo em `-03:00` (`CATRACA_UTC_OFFSET`, padrão `-03:00`, mesmo do exemplo do brief; o fuso do Brasil não tem horário de verão). Formulários (`datetime-local`) são interpretados nesse deslocamento; a API devolve ISO 8601 com esse deslocamento. Sem biblioteca de fuso.
- **Relógio:** regras de domínio que dependem de "agora" (data futura, publicar rascunho vencido) usam a porta `Clock` (injetável nos testes). Prazos de gateway usam o relógio do banco (`clock_timestamp()`, nunca `now()`, ADR 0004), uma única fonte para `due_at` e para o laço de resolução.
- **Dinheiro:** inteiro em centavos em todo o sistema (`price_cents`, `paid_cents`). O preço digitado é lido como texto por `^\d+([.,]\d{1,2})?$` e convertido por aritmética de inteiros, sem ponto flutuante; mais de 2 casas, zero ou negativo é rejeitado. Formatação "R$ 350,00" só na camada de apresentação (F05, F06, F09), com `Intl` pt-BR sobre centavos. Soma de receita é `SUM` de `paid_cents` no banco.
- **Identificadores públicos:** strings opacas com prefixo e 10 caracteres aleatórios criptográficos (`evt_`, `tkt_`); não sequenciais (F02-A10). Código de ingresso: 8 caracteres `[A-Z0-9]` de fonte criptográfica.

## Consequências
- Sem aritmética de ponto flutuante em preço; soma exata.
- O deslocamento fixo simplifica; se o fuso virar requisito, basta trocar a função de conversão em um módulo único (`core/time`).
