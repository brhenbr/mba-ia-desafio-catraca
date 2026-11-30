# Adendo: subida sem cache de build e E2E em navegador real

Teste de sistema e E2E por agente ([natureza da pasta](README.md)). Não é validação nem aceite. Complementa o [relatório](relatorio-uat.md) e o [adendo final](adendo-final.md), que não foram alterados.

## Ambiente
- **Data:** 2026-11-30 (UTC). **Commit:** `c2cc8f1de5f6159a37d2dfab902890973dc715c1` (`main`, clone limpo do GitHub; branch local `docs/e2e-navegador`).
- **Quem executou:** agente testador (Claude Code; modelo `claude-sonnet-5-5`).
- **Máquina:** Windows 10 com WSL2 Ubuntu 24.04, Docker 29.9.3, Compose 5.7.0. Projeto `catraca-nav`, porta 18500. Gates não rodados.
- **Navegador:** Chromium 159.0.8154.6 sem janela (headless), Playwright 1.65.1, imagem `mcr.microsoft.com/playwright:v1.65.1-noble`. Container descartável na rede do container do app, acessando `http://localhost:8080`; produto sem alteração. A porta 18500 do host só foi conferida por `curl` em `/healthz`. Comandos: [ambiente-navegador.txt](evidencias-navegador/ambiente-navegador.txt).

## 1. Subida sem cache de build: passou
No `compose.yaml`, só `app` e `tests` (perfil `tests`) constroem, com o mesmo `Dockerfile` e a mesma tag. Foi construído o `app`, que é o que o `up` usa; o perfil `tests` não foi construído à parte.

| Etapa | Tempo |
|---|---|
| `docker compose -p catraca-nav build --no-cache --pull app` | 92 s (`apt-get` 37 s, `npm ci` 25 s, exportação da imagem cerca de 24 s) |
| `./catraca up` em seguida (saudável, sondagem aprovada) | 24 s |
| **Total** | **116 s** |

O único `CACHED` do log é a camada do `FROM`. Evidência: [subida-sem-cache.txt](evidencias-navegador/subida-sem-cache.txt).

**Limite:** isto não equivale a uma máquina nova. As imagens base fixadas por digest (`node:24-bookworm-slim` e `postgres:17-alpine`) já estavam presentes, então o tempo não inclui baixá-las. O `--pull` só vale para a base do build. Os pacotes vieram pela rede desta máquina, e caches externos ao build (proxy ou DNS) não foram controlados. Nenhum cache, imagem ou volume alheio foi apagado.

## 2. E2E em navegador: as jornadas passaram, com ressalvas de uso
Modo padrão, com tempos reais do gateway. Ações por cliques, digitação e toques. Os endereços de gestão alheia, de rascunho e de evento cancelado foram abertos direto, assim como o retorno a algumas páginas. Resultado: 0 falhas nas verificações do [script](evidencias-navegador/journeys.mjs); saída em [jornadas.txt](evidencias-navegador/jornadas.txt).

| Jornada | Resultado observado |
|---|---|
| J1 Organizador A cria (2 vagas, R$ 100,00) e publica | Passou. O rascunho não aparece na vitrine e o endereço direto dá 404; publicado, aparece |
| J2 Participante cria conta e compra duas vezes com `...0001` | Passou. Volta ao evento após o cadastro (link abaixo do formulário; ver NAV-02). Pendente, depois confirmado em 3,8 s e 3,3 s (sondagem a cada 0,5 s). "Ingressos esgotados" no evento, sem formulário, e na vitrine |
| J3 Recusa com `...0002` em outro evento | Passou. Cartão curto: "Cartão inválido: informe 16 dígitos". Pendente, recusado em 4,1 s, vaga liberada |
| J4 Edição, painel e check-in | Passou. Lotação 1 recusada ("...vagas ocupadas (2)") e mantida em 2; preço 150,00; ingressos antigos seguem em 100,00. Painel 2/0/0/0, R$ 200,00, 0 estornados. Check-in: "Entrada liberada", depois "Ingresso já utilizado"; painel com 1 check-in |
| J5 Acesso à gestão | Passou. O organizador B não vê o evento na lista e recebe 404 no endereço; o participante recebe 404 na gestão e em `/manage` |
| J6 Cancelamento | Passou, sem diálogo de confirmação (limite já no manual). 2 estornados, receita zero; "Evento cancelado" sem campo de check-in e sem formulário de edição; participante vê "estornado"; o evento sai da vitrine e o endereço dá 404 |
| J7 Celular 360x740, toque | Passou quanto à largura: sem rolagem horizontal em vitrine, login (com e sem erro), evento, meus ingressos, meus eventos, criação e gestão (publicado e cancelado); compra feita por toque. Ver NAV-01 |
| J8 Data e hora | Passou. Digitação por teclado resultou em `2027-12-15T20:30`, mantida na edição; o seletor abre pelo ícone. Sem data: mensagem visível e campos mantidos (ver NAV-04). O seletor não foi usado para escolher a data com o mouse |

