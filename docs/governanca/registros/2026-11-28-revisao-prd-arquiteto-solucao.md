# Revisão do PRD sob a lente de arquitetura de solução
- **De → Para:** arquiteto-solucao → product-owner
- **O quê:** revisão de `docs/produto/prd.md` (e do registro `2026-11-28-prd-divisao-features.md`) contra o brief (R01 a R13, API de parceiros, fluxo de 18 passos). Foco: viabilidade das features e waves como unidades de entrega e de deploy local; decisões de solução implícitas; gaps, contradições e critérios inviáveis. O PRD não foi editado.
- **Por quê:** a fase 2 só pode fixar ADRs se o PRD não esconder decisão nem prometer critério impossível.
- **Para quê:** o PO ajusta o PRD (itens "Proposta") e a arquitetura abre os ADRs listados na seção 3.
- **Como:** este arquivo. Entradas: `docs/produto/prd.md`, `docs/governanca/registros/2026-11-28-prd-divisao-features.md`, brief (consultado fora do repositório, sem cópia).
- **Pendências:** ver achados. Nenhum exige decisão da pessoa responsável agora, exceto o achado 7 (topologia e comandos), que vai à fase 2.

## 1. Veredito
A divisão em F00 a F10 e as 4 waves são **viáveis**, com o grafo coerente (as 21 arestas têm um XC cada). Os problemas não estão no desenho das features, e sim em: (a) três invariantes que atravessam F02/F03/F10 e hoje não têm dono atômico; (b) critérios que se contradizem (retomada pós-reinício × cartão não guardado; "até 5 s" × gateway de até 5 s); (c) features sem superfície avaliável nas waves 1 e 2; (d) dependências ocultas entre irmãs da wave 3; (e) decisões de stack e harness que o PRD assume sem dizer.

## 2. Achados por severidade

### Crítico (invalida critério ou impede a arquitetura)

**1. Invariante "ocupadas <= lotação" atravessa F02, F03 e F10 sem ponto único de atomicidade.**
F03 lê lotação de F02 ("leitura de um evento") e reserva; F10 lê ocupadas de F03 e grava lotação em F02. Ler e depois gravar em módulos distintos é corrida clássica (F03-A07, A08, F10-A06). O PRD deixa o mecanismo "para a arquitetura de dados", mas a **fronteira entre módulos** já impõe a forma da solução.
Proposta: registrar no PRD que há um único banco transacional e que F02 provê uma operação de **trava do evento dentro de transação** (linha do evento), consumida por F03 (reserva e resolução do gateway) e por F10 (mudança de lotação). Incluir essa operação e o "aceita um handle de transação" na tabela Provê de F02. O mecanismo final (trava de linha, contador) segue com o arquiteto-dados.

**2. Cancelamento (R11) exige que F02 dispare efeito em F03 sem F02 consumir F03.**
Hoje F05 aciona o cancelamento em F02 e F03 "reage" (XC-F03-F02, reconciliação periódica). Consequências: (a) F05 e F03 são paralelos na wave 2, logo F05 não pode chamar F03; (b) entre o cancelamento e a varredura, uma resposta tardia do gateway pode levar um pendente a `confirmed` e depois a `refunded`, quando o correto é `cancelled`; F03-A14 ("`refunded` ou `cancelled` conforme o estado no instante do cancelamento") fica ambíguo e a janela de até 10 s deixa um confirmado em evento cancelado visível ao check-in e ao painel.
Proposta: F02 provê um **gancho de domínio síncrono, na mesma transação** do cancelamento (inversão de dependência: F03 registra o tratador; F02 continua sem consumir F03; sem ciclo). Pendente vira `cancelled` e confirmado `refunded` atomicamente; a resposta tardia, por ser condicional a `pending`, vira no-op. A reconciliação periódica deixa de ser o mecanismo do prazo de 10 s e fica só como rede de segurança. Ajustar F03-A14 para: "pendente no instante do cancelamento => `cancelled`; confirmado => `refunded`; nunca o inverso".

**3. F03-A18 (retomada após reinício) contradiz o risco "cartão não guardado nem registrado".**
Para retomar uma autorização pendente a aplicação precisa saber o resultado e o prazo. O resultado do gateway depende do final do cartão; sem guardar o número, a retomada é impossível, a menos que o dado seja outro.
Proposta: o PRD declara que a autorização é **durável e sem PAN**: F04 recebe o cartão, decide resultado e instante de resposta no ato do pedido, persiste (id da autorização, resultado, instante devido) sem o número, e F03 guarda só a referência. Registrar no F04 que "não conhece ingresso" significa conhecer só um id opaco de referência. Se preferirem guardar só os 4 últimos dígitos, que seja decisão explícita, pois o critério de segurança do PRD diz que o cartão só é usado na autorização.

