# Catraca

MVP de venda de ingressos para eventos pequenos, construído em modo agente.

**Status:** base (F00) implementada: o produto sobe, mas ainda não tem telas nem regras de negócio. As features entram por wave (ver [PRD](docs/produto/prd.md)).

## Requisitos
Só **Docker** (com Compose v2) e **Git**. Nada de `npm install` no host. A primeira subida baixa imagens e instala dependências, e é o trecho mais lento (alguns minutos); as seguintes reaproveitam o cache.

## Como rodar
```sh
git clone <repositório> && cd mba-ia-desafio-catraca
./catraca reset          # opcional: começa do zero
./catraca up             # só retorna com o produto saudável e semeado
```
| Comando | O que faz |
|---|---|
| `./catraca up` | Sobe o produto (modo padrão, tempos reais) |
| `./catraca up --test [--delay <final>=<ms>]...` | Perfil de teste: rotas `/internal` e atrasos fixados do gateway (só com `--test`) |
| `./catraca down` | Derruba e **preserva** os dados |
| `./catraca reset` | Derruba e **apaga** os dados; o próximo `up` recria banco e seed |
| `./catraca restart` | Reinicia só o app e espera ficar saudável |
| `./catraca audit [eventId]` | Auditorias de integridade por SQL (somente leitura) |
| `./catraca gates [--full]` | Gates: rápido (teto de 5 min) ou completo (teto de 25 min) |

Trocar de perfil (`up` e `up --test`) recria o app e mantém os dados. O fluxo final do avaliador começa por `./catraca reset` e `./catraca up`.

## Endereços
- `$WEB` e `$API`: `http://localhost:18080` (mesma origem; a porta é sobrescrevível por `CATRACA_PORT`).
- Saúde: `GET /healthz`. O Postgres não tem porta publicada no host.

## Credenciais de demonstração
Valores fictícios, definidos em [`config/demo-credentials.json`](config/demo-credentials.json) (fonte única, usada pela seed e por este bloco). Para alterar: edite o JSON, rode `node scripts/render-credentials.ts --write` (precisa só de Node 24; sem `npm install`; sem Node no host, edite o bloco à mão e confira com `docker compose --profile tests run --rm --build tests`) e, para refletir em contas já criadas, `./catraca reset`. Um teste dos gates falha se este bloco divergir do JSON.

<!-- credenciais:inicio (gerado por scripts/render-credentials.ts; não edite à mão) -->
| Papel | Nome | E-mail | Senha |
|---|---|---|---|
| Organizador A | Organizador A | `organizador.a@catraca.test` | `organizadorA-2026` |
| Organizador B | Organizador B | `organizador.b@catraca.test` | `organizadorB-2026` |
| Participante | Participante Demo | `participante@catraca.test` | `participante-2026` |

Chave de parceiro (cabeçalho `X-Api-Key`): `catraca-parceiro-demo-2026`
<!-- credenciais:fim -->

As contas são criadas pela seed de contas (F01, ainda pendente); a chave de parceiro já vale hoje: `GET /api/partner/events` sem chave responde `401`.

## Fluxo do avaliador e critérios
Pendente (fases 5 e 6): roteiro em [`docs/testes/fluxo-avaliador.md`](docs/testes/fluxo-avaliador.md); manuais e conferência dos critérios do desafio entram no fechamento.

## Mapa dos artefatos
| Domínio | Onde |
|---|---|
| Porta de entrada dos agentes | [`AGENTS.md`](AGENTS.md) |
| Governança (acordo, protocolo, registros) | `docs/governanca/` |
| Produto (PRD) | `docs/produto/` |
| Arquitetura (ADRs, C4, contratos, dados) | `docs/arquitetura/` |
| Engenharia (spec, plano e contrato por feature) | `docs/engenharia/` |
| Testes (estratégia, fluxo do avaliador, relatórios) | `docs/testes/` |
| Código | `src/core/` (núcleo, F00) e `src/modules/<feature>/` |
| Testes automatizados | `src/**/*.test.ts` e `tests/` |
