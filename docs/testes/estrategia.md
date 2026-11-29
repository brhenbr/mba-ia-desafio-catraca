# Estratégia de testes

Dono: testador. Entradas: [PRD](../produto/prd.md) (critérios por ID), [ADRs](../arquitetura/README.md) 0002, 0005, 0007, 0009 e 0012, [integridade e concorrência](../arquitetura/dados/integridade-concorrencia.md) (cenários C1 a C14, auditorias A1 a A9, mutações) e [contratos](../arquitetura/software/contratos.md). Este documento não repete esses textos: diz **o que se testa onde, como se prova o que é arriscado e como se registra**.

## 1. Princípios
- **Integração primeiro.** O desafio é sobre o encontro das features. Teste de integração roda contra Postgres real, no container `tests`, exercendo as mesmas operações de domínio que as telas e a API usam.
- **Uma execução não prova nada** (concorrência). Todo teste de corrida tem repetição, evento novo por rodada, oráculo independente e amostragem durante a rajada.
- **Teste que não falha não prova.** Para cada trava crítica há uma mutação que o teste correspondente precisa detectar (seção 6).
- **Quem implementa não avalia.** O implementador escreve unidade e integração (gate). O avaliador usa o contrato e o roteiro de [fluxo-avaliador.md](fluxo-avaliador.md), sem ler o código do implementador.
- **Evidência é texto** (seção 9).

## 2. Pirâmide
```mermaid
graph TB
  UAT["UAT: fluxo do avaliador no modo padrão, clone limpo<br/>(18 passos, humano valida o relatório)"]
  E2E["E2E: HTTP real contra o produto no ar<br/>(vitrine, gestão, API; poucos, longos)"]
  INT["Integração: operações de domínio + /internal + HTTP no container tests<br/>(a maior parte; corridas, cancelamento, gateway, guarda)"]
  UNI["Unidade: funções puras<br/>(dinheiro, tempo, validação, máquina de estados, mapeamento de erros)"]
  UAT --> E2E --> INT --> UNI
```
| Camada | O que cobre | Onde roda | Dono |
|---|---|---|---|
| Unidade | `core/money`, `core/time`, validação de cartão e e-mail, tabela de estados, mapeamento erro de domínio para HTTP e mensagem, gerador de código (formato), redator de log | `gates` rápido e completo | engenheiro |
| Integração | Cada critério `Fxx-Axx` de domínio (F01 a F04, F03 sobretudo) contra Postgres: operações de `api.ts`, rotas `/internal` (perfil de teste), guarda de F05, laço de resolução, cancelamento com gancho, cenários C1 a C14, auditorias, matriz de transições, varredura estática, varredura de dados (cartão) | `gates` | engenheiro escreve; testador revisa cobertura contra o PRD |
| E2E | HTTP real contra o `app` no ar: cadastro, login, compra na vitrine, gestão (criar, publicar, editar, check-in, cancelar, painel), API de parceiros, cookies e redirecionamentos, 404 idêntico da guarda | `gates` (poucos, atrasos curtos) e fluxo final (tempo real) | testador define; engenheiro automatiza o que couber |
| UAT | Os 18 passos em clone limpo, `./catraca up` padrão, tempos reais | Avaliador, na main, ao final (fase 5) | avaliador; pessoa responsável valida o relatório |
| Segurança | Seção 7 | `gates` e fluxo final | testador |
| Performance | Seção 8 | `gates` (limites) e fase 5 (medição) | testador |

Regra de escolha: o critério vai para a camada mais baixa que o prova. Só vira E2E o que depende de navegador, cookie, redirecionamento ou composição de módulos que a integração não enxerga.

