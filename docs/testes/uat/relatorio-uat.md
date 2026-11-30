# Relatório de UAT: Catraca, fase 5

- **Data (UTC):** 2026-11-30, execuções entre 04:47 e 05:30
- **Commit validado:** `343f346f06691f0cfe5a2d3ba8f861ebf62a65a7` (`main`, clone limpo do GitHub; branch local `docs/uat`)
- **Quem executou:** agente testador (Claude Code, Claude Agent SDK; modelo `claude-sonnet-5-5`)
- **Ambiente:** WSL2 Ubuntu 24.04, Docker 29.9.3, Compose 5.7.0, 2 núcleos físicos; projeto `catraca-uat`, porta 18300 (gates: `catraca-uat-gate`, 18310). Um container de outro ambiente (`catraca-db-1`) ficou no ar, sem ser tocado.
- **Validação e aceite:** **pendentes**. São da pessoa responsável; este relatório só propõe.

## 1. Veredito proposto
**Aprovar o produto com ressalvas. Não aceitar a entrega ainda.**

- Os passos 1 a 17 do [fluxo do avaliador](../fluxo-avaliador.md) passaram no modo padrão, com o cartão do roteiro corrigido (UAT-02).
- O passo 18 **não passa pelo critério literal**: o README não lista os PRs da wave paralela nem aponta o arquivo de estado (UAT-01). O restante do passo está conforme.
- Não apareceu venda acima da lotação, falha no cancelamento, acesso de um organizador a evento alheio nem cartão, senha ou sessão gravados em texto ou em log.

### O que corrigir
| ID | Severidade | Resumo | Antes da entrega? | Pendência |
|---|---|---|---|---|
| UAT-01 | Média | README desatualizado e incompleto | **Sim** | (h) |
| UAT-02 | Média | Roteiro gera cartão de 17 dígitos (erro do roteiro, não do produto) | **Sim** | nova |
| UAT-03 | Média | Sem tratador geral de erro: resposta 500 com código e mensagem do Postgres | Recomendado | (c), (a), (e) |
| UAT-04 | Baixa | "Seção de exemplo" aparece na gestão de todo evento | Recomendado (decisão sua) | nova |
| UAT-05 | Baixa | Logout que responde 415 ou 413 mantém a sessão | Não | (b) |
| UAT-06 | Baixa | Teto de 10000 nonces de compra é global | Não | (g) |

Não há defeito de severidade alta.

## 2. O que foi verificado
Severidades: **alta** quebra requisito, integridade ou segurança em uso normal; **média** atrapalha a entrega ou expõe detalhe interno em condição de falha; **baixa** tem efeito limitado e contorno.

### 2.1 Fluxo do avaliador (18 passos)
Arquivos em [evidencias/](evidencias/).

| Passo | Resultado | Destaque | Evidência |
|---|---|---|---|
| 1 Subir do zero | Aprovado | `up` em 15,3 s (camadas da imagem já em cache); `/internal` igual à 404, com e sem token; 2 organizadores e 1 participante; `audit` limpo | [passo-01](evidencias/passo-01.txt) |
| 2 a 4 Rascunho, data de ontem, publicar | Aprovado | rascunho invisível; 422 "A data deve ser futura"; API com os 5 campos | [passo-02-04](evidencias/passo-02-04.txt) |
| 5 Cadastro e compra | Aprovado | pendente, depois confirmado a 3,4 s; reenvio do nonce: 422, sem segundo ingresso | [passo-05-08](evidencias/passo-05-08.txt) |
| 6 a 8 Cartão lento, esgotado, recusa | Aprovado | `sold_out` a 0,7 s; recusa a 37,3 s; vaga volta; nova compra confirmada a 4,0 s | idem |
| 9 a 11 Edição, check-in, isolamento | Aprovado | 3/0/0/0/R$ 350,00/0; quatro mensagens de check-in; organizador B recebe 404 idêntica; envio direto negado | [passo-09-11](evidencias/passo-09-11.txt) |
| 12 a 14 Cancelamento e resposta tardia | Aprovado | `refunded` e `cancelled` 62 ms após cancelar; inalterados aos 46 s; 0/0/0/0/R$ 0,00/1 | [passo-12-14](evidencias/passo-12-14.txt) |
| 15 Rajada na última vaga | Aprovado | 5 rodadas, todas com 5 x 202 e 25 x 409 | [passo-15](evidencias/passo-15.txt) |
| 16 Contrato e erros da API | Aprovado | 401, 422, 404 e 409 na precedência do contrato | [passo-16](evidencias/passo-16.txt) |
| 17 Gates, derrubar, subir | Aprovado | portas fechadas após `down`; E1 persiste; seed não duplica | [passo-17](evidencias/passo-17.txt), [gates](evidencias/passo-17-gates.txt) |
| 18 Documentos | **Reprovado só no README** | ver abaixo | [passo-18](evidencias/passo-18.txt) |

