# F06: evidência do implementador

Não substitui a avaliação. Horários em UTC de 2026-11-29. Código de produto: `87b5098` (nenhuma mudança em `src/` depois dele). Testes: `0c47d1f`. Depois disso só mudaram o contrato (duas verificações dos blocos V04 e V13), esta evidência e o registro.

Ambiente: WSL2 (Ubuntu 24.04), `CATRACA_PROJECT=catraca-f06`, porta 18106, gates em `catraca-f06-gate`/18116, sempre sob `flock /tmp/catraca-gates.lock`. Outros agentes usavam a máquina ao mesmo tempo (F07 e avaliações), com carga média de até 9.

## 1. Contrato no produto
Blocos `sh` da seção 2 extraídos do próprio contrato e executados em uma sessão, após `./catraca reset && ./catraca up --test`. Execução final de 16:08:13 a 16:09:22, com o texto atual do contrato: V01 a V13 com a saída esperada. Trechos:
```
V02  12 linhas IGUAL
V04  16:08:14.933 pendente; 16:08:20.050 confirmado
V08  16:08:26 {"pending":1,"confirmed":1,...,"occupied":2}  -> "Ingressos esgotados", sem purchase-form, 422
     16:09:12 {"confirmed":1,"declined":1,...,"occupied":1} -> formulário de volta e nova compra aceita
V09  5 vezes "1 303   9 422"; occupied 1 e depois 6, 6 ingressos em Meus ingressos
V13  73 linhas de log com /purchase; 0 com o número do cartão
```

## 2. Gates
| Execução | Commit | Resultado | Duração do gate |
|---|---|---|---|
| rápido 1 | `20da3d7` | aprovado, 552 testes (546 passaram, 6 só do completo) | 214 s (teto 300 s) |
| rápido 2 | `20da3d7` | **reprovado**, 545 passaram e 1 falhou (F03-A08) | não se aplica |
| rápido 3 | `0c47d1f` | aprovado, 546 passaram | 212 s |
| rápido 4 | `0c47d1f` | aprovado, 546 passaram | 200 s |
| rápido 5 | `0c47d1f` | aprovado, 546 passaram | 231 s |
| completo 1 | `0c47d1f` | **reprovado**, 551/552 (`f03-domain`) | não se aplica |
| completo 2 | `0c47d1f` | aprovado, 552/552, `CICLO DE VIDA: OK` | 409 s (teto 1500 s) |

A duração não inclui a espera pela trava compartilhada. As duas falhas são em testes da F03, que esta branch não altera. Nenhum teste da F06 falhou em gate.

### Falhas e o que se sabe delas
Não foram contaminadas por salto de relógio, até onde há medição: a sessão principal informou que o host não salta desde cedo; um monitor (parede x monotônico) de 70 s depois da primeira falha não registrou salto, e `systemd-timesyncd` estava inativo. Um segundo monitor, iniciado antes do rápido 3, não registrou salto até ser encerrado pelo sistema por falta de memória. Ele não cobriu os gates completos. As causas abaixo são **inferência** pela leitura dos testes; não as reproduzi isoladamente.

1. `f03-concurrency`, "F03-A08 e C12" (rápido 2): esperava 5 aceitas na primeira rajada de 50 e houve 10. No nível rápido as autorizações vencem 600 ms depois de cada compra; se a rajada, que a trava serializa, passa disso, as recusas liberam vagas ainda durante ela. O teste durou 998 ms até falhar. A asserção de ocupação máxima do amostrador vem depois e não chegou a rodar nessa execução.
2. `f03-domain`, "erro em um lote não impede os lotes seguintes" (completo 1): estourou o prazo de 5 s do próprio teste. Ele resolve em lotes de 2 um banco com mais de 200 pendentes deixados pelo teste anterior, concorrendo com o laço de fundo.

Depois do rápido 2 reduzi o custo de CPU da suíte da F06 (menos contas criadas, cada uma custa um `scrypt`), sem retirar critério: o cadastro com `next` hostil passou de 10 para 2 casos (a matriz completa segue na unidade e no login) e a rajada passou de 12 para 8 participantes.

## 3. Medidas da F06 nos gates aprovados
| Medida | Rápidos 1, 3, 4, 5 | Completo 2 |
|---|---|---|
| `0001` visível como confirmado (teto 5 s) | 4059, 2617, 2976, 3712 ms | 3699 ms |
| `0002` visível como recusado (teto 5 s) | 3925, 3626, 3758, 3884 ms | 4156 ms |
| Reenvio simultâneo | 3 rodadas de 10 | 20 rodadas de 10, sempre um 303 e nove 422 |

Todas as medições de tempo real saíram válidas na primeira tentativa (desvio de 0 a 3 ms). São 74 testes da F06 (unidade e integração).

## 4. Teste do teste (mutações manuais em `87b5098`, suíte da F06, nível rápido)
| Mutação | Resultado |
|---|---|
| Compra ignora o veredito do `nonce` | 6 falhas (reenvio em sequência, simultâneo, de outro dono, reinício, cartão inválido, 503) |
| `next` aceita `//host` | 3 falhas (unidade e integração) |
| "Meus ingressos" usa `participantId` da requisição | 1 falha (F06-A07) |
| Página do evento mostra rascunho | 2 falhas (404 idêntico e POST sem vazamento) |
| Vitrine e evento ignoram esgotado | 1 falha (F06-A05, XC-F06-F03) |

Cada mutação foi desfeita com `git checkout -- src`. Uma sexta alteração (um `await` antes do consumo) passou, como esperado: o consumo continua atômico, então não é mutação válida.
