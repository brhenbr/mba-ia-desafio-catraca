# F01: Contas e acesso: spec

Dono: engenheiro. Origem: [PRD](../../../produto/prd.md) (F01-A01 a A06, XC-F01-F00 e as arestas F01 para F03, F05 e F06), ADR [0006](../../../arquitetura/adr/0006-autorizacao-sessao.md), [0008](../../../arquitetura/adr/0008-convencoes-de-modulo.md), [0009](../../../arquitetura/adr/0009-tempo-fuso-e-dinheiro.md), [0010](../../../arquitetura/adr/0010-contratos-entre-modulos.md). Contrato de módulo: [contratos.md](../../../arquitetura/software/contratos.md) §1 e §12 a §14. Modelo físico: [modelo-fisico.md](../../../arquitetura/dados/modelo-fisico.md) §2.2 e §8. Base de F00: [F00-base](../F00-base/spec.md).

## 1. Objetivo
Dar ao produto a única fonte de contas e de sessão: cadastro, login e logout do participante, login do organizador, o papel (visitante, participante, organizador) e o identificador da pessoa em toda requisição, e as três contas da seed. Só F01 grava contas (princípio de escritor único do PRD §3).

## 2. Escopo
Dentro (pasta `src/modules/accounts/`, nome do módulo `accounts`, `dependsOn: []`):
- Migração `20261128120000_create_accounts.sql`: `users` e `sessions`, exatamente como o modelo físico §2.2.
- `api.ts`: `register`, `login`, `logout`, `resolveSession` (assinaturas de contratos §1) e os auxiliares de cookie.
- Plugin de sessão (hook global): `req.actor` em toda requisição e checagem de Origin em requisição que altera estado.
- `seed.ts`: 2 organizadores e 1 participante, de `config/demo-credentials.json`, com verificação pós-seed.
- `internal.ts`: superfície de verificação `/internal/accounts/*` (só perfil de teste).
- Laço de fundo que apaga sessões expiradas (1 h).

Fora (de outras features): telas e formulários de cadastro e login (`/signup`, `/login`, `/logout`, F06; contratos §13), guarda de gestão (F05), vínculo de ingresso com a conta (F03). F01 não tem tela: o avaliador a exerce por `/internal/accounts`.

## 3. Comportamento

### 3.1 Cadastro (F01-A01, A02, A05)
- `register({ name, email, password })`: sempre cria `participant`; não existe parâmetro de papel, e o que vier a mais é descartado (R13).
- Precedência de validação: nome, e-mail, senha (`invalid_name`, `invalid_email`, `invalid_password`), depois `email_taken`.
- Nome: aparado, 1 a 120 caracteres. E-mail: aparado (o CHECK do banco rejeita espaços nas pontas), até 254, formato `local@dominio.tld` sem espaços nem segundo `@`. Senha: 8 a 128 caracteres, sem aparar.
- A unicidade é do banco: `INSERT ... ON CONFLICT ON CONSTRAINT users_email_normalized_key DO NOTHING RETURNING id`; zero linhas é `email_taken`. A comparação sem diferenciar caixa e espaços vive só no SQL (`email_normalized = lower(btrim(email))`). Dois cadastros simultâneos do mesmo e-mail resultam em uma conta só, sem erro 500 (C8).
- O id público é `usr_` mais 10 caracteres; colisão do id é repetida até 3 vezes quando a operação abre a própria transação.

### 3.2 Senha (F01-A03)
`scrypt` (N=16384, r=8, p=1, chave de 64 bytes), sal aleatório de 16 bytes por conta; formato `scrypt$N$r$p$<sal>$<chave>` (o prefixo do algoritmo identifica o armazenamento). Conferência com `timingSafeEqual`; hash malformado é "senha errada", nunca exceção.