- **Mensagens:** as conferidas foram renderizadas, mas nem sempre na primeira tela (NAV-01).
- **Console:** 9 entradas, todas "Failed to load resource" das respostas 404 e 422 provocadas pelas jornadas. Nenhum `pageerror`, outra mensagem ou requisição com falha de rede.
- **Requisições para fora:** as 112 requisições das páginas vistas pelo Playwright foram todas para `localhost:8080`.

Houve uma execução anterior descartada, com 11 falhas em cascata por erro do script: o seletor "Criar conta" casava com dois links e o cadastro não ocorreu. Corrigido o seletor, o ambiente deste projeto foi zerado (`./catraca reset` e `up`) e a rodada completa foi refeita. Essa investigação levou ao NAV-02.

## 3. Defeitos
Nenhum impede as jornadas nem afeta a integridade. As severidades são propostas. Medições de NAV-01 e NAV-02: [sonda.txt](evidencias-navegador/sonda.txt) ([script](evidencias-navegador/probe.mjs)).

| ID | Severidade | Defeito | Como reproduzir |
|---|---|---|---|
| NAV-01 | Média | A resposta de um envio na gestão pode ficar fora da primeira tela. A página recarrega no topo, e a mensagem fica na seção, abaixo do painel, sem destaque visual. Parece que nada aconteceu | Em 360x740, na gestão de um evento publicado, registrar um código inválido: a mensagem fica em 765 px, com tela de 740 e rolagem 0. Salvar lotação `0`: 873 px. Em 1280x800, a recusa de edição fica em 815 px (a do check-in, em 728 px, aparece). Pesa no check-in pelo celular, na porta: é preciso rolar a cada leitura |
| NAV-02 | Baixa | O link "Criar conta" do cabeçalho perde o retorno ao evento | Sem conta, abrir um evento, "Comprar ingresso" e, no login, usar o "Criar conta" do **topo** (`/signup`, sem `next`). Após o cadastro, o destino é `/`, não o evento. O link abaixo do formulário preserva o `next` |
| NAV-03 | Baixa | "Meus ingressos" mostra "Valor pago" em ingresso que não foi pago | Comprar com `...0002`: com status "pendente" e depois "recusado", aparece "Valor pago: R$ 100,00". O manual cita "valor pago" sem tratar esses status |
| NAV-04 | Baixa | Data vazia recebe mensagem que não aponta a falta | Criar evento sem preencher "Início": "A data deve ser futura" |

**Observações de uso** (não classificadas como defeito):
- As páginas não têm folha de estilo: o erro se parece com texto comum. Há `role="alert"` nos erros e `role="status"` no check-in.
- No celular, o menor alvo de toque medido tem 17 px de altura. A conformidade de acessibilidade não foi avaliada.
- O formulário de criação não informa o fuso `-03:00`; só o manual informa.
- Pelo código da vista, não há mensagem de sucesso ao salvar a edição; na tela, mudam os valores.
- No seletor nativo aberto, "Clear", "Today" e o marcador `yyyy` aparecem em inglês, apesar do idioma `pt-BR` pedido. É interface do navegador, neste ambiente, não do produto.

Capturas olhadas (uma amostra, fora do repositório): criação, recusa de lotação, check-in repetido, vitrine esgotada, seletor de data, meus ingressos e gestão no celular, e a sonda do check-in no celular. Na amostra, não houve texto sobreposto nem corte de conteúdo da página; o seletor aberto cobre campos, como é próprio dele, e um nome longo aparece cortado dentro do campo de texto no celular.

## 4. Limites
- Só Chromium headless em Linux. Firefox, Safari, navegador com janela e aparelho físico não foram testados. O celular é emulado: teclado virtual e seletor de data nativo de Android ou iOS não foram exercitados.
- O navegador não passou pelo mapeamento da porta 18500 do host nem por um navegador do Windows.
- A ausência de requisições externas foi medida no nível das páginas, não por captura de rede; não cobre tráfego próprio do navegador nem saídas do servidor. Não foi observada requisição de `favicon` no modo headless; um navegador com janela pode pedi-lo e registrar um 404 que aqui não apareceu.
- Não foram cobertos no navegador: cartões lentos (`0003` e `0004`), duplo envio, botão voltar, expiração do formulário, nomes longos sem espaço, zoom, leitor de tela e teclado como única entrada.
- A subida sem cache tem o limite descrito na seção 1 e foi medida uma vez. A porta publicada e o ciclo `down`/`up` não foram objeto deste adendo.
