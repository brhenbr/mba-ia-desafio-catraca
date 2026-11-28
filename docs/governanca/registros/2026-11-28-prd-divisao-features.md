# PRD e divisão em features
- **De → Para:** PO → pessoa responsável
- **O quê:** `docs/produto/prd.md` com 11 features (F00 a F10), grafo sem ciclos (23 arestas desenhadas), 4 waves, critérios por feature, critérios cross-feature (XC) atômicos por aresta mais 2 de fluxo, cobertura de R01 a R13 e dos 18 passos do avaliador. Revisado após as revisões dos três arquitetos (abaixo).
- **Por quê:** a pessoa delegou a divisão ao PO com o critério de coesão alta e acoplamento mínimo, formando waves paralelas.
- **Para quê:** base para a arquitetura (fase 2) e, depois, para spec, plano e contrato de cada feature.
- **Como:** `docs/produto/prd.md`. Revisões em `docs/governanca/registros/2026-11-28-revisao-prd-arquiteto-{solucao,software,dados}.md`. Épicos e histórias não criados: duplicariam o PRD.
- **Pendências:** lista de ADRs da fase 2 e divergências entre arquitetos (abaixo).

## Decisões de divisão
1. Cada feature é dona de um dado ou superfície; escritor único por dado (ingresso: F03; evento: F02; conta: F01).
2. Gateway (F04) independente: recebe cartão, devolve resultado, não conhece ingresso; F03 o consome. Por isso fica na wave 1.
3. Eventos (F02, domínio) separados da área do organizador (F05, telas e guarda), para rodar em paralelo com F01.
4. Edição (F10) é feature de interface: as regras R01 e R11 ficam em F02; R03 cruza F02 e F03.
5. Check-in (F08), painel (F09) e edição (F10) só acrescentam seção à gestão (F05), sem se conhecerem.
6. Waves: 0 = F00; 1 = F01, F02, F04; 2 = F03, F05; 3 = F06 a F10. Prova de paralelismo candidata: wave 1.

## Revisões dos arquitetos: o que foi feito
### Acatado (mudou o PRD)
- **Grafo e Provê/Consome:** aresta F01 -> F03 (identificador do participante, como dado); F02 provê "aviso de cancelamento" que F03 consome; F03 provê vagas em lote, ingressos do participante, ingresso por código no evento (distingue inexistente de outro evento) e marcação de check-in com motivo; F06 e F07 consomem esses itens; toda feature consome F00 (nota); F02 exige o organizador que age (dono).
- **R03 por qualquer caminho:** F10-A01 vale por tela e por chamada direta; regras R01 e R11 de edição só em F02 (duplicação F02/F10 removida: F10-A04 e A05 apontam para F02).
- **R11:** F03-A14 e A15 (resposta tardia e compra concorrentes com o cancelamento; pendente no instante do cancelamento é `cancelled`, confirmado é `refunded`); invariante final "nenhum pending ou confirmed"; tabela de transições de estado e idempotência (F03-A21); origem dos prazos explícita (compra para 5, 30 e 45 s; resposta de cancelar para 10 s).
- **Gateway:** faixas efetivas 2,0 a 4,0 s e 32 a 38 s (contidas nas do brief) para dar margem a 5 s e a 30 s; resultado aplicado em até 0,5 s; resultado sobrevive a reinício sem guardar o número completo (F04-A08, F03-A19, F03-A22); atraso fixável por cartão só em perfil de teste (F04-A06); verificação de rede externa (F04-A09).
- **Dinheiro e dados:** preço em centavos inteiros (F02-A01/A02, XC-F07-F02 sem multiplicação); valor pago congelado, com teste de edição de preço concorrente (F03-A09); colisão de código forçada (F03-A02); e-mail normalizado e cadastro concorrente (F01-A02); vínculo ao participante por conta, não por e-mail (F03-A23, F07-A10, XC-F03-F01); leitura única e independente nas contagens (F03-A07, A08, A20, F09-A07).
- **Check-in x cancelamento:** `checkedIn` não é limpo; Check-ins só conta confirmados (F09-A05); corrida check-in e cancelamento (F03-A25, F08-A07, F08-A10).
- **Verificabilidade e XC:** XC compostos separados em atômicos (XC-F03-F02.1 a .3, XC-F03-F04.1 a .3); XC que misturavam features irmãs reescritos para usar só as arestas (F06-F03, F08-F03, F09, F10); XC-F06-F02 sem "em segundos"; XC de fluxo para cancelar pela tela e para canais mistos; cada XC executa no gate da wave consumidora; F09 sem soma impossível de ver na tela (F09-A07).
- **Harness:** subir só retorna saudável e semeado; derrubar preserva dados e há comando de limpeza; seed segura sob concorrência e que não sobrescreve dados alheios; fonte única de credenciais; critérios de F00 não dependem mais de F01 (contagens 2 e 1 passaram ao XC-F01-F00); gates rápido e completo; convenção testável para features entrarem sem conflito (F00-A10); ponto de extensão da wave 3 testável na wave 2 (F05-A08); guarda única e resposta indistinguível entre "de outro dono" e "inexistente" (F05-A09, F02-A08).
- **Decisões de produto:** idempotência de compra: aceita na API (contrato fixo), protegida no formulário da vitrine (F06-A09); data na edição valida o estado final (R01); publicar rascunho com data vencida é rejeitado (F02-A09); cartão inválido é validado igual nos dois canais (F03-A11); verificação de que o cartão não aparece em log (F03-A22); README e estado como entregáveis de governança (seção 14).

