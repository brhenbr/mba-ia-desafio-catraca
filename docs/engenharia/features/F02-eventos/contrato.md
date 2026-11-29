# F02: Eventos (domínio): contrato de verificação

Dono: engenheiro (escreve); avaliador (executa). Origem dos critérios: [PRD](../../../produto/prd.md) seção 7 (F02-A01 a A10) e seção 8 (XC com F02). Spec: [spec.md](spec.md). Contrato do módulo e rotas `/internal`: [contratos.md §2 e §12](../../../arquitetura/software/contratos.md). Superfície de verificação: [ADR 0005](../../../arquitetura/adr/0005-superficie-de-verificacao.md).

## 1. Pré-requisitos de ambiente
- Docker (Compose v2, daemon ativo), Git e `curl`; Node não é necessário no host. Comandos a partir da raiz do repositório, no commit informado na passagem.
- Subir em **perfil de teste**: `./catraca reset && ./catraca up --test` (porta padrão `18080`; a passagem informa outra, se houver). F02 não tem tela: tudo passa por `/internal/events`, que exige `X-Test-Token` (valor padrão `catraca-test-token`).
- Os blocos `sh` da seção 2 formam **uma sessão contínua de shell** (as variáveis passam de um bloco ao seguinte). Cada bloco imprime `--- Vxx` e o resultado esperado está logo abaixo dele.
- Datas dos exemplos: eventos em `2030-06-01`; "ontem" fixo em `2026-11-27`.

```sh
API=${API:-http://localhost:18080}; T='X-Test-Token: catraca-test-token'; J='Content-Type: application/json'
A=org_dono_a; B=org_dono_b            # F02 não conhece contas: o ator é só um texto de até 64 caracteres
api() { curl -s -w ' [%{http_code}]\n' -H "$T" -H "$J" "$@"; }
mk()  { api -X POST $API/internal/events -d "{\"actorId\":\"${4:-$A}\",\"name\":\"Show\",\"venue\":\"Bar\",\"startsAt\":\"$1\",\"capacity\":${2:-5},\"price\":\"${3:-100.00}\"}"; }
idof() { sed -n 's/.*"id":"\(evt_[a-z0-9]*\)".*/\1/p'; }
act() { api -X "$1" $API/internal/events/$2$3 -d "{\"actorId\":\"${4-$A}\"${5:+,$5}}"; }   # act METODO ID /sufixo ator campos ("" = ator vazio)
clock() { api -X POST $API/internal/clock -d "$1"; }
```

## 2. Itens verificáveis por comando

### Criação e validação (R01)
| Item | Critérios |
|---|---|
| V01 | F02-A01 |
| V02 | F02-A02 |
| V03 | F02-A03 |

```sh
echo "--- V01 criar: 201, state draft, priceCents 10000, startsAt com -03:00"
R=$(mk 2030-06-01T20:00 5 100.00); echo "$R"; E1=$(echo "$R" | idof)
```
Esperado: `[201]`, corpo com `"state":"draft"`, `"priceCents":10000`, `"capacity":5`, `"ownerId":"org_dono_a"` e `"startsAt":"2030-06-01T20:00:00-03:00"`.

```sh
echo "--- V02 rejeições (cada linha: código esperado entre colchetes na saída)"
mk 2030-06-01T20:00 0                       # invalid_capacity  [422]
mk 2030-06-01T20:00 2.5                     # invalid_capacity  [422]
mk 2030-06-01T20:00 5 0                     # invalid_price     [422]
mk 2030-06-01T20:00 5 -10                   # invalid_price     [422]
mk 2030-06-01T20:00 5 10.123                # invalid_price     [422]
api -X POST $API/internal/events -d "{\"actorId\":\"$A\",\"name\":\"\",\"venue\":\"Bar\",\"startsAt\":\"2030-06-01T20:00\",\"capacity\":5,\"price\":\"1\"}"    # invalid_name  [422]
api -X POST $API/internal/events -d "{\"actorId\":\"$A\",\"name\":\"Show\",\"venue\":\"  \",\"startsAt\":\"2030-06-01T20:00\",\"capacity\":5,\"price\":\"1\"}"  # invalid_venue [422]
```
Esperado: cada pedido responde `{"error":"<código do comentário>"} [422]`; nenhum evento novo existe (os testes `F02-A02` do gate conferem que a lista do dono continua vazia).

