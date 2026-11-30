# fix/core-guards pronta para avaliação
- **De → Para:** engenheiro → avaliador (instância nova), via sessão principal
- **O quê:** `main` (`abf78d0`, com a F08) integrada; dois testes corrigidos; gate um pouco mais rápido; contrato reescrito.
- **Por quê:** a branch precisa de avaliação independente, e ainda vão entrar F06, F09 e F10.
- **Para quê:** uma só avaliação da branch.
- **Como:** código em `c3cba2b`; contrato em `docs/engenharia/features/F00-base/contrato-correcao-guardas.md`. `src/modules/` não foi alterado nesta etapa.

## Decisões
- **F08:** a asserção de seções exigia a lista exata `['checkin','example']`, que qualquer seção nova quebraria. Agora filtra essas duas (presença, unicidade, ordem). A linha e o comentário são iguais aos da `feat/f10-edicao`, para o merge não conflitar.
- **F03-A22 (achado):** falso positivo aleatório, sem relação com carga: `"responseTime":2.740000000000009` contém `400000000000`. Reprovou 1 vez numa sonda da união. As varreduras de log de F03 e F07 zeram só esse campo numérico (`tests/support/log-timings.ts`, com teste).
- **Gate:** `docker info` (0,7 a 1,0 s) trocado por `docker version` (0,07 a 0,13 s); os dois falham sem daemon. O wrapper roda mais de dez vezes por gate; no ciclo de vida foram cerca de 6 s a menos em uma comparação (86 para 81 s). Ganho pequeno, dentro da variação do total.

## Para onde vai o tempo (gate rápido, máquina livre, antes da mudança: 223 s)
| Etapa | Tempo |
|---|---|
| build da imagem e subida do banco | 8 s |
| `tsc` | 4 s |
| suíte comum (3 workers) | cerca de 77 s |
| grupo isolado (soak 30 s, latência 2 s, partida do vitest) | cerca de 35 s |
| ciclo de vida | 94 s: subida limpa 16, seeds 5, down 4, down/up 11, restart 6, reset/up 21, perfil de teste 28, demais 5 |

Soma dos casos por arquivo, os maiores: `f03-soak` 32 s, `f03-concurrency` 31 s, `f03-mutation` 13 s, `f07-xc` 12 s, `f03-timing` 12 s, `f03-domain` 10 s, `f04-gateway` 10 s, `f01-accounts` 9 s.

**Limite:** a máquina é um i7-4500U (2 núcleos físicos, 4 threads). A suíte com 3 workers usa 66% das CPUs lógicas, com 3% de iowait.

| Alternativa testada (união) | Resultado | Decisão |
|---|---|---|
| ciclo de vida em paralelo com a suíte comum | suíte de cerca de 96 para 168 s, total 231 s contra 234 s, carga até 13 | descartada |
| 5 workers | suíte comum de 97 para 90 s, CPU em cerca de 90% | descartada: pouco ganho, mais disputa |
| `pool=threads` | 101 s contra 97 a 99 s | descartada |

## União com F06, F09 e F10
Cópia descartável com os arquivos de `src/` e `tests/` de `d756f69`, `a4272c9` e `41ff230`, sem commit; apagada ao final. Nenhum conflito (a linha da F10 em `f08-checkin` já está aqui). 774 testes, antes dos 8 novos de varredura de log.

| Execução | Gate | Resultado | Duração | Carga inicial / média / máxima |
|---|---|---|---|---|
| união 1 | anterior | aprovado | 234 s | 1,8 / 5,1 / 7,2 |
| união 2 | experimento em paralelo | aprovado | 231 s | 2,1 / 9,3 / 13,4 |
| união 3 | final | aprovado | 236 s | 0,3 / 4,6 / 6,8 |

**Folga prevista: cerca de 64 s (21%) com a máquina livre.** Não há garantia sob carga externa: nesta branch já houve 256 a 294 s com a máquina disputada, de 1,15 a 1,45 vez os tempos livres daqui; nessa proporção a união pode passar de 300 s.

## Gates na branch (`c3cba2b`, árvore limpa)
Em sequência, sob a trava. No ar, de fora: só `catraca-db-1`, de outro projeto. Todas as execuções do gate oficial na branch nesta etapa:

| Execução | Resultado | Duração | Carga inicial / média / máxima | F03-A01 máx. |
|---|---|---|---|---|
| base (`25d8074` + linha da F08) | aprovado, 654 (6 pulados) | 223 s | 0,5 / 4,1 / 5,9 | 482 ms |
| rápido 1 | aprovado, 662 (6 pulados) | 201 s | 0,7 / 4,1 / 6,8 | 483 ms |
| rápido 2 | aprovado, 662 (6 pulados) | 200 s | 5,8 / 5,4 / 6,2 | 557 ms |
| rápido 3 | aprovado, 662 (6 pulados) | 205 s | 4,8 / 4,9 / 5,7 | 686 ms |
| completo | aprovado, 662 | 455 s | 4,2 / 4,5 / 6,7 | 466 ms |

A carga inicial alta de 2 e 3 vem da execução anterior. O F03-A01 não falhou com a máquina livre; limite inalterado.

Sondas só da suíte comum na união (não são o gate): 3 workers, verde (97 s); 5 workers, verde (90 s); 3 workers repetida, **reprovada** no F03-A22 acima (99 s; era para ser a de `threads`, e o parâmetro não entrou); `threads`, já com a correção, verde (101 s).

Os gates foram chamados em primeiro plano por um script que mede tempo e carga; a ferramenta moveu para segundo plano as chamadas com mais de 180 s, sem execução simultânea.

## Opções se a folga não bastar (nada aplicado)
| Opção | A favor | Contra |
|---|---|---|
| rodar gates avaliativos com a máquina livre (sugerida) | nada muda | depende de disciplina |
| C14 menor no rápido (o completo mantém 120 s) | ganha o que for cortado dos 30 s | verifica menos no rápido |
| menos passos do ciclo de vida no rápido | ganha dezenas de segundos | verifica menos no rápido |
| máquina com mais núcleos físicos | sem perda | fora do alcance dos agentes |

## Pendências
- Avaliação independente. Os itens G1 a G4 não foram repetidos com `curl` depois do merge da F08.
- Quem integrar F06, F09 e F10: medir o gate com a união real.
- F10: o merge de `f08-checkin` deve ser trivial; conferir.
- Estado atual do acordo e `estado.json`: não alterados (Governança).

## Definition of Ready (quem recebe confere)
- [ ] Contrato, commit e ambiente

## Definition of Done (quem entrega confere)
- [x] Gate rápido 3 vezes seguidas e completo aprovados na branch
- [x] Contrato atualizado; testes atualizados
- [ ] Estado atual do acordo: não alterado (Governança)
