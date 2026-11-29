# Estratégia de testes (fase 2)
- **De → Para:** testador → engenheiro e avaliador (cópia: arquiteto-software, arquiteto-solucao, arquiteto-dados)
- **O quê:** estratégia de testes, roteiro executável do fluxo do avaliador (18 passos) e modelo de relatório de avaliação, em `docs/testes/`.
- **Por quê:** o desafio é sobre o encontro das features; R07 e R11 só valem com prova repetida, com oráculo independente e com teste do teste. O engenheiro precisa saber o que o gate cobre; o avaliador precisa de um roteiro que não dependa de ler o código.
- **Para quê:** o engenheiro monta gates (rápido <= 5 min, completo <= 25 min), utilitários e suíte a partir da estratégia; o avaliador executa o roteiro em clone limpo no modo padrão e emite relatório no modelo, imutável após commit.
- **Como:** [estrategia.md](../../testes/estrategia.md), [fluxo-avaliador.md](../../testes/fluxo-avaliador.md), [modelo-relatorio.md](../../testes/modelo-relatorio.md). Entradas: `docs/produto/prd.md`, ADRs 0002, 0005, 0007, 0009, 0012, `docs/arquitetura/dados/integridade-concorrencia.md`, `docs/arquitetura/software/contratos.md`. Enunciado consultado fora do repositório; nada copiado. Sem commit.
- **Pendências:** pedidos ao arquiteto abaixo; nomes de campo de formulário do roteiro a confirmar quando F01, F05, F06, F08, F10 existirem.

## Resumo
- Pirâmide com maioria em integração (Postgres real, `/internal`, operações com `tx`), E2E por HTTP para cookie e composição, UAT no fluxo final. Segurança e performance como verificações dentro dos gates e do fluxo, não fase à parte.
- Gate rápido: atrasos de 100 a 300 ms, rodadas 3 e 10, soak 30 s, auditorias A1 a A9 e verificações estáticas. Completo: tempo real, 20 e 50 rodadas, 45 s, reinício, soak 120 s, mutações; estimativa de 14 a 19 min.
- R07: nove camadas (rajada em processo, rajada HTTP, amostrador por instrução única, trava retida, auditoria, mutação, soak, edição x compra, UAT), tolerância zero. R11: matriz por aspecto com desfechos legítimos de C3 (recusa coincidente pode ser `declined` ou `cancelled`).
- O modo padrão nunca muda por teste: variáveis de teste só no perfil `test`; teste sobe o padrão com `GATEWAY_DELAY_MS_0001` e confere o atraso real; `/internal` 404 no padrão.
- Roteiro do avaliador: funções de shell só com `curl` e `node`, evidência em `evidencia.txt` com instante UTC, esperado por passo e tabela de cobertura por passo igual ao PRD.

