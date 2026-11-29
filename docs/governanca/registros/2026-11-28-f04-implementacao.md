# F04 (gateway simulado): implementação entregue para avaliação
- **De → Para:** engenheiro → avaliador (instância nova, via sessão principal)
- **O quê:** feature F04 (wave 1) na branch `feat/f04-gateway`: módulo `src/modules/gateway/` (migração, `authorize`, `resultsFor`, `/internal/gateway` no perfil de teste, sonda do modo padrão), testes novos (`tests/integration/f04-*.test.ts`, `tests/support/f04-gateway.ts`) e documentos da feature.
- **Por quê:** F03 (wave 2) consome a autorização do cartão; F04 não depende de F01 nem de F02.
- **Para quê:** o avaliador verifica contra o contrato; depois a branch pode ser integrada.
- **Como:**
  - Contrato (única entrada de verificação): `docs/engenharia/features/F04-gateway/contrato.md`; spec e plano na mesma pasta.
  - Commit a avaliar: o último commit de código é `e5ebbcb`; os posteriores só trazem documentação e evidência.
  - Evidência do implementador (não substitui a avaliação): `docs/engenharia/features/F04-gateway/evidencia-implementador.md`.
  - Subir isolado, a partir de um clone no commit:
    ```sh
    export CATRACA_PROJECT=catraca-ev-f04 CATRACA_PORT=18204
    export CATRACA_GATE_PROJECT=catraca-ev-f04-gate CATRACA_GATE_PORT=18214
    ./catraca reset && ./catraca up          # ou ./catraca up --test
    ./catraca gates && ./catraca gates --full
    ./catraca reset                          # ao terminar
    ```
    Passe sempre `-p "$CATRACA_PROJECT"` ao `docker compose`. Com outros worktrees ativos, use também uma tag de imagem própria (risco 1).
- **Núcleo:** nenhum arquivo de `src/core/`, `compose.yaml`, `catraca`, `scripts/`, testes existentes, `AGENTS.md`, `README.md` ou acordo foi alterado.

## Decisões
| # | Decisão | Motivo | Quem confirma |
|---|---|---|---|
| 1 | Sorteio entre o início da faixa **mais 250 ms** e o teto (2,25 a 4,0 s; 32,25 a 38 s). Atraso fixado no perfil de teste não recebe folga | `due_at` é anterior ao commit e à resposta; com folga de 50 ms, uma rajada de 30 chegou a 1.960 ms no gate completo. O teto, que sustenta os prazos do ADR 0012, não muda. A folga não depende do perfil de teste | arquiteto-solucao (ciência; ADR 0004) |
| 2 | `GET /internal/gateway/authorizations/:id` devolve só `{ outcome, dueAt, createdAt }` | contratos §12; a frase do §3 sobre `last4` é ambígua | arquiteto-software |
| 3 | Sonda `src/modules/gateway/probe.ts` (transação sempre desfeita) | no modo padrão não há `/internal` e, sem F03, não haveria como o avaliador observar por comando que a variável é ignorada | arquiteto-solucao (ciência) |
| 4 | Testes de tempo medem pelo relógio de parede (o do banco), com amostra dupla | ADR 0012 (um único relógio); ver risco 2 | testador |

## Riscos e ocorrências
1. **Imagem compartilhada:** `compose.yaml` fixa `image: catraca-app:local` para todos os projetos. Em worktrees paralelos, o build de um pode trocar a imagem do outro entre o build e a execução. Nas execuções finais usei, sem tocar no repositório, um arquivo local (ignorado pelo Git) com `image: catraca-f04-app:local` em `app` e `tests`, ativado por `COMPOSE_FILE=compose.yaml:.catraca/f04.override.yaml`. Correção sugerida em branch própria do núcleo: remover ou parametrizar `image`.
2. **Relógio da máquina de desenvolvimento instável (ação da pessoa responsável pode ser necessária):** nesta VM WSL2, a cada 30 s o relógio de parede recuava cerca de 27 s por uns 220 ms, e o relógio monotônico correu cerca de 2,5% mais lento que o do Windows (93,5 s contra 95,6 s; relógio de parede do WSL: 96,0 s), com correção do relógio de parede de 1 a 3 s a cada 30 s. Como `due_at` usa `clock_timestamp()` (ADR 0004), uma autorização criada durante o recuo vence na hora, e um salto de correção desloca em 1 a 3 s, no tempo monotônico, o atraso em andamento. Não há correção no código sem abandonar o relógio do banco. O contrato traz a checagem do relógio; antes da avaliação e da UAT, convém ressincronizar (`wsl --shutdown` ou reinício do Docker Desktop). Isso pode causar falha esporádica em medições de tempo de qualquer feature (F03 em especial).
3. **Incidente de isolamento (meu):** uma primeira gravação dos documentos usou heredoc dentro de `wsl.exe ... bash -lc`, que reavalia as crases. O shell executou os trechos entre crases, a partir do repositório principal e sem as variáveis de isolamento, entre eles `./catraca gates` e `./catraca audit`. Efeito verificado depois, só com leitura: no projeto `catraca`, a suíte recriou o banco `catraca_test` (o `catraca-db-1` em execução tinha sido criado a partir do worktree da F02, e uma execução de testes simultânea ali pode ter falhado por isso); o `audit` só leu o banco; o ciclo de vida fez `reset` do projeto `catraca-gate` (porta 18181); a tag `catraca-app:local` foi reconstruída com o código da `main`. Nada foi derrubado nem removido por mim depois disso. Os documentos corrompidos nunca foram commitados e foram reescritos.

## Pedidos de mudança fora da branch (não editados)
- `docs/governanca/acordo-de-trabalho.md`, "Estado atual" (e o arquivo de estado do projeto, na `main`): F04 implementada na `feat/f04-gateway`, aguardando avaliação.
- `README.md`: no status, citar o gateway simulado; informar que `--delay` aceita `DEFAULT=<ms>` e que o sorteio do gateway fica dentro das faixas do brief.
- `AGENTS.md`: acrescentar o aviso de passar `-p` ao `docker compose` direto quando houver ambientes paralelos, e não usar crases em comandos inline via `wsl.exe`.
- Núcleo: `compose.yaml` (risco 1).

## Pendências
1. XC-F03-F04.1 a .3, F03-A19, A21 e A22: dependem de F03 (contrato §4).
2. Autorizações criadas por `/internal/gateway/authorize` aparecem como órfãs na auditoria A4, por desenho.
3. Risco 2 (relógio).

## Definition of Ready (quem recebe confere)
- [ ] Objetivo e critérios de aceite claros (contrato mapeia F04-A01 a A09 e os cross-feature)
- [ ] Entradas disponíveis por caminho de arquivo (contrato, spec, plano, commit)
- [ ] Dependências resolvidas (só F00, já na `main`)

## Definition of Done (quem entrega confere)
- [x] Critério de saída atendido (gate rápido 3 vezes e gate completo; saída na evidência)
- [x] Artefato no lugar certo, sem duplicar informação
- [x] Documentação e testes atualizados
- [ ] Estado atual do acordo atualizado (não editado nesta branch paralela; pedido acima)