**4. "Confirmado em até 5 s" não cabe com gateway de 2 a 5 s.**
Brief e PRD (F06-A03, XC-F03-F04, passos 5 e 8) pedem confirmação em até 5 s com o cartão 0001, e o gateway pode responder aos 5 s exatos; somar a latência de entrega e commit estoura o limite e dá avaliação intermitente.
Proposta: F04 sorteia o atraso na faixa **2,0 a 4,0 s** (dentro do intervalo do brief) e F04-A01 a A05 exigem esse recorte; F03 resolve por mecanismo orientado a evento (ou varredura de cerca de 250 ms), nunca por polling lento. Adicionar critério de orçamento: resposta aplicada em menos de 0,5 s após o prazo da autorização. Mesma lógica para 0003/0004 (30 a 40 s não tem folga relevante, mas passos 7 e 12 usam "antes de 30 s": manter faixa 32 a 38 s).

**5. F02, F03 e F04 (waves 1 e 2) não têm superfície que o avaliador consiga exercitar.**
F02 e F03 dizem "teste de integração do módulo"; F04 não tem rota. O brief exige avaliador independente, por comando ou efeito observável. Rodar os testes do próprio implementador não é avaliação independente. F03 ainda "provê compra por qualquer canal", mas nenhum canal existe até a wave 3.
Proposta: decisão de arquitetura registrada no PRD: cada feature de domínio expõe uma **superfície de avaliação** (rotas internas sob `/internal`, ligadas só em perfil de teste e fora do modo padrão; ou CLI no container) e o contrato lista as chamadas. Alternativa menos intrusiva: suíte de testes do avaliador separada, em pasta própria, fora do alcance do implementador. Escolher uma na fase 2; sem isso F02-A, F03-A e F04-A não se mapeiam a itens verificáveis.

**6. Dependências ocultas entre as features irmãs da wave 3, contradizendo "sem se conhecerem".**
XC-F06-F03 usa compra de parceiro (F07); XC-F08-F03 confere `checkedIn` "na consulta da API" (F07); XC-F09-F03 e F09-A05 misturam compras de vitrine e API (F06 e F07); XC-F10-F02 exige que "vitrine e API mostrem o novo preço"; F07-A03 cita ingresso comprado na vitrine. Nada disso está no grafo; cada branch da wave 3 só pode ser avaliada com as outras prontas.
Proposta: reescrever esses critérios para usar a interface de F03/F02 (a superfície de avaliação do achado 5) e mover as combinações "vitrine + API" para o Fluxo do avaliador final, onde já estão cobertas pelos passos 9, 10, 14 e 15. Manter o texto dos XC apontando só para as arestas do grafo.

### Alto (corrigir antes da spec)

**7. Stack, topologia e comandos do harness estão implícitos.**
O PRD assume: um comando sobe tudo com seed, só Docker + Git + Node no avaliador, `$WEB` e `$API`. Não diz: linguagem e framework (SSR ou SPA; afeta F05-A08, redirecionamentos de F06-A02, F05-A04), um processo ou vários, banco, e onde roda o Node do avaliador.
Proposta, a confirmar nos ADRs: **monólito modular em Node/TypeScript em container, Postgres em container, sem broker** (a fila durável é uma tabela no próprio Postgres); um `docker compose` com `healthcheck`; `$WEB` e `$API` na mesma origem e porta, ou em duas portas do mesmo processo; scripts de subir/derrubar/gates como wrappers finos (npm scripts ou shell) que **não exigem `npm install` no host**; subida **bloqueia até o produto estar saudável e semeado** (senão F00-A01 "sem outro passo" é falso); portas pouco comuns e sobrescrevíveis por variável, Postgres sem publicar porta no host; build reproduzível (lockfile e imagens com versão fixa; primeira subida com download de imagens é o maior risco de tempo no clone limpo).
Ambiguidades a fechar no F00: (a) F00-A01 diz "`$API` responde 401 sem chave" sem rota; usar `GET /api/partner/events`; (b) derrubar preserva ou apaga o volume do banco? F00-A03 e XC-F02-F00 (persistência após reinício) pedem volume preservado; sugerir `down` preserva e um `reset` separado apaga.