**Passo 18.** Conforme: PRD; spec, plano e contrato das 11 features; critérios do PRD mapeados (os 12 do F03 que a busca literal não achou estão na tabela final do contrato, sem o prefixo); relatórios mais recentes com data, commit, ferramenta, modelo e veredito, todos APROVADO; cada um dos 17 relatórios em um único commit; `estado.json` com tudo concluído e caminhos existentes; `AGENTS.md` e `CLAUDE.md`; PRs paralelos comprovados pelas datas dos commits (#2, #3 e #5; #7 e #10). Em relatórios antigos há trechos "bloqueado por dependência", declarados fora do veredito de cada um; não refiz esse cruzamento item a item. Não conforme: o item (g), que exige os PRs listados no README. A busca no histórico por padrões de chave real, PDF e `.env` não achou nada.

**Onde o roteiro divergiu:** só a função `card()` (UAT-02). Observação: o roteiro pede Node no host para as funções auxiliares; o produto não precisa.

### 2.2 Gates
Todas as execuções desta validação, com `flock`; nenhuma falhou nem foi descartada.

| Execução | Resultado | Duração | Teto e folga | Carga (1 min) antes e depois |
|---|---|---|---|---|
| rápido 1 | 799 executados, 793 passaram, 0 falhas | 238 s | 300 s; **62 s (21%)** | 2,0 e 5,9 |
| completo | 799 de 799 | 470 s | 1500 s; 1030 s (69%) | 5,2 e 7,5 |
| rápido 2 | 793, 0 falhas | 237 s | 300 s; **63 s (21%)** | 6,4 e 8,3 |
| rápido 3 | 793, 0 falhas | 231 s | 300 s; **69 s (23%)** | 1,4 e 7,7 |

No rápido, a diferença entre 799 e 793 são testes pulados (1 arquivo inteiro pulado). A folga é real, mas curta: foi medida com a imagem em cache, e há no histórico uma execução de 321 s, acima do teto ([F01, avaliação 1](../avaliacoes/F01/2026-11-28-avaliacao-1.md)). Máquina mais lenta ou mais carregada pode estourar.

### 2.3 Rajada na última vaga
| Cenário | Rodadas (evento novo em cada) | Resultado |
|---|---|---|
| 30 compras, lotação 5 | 23 (inclui as 5 do passo 15) | sempre 5 x 202 e 25 x 409; 5 ids e 5 códigos distintos; painel 5 e 0; `audit` do evento limpo |
| 30 compras, lotação 1 | 10 (5 em cada volume) | sempre 1 x 202 e 29 x 409; 1 ocupada por SQL |
| Última vaga, vitrine e parceiro juntos | 4 válidas | sempre 1 sucesso (3 pela vitrine, 1 por parceiro); 2 ocupadas |
| 50 recusas, lotação 5, amostragem a cada 100 ms | 1 válida | 70 amostras, máximo 5, final 0 |

`./catraca audit` ao fim (volume limpo): **AUDITORIA OK**; sem deadlock, `lock timeout` ou 5xx nos logs. Evidência e ressalvas: [rajada](evidencias/rajada.txt).

**Duas falhas de `audit` vistas no caminho foram causadas por dados do próprio UAT**, não pelo produto: A8 acusou e-mails de teste com carimbo de tempo de 19 dígitos (20 violações na rajada, 10 após os testes de segurança). A consulta de diagnóstico mostrou que só essas contas casavam. Consequência a saber: qualquer cadastro com 16 ou mais dígitos seguidos no e-mail faz o `audit` falhar.

### 2.4 Segurança (ataques direcionados, só no ambiente local)
| Tema | Resultado |
|---|---|
| Outro organizador, participante e visitante nas rotas de gestão | 90 comparações (evento publicado e rascunho): respostas iguais às de evento inexistente, nenhum vazamento, dados inalterados. 12 variações de caminho e forma absoluta: 404 sem dado |
| Participantes | um não vê ingresso do outro; nonce alheio recusado; 10 envios do mesmo nonce geram 1 ingresso; organizador não compra |
| Chave de parceiro | ausente, errada, quase certa, na query, duplicada, por cookie e por URL codificada ou absoluta: sem acesso (401, ou 404 onde a forma não é rota). Exceção em UAT-08 |
| Token de teste (perfil `test`) | errado, ausente e variações de URL: 401, ou 404 sem executar rota |
| Perfil padrão | 27 requisições a `/internal/*`, com e sem token, iguais à 404; POST sem Origin também 404; `--delay` sem `--test` recusado |
| Origin e sessão | sem Origin, `null` e alheio: 403, sem efeito; cookie `HttpOnly`, `SameSite=Lax`; token antigo não vale após logout; cadastro não cria organizador; login não revela qual campo errou (mesmo corpo) |
| Redirecionamento, XSS, SQL | `next` externo não é seguido; carga maliciosa aparece escapada nas 5 páginas e nos 422; tentativas de SQL sem efeito |
| Vazamento | nos logs do perfil padrão (amostra de 140 linhas, compras e erros de JSON): nenhum cartão, senha, cookie, chave ou e-mail de comprador. No banco: sem cartão completo, senha em `scrypt`, sessão só como hash |

Evidências: [segurança](evidencias/seguranca-padrao.txt), [perfil de teste](evidencias/perfil-teste.txt), [logs e banco](evidencias/vazamento-logs-e-banco.txt).

**Rotas curinga e subplugins em seções** (não verificado antes). Hoje as quatro seções (`dashboard`, `checkin`, `eventedit`, `example`) só registram `/`: não há curinga, subplugin nem gancho próprio. Para seções futuras, testei a semântica do Fastify 5.12.8 numa sonda isolada com o mesmo padrão da guarda, sem executar o código do produto ([evidência](evidencias/secoes-curinga.txt)):
- curinga, subplugin e subplugin aninhado **herdam** a guarda;
- um subplugin que registre `onRequest` próprio e responda ali **passa na frente da guarda**, porque ela é um `preHandler`;
- um parâmetro repetido `:eventId` na rota da seção substitui o da URL base; a guarda confere o último, o mesmo que a rota recebe.

Não há defeito explorável hoje. É risco para quem estender (UAT-11).

### 2.5 Desempenho (modo padrão, relógio monotônico, medido de fora)
Carga de 1 min entre 1,2 e 2,0 nas medidas dedicadas ([desempenho](evidencias/desempenho.txt)); nas rajadas, de 0,7 a 3,2.

| Limite do PRD | Medido | Resultado |
|---|---|---|
| Resposta da compra < 1 s, inclusive em rajada | rajadas de 30: máx. 590 ms; de 50: máx. 700 ms; cartão lento dentro da rajada: 160 a 381 ms | Atende |
| Confirmação com `0001` em até 5 s | pior caso 4,37 s (50 simultâneas) | Atende, margem de 0,6 s |
| Faixas do gateway: 2 a 4 s; 32 a 38 s | pelo banco: rápidos 2,25 a 4,00 s; lentos 32,67 a 37,82 s | Atende |
| 30 simultâneas sem fila no gateway | 3 rodadas, rápidas resolvidas em até 4,54 s do início | Atende |
| Atraso do laço até 0,5 s | máx. 0,277 s em 256 ingressos (relógio do banco, de parede) | Atende |
| Cancelamento em até 10 s | 62 ms no fluxo; 229 ms com 100 ingressos; 4 a 11 ms em 5 repetições | Atende |
| Pool: 50 compras sem erro | 3 rodadas, 50/50 aceitas e confirmadas em até 5 s | Atende |
| Painel < 1 s com 100 ingressos | máx. 109 ms; p95 13 ms (20 leituras) | Atende |
| Reinício aos 10 s da compra | pendentes seguiram pendentes além de 30 s; `0003` e `0004` resolvidos até 37,5 s | Atende |

## 3. Defeitos e como reproduzir
Em todos: `./catraca up` no modo padrão, salvo indicação. `$WEB` é o endereço do produto.

### UAT-01 (média): README desatualizado (h)
Abrir `README.md`. Está errado: "o produto sobe, mas ainda não tem telas nem regras de negócio"; seed de contas "F01, ainda pendente"; fluxo do avaliador "Pendente". Falta: caminho de `docs/governanca/estado.json`; PRs da wave paralela; token e seção de testes (os [contratos](../../arquitetura/software/contratos.md), §12, dizem que o README os publica); entradas das telas (`/signup`, `/login`, `/manage`). Os comandos, endereços e credenciais do README funcionaram; o `AGENTS.md` não falhou.

### UAT-02 (média): roteiro gera cartão inválido
`card() { echo "4000000000000$1"; }` com `card 0001` produz `40000000000000001` (17 dígitos). A partir do passo 5, as compras dão 422 ("Cartão inválido" é o comportamento correto do produto) e o roteiro desanda. Correção: `echo "400000000000$1"`. [Execução como escrito](evidencias/roteiro-card-como-escrito.txt). A rajada do passo 15 usa o número literal certo. Não alterei o roteiro.

### UAT-03 (média): erro inesperado vaza detalhe do banco
Não há tratador geral; vale a resposta padrão do framework.
- **(c) modo padrão:** com a tabela `tickets` travada por mais de 5 s (`LOCK TABLE tickets IN ACCESS EXCLUSIVE MODE` por `psql` no `db`), a vitrine, a página do evento, "Meus ingressos" e a gestão respondem `500 {"statusCode":500,"code":"55P03",...,"message":"canceling statement due to lock timeout"}`. É mais amplo que o conhecido (só a gestão). No mesmo cenário, API, check-in e compra respondem 503. Solta a trava, tudo volta. [Evidência](evidencias/pendencia-c-trava.txt).
- **(a) byte nulo:** **nas telas não se reproduz** (o nulo é removido: cadastro 303, login 422). Reproduz só no perfil de teste: `POST /internal/accounts/register` ou `/login` com `\u0000` dá 500 `22021 invalid byte sequence...`. [Evidência](evidencias/pendencias-test.txt).
- **(e) perfil de teste:** `GET /internal/gateway/results?ids=%00` dá o mesmo 500; também `/internal/audit/event/%00` e `/internal/gateway/authorizations/%00`. Sem token, 401.

Não vazou dado de pessoa nem de evento, e o uso normal não chega a esse estado. Sugestão: um tratador geral no núcleo (503 para `57014` e `55P03`, 500 genérico no resto). Por mexer em `src/core/`, pede branch própria, gate completo e avaliação.

### UAT-04 (baixa): "Seção de exemplo" visível
Entrar como organizador e abrir qualquer evento: no fim da página há "Seção de exemplo", com um campo "Texto" e "Enviar" que não grava nada. Os contratos (§5) a preveem como modelo de extensão, então não é desvio de contrato; para quem avalia, parece sobra de desenvolvimento. Ela respeita a guarda de dono. Decisão sua: ocultar no modo padrão ou manter e explicar.

### UAT-05 (baixa): logout com erro mantém a sessão (b)
Com sessão aberta e Origin correto, `POST /logout` com `Content-Type: lixo` dá 415, e com corpo de 2,1 MB dá 413; depois, o mesmo cookie ainda abre `/my-tickets` (200). O logout normal encerra. O formulário do navegador não gera esses pedidos. [Evidência](evidencias/pendencias-default.txt).

### UAT-06 (baixa): teto global de nonces (g)
**Não reproduzi**: exige cerca de 10000 requisições, e evitei campanhas desse porte. Confirmei pelo código (`storefront/domain/nonces.ts`: fila única, descarta o mais antigo) e pela observação O1 da [avaliação da F06](../avaliacoes/F06/2026-11-29-avaliacao-1.md). Uma conta que abra a página 10000 vezes em 10 min invalida formulários abertos de outras pessoas, que recebem "Recarregue a página". Não duplica nem perde ingresso; repetido sem parar, atrapalharia compras pela vitrine.

### Observações informativas (não precisam de correção)
| ID | Observação |
|---|---|
| UAT-07 | (f) `código%00` no check-in libera a entrada: o nulo é removido; exige o código inteiro e o dono; o uso continua único |
| UAT-08 | (d) caminho de parceiro com `%zz` ou `%C3` dá 400 com JSON do framework **antes** da chave (não 401), sem executar nada; `buyerEmail` com bytes inválidos é aceito (202) e gravado com o caractere de substituição |
| UAT-09 | (e) segmento com mais de 100 caracteres dá 414 com JSON do framework, ecoando o caminho; **também no modo padrão** (`/events/...`, `/manage/events/...`), antes de qualquer guarda |
| UAT-10 | JSON mal formado ou corpo recusado nas telas dá 400, 413 ou 415 com JSON do framework |
| UAT-11 | Risco futuro: guarda em `preHandler` pode ser antecedida por gancho `onRequest` de uma seção (item 2.4) |
| UAT-12 | A vitrine não envia `Content-Security-Policy`, `X-Frame-Options` nem `X-Content-Type-Options`; o cookie não tem `Secure` (HTTP local); pelo código, não vi limite de tentativas de login. Para uso fora da máquina local, rever |
| UAT-13 | `Origin` `https` com o mesmo host é aceito (limite já registrado) |
| UAT-14 | A8 do `audit` falha com 16 ou mais dígitos seguidos digitados em campo de texto (item 2.3) |

## 4. O que não foi verificado
- Primeira subida **sem cache** de imagem e de dependências (tempo e rede); máquina nativa Linux ou macOS.
- **Navegador real:** tudo foi por HTTP; aparência, campo de data e uso por clique ficam para o roteiro da seção 5.
- Reprodução do teto de nonces (UAT-06).
- Rotas curinga e subplugins **no produto em execução** (não há nenhum): só leitura do código e sonda do framework.
- Varredura massiva de URL e token. Fiz só matrizes direcionadas; não tentei a campanha negada numa avaliação anterior. Nenhuma ação minha foi negada pelo classificador ou pela ferramenta.
- Força bruta de login, TLS, auditoria de dependências, ausência de chamadas externas medida de fora (só pelo gate).
- Carga acima de 50 simultâneas ou prolongada (fora do escopo).
- O atraso do laço usa o relógio de parede do banco; não há medida monotônica dele de fora.
- Mutações e soak não foram refeitos à mão: valem os do gate completo, que passou.

## 5. Roteiro para você validar (cerca de 15 min)
Precisa de Docker, Git, um navegador e um terminal. Credenciais e chave estão no [README](../../../README.md); o endereço padrão é `http://localhost:18080`. Cartões: `4000000000000001` aprova rápido, `...0002` recusa rápido, `...0003` aprova lento, `...0004` recusa lento.

1. `./catraca reset` (apaga os dados do seu ambiente) e `./catraca up`.
2. Entre como **organizador A**, crie um evento com lotação 2, data futura e preço `100,00`. Em janela anônima, confira que o rascunho não aparece na vitrine. Publique.
3. Em outra janela, crie uma conta de participante e compre com `...0001`. "Meus ingressos" mostra pendente e, recarregando em até 5 s, confirmado. Anote o código.
4. Compre outro com `...0001`: o evento passa a "Ingressos esgotados".
5. Como organizador A: tente reduzir a lotação para 1 (deve recusar); confira o painel (2 confirmados, R$ 200,00); faça o check-in do código duas vezes ("Entrada liberada", depois "Ingresso já utilizado").
6. Copie o endereço da gestão. Como **organizador B** e como participante, abra-o: "Página não encontrada".
7. Como A, cancele o evento. "Meus ingressos" mostra **estornado** em até 10 s; o evento some da vitrine; o check-in diz "Evento cancelado".
8. Rajada: crie e publique um evento com lotação 5, copie o id (`evt_...`) do endereço e rode:
   ```bash
   E=evt_...; KEY=catraca-parceiro-demo-2026
   seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST "http://localhost:18080/api/partner/events/$E/purchases" \
     -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
     -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c
   ```
   Esperado: `5 202` e `25 409`.
9. `./catraca audit` (esperado `AUDITORIA OK`), `./catraca down`, `./catraca up` (os eventos continuam lá).
10. Opcional: `./catraca gates` (cerca de 4 min) e `./catraca gates --full` (cerca de 8 min).
11. Olhe o fim da página de gestão (UAT-04) e o README (UAT-01) para decidir.

## 6. Decisões que cabem a você
- [ ] Validar este relatório e o veredito proposto.
- [ ] UAT-01 e UAT-02: corrigir antes da entrega (recomendação: sim).
- [ ] UAT-03 e UAT-04: corrigir antes da entrega ou aceitar como limite conhecido (recomendação: corrigir).
- [ ] Depois das correções, refazer o passo 18; se UAT-03 for feito, também o gate completo e o fluxo.
- [ ] Aceite final (fase 6).

## Anexos
Evidências em [evidencias/](evidencias/), com horários UTC; os scripts usados estão em [evidencias/scripts/](evidencias/scripts/) (esperam o clone em `/home/bruno/avaliacao/uat-343f346`). Os logs completos dos gates ficaram fora do repositório, em `/home/bruno/avaliacao/uat-tools/run/`. Ao fim, o ambiente `catraca-uat` foi derrubado com `./catraca down` (o volume `catraca-uat_pgdata` foi preservado). Produto, testes, contratos e relatórios de avaliação não foram alterados.
