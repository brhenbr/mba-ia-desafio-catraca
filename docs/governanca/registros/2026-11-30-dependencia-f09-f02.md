# Dependência F02 -> F09 declarada no PRD

Data: 2026-11-30. Autor: product-owner. Branch: `docs/fechamento`. Só documentação.

## O que
- [PRD](../../produto/prd.md): F02 na coluna Consome de F09 (seção 4), aresta `F02 --> F09` no grafo (seção 5) e critério XC-F09-F02 (seção 8).
- [Contrato da F09](../../engenharia/features/F09-painel/contrato.md): XC-F09-F02 mapeado em V01, V04, V05, V06, V07 e V12, com a tabela do que cada item prova (seção 5). Nenhum item ou comando novo: os existentes já exercem o critério. Os comandos foram conferidos por leitura do código, sem execução.

## Por que
`src/modules/dashboard/api.ts` chama `events.getOwnedEvent` (dono, lotação e estado), `index.ts` declara `events` em `dependsOn` e [contratos.md](../../arquitetura/software/contratos.md) §9 já listava o consumo. Faltavam no PRD a dependência e o critério cross-feature que a regra de entrega exige. O comportamento do produto não muda. As waves não mudam (F02 na wave 1, F09 na wave 3) e o grafo continua sem ciclos.

## Outras dependências
Os imports entre `src/modules/*` e o `dependsOn` de cada módulo foram comparados com a tabela e o grafo do PRD: F02 -> F09 era a única ausente. A busca por SQL sobre tabelas de outro módulo achou só as chaves estrangeiras de `tickets`, para dependências já declaradas.

## Efeito nas avaliações
O relatório `docs/testes/avaliacoes/F09/2026-11-30-avaliacao-1.md` fica como está e não cita o XC-F09-F02. A F09 será avaliada de novo, por avaliador independente, com o contrato atualizado. A [cobertura cross-feature](../../testes/cobertura-cross-feature.md) e o `estado.json` não foram alterados aqui; cabem a quem fechar a nova avaliação.

## Como desfazer
Reverter o commit que criou este registro (`git revert`). Se já houver relatório de avaliação sobre o contrato atualizado, ele não é alterado.

## Ajuste da sessão principal antes da nova avaliação
A seção 6 do contrato comparava `origin/main...HEAD`, vazio na `main`. Passou a usar o intervalo fixo do merge do PR #12 (`a62de7d^1 a62de7d`). Nenhum item de produto mudou.
