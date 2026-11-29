# F07: evidência do implementador

Não substitui a avaliação. Todos os horários são UTC de 2026-11-29. Commit exercitado: `5076537` (código, testes e contrato). Depois dele só mudaram documentos desta pasta e o registro.

Ambiente: WSL2 (Ubuntu 24.04), 4 CPUs, `CATRACA_PROJECT=catraca-f07`, porta 18107, gates em `catraca-f07-gate`/18117, sob `flock /tmp/catraca-gates.lock`. A máquina foi dividida com o ambiente da F06 e com a avaliação da F04.

## 1. Comandos do contrato no produto
Blocos `sh` extraídos do próprio [contrato.md](contrato.md) e executados em uma sessão, de 14:13:19 a 14:16 (V01 a V10), sob o `flock`. Todas as respostas conferiram com o esperado.
- **V01 e V02:** `[] [200]` com a chave; as 13 demais linhas de V01 e as 5 de V02 `401 unauthorized`.
- **V03 a V07:** formatos exatos; V04 com última compra em `202 0.0095s`; V05 com 17 respostas `422` e contagem `0`; V06 na ordem esperada; V07 `partner|(sem conta)|participante@catraca.test`.
- **V08:** 20 rodadas, todas `5 202` e `25 409`, `ocupadas=5`, `codigos=5`, `availableSeats 0`.
- **V09:** contagens `0` e `0`; `./catraca audit` com A1 a A9 `ok` e `AUDITORIA OK`.
- **V10:** modo padrão; `availableSeats` 0 e, 5 s depois, `confirmed`, `declined` e 1; `/internal` 404.

## 2. Gates
Sete execuções oficiais (`./catraca gates`) no commit `5076537`, cada uma com um monitor de saltos (relógio de parede x monotônico, limiar de 0,5 s) em paralelo. **Nenhum salto** foi registrado em nenhuma das sete. Nenhum teste da F07 falhou em nenhuma.

| Execução | Início | Testes (passaram, falharam, pulados) | Duração | Resultado |
|---|---|---|---|---|
| rápido 1 | 14:17:06 | 533 (526, 1, 6) | não medida | **reprovado**: `f03-mutation` C4 |
| rápido 2 | 14:22:31 | 533 (526, 1, 6) | não medida | **reprovado**: `f03-concurrency` F03-A08 |
| rápido 3 | 14:36:33 (fila do `flock` até cerca de 14:44) | 533 (524, 3, 6) | não medida | **reprovado**: `f03-concurrency` F03-A01 e F03-A08, `f03-mutation` C4 |
| rápido 4 | 14:54:19 | 533 (527, 0, 6), ciclo de vida OK | 313 s | **reprovado** pelo teto de 300 s |
| rápido 5 | 15:06:58 | 533 (527, 0, 6), ciclo de vida OK | 213 s | aprovado |
| rápido 6 | 15:13:32 | 533 (527, 0, 6), ciclo de vida OK | 210 s | aprovado |
| completo 1 | 15:21:33 | 533 (533, 0, 0), ciclo de vida OK | 375 s (teto 1500 s) | aprovado |

No completo, F07-A11 fez 20 rodadas por HTTP, todas com 5 respostas `202` e 25 `409`.

### Causa das reprovações
- A máquina de 4 CPUs estava dividida: avaliação da F04 e gates e ambiente da F06. Carga média de 1 minuto lida entre 5 e 11 em torno das execuções reprovadas; as execuções 5 e 6 começaram depois de a espera deixar a carga baixar (3,4 na 5; 5,7 na 6).
- Os três testes que falharam são da F03, não carregam código da F07 e dependem de janelas de tempo: C4 abre a janela da mutação com `sleep` (a edição precisa terminar em cerca de 220 ms; a falha mostra `[false, true]`, a edição chegou depois da compra); F03-A08 exige 50 compras dentro de 600 ms, antes de a primeira recusa liberar vaga (saíram 10 aceitas em vez de 5); F03-A01 exige menos de 1 s por compra em rajada.
- **Comparação A/B**, na mesma janela do `flock`, só com `vitest` no container:

| Suíte (14:49:53 a 14:54:06) | Resultado |
|---|---|
| sem os arquivos da F07 (45 arquivos) | **reprovada**: F03-A08 e `f03-domain` "erro em um lote não impede os lotes seguintes"; 470 passaram, 2 falharam |
| completa, com a F07 (52 arquivos), em seguida | 527 passaram, 0 falharam |

  Falhas desse tipo aparecem sem a F07. A comparação é de uma execução de cada lado: mostra que a F07 não é necessária para a falha, mas não mede se os arquivos a mais mudam a frequência dela.
- Nenhum teste foi alterado ou afrouxado por causa disso. No rápido 4, o excesso de teto ocorreu com a mesma suíte que depois fez 213 e 210 s.

## 3. Teste do teste
Fonte alterado só na cópia dentro do container `tests`:
| Mutação | Resultado |
|---|---|
| Sem a falha fechada do módulo (spec 3.1) | o caso "caminho codificado ou em forma absoluta" reprova: esperado 401, recebido 200 |
| Listagem sem a releitura dos eventos à venda (spec 3.4) | o teste de unidade do cancelamento entre as leituras reprova |

## 4. O que não foi verificado
- Avaliação independente: não feita (quem implementa não avalia).
- "Meus ingressos" pela tela (F07-A10) e a vitrine: F06. Provado pela operação que a tela usará e por SQL.
- Painel e XC-FLX-02 (soma dos canais): F09 e fluxo final.
- F04 segue sem aprovação.
