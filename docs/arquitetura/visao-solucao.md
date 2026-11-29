# Visão da solução

Dono: arquiteto-solucao. Decisões detalhadas em [adr/](adr/). Módulos, contratos e C3/C4: arquiteto-software. Modelo de dados: arquiteto-dados.

## 1. Contexto
A Catraca vende ingressos de eventos pequenos. O difícil não é cada feature, e sim o encontro delas: lotação sob compras simultâneas (R07), cancelamento que vale também para resposta tardia do gateway (R11), painel que bate com os ingressos (R12). Por isso a solução é **um monólito modular com um só banco transacional**: as invariantes que cruzam features são garantidas por transação, não por coordenação distribuída.

Restrições que moldam tudo: o avaliador só tem Linux/macOS, Docker, Git e Node LTS; um comando sobe tudo; prazo curto. Não há deploy fora do local.

## 2. Stack e por quê
| Item | Escolha | Motivo |
|---|---|---|
| Linguagem | TypeScript sobre Node 24 LTS, executado direto (sintaxe apagável, sem etapa de build); `tsc --noEmit` como gate de tipos | Mesmo runtime do avaliador; menos peças |
| Web e API | Fastify 5, um processo, uma porta; páginas renderizadas no servidor (HTML por template com escape automático, formulários POST, sem JavaScript no navegador) | Sem SPA: F05-A04, F06-A02 e a guarda ficam simples; recarregar a página basta (fora de escopo: tempo real) |
| Banco | PostgreSQL 17 em container, único | Trava de linha, `UPDATE` condicional e transação resolvem R07, R03 e R11 sem broker |
| Acesso a dados | `pg` com SQL escrito à mão, migrações em `.sql` | Controle explícito de travas; sem ORM escondendo consultas |
| Validação | zod | Corpo da API e formulários com um só esquema |
| Senhas | `scrypt` do `node:crypto` | Algoritmo adaptativo sem dependência nativa |
| Testes | vitest (unidade e integração, no container) | Integração contra Postgres real |
| Tarefas em segundo plano | laços no mesmo processo, estado sempre no banco | Reinício não perde nada (ADR 0004) |
| Imagens e dependências | tags e digests fixos, `package-lock.json`, `npm ci` | Subida reproduzível em clone limpo |

Alternativas descartadas: SPA + API separada (dobra processos, CORS, sessão); broker de mensagens (peça a mais sem ganho em instância única); ORM (esconde a ordem das travas); worker em container próprio (mais um healthcheck e nenhuma garantia nova, pois o estado está no banco).

## 3. Topologia
- **`app`**: um container, um processo Node. Ao iniciar: aplica migrações, roda a seed sob trava e só então abre a porta e passa a responder `GET /healthz`. Dentro dele: HTTP (vitrine, gestão, API de parceiros) e os laços de fundo (resolução do gateway).
- **`db`**: Postgres, sem porta publicada no host, volume nomeado (derrubar preserva dados; `reset` apaga).
- **`tests`**: container efêmero (perfil de compose) que roda os gates na rede do compose, com banco `catraca_test` próprio, sem tocar nos dados do produto.
- **Host**: só o wrapper `./catraca` (shell POSIX) com `up [--test]`, `down`, `reset`, `restart`, `audit`, `gates [--full]` (ADR 0001 e 0005). Não exige `npm install` no host.
- `$WEB` e `$API` são a mesma origem: `http://localhost:18080` (porta sobrescrevível por `CATRACA_PORT`).

Primeira subida: `docker compose up -d --build --wait` baixa imagens e instala dependências; é o trecho mais lento do clone limpo e fica documentado no README.

## 4. C1: contexto
```mermaid
graph TB
  V[Visitante / Participante<br/>navegador]
  O[Organizador<br/>navegador]
  P[Parceiro<br/>sistema externo, curl]
  A[Avaliador<br/>linha de comando]
  C[[Catraca<br/>venda de ingressos]]
  G[(Gateway de pagamento<br/>simulado dentro da Catraca)]
  V -->|"vitrine, compra, Meus ingressos"| C
  O -->|"gestão: eventos, check-in, painel"| C
  P -->|"X-Api-Key, API de parceiros"| C
  A -->|"./catraca up, down, gates e curl"| C
  C -.->|autoriza cartão, resposta tardia| G
```
O gateway é externo em conceito, mas no modo padrão é simulado no processo da Catraca; nenhuma chamada sai para a rede.

## 5. C2: containers
```mermaid
graph TB
  subgraph host["Máquina do avaliador"]
    W["./catraca (shell)"]
    subgraph compose[Docker Compose]
      subgraph app["container app: Node 24, 1 processo"]
        WEB["HTTP Fastify<br/>vitrine, gestão, API de parceiros"]
        JOB[Laços de fundo<br/>resolução do gateway]
        MOD[Módulos F01..F10<br/>carregados por descoberta]
      end
      DB[("db: PostgreSQL 17<br/>volume nomeado")]
      T["tests: vitest<br/>banco catraca_test"]
    end
  end
  B[Navegador / curl] -->|"porta 18080"| WEB
  WEB --> MOD
  JOB --> MOD
  MOD -->|SQL, transações| DB
  T -->|SQL| DB
  T -->|HTTP| WEB
  W -->|"docker compose up, down, run"| compose
```

## 6. Decisões-chave (resumo)
| Tema | Decisão | ADR |
|---|---|---|
| Lotação (R07) e edição (R03) | Trava da linha do evento dentro da transação; ocupadas derivadas por contagem sob trava; F02 guarda R03 por porta lida de F03 | [0002](adr/0002-concorrencia-lotacao.md) |
| Cancelamento (R11) | Gancho síncrono na mesma transação; sem outbox nem varredura | [0003](adr/0003-cancelamento-transacional.md) |
| Gateway | F04 persiste autorização sem número do cartão; F03 consulta a cada 250 ms | [0004](adr/0004-gateway-duravel.md) |
| Verificação | Rotas `/internal` só em perfil de teste + suíte no container | [0005](adr/0005-superficie-de-verificacao.md) |

## 7. Pontos de contato
Para software e dados: contratos entre módulos em `docs/arquitetura/software/` (contratos, C3, estados, sequências); modelo físico em `docs/arquitetura/dados/` (dados). Ambos partem dos ADRs; mudança que contradiga um ADR volta ao arquiteto-solucao por registro.