### 2.1 Mapa critério para camada (resumo)
| Grupo de critérios | Camada principal | Observação |
|---|---|---|
| F00-A01 a A04, A06 | UAT e script do `gates` | Subida, derrubada, persistência: comandos do wrapper |
| F00-A05, A10 | Integração (C10) | Três seeds simultâneas; dois módulos de exemplo em branches |
| F00-A07, A09 | Integração | Perfil padrão ignora variáveis de teste; README bate com `config/demo-credentials.json` |
| F01-A01 a A06 | Integração + E2E | A02 simultâneo (C8); A03 inspeção da coluna |
| F02-A01 a A10 | Integração via `/internal/events` e unidade | A09 exige `Clock` injetado (seção 5) |
| F03-A01 a A25 | Integração (`/internal/tickets`, operações com `tx`) | Rajadas e coincidências em processo; tempos longos só no completo |
| F04-A01 a A09 | Integração via `/internal/gateway` | Faixas medidas no completo; no rápido, atraso fixado |
| F05, F08, F09, F10 | Integração (guarda, seções) + E2E | 404 idêntico comparado byte a byte (status, corpo, cabeçalhos relevantes) |
| F06, F07 | E2E/Integração HTTP | F07-A11 por `xargs -P 30` e em processo |
| XC-* | Integração, no gate da wave consumidora | Executam no gate de saída da wave (PRD seção 8) |
| XC-FLX-01, 02 | E2E no fluxo final | Passos 6 a 15 |

## 3. Gates

### 3.1 Rápido (`./catraca gates`, teto 5 min)
Roda a cada feature e a cada PR. Perfil de teste, `CATRACA_GATE_LEVEL=fast`.

| Item | Detalhe |
|---|---|
| Tipos | `tsc --noEmit` |
| Unidade e integração | Todos os critérios de domínio com atraso do gateway fixado em 100 a 300 ms |
| Rodadas | 3 (compra) e 10 (coincidências) em vez de 20 e 50 |
| Auditorias | A1 a A6 e A9 depois de cada teste de concorrência (falha se devolver linha) |
| Verificações estáticas | Seção 5.2 de integridade (SQL de ingresso), fronteira de imports (ADR 0008), `/internal/*` responde 404 no modo padrão (ADR 0005), README contém credenciais de `config/demo-credentials.json` (ADR 0007) |
| Varredura de cartão | Esquema e dados (5.3), com a compra de `4000000000000001` |
| Soak (C14) | 30 s |
| Saída | Total de testes executados (> 0) e código 0 |
| Fora | Tempos reais do gateway (2 a 4 s, 32 a 38 s), 45 s, reinício com espera de 30 e 45 s, mutações, soak longo |

### 3.2 Completo (`./catraca gates --full`, teto 25 min)
Roda na main, antes do fluxo final e sempre que mudar `core`, gateway, concorrência ou migração.

| Item | Detalhe |
|---|---|
| Tudo do rápido | Com `CATRACA_GATE_LEVEL=full`: atrasos reais, 20 e 50 rodadas |
| Faixas do gateway | F04-A01 a A05 medidas (2,0 a 4,0 s; 32 a 38 s); F04-A07 com 30 simultâneas |
| Prazos | F03-A13 e XC-F03-F04.3 (45 s), F03-A19 e C13 (reinício aos 10 s; `pending` até 30 s; resolvido até 45 s), F03-A12 (10 s) e F06-A03 (5 s) com relógio único |
| Soak (C14) | 120 s |
| Mutações | Seção 6 (banco descartável) |
| Seed e subida | C10 e F00-A05 |

Orçamento (estimativa para o engenheiro conferir; os trechos de espera correm em paralelo dentro do vitest, não em série):
| Bloco | Estimativa |
|---|---|
| `tsc`, unidade, integração sem espera | 2 a 3 min |
| Faixas do gateway e 45 s (em paralelo) | 1 min |
| Reinício e prazos de 30 e 45 s (em paralelo) | 1,5 min |
| Rajadas de 20 e 50 rodadas | 3 a 5 min |
| Soak 120 s | 2 min |
| Mutações (8, recriando banco) | 4 a 6 min |
| **Total esperado** | **14 a 19 min, folga de 6 min sobre o teto** |