### Remetido à fase 2 (lista para os ADRs)
1. Stack e topologia: monólito modular, banco único, containers, wrappers dos comandos, portas, versões fixas, primeira subida.
2. Concorrência de R07 e R03: trava por evento, transação, ordem de travas, pool, tempo de espera; contador derivado ou armazenado.
3. Cancelamento transacional (gancho síncrono, outbox ou varredura) e quem implementa o efeito nos ingressos; reconciliação como rede de segurança.
4. Gateway durável: forma de entrega do resultado (polling, callback), o que persiste (id, instante, últimos 4 dígitos), polling de até 250 ms, executor de tarefas em segundo plano.
5. Superfície de verificação das features de domínio (rotas internas só em teste, CLI no container ou suíte do avaliador) e utilitários de teste (rajada, relógio injetável).
6. Autorização única (middleware de papel e dono), sessão, CSRF, hash de senha, comparação da chave em tempo constante, 404 para não revelar existência.
7. Perfil de teste e níveis de gate, tetos de duração.
8. Convenções de módulo, migração (por timestamp), registro de rotas e de seções por descoberta, seed por módulo, dono por pasta.
9. Tempo, fuso (`timestamptz`, deslocamento na API), centavos.
10. Contratos entre portas em `docs/arquitetura/contratos/` (assinaturas, erros e precedência); validação em F03 e tradução em F06 e F07.
11. Restrições de integridade do modelo físico (unicidade de código e e-mail normalizado, domínios fechados, UPDATE condicional, uma tentativa de pagamento por ingresso).
12. Entrega de resposta de cancelar com 10 s como teto, não como meta; prazo de 5 s e o orçamento de polling.

### Divergências entre arquitetos (a decidir na fase 2)
- **Guarda de R03:** dados propõe F10 como única porta ou F02 com edição guardada; software propõe porta `CapacityGuard` de F02 implementada por F03 ou posse de R03 em F03; solução propõe operação de trava do evento em F02 consumida por F03 e F10. O PRD só exige o comportamento (F10-A01, A06).
- **Cancelamento:** dados quer uma transação única de F02/F03; software quer evento de domínio por outbox na mesma transação; solução quer gancho síncrono. Todos concordam no comportamento (F03-A12, A14, A15).
- **Retomada do gateway:** dados quer a tentativa persistida em F03 (`due_at`); software e solução querem a autorização persistida em F04 com polling por F03.
- **Faixa lenta do gateway:** software diz que 30 a 40 s não precisa de margem; solução quer 32 a 38 s. Adotei 32 a 38 s por segurança dos passos 7 e 12 (dentro da faixa do brief).
- **Data na edição:** dados quer validar o estado final; software sugere validar só se a data mudou. Adotei o estado final (mais fiel a R01).
- **Quem marca check-in:** dados quer um UPDATE condicional único; software quer que F08 releia o evento ao receber "não confirmado". O PRD exige o resultado (F03-A25, F08-A07).
- **Número de features de F10:** software admite F10 fina; solução e dados a mantêm. Mantida, sem regra própria.

### Rejeitado (com motivo)
- **Precedência evento -> cartão -> vaga em F03 (software A12):** o enunciado manda corpo inválido (inclusive cartão sem 16 dígitos) responder 422 antes do 404 de evento inexistente. Vale o enunciado: F03-A11 valida o cartão antes de consultar vagas e F07-A09 fixa a ordem chave, corpo, evento, vaga.
- **Rotas `/internal`, outbox, trava de linha, UPDATE condicional, manifesto de seções por pastas, CODEOWNERS, `npm install` ausente no host:** são mecanismo; ficam fora do PRD e entram nos ADRs (acima).
- **Fake de F03 para F06 e F07 começarem na wave 2 (software A13):** criaria acoplamento por contrato falso e mudaria o grafo; as waves seguem as dependências.
- **README e estado como feature própria (solução 14):** não é produto; entram como entregável de governança (PRD seção 14).
- **Idempotência de compra na API (dados 13):** impossível sem alterar o contrato fixo; aceito como risco, mitigado só na vitrine.
- **Faixa fixa do fuso -03:00 (solução 12):** decisão técnica da fase 2; o brief deixa o fuso livre.

## Definition of Ready (quem recebe confere)
- [ ] Objetivo e critérios de aceite claros
- [ ] Entradas disponíveis por caminho de arquivo
- [ ] Dependências resolvidas

## Definition of Done (quem entrega confere)
- [x] Critério de saída atendido (PRD completo e revisado pelos três arquitetos)
- [x] Artefato no lugar certo, sem duplicar informação
- [ ] Documentação e testes atualizados (revisão de testes ainda não feita pelo testador)
- [ ] Estado atual do acordo atualizado (cabe à governança)
