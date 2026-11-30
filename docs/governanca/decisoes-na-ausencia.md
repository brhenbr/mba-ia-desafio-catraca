# Para revisar: decisões e ocorrências durante a ausência

Índice para a pessoa responsável. Dono: Governança. O motivo, as alternativas e como desfazer estão no registro de cada linha (pasta `registros/`); aqui só se aponta.

| Assunto | O que foi decidido ou ocorreu | Registro |
|---|---|---|
| Relógio do host | `systemd-timesyncd` desativado no WSL, com autorização. Desfazer: `sudo systemctl enable --now systemd-timesyncd` | [relógio](registros/2026-11-29-relogio-do-host.md) |
| F04, primeira avaliação | descartada: o avaliador alterou o ambiente avaliado | [descartada](registros/2026-11-29-avaliacao-f04-descartada.md) |
| F07 | avaliação aceita apesar de uma negativa de permissão no meio dela | [ocorrências](registros/2026-11-29-avaliacao-f07-ocorrencias.md) |
| F06 e F10 | relatório não gravado; novas avaliações por decisão da pessoa responsável (opção A) | [bloqueio](registros/2026-11-29-relatorio-f06-bloqueado.md) |
| Guardas x F07 | export restaurado no núcleo, sem executar a edição negada na F07 | [bloqueio](registros/2026-11-29-bloqueio-guardas-f07.md) |
| Correção dos guardas | a sessão principal corrigiu a base de comparação do contrato; um ataque extra negado não foi repetido | [integrada](registros/2026-11-30-guardas-integrada.md) |
| Correções do UAT | seção de exemplo só no perfil de teste; um avaliador contornou o bloqueio de `sleep` numa espera | [integradas](registros/2026-11-30-uat-correcoes-integradas.md) |
| PRD | dependência F02 → F09 declarada depois da construção; F09 reavaliada | [dependência](registros/2026-11-30-dependencia-f09-f02.md) |
| Latência da compra | pool de 8 conexões; com disco lento o limite de 1 s ainda pode ser excedido: aceito e documentado. Alternativa mais robusta: agrupar compras do mesmo evento (redesenho da F03) | [latência](registros/2026-11-30-latencia-gate.md) |
| Contrato da F00 | atualizado e composto com os dois contratos de correção | [consolidado](registros/2026-11-30-contrato-f00-consolidado.md) |

## Desvios sem registro próprio
- **Ordem das waves:** as branches foram empilhadas e a ordem de dependência foi respeitada nos merges, não na abertura dos PRs: o PR #6 (F03) foi aberto antes da integração do PR #5 (F04), de que depende, e o PR #7 (F07), antes da integração do PR #6 (F03). Não há como desfazer no histórico.
- **Contêiner avulso:** `catraca-db-1`, deixado por um incidente na implementação da F02, foi parado ao fim, sem apagar o volume. Para religar: `docker start catraca-db-1`.

## Revisão da pessoa responsável
Em 2026-11-30 a pessoa responsável informou que já validou os documentos de testes e as decisões ("Os demais documentos de testes e decisoes, eu ja validei"). Isso não é a validação do produto em UAT nem o aceite final. Informou também que não há como testar em Linux nativo: a máquina disponível só tem Docker.

## UAT e aceite
Validação do produto e aceite registrados em 2026-11-30: [registro](registros/2026-11-30-uat-aceite.md). Não há decisão pendente da pessoa responsável; o envio ao curso é dela.

## Observações da avaliação 13, sem efeito no veredito
Há comentários desatualizados em `scripts/gates-lifecycle.sh` e `src/modules/partner/routes.ts`; segundo o avaliador, no script uma falha do `audit` não reprovaria o ciclo de vida. Não corrigido: mudar o script pede nova avaliação da F00. Detalhe: relatório 13, observações O1 a O4. O teste final confirmou a falha do `audit` no script ([resultado final](../testes/uat/resultado-final.md)); decisão: entregar sem correção, documentado no [manual](../produto/manual.md).