```sh
echo "--- V03 data: ontem, instante atual, e a data do resultado final da edição"
mk 2026-11-27T20:00                          # invalid_start [422]
NOW=$(curl -s -H "$T" $API/internal/clock | sed -n 's/.*"now":"\([^"]*\)".*/\1/p')
mk "$NOW"                                    # invalid_start [422] (o instante lido já é passado ao chegar)
act POST $E1 /publish                        # 200 (publica E1 para o teste de edição)
clock '{"advanceMs":157680000000}'           # relógio da aplicação +5 anos (só a porta Clock)
act PATCH $E1 "" $A '"name":"Novo nome"'     # invalid_start [422]: a data final vale mesmo sem o patch mexer nela
act PATCH $E1 "" $A '"name":"Novo nome","startsAt":"2035-06-01T20:00"'   # 200: corrigir a data na mesma edição resolve
clock '{}'                                   # reinicia o relógio
```
Esperado: `[422] invalid_start`, `[422] invalid_start`, `[200]` (publicado), `{"offsetMs":157680000000,...}`, `[422] invalid_start`, `[200]` com `"name":"Novo nome"` e `startsAt` 2035, e `{"offsetMs":0,...}`.

### Estados, à venda, cancelamento (R02, R11)
| Item | Critérios |
|---|---|
| V04 | F02-A04, XC-F05-F02 (parte de F02), XC-F06-F02 (parte de F02), XC-F07-F02 (parte de F02) |
| V05 | F02-A05, XC-F10-F02 (parte de F02: edição de cancelado rejeitada) |
| V06 | F02-A06 |
| V07 | F02-A07, XC-F10-F02 (parte de F02: preço refletido), XC-F06-F02 e XC-F07-F02 (preço alterado visível na leitura) |
| V09 | F02-A09 |

```sh
echo "--- V04 rascunho fora de à venda; depois de publicar, aparece"
E2=$(mk 2030-06-02T20:00 3 100.00 | idof)
api $API/internal/events/on-sale | grep -c "$E2"        # 0
act POST $E2 /publish                                     # [200] "state":"published"
api $API/internal/events/on-sale | grep -c "$E2"        # 1
```
Esperado: `0`, `[200]` publicado, `1`.

```sh
echo "--- V05 cancelar publicado: sai de à venda; editar, publicar e cancelar de novo são rejeitados sem efeito"
act POST $E2 /cancel                                      # [200] "state":"cancelled"
api $API/internal/events/on-sale | grep -c "$E2"        # 0
BEFORE=$(api $API/internal/events/$E2)
act PATCH $E2 "" $A '"name":"x"'                          # event_cancelled [409]
act POST $E2 /publish                                     # invalid_state   [409]
act POST $E2 /cancel                                      # invalid_state   [409]
[ "$(api $API/internal/events/$E2)" = "$BEFORE" ] && echo "SEM EFEITO"
```
Esperado: `[200]` cancelado, `0`, `event_cancelled [409]`, `invalid_state [409]` duas vezes e `SEM EFEITO`.

```sh
echo "--- V06 rascunho não cancela"
E3=$(mk 2030-06-03T20:00 | idof); act POST $E3 /cancel     # invalid_state [409]
api $API/internal/events/$E3                               # "state":"draft"
```

```sh
echo "--- V07 preço R\$ 100,00 para R\$ 150,00: 15000 centavos, lotação mantida"
E4=$(mk 2030-06-04T20:00 8 100.00 | idof); act POST $E4 /publish >/dev/null
act PATCH $E4 "" $A '"price":"150.00"'                     # [200] "priceCents":15000,"capacity":8
api $API/internal/events/on-sale | grep -o "\"id\":\"$E4\"[^}]*"   # priceCents 15000 também na leitura de à venda
```

```sh
echo "--- V09 rascunho com data vencida não publica"
E5=$(mk 2030-06-05T20:00 | idof)
clock '{"advanceMs":157680000000}'
act POST $E5 /publish                                      # invalid_start [422]
clock '{}'
api $API/internal/events/$E5                               # "state":"draft"
```