## Pedidos ao arquiteto
Destino entre parênteses.
1. **Relógio para o avaliador por HTTP (software):** não há como o avaliador obter um rascunho com data vencida (F02-A09) nem exercer "data futura" sem mexer no relógio; `Clock` é injetável só em processo. Pedido: rota `/internal/clock` (perfil de teste, `X-Test-Token`) que define ou avança um deslocamento do `Clock`, ou rota `/internal/events` que aceite data passada em rascunho. O gate cobre em processo; sem a rota, o avaliador de F02 na wave 1 não verifica F02-A09.
2. **Oráculo independente para o avaliador (solução e dados):** o `db` não publica porta e o contrato não oferece contagem direta de ingressos por evento. O avaliador precisa de uma forma de executar as auditorias A1 a A9 e a contagem `pending + confirmed` por SQL. Pedido: comando `./catraca audit` (roda A1 a A9, imprime zero linhas ou as violações) e rota `/internal/audit/event/:id` (contagem por status feita por SQL direto, não por `purchase`). Sem isso o passo 15 depende só do painel, que passa pela mesma camada que se quer provar.
3. **Reinício e perfil pelo wrapper (solução):** F03-A19 e C13 pedem reiniciar o `app` sem derrubar o banco, e o avaliador das waves 1 e 2 precisa fixar atrasos (`GATEWAY_DELAY_MS_<final>`). Pedido: `./catraca restart` e uma forma documentada de passar `GATEWAY_DELAY_MS_*` em `up --test` (por exemplo `./catraca up --test --delay 0001=300`). Documentar se `up --test` e `up` usam o mesmo volume (se sim, o fluxo final deve rodar após `reset` ou com `up` no mesmo volume sem dado de teste, e o README deve dizer).
4. **Mutação de protocolo (software e engenheiro):** a forma de injetar um `lockEvent` sem trava e um tratador de cancelamento que falha (atomicidade, ADR 0003) está aberta em `integridade-concorrencia.md` 5.4. Pedido: decidir a injeção no `ModuleContext` ou em `core` (propriedade só ativa em perfil de teste) e registrá-la em `contratos.md`.
5. **Rotas internas faltantes (software):** `/internal/events` não tem rota de listagem de ingressos por evento nem de leitura dos carimbos (`status_changed_at`) necessários para medir o prazo de 0,5 s do gateway (PRD, F04) e de 10 s do cancelamento sem SQL. Pedido: expor `statusChangedAt` e `dueAt` em `GET /internal/tickets/:id` (perfil de teste).
6. **Redação em contratos.md (software):** a seção 3 (F04) ainda diz `due_at = now() + atraso` e `due_at <= now()`; o ADR 0004 e o registro de dados exigem `clock_timestamp()`. Parece fazer parte da correção em curso; confirmar.
7. **`/internal` x modo padrão (solução):** o ADR 0005 pede um teste que sobe o padrão e exige 404 em `/internal/*`. Pedido: definir se a resposta deve ser byte a byte igual à de rota desconhecida (a estratégia assume que sim, mesmo corpo `not_found`) e se `X-Test-Token` inválido no perfil de teste devolve 401 (como no ADR) ou 404.
8. **Campos de formulário e redirecionamentos (software):** o roteiro assume nomes (`email`, `password`, `name`, `location`, `startsAt`, `capacity`, `price`, `cardNumber`, `code`) e que criar evento redireciona para `/manage/events/<id>` e `/signup` abre sessão. Pedido: fixar nomes e códigos de resposta (303 para onde) em `contratos.md` para F05, F06, F08 e F10, para que o avaliador não dependa de adivinhar.
9. **Identificador de teste no painel (software):** os seis números do painel e as mensagens de check-in são extraídos como texto; sugerir marcadores estáveis (por exemplo `data-testid` ou rótulo `Confirmados: 3` em linha própria) para extração sem ambiguidade (conteúdo de página como evidência).
10. **Faixa do gateway no gate rápido (solução):** o gate rápido não prova 2,0 a 4,0 s nem 32 a 38 s; só o completo. Aceito pelo ADR 0007; registro aqui o risco: uma regressão nas faixas só aparece no completo (main) e no fluxo final. Sem ação, salvo discordância.

## Definition of Ready (quem recebe confere)
- [ ] Objetivo e critérios de aceite claros
- [ ] Entradas disponíveis por caminho de arquivo
- [ ] Dependências resolvidas (pedidos ao arquiteto acima, itens 1 a 5, 8 e 9, não bloqueiam o início da fase 3; bloqueiam a avaliação das waves 1 e 2 e a automação dos passos de UI)

## Definition of Done (quem entrega confere)
- [x] Critério de saída atendido: estratégia com pirâmide, gates, R07, R11, perfil de teste, dados e evidência; roteiro dos 18 passos; modelo de relatório
- [x] Artefato no lugar certo, sem duplicar informação (critérios por ID, mecanismos por apontamento)
- [ ] Documentação e testes atualizados (testes serão escritos na fase 3 pelo engenheiro; roteiro será ajustado quando os nomes de campo existirem)
- [ ] Estado atual do acordo atualizado (a cargo da governança ao fechar a fase 2)