Se o completo passar de 20 min em duas execuções seguidas, o engenheiro paraleliza ou reduz rodadas do que não for R07 e registra; nunca reduz as rodadas de R07 nem retira mutação.

### 3.3 O que não é gate
O fluxo do avaliador (UAT) não substitui o gate: o gate roda antes e dentro do container; o fluxo roda depois, de fora, com o produto no modo padrão. Relatório verde é promessa; o fluxo é a cobrança.

## 4. Como provar R07 (lotação sob compras simultâneas)
Camadas, todas obrigatórias; cada uma pega uma classe diferente de falha.

1. **Rajada em processo (integração).** `burst(30, purchase)` com barreira, lotação 5, evento **novo** por rodada, 20 rodadas no completo (3 no rápido): exatamente 5 aceitas e 25 `sold_out`; contagem **direta por SQL** em `tickets` (pending + confirmed) = 5, nunca a função de compra (F03-A07). Variantes: lotação 1; N = 50; canais misturados (vitrine e parceiro); eventos distintos em paralelo (a trava é por evento).
2. **Rajada por HTTP (E2E).** `seq 30 | xargs -P 30 curl ... | sort | uniq -c` contra a API, em evento novo, 20 rodadas no completo: saída exata `5 202` e `25 409` (F07-A11). Qualquer outro código (500, 503, timeout, 401) reprova a rodada. Confere também que os 5 `ticketId` e `code` são distintos e que `GET /api/partner/events` mostra `availableSeats 0`.
3. **Amostragem do invariante durante a rajada.** Lotação 5, 50 compras com cartão `0002` (recusa em 2 s no completo; atraso fixado no rápido): um amostrador lê a cada 100 ms **uma única instrução** (auditoria A1 agregada) durante toda a rajada e até o fim das recusas. Nenhuma amostra pode exceder 5. Ao final, ocupadas = pendentes + confirmados contados por SQL (F03-A08). Registra-se o maior valor observado e o número de amostras (precisa ser > 0 e cobrir o intervalo: pelo menos `duração / 100 ms * 0,8`).
4. **Trava retida (determinístico).** O teste segura `FOR UPDATE` do evento em uma transação, dispara 2 compras com lotação 1, confere que ficam bloqueadas (não terminaram em 300 ms), libera, e confere 1 aceita e 1 `sold_out`. Prova que a trava existe e qual é a ordem (C1, estilo a).
5. **Auditoria depois de cada rodada.** A1 vazia, mais A2 e A5 quando o cenário envolver cancelamento. Zero erros `40P01` e `55P03` nos logs do banco e da aplicação.
6. **Mutação.** `lockEvent` sem `FOR UPDATE` precisa fazer C1 e C4 **falharem** (seção 6). Sem isso, as camadas 1 a 3 não valem como prova.
7. **Soak misto (C14).** Compras, edições, check-ins, recusas e um cancelamento por evento, 30 s (rápido) ou 120 s (completo): A1 a A6 vazias a cada segundo.
8. **Edição x compra (R03 x R07).** Lotação 5 com 4 ocupadas, redução para 4 e compra simultâneas, 50 rodadas: desfechos permitidos `(4, sold_out)` ou `(5, aceita)`; nunca 4 com 5 ocupadas (F10-A06, C4).
9. **UAT.** Passo 15 do fluxo em dois eventos novos (E4 e E5) e, na validação final, mais 3 rodadas em eventos novos com a main.

Critério de aceitação: **zero** divergência em todas as rodadas. Uma divergência reprova e vira defeito de severidade máxima; nenhuma "reexecução até passar".

