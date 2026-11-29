# Fluxo do avaliador alinhado ao contrato de software
- **De → Para:** testador → arquiteto-software e arquiteto-solucao (cópia: engenheiro, avaliador)
- **O quê:** `docs/testes/fluxo-avaliador.md` alinhado a `software/contratos.md` seções 12 a 14 e aos ADRs 0005 e 0007. `estrategia.md` não mudou (já coerente: perfil de teste só nos gates e nas waves 1 e 2).
- **Por quê:** o roteiro tinha campos "a confirmar" e extração por texto solto; o contrato agora fixa nomes, 303/422 e `data-testid`.
- **Para quê:** o avaliador executa sem adivinhar e sem usar `/internal` no fluxo final.
- **Como:** os 18 passos e a tabela de cobertura do PRD foram mantidos. Sem commit.

## O que mudou
- Cabeçalho: passos 1 a 18 rodam só no modo padrão (`./catraca reset` e `up`), sem `/internal` nem `X-Test-Token`. Divergência de campo ou código em relação ao contrato é defeito, não ajuste de roteiro.
- Funções: `tid <testid>` (extrai texto de `data-testid`), `postb` (corpo e status: 422 e check-in), `newevent` (cria evento, imprime o 303), `export -f` (os `ev bash -c` não enxergavam as funções).
- Campos reais (`location` mapeia para `venue`; `nonce` oculto lido da página na compra). Sucesso 303, erro 422 com `form-error`, check-in 200 com `checkin-message`.
- Painel lido por `dashboard-*` na própria página `/manage/events/<id>` (antes se usava uma rota `/dashboard`); estado por `event-state`; esgotado por `sold-out`; ingressos por `ticket-status` e `ticket-code`.
- Passo 1: `reset` antes de `up` (mesmo volume nos dois perfis); `/internal/clock` no padrão comparado por `diff` com rota inexistente, também com token.
- `./catraca audit [id]` nos passos 1, 9, 14 e 15; `./catraca restart` no passo 17; 404 de B comparado por `diff` com evento inexistente (passo 11).
- Novo bloco "Complemento no perfil de teste" (fora do veredito dos 18 passos, exige `up --test --delay`): relógio por `/internal/clock` (F02-A03/A09), `/internal/audit/event/:id`, carimbos (`statusChangedAt`, `dueAt`), reinício (F03-A19), `--delay` recusado sem `--test`.

## Lacunas de testabilidade (para arquitetos)
1. **Visitante em `/manage/...` (software):** o contrato não diz o status do redirecionamento ao login (302 ou 303); o roteiro só exige `Location` com `/login`.
2. **Formulário de compra e seção de edição sem marcador (software):** não há `data-testid` para "formulário de compra presente/ausente" (esgotado, evento cancelado) nem para "seção de edição ausente" em evento cancelado; o roteiro usa `sold-out`, `event-state` e o 422 de edição. Sugestão: `purchase-form` e `section` por `data-section-id` documentado.
3. **Nomes de `data-section-id` (software):** o contrato lista `section`, mas não os ids das seções (edição, check-in, painel); o roteiro não os usa.
4. **`/internal/events` (software):** a tabela da seção 12 não lista rotas de F02 (criar evento com ator explícito, ADR 0005 item 2). Sem elas, a avaliação de F02 na wave 1 só pode passar por tela (F05); confirmar se existem.
5. **Saída de `./catraca audit` (solução/dados):** o formato "zero violações" e o código de saída não estão definidos (F00 V09 só prova que o comando roda `psql`). O roteiro assume código 0 e nenhuma linha.
6. **Token de teste (solução):** o roteiro usa `$TOKEN` no complemento; falta dizer onde o avaliador o lê (README ou `config`); F00 usa `catraca-test-token` no contrato.
7. **Mensagem de data inválida (software):** `form-error` traz texto em português sem catálogo; o roteiro confere só o 422 e a presença do marcador.
8. **Edição com 422 e valor atual (software):** o roteiro lê o `value` do campo `capacity` na página de gestão; confirmar que o formulário de edição vem preenchido com os valores atuais.
9. **Ids de evento no passo 11 (software):** o id de E2 vem do redirecionamento 303 da criação, não da API; vale para rascunho e publicado.

## Definition of Done
- [x] Fluxo atualizado com campos, `data-testid`, 303/422 e perfis explícitos; cobertura dos 18 passos intacta
- [x] Lacunas registradas
- [ ] Não executado contra o produto (apenas leitura contra o contrato; a execução é da avaliação)
