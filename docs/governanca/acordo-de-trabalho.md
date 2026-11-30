# Acordo de trabalho

Define como o projeto é conduzido. Dono: Governança.

## 1. Autonomia
- Os agentes conduzem o projeto fim a fim.
- A pessoa responsável pelo projeto decide produto e arquitetura (fases 1 e 2) e valida o relatório de UAT (fase 5).
- Fora disso, só é chamada quando for absolutamente necessário: mudança de escopo ou de arquitetura aprovada, ambiguidade relevante do enunciado ou ação que só ela pode executar.
- Decisões menores são tomadas pelos agentes e registradas.
- Decisão da pessoa responsável (2026-11-28): autonomia máxima. Os agentes decidem e registram (ADR ou registro) tudo o que conseguirem resolver; ela só é chamada para o que for irresolvível, no formato: o quê, por que é problema, opções com prós e contras, sugestão e consequência de não agir.
- Decisão da pessoa responsável (2026-11-29), ao se ausentar por um período longo: seguir no mesmo protocolo até a etapa final; o que dependeria dela é resolvido pelos agentes e registrado (o que foi decidido, por quê e como desfazer) para revisão posterior. Leitura adotada: a validação do UAT e o aceite final ficam marcados como pendentes, nunca como aprovados em nome dela; continuam valendo as regras de merge, de isolamento da avaliação, de não usar Opus e de não contornar negativas de permissão.
- Autorizado: subagentes para as personas; criar o repositório; commits, push, PRs e merge neste repositório. Merge somente com gates e avaliação aprovados.

## 2. Equipe (proposta para a fase 0)
Cada agente fica em `.claude/agents/` com contexto isolado; cada skill, em `.claude/skills/<nome>/`, com `SKILL.md` curto e referências carregadas sob demanda.

| Agente | Skill | Responsabilidade |
|---|---|---|
| product-owner | produto | Descoberta, PRD, épicos, histórias, critérios de aceite e waves |
| arquiteto-solucao | arquitetura | Visão da solução, C4 (C1 e C2), decisões e trade-offs |
| arquiteto-software | arquitetura | Módulos, contratos entre features, C3 e C4, sequências e estados |
| arquiteto-dados | arquitetura | Modelos conceitual, lógico e físico; integridade e concorrência |
| engenheiro | engenharia | Spec, plano, código, testes unitários, harness e DevOps |
| testador | testes | Estratégia, testes de integração (foco), E2E, UAT, segurança e performance |
| governanca | governanca | Padrões, ownership, rastreabilidade, DoR/DoD e estado do projeto |
| avaliador | testes | Avalia a feature contra o contrato, em contexto novo |

### Comunicação
- A sessão principal orquestra. Agentes nomeados podem trocar mensagens entre si (`SendMessage`).
- Toda decisão ou passagem de trabalho vira registro em arquivo: o que, por quê, para quê, como, pendências e checklist de Definition of Ready ou Definition of Done. Mensagem sem registro não vale como acordo.
- Não se usa o protocolo A2A (Agent2Agent) formal nem o recurso experimental Agent Teams.
- **Exceção de isolamento:** o avaliador é sempre uma instância nova, sem memória, não conversa com quem implementou e recebe apenas o contrato, o commit e o necessário para subir o ambiente. A devolutiva é o relatório.

## 3. Ritmo
Evitar execução linear: dentro de cada fase, as personas trabalham em paralelo e se revisam (por exemplo, os três arquitetos revisam o PRD antes da fase 2; o testador se relaciona com engenharia e arquitetura, não com o PO). A fase só fecha com o critério de saída atendido.

| Fase | Entrega | Participação humana |
|---|---|---|
| 0. Fundação | Ambiente, repositório, agentes, skills, protocolo e estrutura de gestão | Nenhuma |
| 1. Produto | Descoberta, PRD, épicos, histórias, critérios e waves | Decide |
| 2. Arquitetura | ADRs, C4, modelos de dados, estados, sequências e estratégia de testes | Decide |
| 3. Base | Scaffold, templates, harness, seed e gates | Nenhuma |
| 4. Construção | Por feature: spec, plano e contrato; código e testes; avaliação; PR | Exceções |
| 5. Validação | Fluxo do avaliador em clone limpo, E2E, segurança, performance e relatório de UAT | Valida o relatório |
| 6. Fechamento | Manuais, README e conferência dos critérios do desafio | Aceite final |

A ordem das waves do PRD e o ciclo especificar e avaliar valem também para a base, se ela for uma feature.

## 4. Documentação
- Enxuta, com narrativa de começo, meio e fim; detalhar só o necessário. Termos técnicos apenas quando agregam.
- Somente Markdown; diagramas em Mermaid; sem imagens nem screenshots.
- Evidência de teste é texto: saída de comando, resposta HTTP ou conteúdo extraído da página.
- C4 como base: C1 e C2 detalhados, C3 intermediário, C4 enxuto.
- Épicos e histórias em pasta própria. Cada domínio (produto, arquitetura, engenharia, testes, governança) tem sua pasta e é dono dos seus documentos.
- Padrões de mercado.