## 5. Como provar R11 (cancelamento, inclusive resposta tardia)
| Aspecto | Prova | Critério |
|---|---|---|
| Efeito em até 10 s | Evento com 1 confirmado e 1 pendente; mede-se do retorno de `cancel` até `refunded` e `cancelled`; vagas disponíveis 0; A2 vazia | F03-A12, XC-F03-F02.3, XC-FLX-01 |
| Resposta tardia | Compras com `0003` (aprova) e `0004` (recusa) em evento depois cancelado; status inalterado aos 45 s da compra (no completo, tempo real; no rápido, com atraso fixado e espera de 2 vezes o atraso) | F03-A13, XC-F03-F04.3 |
| Coincidência gateway x cancelamento | `burst` com barreira entre `resolveDue()` e `cancelEvent()`, 50 rodadas, aprovação **e** recusa. Desfechos legítimos (C3): aprovação coincidente dá `cancelled` ou `refunded`; recusa coincidente dá `declined` ou `cancelled`. Nunca `confirmed` em evento cancelado | F03-A14 |
| Compra x cancelamento | 50 rodadas: (aceita e `cancelled`) ou (recusada `event_not_available`); A2 vazia | F03-A15 |
| Check-in x cancelamento | 50 rodadas; mensagem devolvida coerente com `checked_in` no banco em cada rodada | F03-A25, F08-A07 |
| Trava retida | Cancelamento retido sem commit + compra: a compra bloqueia e depois recusa; laço retido + cancelamento: bloqueia e depois `refunded` | C2, C3 (estilo a) |
| Sobrevive a reinício | Reiniciar o `app` com pendentes e cancelar depois: nenhum `pending` em evento cancelado; resposta tardia não muda nada | C13, F03-A19 |
| Atomicidade | Falha injetada no tratador faz o cancelamento desfazer tudo (evento continua publicado) | ADR 0003 |
| Mutações | Cancelamento sem o gancho faz A2 falhar; `UPDATE` do laço sem `AND status='pending'` faz C3, C11 e a matriz falharem | seção 6 |
| Visível ao usuário | Passos 12 a 14 do fluxo: vitrine e API sem E3, compra 404, `refunded` e `cancelled` em até 10 s, `cancelled` aos 45 s, check-in "Evento cancelado", painel 0/0/0/0/R$ 0,00/1 | XC-FLX-01 |

Medição de prazo: relógio único do teste, em UTC com milissegundos, a partir do instante em que a resposta de `cancel` (ou da compra) chega. O prazo é teto; a expectativa real é de centenas de milissegundos e o relatório registra o valor medido.

## 6. Teste do teste (mutações)
Seguem a tabela de `integridade-concorrencia.md` 5.4, executadas no gate completo em banco descartável. Mutação de constraint: `ALTER TABLE ... DROP CONSTRAINT` (barata). Mutação de protocolo: implementação alternativa injetável no perfil de teste (ver pedidos ao arquiteto no [registro](../governanca/registros/2026-11-28-estrategia-testes.md)). Falha da mutação em ser detectada reprova o gate completo.

## 7. Segurança
Verificada nos gates e repetida no fluxo final. Não é uma fase à parte.
| Tema | Verificação | Critério |
|---|---|---|
| Autorização (R13) | Para cada rota e seção de gestão: dono (200), outro organizador, participante, visitante, evento inexistente. Comparar **status, corpo e cabeçalhos** entre "outro dono" e "inexistente": idênticos; visitante redireciona ao login. Envio direto de POST (publicar, cancelar, editar, check-in) por outro organizador: negado e nada muda | F02-A08, F05-A03 a A05, A09, F08-A09, F09-A08, F10-A07 |
| Vazamento por resposta | A resposta negada não contém nome do evento, números do painel nem códigos de ingresso | F05-A03 |
| Chave de parceiro | Sem cabeçalho, chave errada, chave vazia, chave com espaço: 401 `unauthorized` nas 3 rotas e **antes** de validar corpo ou evento (corpo inválido + chave errada = 401) | F07-A05 |
| Papel no cadastro | `POST /signup` com `role=organizer` ou campo extra: conta de participante; não existe rota de cadastro de organizador | F01-A05 |
| Senha | Coluna de senha não contém texto puro (começa com o prefixo do algoritmo); login com erro não revela o campo | F01-A03, A04 |
| Sessão e CSRF | POST de formulário sem `Origin` ou com `Origin` alheio: rejeitado; cookie `HttpOnly` e `SameSite=Lax`; token no banco só como hash | ADR 0006 |
| Redirecionamento aberto | `next=//evil.example` e `next=https://evil.example` não são seguidos | contratos F06 |
| Cartão | Sequência de 16 dígitos ausente em colunas, logs do container e respostas; só os 4 últimos (varredura de dados) | F03-A22, F04-A08, I8 |
| Injeção e XSS | Nome de evento com `<script>` e aspas aparece escapado na vitrine, na gestão e em "Meus ingressos"; parâmetros SQL sempre ligados (a verificação estática falha se achar concatenação em SQL de domínio) | transversal |
| Superfície de teste | Modo padrão: `/internal/*` responde 404, igual a rota inexistente; `X-Test-Token` fora do perfil de teste não existe; variável `GATEWAY_DELAY_MS_*` definida no modo padrão não muda o atraso | ADR 0005 e 0007; F00-A07 |
| Identificadores | `id` de evento e ingresso não sequenciais | F02-A10 |
| Rede | Modo padrão sem chamada externa (F04-A09): teste que falha ao resolver endereço externo | F04-A09 |
| Segredos | Credenciais do repositório são só de demonstração; nenhuma chave real em arquivo ou histórico | revisão do avaliador no passo 18 |

