# F08: Check-in: plano

Dono: engenheiro. [Spec](spec.md).

1. Spec e plano.
2. `domain/check-in.ts` (ordem de R10 sobre portas) e teste de unidade com portas falsas, incluindo o cancelamento entre cada par de passos.
3. `api.ts`, `views/fragment.ts`, `section.ts`, `index.ts`; unidade das mensagens, do HTML e do 503.
4. `tests/integration/f08-checkin.test.ts`, um só arquivo com banco próprio (custo no gate): as cinco mensagens pela tela, acesso, XC, e as duas corridas por barreira:
   - simultâneos: o teste retém a linha do ingresso, espera o banco mostrar os envios parados na trava e só então libera;
   - cancelamento no meio: o teste retém o `cancelEvent` real sem commit, espera o envio parar na trava e então comita.
   Nenhum `sleep` ordena a corrida; a espera é pela condição em `pg_stat_activity`.
5. Teste do teste: quebrar a releitura e a condição do `UPDATE` numa cópia e ver os testes falharem.
6. Contrato autossuficiente; executar os próprios blocos do contrato no produto.
7. Gates rápido e completo; evidência e registro; push.

Sem mudança em `src/core/`, em outro módulo ou em teste existente.