### Dono (R13) e identificador
| Item | Critérios |
|---|---|
| V08 | F02-A08 (e a base de F05-A05, F10-A07, F08-A09) |
| V10 | F02-A10 |

```sh
echo "--- V08 outro dono, ator vazio ou ausente: mesma resposta de evento inexistente, nada muda"
E6=$(mk 2030-06-06T20:00 | idof); act POST $E6 /publish >/dev/null; BEFORE=$(api $API/internal/events/$E6)
for WHO in $B ""; do
  act PATCH $E6 "" "$WHO" '"name":"invadido"'; act POST $E6 /publish "$WHO"; act POST $E6 /cancel "$WHO"
  act PATCH evt_zzzzzzzzzz "" "$WHO" '"name":"invadido"'; act POST evt_zzzzzzzzzz /cancel "$WHO"
done
api -X POST $API/internal/events/$E6/cancel -d '{}'        # sem actorId
api -X POST $API/internal/events/evt_zzzzzzzzzz/cancel -d '{}'
[ "$(api $API/internal/events/$E6)" = "$BEFORE" ] && echo "SEM EFEITO"
```
Esperado: todas as respostas são `{"error":"not_found"} [404]`, idênticas entre o evento real e o inexistente; `SEM EFEITO`.

```sh
echo "--- V10 identificador: string evt_ + 10 caracteres, não inteiro sequencial"
echo "$E1 $E2 $E3" | tr ' ' '\n' | grep -Ec '^evt_[a-z0-9]{10}$'   # 3
```

### Persistência e perfil
| Item | Critérios |
|---|---|
| V11 | XC-F02-F00 |
| V12 | ADR 0005 item 1 e 7 (rotas só em perfil de teste) |

```sh
echo "--- V11 o evento persiste a derrubar e subir"
BEFORE=$(api $API/internal/events/$E1)
./catraca down >/dev/null 2>&1 && ./catraca up --test >/dev/null 2>&1
[ "$(api $API/internal/events/$E1)" = "$BEFORE" ] && echo "PERSISTIU"
```
Esperado: `PERSISTIU` (o evento criado em V01 e editado em V03 volta igual).

```sh
echo "--- V12 modo padrão: /internal/events não existe (404 igual a qualquer rota desconhecida)"
./catraca up >/dev/null 2>&1
curl -s -o /dev/null -w '%{http_code}\n' -H "$T" $API/internal/events/on-sale          # 404
[ "$(curl -s -H "$T" $API/internal/events/on-sale)" = "$(curl -s $API/rota-que-nao-existe)" ] && echo "MESMO CORPO"
./catraca up --test >/dev/null 2>&1                                                      # volta ao perfil de teste
echo "--- sem token no perfil de teste"
curl -s -o /dev/null -w '%{http_code}\n' $API/internal/events/on-sale                  # 401
```

### Testes automatizados do gate (`./catraca gates`, executados pelo avaliador)
Nomes de arquivo para procurar na saída verbose do vitest.
| Item | Arquivo | O que prova | Critérios |
|---|---|---|---|
| V13 | `src/modules/events/domain/validate.test.ts` | matriz de R01 e precedência nome, local, data, lotação, preço; data estritamente posterior ao instante | F02-A01 a A03 |
| V14 | `tests/integration/f02-domain.test.ts` | A01 a A10 pela `api.ts` com relógio fixo; dono e inexistente indistinguíveis; leituras; `lockEvent` trava a linha (`NOWAIT` falha em outra conexão); `tx` do chamador; restrições do banco (id, estado e carimbos, limites; sem FK em `owner_id`) | F02-A01 a A10 |
| V15 | `tests/integration/f02-internal.test.ts` | as mesmas regras por HTTP: códigos 201, 404, 409, 422, 401 sem token, 404 no perfil padrão | F02-A01 a A10, ADR 0005 |
| V16 | `tests/integration/f02-concurrency.test.ts` | edição x cancelamento, publicar x publicar e cancelar x cancelar simultâneos (10 e 50 rodadas conforme o nível do gate); portas: sem leitor ocupadas vale 0, `capacity_below_occupied`, consulta só ao reduzir, segundo leitor lança erro; tratadores em ordem, na mesma transação, falha desfaz o cancelamento; **redução de lotação x compra simulada** (ocupadas nunca excedem a lotação) e **mutação**: com `lockEvent` sem `FOR UPDATE` o mesmo teste detecta a violação | R03, R07 (lado de F02), ADR 0002 e 0003, F02-A05 |
| V17 | `tests/integration/f02-xc-f00.test.ts`, `f02-ports-isolation.test.ts` | evento persiste ao fechar e abrir a aplicação; portas não vazam entre aplicações | XC-F02-F00 |

