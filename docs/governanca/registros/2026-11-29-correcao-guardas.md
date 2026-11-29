# Correção de segurança: guardas do núcleo contornáveis pela forma da URL

- **De → Para:** engenheiro → avaliador (instância nova), via sessão principal
- **O quê:** correção na branch `fix/core-guards` (criada sobre a `main` com F01 a F05): os guardas deixam de decidir pela URL crua.
- **Por quê:** relato do engenheiro da F07, reproduzido antes da correção. `isInternalPath` e `isPartnerPath` comparavam `req.raw.url` com o prefixo, mas o roteador (find-my-way 9.10.2) decodifica `%xx`, aceita a forma absoluta `http(s)://host/caminho` e corta o caminho em `#`. Com rota de parceiro de exemplo, `/api/%70artner/events`, `/%61pi/partner/events` e `http://x/api/partner/events` respondiam 200 **sem chave**; `/%69nternal/clock` e `http://x/internal/clock` respondiam sem `X-Test-Token` (perfil de teste).
- **Alcance real na `main` antes da correção:** a falha da chave não expunha dado, porque ainda não há rota `/api/partner/*` (F07 não integrada). A do token expunha todas as rotas `/internal` **no perfil de teste**; no perfil padrão elas não são registradas.
- **Para quê:** integrar antes da F07.

## Decisão (ajuste registrado no ADR 0006)
Uma única fonte, `src/core/request-scope.ts`, com três funções:
- `requiresGuard(req, prefixo)`, para **exigir** credencial: vale a rota casada (`req.routeOptions.url`) **ou** o caminho pedido, normalizado como o roteador o lê. Na dúvida, exige. O segundo caso mantém o comportamento anterior para caminho sem rota (401 em todo `/api/partner/*`, e em `/internal/*` no perfil de teste) e cobre rota curinga ou paramétrica registrada fora do prefixo.
- `isExempt(req, prefixo)`, para **dispensar** checagem: com rota casada, só ela decide; sem rota, o caminho pedido (a 404 de `/internal/*` no perfil padrão continua idêntica também em POST sem `Origin`).
- `requestPath(req)`: tira esquema e autoridade `http(s)`, corta em `?` ou `#` e aplica `decodeURI` uma vez (reservados como `%2F` continuam codificados).

Alternativas descartadas: só reinterpretar a URL (repete a lógica do roteador e quebra a cada mudança dele); só a rota casada (caminho sem rota deixaria de responder 401 e rota curinga abriria o prefixo).

## Outros pontos que decidiam pela URL crua
Varredura em `src/core` e `src/modules` (`raw.url`, `req.url`, `startsWith`, hooks, `host`, `origin`, `referer`):

| Ponto | Situação | Ação |
|---|---|---|
| `core/guards.ts` (token e chave) | **explorável** | corrigido |
| `accounts/session-plugin.ts` (isenção de sessão e de Origin para `/api/partner` e `/internal`) | não achei forma de ganhar isenção indevida; o erro era no sentido restritivo (403 indevido em forma alternativa de `/api/partner` e `/internal`, e 403 no lugar da 404 idêntica no perfil padrão) | corrigido com `isExempt` |
| `manage/guard.ts` (`next` do redirecionamento ao login) | o `next` copiava a URL crua: em forma absoluta virava `http://outro.example/manage`, contra a regra "sempre caminho local sob `/manage`". Navegador não envia forma absoluta ao servidor de origem, e ainda não há tela de login (F06) | corrigido: caminho normalizado, ou `/manage` |
| Escopo da área do organizador e das seções (`mountGuarded`, `ownerGuard`, `organizerGuard`) | seguro: são hooks do escopo do Fastify, aplicados à rota casada | nenhuma |
| `accounts/domain/cookies.ts` (`isSameOrigin`) | compara `Origin`/`Referer` com `Host`, não usa o caminho | nenhuma |

## Alteração fora do núcleo
A branch toca `accounts` (F01) e `manage` (F05), só nos dois pontos da tabela.

## Como
- Contrato de avaliação: `docs/engenharia/features/F00-base/contrato-correcao-guardas.md`.
- Testes: `tests/integration/f00-guards-bypass.test.ts` (HTTP real; `inject` reescreve a URL e esconde a falha). Antes da correção: 42 falhas em 77 casos.
- Commit: o desta branch que contém este registro.

## Gates do implementador (não substituem a avaliação)
`./catraca gates` (rápido) no commit `829898a`, que tem todo o código; host com 4 CPUs, dividido com outras execuções (carga média entre 4 e 9). Nenhum teste foi alterado ou afrouxado.

| Execução | Resultado |
|---|---|
| 1 | reprovada: `f03-mutation` C4 (janela de 80 ms; a edição não venceu a corrida) |
| 2 | 549 aprovados, 6 pulados e ciclo de vida OK, mas 328 s, acima do teto de 300 s |
| 3 | reprovada: `f03-soak` C14 (dois `55P03`, lock timeout) e `f04-default-profile` F04-A06, final 0002 (resultado já vencido quando conferido) |
| 4 | reprovada: `f03-concurrency` F03-A01 (resposta em 1267 ms, limite de 1 s) |
| 5 | **aprovada**: 549 aprovados, 6 pulados, ciclo de vida OK, 181 s |

Houve ainda uma execução iniciada em segundo plano por engano, interrompida logo no começo e sem resultado. `gates --full` não foi executado. Os itens G1 a G4 do contrato também foram conferidos com `curl` no produto em execução (projeto `catraca-f00`, porta 18100), com o resultado esperado.

## Pendências
- Testes de F03 e F04 sensíveis à carga do host (execuções 1, 3 e 4) e folga pequena no teto do gate rápido (execução 2): avaliar com a máquina ociosa; dono das features, se repetir.
- `gates --full` na integração.
- F07: o `onRequest` do núcleo continua sendo a guarda da chave; a F07 não deve repetir comparação de caminho.
- F06: o valor de `next` recebido pelo login continua sendo entrada do usuário; a tela precisa validá-lo.
- Arquiteto-software: se `contratos.md` passar a descrever os guardas, apontar para o ADR 0006.

## Definition of Ready (quem recebe confere)
- [ ] Objetivo e critérios claros (contrato G1 a G8)
- [ ] Entradas por caminho de arquivo
- [ ] Dependências resolvidas (nenhuma)

## Definition of Done (quem entrega confere)
- [x] Falha reproduzida antes e coberta por teste depois
- [x] Decisão registrada (ADR 0006 e este registro)
- [x] Documentação e testes atualizados
- [ ] Estado atual do acordo e `estado.json`: não alterados nesta branch (a cargo da Governança na integração)
