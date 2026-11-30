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
Status por feature e relatório mais recente: [estado.json](estado.json).
- **Fases 0 a 4 fechadas:** fundação, produto (PRD revisado pelos três arquitetos), arquitetura e construção. F00 a F10 integradas à `main` por PRs. Entrega inicial da F00: registro `registros/2026-11-28-f00-implementacao.md`. Correções posteriores da F00: guardas e testes (PR #11, `registros/2026-11-30-guardas-integrada.md`) e UAT (PR #13, `registros/2026-11-30-correcao-uat.md` e `2026-11-30-uat-correcoes-integradas.md`).
- **Fase 5:** relatório em `docs/testes/uat/relatorio-uat.md` (anterior às correções) e fluxo repetido na `main` (`docs/testes/uat/adendo-final.md`): passos 1 a 17 aprovados.
- **Fase 6:** README, manual e cobertura entre features integrados (PR #14); F02 → F09 declarada no PRD e F09 reavaliada e aprovada.
- **Avaliação final da F00:** a 8 reprovou por um item não verificado; a pessoa responsável autorizou nova avaliação (2026-11-30). A 9 executou essa autorização e reprovou só na verificação documental (três incoerências de documentos), corrigidas em seguida. A 10 reprovou: um gate rápido falhou no limite de 1 s por compra (F03-A01) e há duas incoerências de documentos (`registros/2026-11-30-avaliacao-f00-10.md`); corrigidas na branch `fix/f00-gate` (pool de conexões e documentos; `registros/2026-11-30-latencia-gate.md`), que passa por nova avaliação da F00 antes do merge. A 11 aprovou todos os itens por comando e os dois gates, e reprovou só na verificação documental (número de rodadas de seed errado em dois registros), corrigido. A 12 aprovou tudo o que executou, inclusive a verificação documental e os dois gates, e reprovou porque UAT-V1 a V3 não foram executados: o classificador negou a criação do script com os comandos destrutivos de teste. Em 2026-11-30 a pessoa responsável autorizou (opção A) um avaliador novo a executar esses três testes como o contrato descreve, só no ambiente descartável dele, em uma única tentativa; nova avaliação em andamento. Risco conhecido e aceito pela sessão principal, a revisar: com o disco lento, o limite de 1 s por compra ainda pode ser excedido.
- **Pendente da pessoa responsável:** validar o UAT (teste de aceitação, ainda não realizado), revisar `decisoes-na-ausencia.md` e dar o aceite final.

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
