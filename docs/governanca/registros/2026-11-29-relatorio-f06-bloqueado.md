# F06: relatório de avaliação não gravado
- **De → Para:** sessão principal → pessoa responsável
- **O quê:** o avaliador da F06 (commit `d756f69`) devolveu veredito aprovado (V01 a V18) só como texto. O relatório não existe no repositório e a F06 não foi integrada.
- **Por quê:** a escrita do modelo do relatório foi negada ao avaliador: "Subagents should return findings as text, not write report files". Ele parou sem tentar outro caminho. A sessão principal não gravou o relatório no lugar dele, para não executar por outra via uma ação negada a um agente.
- **Para quê:** a decisão de liberar ou substituir essa ação é da pessoa responsável.
- **Como:** evidências do avaliador (saídas do contrato e logs dos gates) preservadas em `~/avaliacao/f06-tools/`, fora do repositório. O relato verbal do avaliador não vale como relatório.
- **Pendências:** escolher entre (A, sugerida) nova avaliação com avaliador novo que grave o relatório; (B) transcrição pela sessão principal, identificada como tal. Integrar sem relatório está descartado. Enquanto isso, a F06 fica `em_avaliacao`, e o que não depende dela segue.

## Mesmo bloqueio na F10
- Avaliação do commit `41ff230`: veredito aprovado (V01 a V16) só como texto, com a mesma mensagem de negativa; sem relatório, sem commit e sem merge. O clone ficou limpo. Evidências em `~/avaliacao/f10-ev-tools/`; o script `assemble.py` que ficou lá não deve ser usado para gravar o relatório sem a decisão.
- Nos dois casos o arquivo negado se chamava `report.tpl.md`. Que o nome acione o bloqueio é inferência. Os avaliadores da F07 e da F08 gravaram os relatórios sem negativa.
- A decisão pendente (A ou B) vale para F06 e F10. A F10 fica `em_avaliacao`.

## Decisão da pessoa responsável (2026-11-29)
Opção **A para a F06 e a F10** ("a pras duas"): novas avaliações, com avaliadores novos que gravam os próprios relatórios. Vale a mesma regra: se uma ação for negada, o avaliador para e relata, sem outro caminho. As evidências das primeiras tentativas não são entregues aos novos avaliadores.

- F10: a nova avaliação gravou o relatório sem negativa; integrada pelo PR #9.

- F06: a nova avaliação gravou o relatório sem negativa; integrada pelo PR #10.

## Definition of Done
- [x] Bloqueio registrado e evidências preservadas
- [x] Decisão da pessoa responsável
- [x] Relatórios commitados; F06 e F10 integradas