## 8. Performance
O produto é um MVP local; performance serve a prazos do brief, não a escala.
| Medida | Limite | Como |
|---|---|---|
| Resposta da compra | < 1 s mesmo durante a rajada de 30 (F03-A01) | Cronometrar cada requisição da rajada HTTP (`curl -w '%{time_total}'`); registrar máximo e p95 |
| Confirmação com `0001` | <= 5 s da resposta da compra (F06-A03, XC-F03-F04.1) | Sondagem a cada 250 ms até `confirmed` |
| Faixas do gateway | 2,0 a 4,0 s e 32 a 38 s; 30 simultâneas sem serialização (F04-A07) | Completo |
| Cancelamento | <= 10 s | Seção 5 |
| Painel e vagas | Leitura única em uma instrução; resposta < 1 s com 100 ingressos | Integração |
| Pool de conexões | 30 e 50 compras simultâneas sem erro de aquisição (pool de 20, ADR 0002) e laço de resolução não esfomeado (pool próprio): `confirmed` em até 5 s **durante** a rajada | Teste de integração com rajada de 50 e sondagem do laço |
| Folga do laço | Atraso de aplicação do resultado <= 0,5 s após o instante do gateway (PRD, seção F04) | Comparar `due_at` com a mudança de status |

Fase 5 repete as medidas de fora, no modo padrão, e registra os valores no relatório (sem teste de carga além disso: fora do escopo).

## 9. Perfil de teste, relógio e atraso configurável
Regra mestra: **o modo padrão (o do avaliador) nunca muda por causa de teste.**
- **Uma porta de leitura.** Variáveis de teste (`GATEWAY_DELAY_MS_<final>`, `CATRACA_GATE_LEVEL`, `X-Test-Token`, rotas `/internal`) só valem com `CATRACA_PROFILE=test`, lidas pela função `config` (ADR 0007). Prova: (a) teste de unidade em que `config` com variáveis de teste e perfil padrão devolve os valores padrão; (b) teste de integração que sobe a aplicação em perfil padrão com `GATEWAY_DELAY_MS_0001=100` no ambiente e confere que a compra com `0001` **não** resolve antes de 2,0 s; (c) `/internal/*` e `/internal/gateway/authorize` com e sem token respondem 404 (idêntico a rota inexistente) no perfil padrão.
- **Quem sobe o quê.** Gates: sempre perfil de teste, no container `tests`, banco `catraca_test` recriado a cada execução, sem tocar nos dados do produto. Avaliação de waves 1 e 2: `./catraca up --test`. Fluxo final: `./catraca up` padrão, tempos reais, sem variável alguma.
- **Atraso configurável.** Rápido: 100 a 300 ms por final de cartão. Completo e fluxo final: faixas reais. Testes que dependem de ordem (por exemplo, "0003 depois de 0001") fixam atrasos distintos e explícitos, nunca dependem de sorteio.
- **Relógio.** `Clock` injetável e `CodeGenerator` injetável (ADR 0005, contratos) servem testes em processo: rascunho com data vencida (F02-A09), edição que só passa com data futura, colisão de código (F03-A02). Prazos de gateway usam o relógio do banco (`clock_timestamp()`, ADR 0009); o teste **mede** com um único relógio do lado do cliente, em UTC com milissegundos, e nunca usa `sleep` para provocar coincidência (usa barreira). Não se adianta o relógio de produto por rota HTTP no modo padrão. Para o avaliador por HTTP, a data vencida é obtida sem relógio: ver pedidos ao arquiteto.
- **Reinício.** `docker compose restart app` (ou kill) com espera medida; o teste confere `pending` até 30 s e resolvido até 45 s.

