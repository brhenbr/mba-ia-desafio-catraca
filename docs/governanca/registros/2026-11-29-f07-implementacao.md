# F07 (API de parceiros): implementação
- **De → Para:** engenheiro → avaliador (instância nova); cópia para sessão principal, dono de `src/core/` (F00), arquiteto-software, testador e governança
- **O quê:** F07 implementada na branch `feat/f07-parceiros`, com push, sem PR, sem merge e sem avaliação.
- **Por quê:** wave 3, em paralelo com F06.
- **Para quê:** o avaliador exercer o [contrato](../../engenharia/features/F07-parceiros/contrato.md) no commit da ponta da branch.
- **Como:** [spec](../../engenharia/features/F07-parceiros/spec.md), [plano](../../engenharia/features/F07-parceiros/plano.md), [evidência](../../engenharia/features/F07-parceiros/evidencia-implementador.md); código em `src/modules/partner/`.

## Base e dependência não aprovada
A branch nasceu de `feat/f03-vendas` (`aa6c129`, F03 aprovada), que contém a F04, **ainda não aprovada**. A F07 só pode entrar na `main` junto com a F03 e a F04 ou depois delas.

## Arquivo alheio alterado
Uma asserção de `tests/integration/f00-profile.test.ts` esperava `404` em `GET /api/partner/events` com a chave certa ("sem rota ainda"). Com a F07 a rota existe e o teste reprovaria. Passou a usar `/api/partner/sem-rota`, com a mesma intenção (spec D8). Nada em `src/core/` nem em outro módulo mudou.

## Defeito encontrado em `src/core/` (não corrigido na branch)
- **Onde:** `src/core/guards.ts`. `isPartnerPath` e `isInternalPath` comparam `req.raw.url`; o roteador do Fastify casa a URL **decodificada** e aceita a forma absoluta.
- **Reprodução** (Fastify 5.12.8 com `partnerKeyGuard` e uma rota de exemplo, antes de escrever o módulo): `GET /api/%70artner/events`, `GET /%61pi/partner/events` e `GET http://x/api/partner/events`, sem chave, responderam `200`.
- **Efeito na F07:** nenhum. O módulo falha fechado: rota casada com `isPartnerPath` falso responde 401 (spec 3.1; contrato V02; teste que falha se o hook for retirado). Mas qualquer rota futura em `/api/partner` fora desse módulo ficaria exposta.
- **Mesmo padrão, não exercitado por mim:** `testTokenGuard` sobre `/internal` (só no perfil de teste) e o `pathOf` do plugin de sessão de F01 (`src/modules/accounts/session-plugin.ts`), que decide a isenção de Origin; ali o caminho codificado cai no lado **mais** restrito para `/api/partner`, e no de `/internal` também.
- **Correção sugerida:** os guardas decidirem pela rota casada (`req.routeOptions.url`), além da URL crua para as rotas desconhecidas. Em branch própria; depois disso o hook da F07 pode sair.

## Decisões de implementação
Na spec §3 e §4 (D1 a D8). As que o consumidor percebe: só `application/json` (o resto é 422); `503 busy` e `500 internal_error`; campos a mais ignorados; e-mail não aparado; id longo no caminho segue a tabela de erros (rotas com curinga, porque o limite de parâmetro respondia 414 antes da chave); listagem relê os eventos à venda depois das vagas.

## Gates
Rápido aprovado em duas execuções seguidas (527 passaram, 6 só do completo; 213 e 210 s) e completo aprovado na primeira (533 de 533; 375 s). Antes, quatro rápidos reprovaram: três em testes da F03 sensíveis à carga da máquina compartilhada (reproduzidos também sem os arquivos da F07) e um pelo teto, com todos os testes passando. Nenhum salto de relógio foi registrado. Detalhe na [evidência](../../engenharia/features/F07-parceiros/evidencia-implementador.md) §2.

## Pendências
- **dono da F03 e testador:** `f03-mutation` C4, `f03-concurrency` F03-A01 e F03-A08 e `f03-domain` "erro em um lote" falham com a máquina carregada, sem salto de relógio. C4 usa `sleep` para abrir a janela, contra a estratégia §10 (usar barreira); F03-A08 fixa 600 ms para 50 compras. Não alterados nesta branch. O avaliador deve rodar os gates com a máquina o mais livre possível.
- **dono de `src/core/` (F00):** corrigir o contorno acima em branch própria e cobrir com teste.
- **arquiteto-software:** registrar em contratos §7 os pontos D1, D2, D3 e D5 da spec (`503`, `500`, só JSON, formas de caminho).
- **testador:** incluir na estratégia (seção 7) a verificação de caminho codificado e forma absoluta contra a chave e o token de teste.
- **engenharia (README e AGENTS.md, não editados nesta branch):** no README, F07 existe e como chamar as três rotas (base `$API`, cabeçalho `X-Api-Key`, corpo JSON); a frase de "Status" e a de que as contas são de F01 "ainda pendente" estão desatualizadas. No AGENTS.md nada precisa mudar.
- **governança:** atualizar `estado.json` e o "Estado atual" do acordo (não editados nesta branch).

## Definition of Ready (conferida no início)
- [x] Objetivo e critérios de aceite claros
- [x] Entradas disponíveis por caminho de arquivo
- [x] Dependências disponíveis na branch (F04 presente, mas **não aprovada**)

## Definition of Done (quem entrega confere)
- [x] Critério de saída atendido: gates na evidência
- [x] Artefato no lugar certo, sem duplicar informação
- [x] Documentação e testes atualizados
- [ ] Estado atual do acordo atualizado (governança; não editado nesta branch)