**8. Paralelismo real depende de convenções que só F00 pode fixar.**
Waves 1 e 3 mexem em arquivos compartilhados: migrações (ordem numérica em conflito), registro de rotas, `docker-compose`, lockfile, configuração e seed. O PRD só cuida do ponto de extensão da página de gestão (F05-A08).
Proposta: F00 provê, e F00 ganha critério por isso, (a) migrações por módulo com nome por timestamp; (b) registro de módulos e rotas por descoberta, sem arquivo central editado por todos; (c) seed por módulo, executor só varre; (d) pasta por feature e dono por pasta (CODEOWNERS ou equivalente em doc). O conflito esperado na wave 3 fica restrito à página de gestão, como o PRD já diz.
Observação: a wave 1 (F01, F02, F04) como prova de paralelismo é a escolha segura. Para a prova do README ("primeiro commit de cada PR anterior ao último dos outros"), as três branches precisam de trabalho suficiente para se sobrepor; F04 é pequena, o que exige disciplina de abrir as branches juntas, antes de qualquer merge.

**9. Wave 0 e F00-A03/A07 dependem de F01.**
O gate de saída da wave 0 é "app vazio", mas F00-A03 exige "exatamente 2 organizadores e 1 participante" e F00-A07 exige credenciais válidas, dados que só F01 cria. O próprio PRD remete a verificação aos XC, o que deixa critérios de F00 não verificáveis em F00.
Proposta: em F00, o critério é sobre o **executor** (idempotência com um registro de fixture) e sobre a **fonte única de credenciais e chave** (um arquivo de configuração, lido pela seed de F01 e pelo README). As contagens 2 e 1 ficam em F01 e no XC-F01-F00.

**10. Regras duplicadas entre F02 e F10 geram dois donos.**
F02 provê "criar, editar" e tem F02-A03 (data na edição) e F02-A05 (edição rejeitada em cancelado); F10 repete as duas (F10-A04, F10-A05). F02 hoje aceita reduzir lotação abaixo das ocupadas, e só F10 impede. Qualquer chamador futuro que use F02 direto quebra R03.
Proposta: F02 é o único dono das regras R01 e R11 de edição (e da mudança de preço); F10 é dono só da interface e do **cruzamento R03 com F03** (por meio da trava do achado 1). Remover F10-A04 e A05 como critérios próprios (ficam como XC-F10-F02) ou marcar como "pela interface". Isso também evita dois itens de contrato para a mesma verificação.

**11. Gates, modo de teste e tempo: o PRD não separa o rápido do lento.**
F03-A13 mede 45 s após a compra; F03-A14 repete 50 vezes; F03-A07, A08, F07-A11 e F10-A06 repetem 20 a 50 rodadas; F04-A06 reduz atrasos por variável. Se o gate roda tudo em tempo real, passa de dezenas de minutos; se roda com atraso reduzido, F03-A13 deixa de medir "45 s".
Proposta: dois níveis de gate: **rápido** (atrasos reduzidos, rodadas reduzidas, a cada feature) e **completo** (tempo real, rodadas cheias, na main e no avaliador). A variável de teste só vale quando o perfil de teste está ativo e nunca é lida no modo padrão (F00-A05, F04-A06 passam a testar isso). Definir um teto de duração para cada nível. A rajada de 30 requisições também exige pool de conexões e timeout de requisição dimensionados; registrar no ADR de R07.

### Médio

**12. Tempo e dinheiro.**
`startsAt` precisa vir com deslocamento (F07-A01) e o PRD tira fuso de escopo. Falta decidir: armazenar `timestamptz`, fixar o fuso do container (sugestão: o do exemplo do brief, -03:00) e usar o mesmo na entrada do formulário e na saída da API. Preço: guardar em centavos inteiros; "100 vezes o preço" em XC-F07-F02 sugere ponto flutuante e deve sair do texto. Formatação "R$ 350,00" no painel é em F09 apenas.

**13. Autenticação e autorização por feature, sem decisão central.**
F05 provê a "guarda de dono", mas F08, F09 e F10 têm cada um critério de acesso direto (F08-A09, F09-A07, F10-A07) e ações por envio direto. Proposta: F05 provê **um** mecanismo único (middleware de papel + dono) que F08/F09/F10 usam para páginas e ações; negar com 404 para não revelar existência (F05-A03). Registrar também: sessão por cookie httpOnly, hash de senha com algoritmo adaptativo (F01-A03), proteção contra CSRF nas ações do organizador (F05-A05 testa envio direto), erro de login genérico (F01-A04). O mesmo vale para a chave de parceiro (comparação em tempo constante, F07-A05 verifica antes de tudo).