## 10. Dados de teste
- **Cartões** (16 dígitos): `4000000000000001` aprova rápido; `...0002` recusa rápido; `...0003` aprova lento; `...0004` recusa lento; `...0000` ou `...0005` recusa rápido; inválidos: 15 e 17 dígitos, letras, vazio.
- **Eventos novos por rodada.** Nome com prefixo da execução (`t<timestamp>-<rodada>`), data a 30 dias (nunca perto do limite), lotação e preço conforme o cenário. Nunca reaproveitar evento entre rodadas nem entre testes. Rascunho vencido só por `Clock` injetado.
- **Compradores.** E-mails únicos por requisição (`carga<N>-<execucao>@example.com`); participantes criados pelo teste; contas da seed só para login e para o passo de acesso (XC-F01-F00).
- **Isolamento.** Banco de teste descartável; testes não dependem de ordem; fixtures criadas pelo próprio teste via operações de domínio. Nenhum teste apaga linha da seed (a verificação estática barra `DELETE`/`TRUNCATE` de domínio fora da seed de teste).
- **Utilitários** em `tests/support/` (dono F00, ADR 0005): `burst(n, fn)` com barreira, amostrador (uma instrução a cada 100 ms), contagem direta por SQL, `Clock`, `CodeGenerator`, fábricas de evento e compra, auditorias A1 a A9 como funções.
- **Fixture de persistência** (F00-A03): evento criado antes de `down`, conferido depois de `up`. `reset` apaga o volume e deixa só a seed.

## 11. Evidência em texto
- Toda verificação deixa: **comando exato**, **saída literal** (ou o trecho relevante, com `[...]` onde cortar), **instante UTC** com milissegundos e **veredito** (aprovado, reprovado, não executado, bloqueado).
- Respostas HTTP: linha de status, cabeçalhos relevantes e corpo. Páginas: texto extraído com tags removidas (`sed 's/<[^>]*>/ /g'`), nunca imagem.
- Rajadas: saída de `uniq -c`, número de rodadas, maior ocupação amostrada, número de amostras e resultado das auditorias.
- Nenhuma evidência contém número de cartão além dos de teste do brief; senhas de demonstração podem constar, chaves reais nunca.
- Relatório de avaliação: [modelo-relatorio.md](modelo-relatorio.md), em `docs/testes/avaliacoes/`. Imutável após o commit; uma nova avaliação é um novo arquivo.

## 12. Responsabilidades
| Quem | Faz |
|---|---|
| Engenheiro | Escreve unidade e integração por feature, utilitários, gates e wrapper; mantém a saída do gate com contagem de testes |
| Testador | Mantém esta estratégia e o roteiro do avaliador; revisa a cobertura de cada feature contra os critérios do PRD; desenha cenários e mutações; na fase 5, E2E, segurança e performance |
| Avaliador | Instância nova; só contrato, commit e ambiente; produz o relatório; não corrige |
| Pessoa responsável | Valida o relatório de UAT (fase 5) |
