# F06: relatório de avaliação não gravado
- **De → Para:** sessão principal → pessoa responsável
- **O quê:** o avaliador da F06 (commit `d756f69`) devolveu veredito aprovado (V01 a V18) só como texto. O relatório não existe no repositório e a F06 não foi integrada.
- **Por quê:** a escrita do modelo do relatório foi negada ao avaliador: "Subagents should return findings as text, not write report files". Ele parou sem tentar outro caminho. A sessão principal não gravou o relatório no lugar dele, para não executar por outra via uma ação negada a um agente.
- **Para quê:** a decisão de liberar ou substituir essa ação é da pessoa responsável.
- **Como:** evidências do avaliador (saídas do contrato e logs dos gates) preservadas em `~/avaliacao/f06-tools/`, fora do repositório. O relato verbal do avaliador não vale como relatório.
- **Pendências:** escolher entre (A, sugerida) nova avaliação com avaliador novo que grave o relatório; (B) transcrição pela sessão principal, identificada como tal. Integrar sem relatório está descartado. Enquanto isso, a F06 fica `em_avaliacao`, e o que não depende dela segue.

## Definition of Done
- [x] Bloqueio registrado e evidências preservadas
- [ ] Decisão da pessoa responsável
- [ ] Relatório commitado e F06 integrada
