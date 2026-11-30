# ADR 0006: Autorização única, sessão e segredos

- **Status:** aceito (2026-11-28). Dono: arquiteto-solucao.

## Contexto
R13 e F05-A03/A05/A09 exigem uma guarda única, resposta indistinguível entre "de outro dono" e "inexistente" e negação também em envio direto. F08, F09 e F10 herdam a guarda.

## Decisão
- **Sessão (F01):** cookie `sid` aleatório (32 bytes), `HttpOnly`, `SameSite=Lax`, `Path=/`. No banco guarda-se o hash SHA-256 do token, o usuário e a expiração (7 dias). A requisição ganha `req.actor = { role: 'visitor'|'participant'|'organizer', id? }`.
- **Senha:** `scrypt` com sal por conta; comparação com `timingSafeEqual`. Erro de login genérico.
- **CSRF:** toda requisição não-GET com cookie exige `Origin` (ou `Referer`) igual ao host do produto; `SameSite=Lax` como segunda camada. Rotas `/api/partner` não usam cookie.
- **Guarda de gestão (F05):** um plugin Fastify com prefixo `/manage/events/:eventId`. O `preHandler` carrega o evento pelo dono e responde **404 idêntico** (mesmo corpo) para: evento inexistente, de outro organizador, e participante logado. Visitante é redirecionado ao login. Seções de F08, F09, F10 e a de exemplo registram-se **dentro** desse prefixo (ADR 0008) e herdam a guarda; ações POST idem.
- **Defesa em profundidade:** as operações de F02 exigem `actorId` e conferem o dono; negação é o mesmo erro que "não encontrado". Chamada direta a F02 sem passar pela guarda também falha para quem não é dono.
- **Chave de parceiro (F07):** `X-Api-Key` comparada por hash e `timingSafeEqual`, como **primeiro** passo do manipulador (antes de corpo, evento e vaga). Valor vem da configuração (ADR 0007: fonte única).
- **A que prefixo a requisição pertence (ajuste de 2026-11-29):** nenhuma guarda compara a URL crua, porque o roteador decodifica `%xx`, aceita a forma absoluta e corta em `#`. Tudo passa por `src/core/request-scope.ts`: para **exigir** credencial (`X-Api-Key`, `X-Test-Token`), vale a rota casada ou o caminho pedido normalizado (na dúvida, exige; cobre caminho sem rota e rota curinga); para **dispensar** checagem (sessão e Origin), com rota casada só ela decide. Única leitura da URL crua fora dali: `isPartnerPath` (`core/guards.ts`), usada pela F07 só para **recusar** prefixo não canônico, nunca para dispensar credencial. Motivo e alternativas: [registro](../../governanca/registros/2026-11-29-correcao-guardas.md).
- Cartão nunca é registrado: o logger tem um redator para os campos `cardNumber` e `buyerEmail` nas requisições.

## Consequências
- Uma única implementação da guarda; testes de acesso (F05-A03, F08-A09, F09-A08, F10-A07) exercem o mesmo código.
- Participante em área de organizador recebe 404, não 403: não revela que a área existe.
- Sem JavaScript no navegador, CSRF por Origin é suficiente; revisar se isso mudar.
