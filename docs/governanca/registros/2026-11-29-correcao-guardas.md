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

## União com a F07 (2026-11-29)
- **Defeito desta correção:** ela removeu o export `isPartnerPath`, que `src/modules/partner/routes.ts` (F07, integrada na `main` depois da criação da branch) importa. Sem conflito de Git, o produto não subia (`SyntaxError`) e o `tsc` reprovava. Os gates registrados acima rodaram sem a F07 e não pegavam isso. Achado na [estabilização](2026-11-29-estabilizacao-testes.md).
- **Decisão** ([sessão principal](2026-11-29-bloqueio-guardas-f07.md)): o export volta no núcleo com a semântica que a F07 espera (prefixo por extenso na URL crua, sem query). `src/modules/partner/` não foi tocado.
- **Não enfraquece a correção:** quem exige a chave continua sendo `partnerKeyGuard` por `requiresGuard`; `isPartnerPath` não participa dele nem de nenhuma isenção. O único uso é o hook da F07, que só acrescenta um 401. Um teste estático falha se aparecer outro uso, se a chamada da `partner` deixar de ser a recusa ou se outro arquivo de `src/` passar a ler a URL crua. Limite: o nome sugere "é caminho de parceiro", o que a função **não** responde; a documentação dela avisa. Retirar o export exige antes retirar o hook da F07 (muda o comportamento aprovado: opção B, não adotada).
- **Comportamento da F07:** como aprovado, 401 para prefixo não canônico, com ou sem chave; com o prefixo por extenso e o resto codificado, a rota responde com a chave. Única diferença: `POST` com prefixo não canônico **sem `Origin`** responde 401 (antes, 403 da checagem de Origin de F01), porque a isenção de sessão agora segue a rota casada. O contrato V02 da F07 envia `Origin` e não muda.
- **Verificado pelo implementador:** `tsc` e os 107 casos de `f00-guards-bypass` e `f07-*` juntos; `./catraca up` com o app real saudável, sem `SyntaxError`, e G1 a G4 com `curl`. Gates na seção abaixo.

### Na união com a F07 (commit `d8bb623`, que tem todo o código)
Execuções em sequência, todas as que houve nesta etapa; nenhum teste alterado ou afrouxado. Host com 4 CPUs, dividido com outras execuções (contêineres de outras features no ar). Carga = média de 1 minuto, amostrada a cada 5 s com a trava já obtida.

| Execução | Resultado | Duração (teto) | Carga inicial / média / máxima |
|---|---|---|---|
| rápido 1 (21:06 UTC) | aprovado: 614 aprovados, 6 pulados, ciclo de vida OK | 256 s (300 s) | 3,2 / 5,7 / 8,9 |
| rápido 2 (21:12) | **reprovado**: F03-A01, 1072 ms (limite 1000 ms); 613 aprovados, 6 pulados; ciclo de vida não rodou | n/a | 3,6 / 5,4 / 6,7 |
| rápido 3 (21:15) | aprovado: 614 aprovados, 6 pulados, ciclo de vida OK, com folga de 6 s no teto | 294 s (300 s) | 6,0 / 8,8 / 11,3 |
| completo 1 (21:21) | **reprovado**: F03-A01, 1014 ms; 619 aprovados; ciclo de vida do nível completo não rodou | suíte 424 s (1500 s) | 9,0 / 10,4 / 14,8 |

Não houve três aprovações seguidas. As duas reprovações são o mesmo limite de latência, já no grupo isolado do `vitest` (isolado dos outros arquivos, não do resto do host). Inferência, não provada: a causa é a carga; esta correção só acrescenta comparação de texto por requisição. A execução 2 falhou com carga média menor que a da 3, então a média de 1 minuto não explica sozinha.

## Pendências
- `gates --full` **ainda não aprovado**, e o ciclo de vida do nível completo não foi exercitado nesta branch: repetir com a máquina livre.
- F03-A01 (limite de 1 s) e o teto de 300 s do gate rápido continuam sensíveis à carga do host: sessão principal e dono da F03.
- Testes de F03 e F04 sensíveis à carga do host (execuções 1, 3 e 4) e folga pequena no teto do gate rápido (execução 2): avaliar com a máquina ociosa; dono das features, se repetir.
- F07: o `onRequest` do núcleo continua sendo a guarda da chave. O hook da F07 com `isPartnerPath` é só recusa adicional; retirá-lo (e o export) é decisão futura com o dono da F07.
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
