# ADR 0008: Convenções de módulo, migração, seed e seções de gestão

- **Status:** aceito (2026-11-28). Dono: arquiteto-solucao.

## Contexto
As waves 1 e 3 são paralelas. Sem convenção, cada branch edita arquivos comuns (rotas, migrações, seed, compose) e o merge conflita (F00-A10, F05-A08).

## Decisão
**Um diretório por feature**, `src/modules/<nome>/`, com dono por pasta (tabela de ownership em `docs/engenharia/`, governança):
```
index.ts        exporta { name, dependsOn, register(ctx) }
migrations/     <AAAAMMDDHHMMSS>_<descricao>.sql
seed.ts         exporta seed(db) (opcional)
internal.ts     rotas /internal (só perfil de teste)
*.test.ts       testes ao lado do código
```
- **Descoberta:** o núcleo (`src/core/`, de F00) varre `src/modules/*/index.ts` na inicialização, ordena por `dependsOn` (topológico) e chama `register(ctx)`, que registra rotas, portas e laços de fundo. Nenhum arquivo central lista módulos. Adicionar um módulo é só criar uma pasta.
- **Migrações:** SQL puro por módulo. O executor aplica por módulo na ordem topológica e, dentro do módulo, por timestamp; registra `(module, version)` em `schema_migrations`, sob `pg_advisory_lock`. Como a ordem entre módulos vem das dependências, dois módulos nunca disputam numeração. Chaves estrangeiras só para módulos dos quais se depende.
- **Seed:** por módulo, rodada pelo executor (ADR 0007).
- **Fronteira entre módulos:** um módulo só importa o `index` público de outro (`src/modules/x/api.ts`, contrato em `software/contratos.md`); nunca tabelas nem arquivos internos. SQL não cruza módulos: dados de outro módulo vêm por sua API.
- **Seções de gestão:** F05 oferece `ctx.manage.addSection({ id, title, render, routes, order?, isAvailable? })`: `order` ordena a página e `isAvailable(evento)` esconde a seção quando não se aplica (ex.: edição em evento cancelado, F10-A05); ambos opcionais e sem editar arquivo existente. O prefixo e a guarda são de F05 (ADR 0006). F08, F09, F10 e a seção de exemplo registram-se em `register()`. A página de gestão lista as seções registradas, sem editar arquivo existente.
- **Compose, lockfile, configuração:** `package.json` e `package-lock.json` são os únicos arquivos compartilhados inevitáveis; dependências novas são raras e, se houver conflito, o lockfile é regenerado.

## Consequências
- Merge sem conflito esperado nas waves 1 e 2; na 3 o único ponto é o lockfile.
- A regra de fronteira é verificada por um teste de gate que varre imports.
- Custa uma varredura de diretório na subida (insignificante).
