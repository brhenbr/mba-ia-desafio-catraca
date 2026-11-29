# ADR 0001: Stack e topologia

- **Status:** aceito (2026-11-28). Dono: arquiteto-solucao.

## Contexto
O avaliador tem só Linux/macOS, Docker, Git e Node LTS. Um comando precisa subir tudo, só retornar com o produto saudável e semeado, e derrubar tudo (F00-A01 a A04). O prazo é curto.

## Decisão
- Monólito modular em TypeScript/Node 24, Fastify, páginas no servidor, PostgreSQL 17 único. Justificativa e alternativas em [visao-solucao.md](../visao-solucao.md).
- Dois serviços de compose: `app` (HTTP e laços de fundo no mesmo processo) e `db`. Um perfil `tests` para o container de gates.
- Imagens com tag e digest fixos, `npm ci` com lockfile. TypeScript sem etapa de build (sintaxe apagável; imports com `.ts`); `tsc --noEmit` é gate.
- Wrapper `./catraca` (shell POSIX) com `up [--test] [--delay <final>=<ms>]...`, `down`, `reset`, `restart`, `audit [eventId]`, `gates [--full]`. `--delay` só vale com `--test` e vira `GATEWAY_DELAY_MS_<final>` no `app`; sem `--test` o wrapper nem repassa a variável (e o app a ignora, ADR 0007). `restart` reinicia só o `app` (o `db` segue) e espera ficar saudável, mantendo o ambiente. `up` e `up --test` usam o **mesmo volume**: trocar de perfil recria o `app` e preserva os dados; o fluxo final do avaliador deve começar por `./catraca reset` e `./catraca up`, e o README diz isso.
  - `up`: `docker compose up -d --build --wait`. O `app` migra, semeia sob trava e só então abre a porta; o healthcheck é `GET /healthz`, que responde 200 apenas depois disso.
  - `down`: `docker compose down` (preserva o volume). `reset`: `down -v`.
  - Nenhum comando exige `npm install` no host.
- `$WEB` = `$API` = `http://localhost:18080` (`CATRACA_PORT` sobrescreve). Postgres sem porta no host.
- Detecção de `GET /api/partner/events` sem chave = 401 é o critério de "saudável" do README (F00-A01).

## Consequências
- Um único ponto de falha e de transação: simples e suficiente para a escala. Não escala horizontalmente sem revisar os laços de fundo (já escritos com `FOR UPDATE SKIP LOCKED`, ver ADR 0004).
- A primeira subida baixa imagens e dependências; o tempo fica documentado.
- TypeScript sem build restringe a sintaxe (sem `enum`, sem parâmetros de propriedade); o gate de tipos cobre.