## 3. Cobertura dos critérios de F02
| Critério | Itens |
|---|---|
| F02-A01 | V01, V13, V14, V15 |
| F02-A02 | V02, V13, V14, V15 |
| F02-A03 | V03, V13, V14, V15 |
| F02-A04 | V04, V14, V15 |
| F02-A05 | V05, V14, V15, V16 |
| F02-A06 | V06, V14, V15 |
| F02-A07 | V07, V14, V15 |
| F02-A08 | V08, V14, V15 |
| F02-A09 | V09, V14, V15 |
| F02-A10 | V10, V14, V15 |

## 4. Cross-feature de que F02 participa
Cada linha separa a parte verificável em F02 isolada do que só se verifica quando a outra feature existe. As partes pendentes **não contam para aprovar F02**.

| XC | Parte verificada em F02 | Itens | Parte que depende de outra feature |
|---|---|---|---|
| XC-F02-F00 | evento persiste a derrubar e subir | V11, V17 | nenhuma |
| XC-F03-F02.1 | F02 entrega preço em centavos, lotação e estado sob `lockEvent` e `listOnSale`; rascunho não está à venda | V01, V04, V07, V14, V16 (compra simulada sob a trava) | a compra usar esses valores e recusar rascunho: **F03** |
| XC-F03-F02.2 | evento cancelado fica `cancelled` e sai de à venda | V05 | a compra ser recusada como indisponível: **F03** |
| XC-F03-F02.3 | `cancelEvent` chama os tratadores registrados, na mesma transação e depois de marcar `cancelled`; falha de tratador desfaz tudo | V16 (tratadores falsos) | o tratador real de F03 (`confirmed` para `refunded`, `pending` para `cancelled`, em até 10 s) e as vagas 0: **F03** |
| XC-F05-F02 | criar, publicar e cancelar mudam o estado e a lista de à venda a cada ação | V01, V04, V05 | os mesmos passos pela tela e a lista do organizador: **F05** |
| XC-F06-F02 | evento publicado aparece em à venda; cancelado some logo depois da resposta de cancelar; preço alterado aparece na leitura | V04, V05, V07 | a vitrine exibir isso: **F06** |
| XC-F07-F02 | idem, com `priceCents` em centavos | V04, V05, V07 | `availableSeats`, `404 event_not_available` e a listagem da API: **F07** |
| XC-F08-F02 | o estado `cancelled` é legível por `getEvent` | V05, V14 | mensagem "Evento cancelado" na seção de check-in: **F08** |
| XC-F10-F02 | alterar o preço para R$ 150,00 reflete em F02; editar cancelado é rejeitado | V07, V05 | a tela de edição: **F10** |

### Critérios de outras features cuja parte de F02 está aqui
| Critério | Parte verificada em F02 | Depende de |
|---|---|---|
| F03-A09 (preço x compra simultâneos) | edição só ocorre sob `lockEvent`; mesma trava da compra (V16) | **F03** (valor pago) |
| F10-A01, A02, A03, A06 (R03) | `capacity_below_occupied` pela porta `OccupancyReader`, só ao reduzir; redução x compra simulada (V16) | leitor real de **F03** |
| F05-A05, F10-A07, F08-A09 (negação por chamada direta) | F02 nega por dono, resposta igual a inexistente (V08) | telas de **F05, F08, F10** |
| Auditoria A9 (dono é organizador existente) | não verificável: exige contas | **F01** (a partir da wave 2, ADR 0011) |

## 5. Fora deste contrato
Ingressos, vagas e valor pago (F03); telas e guarda de página (F05, F10); contas e papéis (F01); `./catraca audit` com dados (usa `tickets`, de F03).