**14. README e arquivo de estado sem feature dona.**
O brief exige README com "Decisões" (stack, R07, gateway assíncrono, isolamento da avaliação), links dos PRs da wave e mapa; o arquivo de estado também. O PRD manda isso para F00 e "fechamento da fase 6" sem critério. Proposta: tratar como entregável de governança, com critério de passo 18 no PRD (ou sua seção 9) e dono nomeado; os ADRs de arquitetura alimentam a seção "Decisões".

**15. Fonte do ingresso e identidade do comprador.**
F03 "provê compra por qualquer canal" mas o PRD não define a entrada: para a vitrine é um participante; para a API, só `buyerEmail`, sem vínculo (F07-A10). Proposta: contrato de compra de F03 recebe `canal` e um comprador do tipo participante ou e-mail; ingresso guarda o canal. F07-A10 passa a testar que o ingresso de API não tem participante, não que "não aparece em nenhum Meus ingressos" de qualquer conta (se um participante tiver o mesmo e-mail do `buyerEmail`, o critério é ambíguo).

### Baixo

**16. Critérios ambíguos ou pouco verificáveis.**
- F03-A02: unicidade de 1000 códigos não prova unicidade; prova-se com restrição única no banco e geração com nova tentativa. Reescrever como "restrição única existe e colisão forçada é tratada sem erro ao cliente".
- F04-A07 "nenhuma chamada sai para a rede externa": verificar com rede de container sem saída (compose `internal`) ou teste que falha se resolver DNS externo; dizer qual.
- F09-A06: a soma com recusados e cancelados não aparece no painel; verificar via contagem de F03 (F03-A19), não pela tela.
- F06-A03 e F06-A08 "recarregando em até 5 s": medir a partir da resposta da compra com tolerância já embutida (achado 4).
- F03-A12 e XC-F03-F02 pedem "10 s"; com o gancho do achado 2 a janela é de milissegundos; manter 10 s como teto do brief, não como meta de projeto.
- F10-A06 e F03-A14 pedem coincidência "no mesmo instante" ajustando o atraso do gateway: definir a técnica (barreira no teste, não sleep).
- F02-A08: "identificador é string opaca" não é verificável por comando; trocar por regex do prefixo (ex.: `evt_...`) ou por "não é inteiro sequencial".

**17. Dependência de F00 não aparece no grafo salvo para F01, F02, F04 e F07.**
F03, F05 etc. consomem banco, módulo e configuração de F00. É aceitável (F00 é wave 0), mas a frase "Todo acoplamento que restou está nas tabelas Provê/Consome" fica inexata. Sugestão: nota na seção 5 dizendo que toda feature consome F00 e só as arestas com critério próprio estão desenhadas.

**18. Provê de F00 incompleto para o resto do plano.**
Faltam, para F03 e para os testes de rajada: utilitário de rajada (N requisições em paralelo, amostragem do invariante), relógio/temporizador injetável, helper de transação e de limpeza entre testes, log sem dados de cartão. Sem isso cada feature cria o seu e a wave paralela diverge.

## 3. ADRs a abrir na fase 2 (derivados dos achados)
1. Stack e topologia (monólito modular, Postgres único, scripts do harness) (7, 8)
2. Transação e trava por evento (R07, R03) com arquiteto-dados (1)
3. Cancelamento por gancho síncrono na mesma transação (2)
4. Gateway assíncrono durável sem PAN, faixa de atraso (3, 4)
5. Superfície de avaliação das features de domínio (5, 6)
6. Autorização única e sessão (13)
7. Perfil de teste, níveis de gate e rajada (11)
8. Convenções de módulo, migração e seed por feature (8, 9)
9. Tempo, fuso e dinheiro (12)

## Definition of Ready (quem recebe confere)
- [ ] Objetivo e critérios de aceite claros
- [ ] Entradas disponíveis por caminho de arquivo
- [ ] Dependências resolvidas

## Definition of Done (quem entrega confere)
- [x] Critério de saída atendido (achados numerados por severidade, com proposta)
- [x] Artefato no lugar certo, sem duplicar informação
- [ ] Documentação e testes atualizados (cabe ao PO ajustar o PRD)
- [ ] Estado atual do acordo atualizado (cabe à governança)
