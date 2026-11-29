# F04 (gateway simulado): implementação entregue para avaliação
- **De → Para:** engenheiro → avaliador (instância nova, via sessão principal)
- **Situação:** pronta para avaliação. No commit `69f3300`, três gates rápidos e o gate completo passaram sob a trava única do host (257 testes). `origin/main` está integrada por merge, sem rebase.
- **O quê:** feature F04 (wave 1) na branch `feat/f04-gateway`: módulo `src/modules/gateway/` (migração, `authorize`, `resultsFor`, `/internal/gateway` no perfil de teste, sonda do modo padrão), testes novos (`tests/integration/f04-*.test.ts`, `tests/support/f04-gateway.ts`) e documentos da feature.
- **Por quê:** F03 (wave 2) consome a autorização do cartão; F04 não depende de F01 nem de F02.
- **Para quê:** o avaliador verifica contra o contrato; depois a branch pode ser integrada.
- **Como:**
  - Contrato (única entrada de verificação): `docs/engenharia/features/F04-gateway/contrato.md`; spec e plano na mesma pasta.
  - Código a avaliar: `036d206` (merge da `origin/main`, com F02 e a tag de imagem por projeto); os commits posteriores só trazem documentação.
  - Evidência do implementador (não substitui a avaliação): `docs/engenharia/features/F04-gateway/evidencia-implementador.md`.
  - Subir isolado, a partir de um clone no commit:
    ```sh
    export CATRACA_PROJECT=catraca-ev-f04 CATRACA_PORT=18204
    export CATRACA_GATE_PROJECT=catraca-ev-f04-gate CATRACA_GATE_PORT=18214
    ./catraca reset && ./catraca up          # ou ./catraca up --test
    ./catraca gates && ./catraca gates --full
    ./catraca reset                          # ao terminar
    ```
    Passe sempre `-p "$CATRACA_PROJECT"` ao `docker compose`.
- **Núcleo:** a branch não altera `src/core/`, `compose.yaml`, `catraca`, `scripts/`, testes de outras features, `AGENTS.md`, `README.md` nem o acordo. O que mudou nesses caminhos veio do merge da `main`. Uma correção que fiz no teste `f00-parallel-modules` foi descartada, porque a `main` já trazia a dela (`9a9d684`).

## Decisões
| # | Decisão | Motivo | Quem confirma |
|---|---|---|---|
| 1 | Sorteio entre o início da faixa **mais 250 ms** e o teto (2,25 a 4,0 s; 32,25 a 38 s). Atraso fixado no perfil de teste não recebe folga | `due_at` é anterior ao commit e à resposta; com folga de 50 ms, uma rajada de 30 chegou a 1.960 ms em tempo real. O teto, que sustenta os prazos do ADR 0012, não muda. A folga não depende do perfil de teste | arquiteto-solucao (ciência; ADR 0004) |
| 2 | `GET /internal/gateway/authorizations/:id` devolve só `{ outcome, dueAt, createdAt }` | contratos §12; a frase do §3 sobre `last4` é ambígua | arquiteto-software |
| 3 | Sonda `src/modules/gateway/probe.ts` (transação sempre desfeita) | no modo padrão não há `/internal` e, sem F03, não haveria como observar por comando que a variável é ignorada | arquiteto-solucao (ciência) |
| 4 | Testes de tempo medem pelo relógio de parede (o do banco), com amostra dupla; os testes rápidos dão folga a correções do relógio e conferem o valor exato do atraso no banco | ADR 0012 (um único relógio); risco 1 | testador |

