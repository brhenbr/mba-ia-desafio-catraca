# ADR 0010: Contratos entre módulos

- **Status:** aceito (2026-11-28). Dono: arquiteto-solucao (forma); conteúdo: arquiteto-software.

## Contexto
Software e dados trabalham em paralelo e as features se encontram por operações de outros módulos. Sem forma fixa, cada um inventa a sua.

## Decisão
- Os contratos ficam em **um único arquivo**, [software/contratos.md](../software/contratos.md), com uma seção por módulo que provê algo (um arquivo evita contratos divergentes e facilita a leitura cruzada). Cada item traz: assinatura TypeScript, entrada, saída, **erros tipados** e precedência de validação.
- **Forma das operações:** funções assíncronas exportadas por `src/modules/<m>/api.ts`. Quem escreve dados aceita `tx` opcional (transação do chamador) e retorna um resultado discriminado, não exceção: `{ ok: true, value } | { ok: false, error: '<codigo>' }`. Exceções só para falhas inesperadas.
- **Códigos de erro de domínio** em inglês, minúsculos com sublinhado (`invalid_card`, `event_not_available`, `sold_out`, `ticket_not_found`, `not_found`, `forbidden`...). A **tradução** é de quem apresenta: F07 mapeia para os códigos e status HTTP fixos do contrato de parceiros; F06 e F05 mapeiam para mensagens em português.
- **Compra (F03):** recebe canal (`storefront` ou `partner`), comprador (`{participantId}` ou `{email}`), `eventId` e cartão. Precedência dentro de F03: cartão inválido, evento indisponível, sem vaga. F07 valida chave, formato do corpo e e-mail antes de chamar F03 (precedência final: chave, corpo, evento, vaga). A validação do cartão é uma só, em F03, para os dois canais.
- **Portas invertidas** (ADR 0002 e 0003): `OccupancyReader`, `CancellationHandler`, declaradas por F02 com o registrador; implementadas por F03.
- Mudança de contrato exige registro e atualização do arquivo no mesmo PR; o contrato de feature (engenharia) aponta para ele, sem copiar.

## Consequências
- Waves paralelas programam contra assinaturas, não contra implementação.
- Erros como valores tornam as tabelas de precedência testáveis.
