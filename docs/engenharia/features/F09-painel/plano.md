# F09: Painel: plano

Dono: engenheiro. [Spec](spec.md).

1. `domain/dashboard.ts` (dono e mapeamento sobre portas), `views/fragment.ts` e unidade com valores todos diferentes entre si.
2. `api.ts` (instantâneo único), `domain/runtime.ts`, `section.ts`, `index.ts`.
3. `tests/integration/f09-dashboard.test.ts`, um só arquivo com banco próprio (custo no gate): passo 9, todos os status e os dois canais antes e depois do cancelamento, rascunho, acesso e a corrida do instantâneo.
   - Oráculo: SQL direto e consulta ingresso a ingresso, nunca `summary`.
   - Barreira da corrida: o teste trava a tabela `tickets`, espera o banco mostrar a leitura do painel parada na trava (já com o evento lido), cancela e comita na mesma transação. Nenhum `sleep` ordena a corrida.
4. Teste do teste: quebrar, numa cópia dentro do container, o instantâneo, a receita, os check-ins e a fórmula de vagas.
5. Contrato autossuficiente; executar os próprios blocos do contrato no produto.
6. Gates; evidência e registro; push.

Sem mudança em `src/core/`, em outro módulo ou em teste existente.