## Riscos e ocorrências
1. **Relógio desta máquina instável (pode exigir ação da pessoa responsável):** nesta VM WSL2, a cada 30 s o relógio de parede recuava cerca de 27 s por uns 220 ms. Numa janela de cerca de 95 s, o monotônico do WSL andou 93,5 s, o Windows 95,6 s e o relógio de parede do WSL 96,0 s; o relógio de parede também recebia correções para a frente a cada 30 s. Como `due_at` usa `clock_timestamp()` (ADR 0004), uma autorização criada durante o recuo vence na hora, e um salto de correção desloca o atraso percebido em andamento. A rodada 2 do gate rápido falhou com excesso de 27.367 ms, compatível com o primeiro caso (inferência, sem reprodução isolada). Enquanto o relógio estiver assim, os gates podem falhar de forma esporádica, e medições de tempo de F03 também. Não vejo correção no código sem abandonar o relógio do banco. O contrato traz a checagem; antes dos gates, da avaliação e da UAT, convém ressincronizar (`wsl --shutdown` ou reinício do Docker Desktop), com os demais agentes parados.
2. **Memória:** com suítes simultâneas, o host ficou sem memória e uma sequência de gates foi encerrada. Derrubei e apaguei apenas os meus projetos (`catraca-f04` e `catraca-f04-gate`). A coordenação então pediu que todo gate rode em primeiro plano com `flock /tmp/catraca-gates.lock ./catraca gates`; as execuções finais seguiram essa trava (a ferramenta passou para segundo plano as que duraram mais de 180 s, sem soltar a trava).
3. **Imagem compartilhada (resolvido):** a tag fixa `catraca-app:local` foi trocada na `main` por uma tag por projeto (`e50d001`), já integrada.
4. **Incidente de isolamento (meu):** a primeira gravação dos documentos usou heredoc dentro de `wsl.exe ... bash -lc`, que reavalia as crases. O shell executou os trechos entre crases, a partir do repositório principal e sem as variáveis de isolamento, entre eles `./catraca gates` e `./catraca audit`. Verificado depois, só com leitura: no projeto `catraca`, a suíte recriou o banco `catraca_test` (o `catraca-db-1` em execução tinha sido criado a partir do worktree da F02, e uma execução de testes simultânea ali pode ter falhado por isso); o `audit` só leu o banco; o ciclo de vida fez `reset` do projeto `catraca-gate` (porta 18181); a tag `catraca-app:local` foi reconstruída com o código da `main`. Não derrubei nem apaguei o `catraca-db-1`. Os documentos corrompidos nunca foram commitados e foram reescritos. O mesmo efeito do `wsl.exe` esvaziou um `$i` de um laço (três rodadas no mesmo log); passei a usar arquivos de script.

## Pedidos de mudança fora da branch (não editados)
- `docs/governanca/acordo-de-trabalho.md` ("Estado atual") e `docs/governanca/estado.json`: F04 implementada na `feat/f04-gateway`, com gates finais pendentes.
- `README.md`: no status, citar o gateway simulado; informar que `--delay` aceita `DEFAULT=<ms>` e que o sorteio do gateway fica dentro das faixas do brief.
- `AGENTS.md`: registrar a trava única do host para os gates quando houver ambientes paralelos; avisar para passar `-p` ao `docker compose` direto quando houver ambientes paralelos, e para não pôr crases nem variáveis de shell em comandos inline via `wsl.exe` (usar arquivo de script).

## Pendências
1. Os itens por comando do contrato (V01 a V14) não foram ensaiados pelo implementador.
2. XC-F03-F04.1 a .3, F03-A19, A21 e A22: dependem de F03 (contrato §4).
3. Autorizações criadas por `/internal/gateway/authorize` aparecem como órfãs na auditoria A4, por desenho.
4. Risco 1 (relógio): pode causar falha esporádica nos gates e nas medições da avaliação.

## Definition of Ready (quem recebe confere)
- [ ] Objetivo e critérios de aceite claros (contrato mapeia F04-A01 a A09 e os cross-feature)
- [ ] Entradas disponíveis por caminho de arquivo (contrato, spec, plano, commit)
- [ ] Dependências resolvidas (só F00, já na `main`)

## Definition of Done (quem entrega confere)
- [x] Critério de saída atendido (gate rápido 3 vezes e gate completo; saída na evidência)
- [x] Artefato no lugar certo, sem duplicar informação
- [x] Documentação e testes atualizados
- [ ] Estado atual do acordo atualizado (não editado nesta branch paralela; pedido acima)