### 3.3 Login e logout (F01-A04)
- `login`: um só erro, `invalid_credentials`, para e-mail desconhecido, senha errada, campo vazio ou senha enorme; quando o e-mail não existe faz uma verificação `scrypt` de mentira para não revelar o campo pelo tempo.
- Sessão: token de 32 bytes aleatórios (base64url) no cookie `sid` (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age` 7 dias); no banco só o hash SHA-256, o usuário e a expiração (7 dias). `created_at` e a expiração usam o `Clock` injetável (testável por `/internal/clock`).
- `logout(token)` apaga a linha da sessão (o token antigo deixa de valer no servidor); repetir ou passar token vazio não falha.

### 3.4 Sessão e papel (F01-A06)
`resolveSession(token)` devolve `{ role: 'visitor' }` se o token é ausente, desconhecido, adulterado, longo demais ou expirado; senão `{ role, id }`. O plugin faz isso para cada requisição e define `req.actor` (tipo `Actor`, declarado por `declare module 'fastify'` no módulo).

### 3.5 CSRF por Origin (ADR 0006)
Requisição `POST`, `PUT`, `PATCH` ou `DELETE` exige `Origin` (ou, sem ele, `Referer`) com o mesmo host da requisição; senão `403` com uma página própria. Ficam de fora: `/api/partner` (sem cookie; chave no núcleo) e `/internal` (perfil de teste com token; no perfil padrão a resposta continua a mesma página 404 de rota desconhecida). `SameSite=Lax` é a segunda camada.

### 3.6 Seed (XC-F01-F00)
Cria as três contas de `config/demo-credentials.json` só se faltarem (consulta antes de calcular o hash, pois o sal muda o hash a cada cálculo), com o mesmo `scrypt` do cadastro. Depois relê as três e **falha alto** se o papel ou a senha divergirem (a subida não abre a porta e a mensagem manda rodar `./catraca reset`). Nunca apaga nem sobrescreve conta alheia. Rodar de novo, ou várias vezes ao mesmo tempo, mantém exatamente 2 organizadores e 1 participante com os mesmos ids e hashes.

### 3.7 Superfície de verificação `/internal/accounts` (ADR 0005, só perfil de teste, `X-Test-Token`)
| Rota | Efeito |
|---|---|
| `POST /internal/accounts/register` `{name,email,password}` | `201 {userId, role:"participant"}` e `Set-Cookie: sid` (cadastro abre a sessão); `422 {error}` de validação; `409 {error:"email_taken"}` |
| `POST /internal/accounts/login` `{email,password}` | `200 {userId, role}` e `Set-Cookie: sid`; `401 {error:"invalid_credentials"}` |
| `POST /internal/accounts/logout` (cookie `sid`) | `204` e cookie apagado |
| `GET /internal/accounts/session` (cookie `sid`) | `{role}` ou `{role, id}`: o `req.actor` da requisição |
| `GET /internal/accounts/counts` | `{organizers, participants}` |

## 4. Decisões de interpretação (registro de passagem traz o que precisa de confirmação)
1. **Sem tela em F01.** O PRD pede cadastro e login "pela interface", mas as telas são de F06 (contratos §13, c4-codigo §4). F01 entrega as operações, o plugin e a superfície `/internal/accounts`; os critérios F01-A01 a A06 são verificados por ela e por testes de integração. A parte "pela tela" fica no contrato de F06.
2. **Regras de senha e e-mail** que o PRD deixa em aberto: senha de 8 a 128 caracteres; e-mail com domínio com ponto (mais estrito que o CHECK do banco, que só exige `x@y`).
3. **Auxiliares de cookie em `api.ts`** (`SESSION_COOKIE`, `sessionCookie`, `clearedSessionCookie`, `SESSION_TTL_SECONDS`): acréscimo ao contrato §1 para F06 e as rotas `/internal` usarem uma só definição do cookie. Proposta de atualização de `contratos.md` no registro.
4. **Relógio injetável** na criação e conferência de sessões (o contrato não cita o `Clock`): permite provar a expiração de 7 dias sem esperar.
5. **Ordem dos hooks.** O plugin é instalado em `register()`; módulos que leem `req.actor` devem declarar `dependsOn: ['accounts']` (F05, F06 já dependem, ADR 0008) para registrar rotas depois dele.
6. **Dependência de pacote nova: nenhuma** (cookie lido à mão, `node:crypto`).