## 5. Ambiente
- Desenvolvimento no WSL (Ubuntu 24.04), com Docker Desktop e Node 24 LTS.
- `gh` é o do Windows, exposto em `~/.local/bin/gh`.
- Enunciado do desafio (fonte das regras): `~/catraca-privado/enunciado.pdf`, fora do repositório.

## 6. Estado atual
- Fases 0, 1 e 2 fechadas. Fase 3 (Base) fechada. Fase 4 (construção) fechada: F00 a F10 integradas.
- Feito: ambiente, repositório, agentes (`.claude/agents/`), skills (`.claude/skills/`), protocolo de passagem e estrutura de pastas.
- Feito na fase 1: PRD (`docs/produto/prd.md`) escrito pelo PO e revisado pelos três arquitetos; ajustes e rejeições no registro `2026-11-28-prd-divisao-features.md`.
- Decisão da pessoa responsável (2026-11-28): delegou ao PO a divisão em features e aos arquitetos as decisões técnicas; não decide nesses pontos.
- Feito na fase 2: ADRs, C1/C2 (`docs/arquitetura/`), C3, contratos, estados e sequências (`software/`), modelos e `audit.sql` (`dados/`), estratégia de testes (`docs/testes/`). Decisões técnicas delegadas aos arquitetos (registros em `docs/governanca/registros/`).
- F00 (Base) aprovada na avaliação 2 (`docs/testes/avaliacoes/F00/2026-11-28-avaliacao-2.md`, commit avaliado 40e5574) e integrada à `main` por PR. A avaliação 1 reprovou e permanece como histórico.
- Feito: `fluxo-avaliador.md` alinhado aos formulários e `data-testid` (9 lacunas de testabilidade registradas para os arquitetos em `2026-11-28-fluxo-avaliador-alinhado.md`); arquivo de estado em `docs/governanca/estado.json`.
- Wave 1: F01 (PR #3), F02 (PR #2) e F04 (PR #5) integradas. A avaliação 1 da F04, inconclusiva pelo relógio do host, permanece como histórico.
- Wave 2: F05 (PR #4) e F03 (PR #6) integradas.
- Wave 3: F06 (PR #10), F07 (PR #7), F08 (PR #8) e F10 (PR #9) integradas. Ocorrências em `registros/2026-11-29-avaliacao-f07-ocorrencias.md` e `2026-11-29-relatorio-f06-bloqueado.md` (resolvido com novas avaliações). F09 integrada (PR #12).
- `fix/core-guards` (segurança dos guardas e estabilização de testes) integrada (PR #11); registro `2026-11-30-guardas-integrada.md`.
- Fase 5: UAT executado sobre 343f346 (`docs/testes/uat/relatorio-uat.md`); veredito proposto pelo testador: aprovar com ressalvas, sem aceitar a entrega ainda. **Validação da pessoa responsável pendente.**
- Triagem (sessão principal): UAT-02, UAT-03 e UAT-04 em correção na `fix/uat` (UAT-04: seção de exemplo só no perfil de teste, decisão a revisar); UAT-01 (README) na fase 6; itens baixos ficam documentados no relatório.
- Correções do UAT integradas (PR #13).
- Fase 6: README, manual, cobertura entre features e contrato completo da F00 integrados (PR #14). PRD passou a declarar F02 → F09 (XC-F09-F02) e a F09 foi reavaliada e aprovada. A avaliação 8 da F00 reprovou por um item não verificado (leitura de spec e plano negada ao avaliador), sem defeito de produto; **decisão da pessoa responsável pendente**.
- Fluxo do avaliador repetido na main (1e6907f): passos 1 a 17 aprovados; passo 18 não passa só pela F00 (`docs/testes/uat/adendo-final.md`).
- Próximo passo (depende da pessoa responsável): decidir a avaliação final da F00; validar o UAT; aceite. Decisões a revisar: `decisoes-na-ausencia.md`.

## 7. Prioridade e eficiência
- **Prazo:** o quanto antes.
- **Ordem:** ganhos rápidos primeiro, respeitando as dependências e as waves; o obrigatório do desafio vem antes dos extras.
- **Paralelismo:** paralelizar tudo o que for independente.
- **Tokens:** consumir o mínimo possível sem perder qualidade nem simplificar o processo a ponto de enfraquecê-lo.
  - Acionar um agente só quando houver trabalho próprio para a persona.
  - Passar a cada agente apenas o contexto necessário, por caminhos de arquivo em vez de conteúdo copiado.
  - Não usar Opus sem autorização da pessoa responsável (custo da conta); padrão Sonnet, Haiku no mecânico.
  - Usar o modelo e o esforço adequados à tarefa: mais leves no trabalho mecânico, mais fortes em arquitetura, concorrência e avaliação.
  - Devolutivas curtas; o detalhe fica no arquivo.
  - Retomar um agente já aberto quando o contexto dele servir, exceto o avaliador, que é sempre novo.
