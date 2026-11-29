# F05 (área do organizador e página de gestão): implementação entregue para avaliação
- **De → Para:** engenheiro → avaliador (instância nova, sem memória), via sessão principal
- **O quê:** feature F05 (wave 2, em paralelo com F03) na branch `feat/f05-organizador`: módulo `src/modules/manage/` (lista, criar, publicar, cancelar, página de gestão, guarda única de dono, `addSection`, `renderPage`, `getManageApi`, seção `example`), spec, plano, contrato, testes e evidência.
- **Por quê:** wave 2 do PRD; F08, F09 e F10 entram na página de gestão pelo ponto de extensão, em paralelo, na wave 3.
- **Para quê:** o avaliador verifica a F05 contra o contrato.
- **Como:**
  - Contrato (única entrada de verificação): `docs/engenharia/features/F05-organizador/contrato.md`; spec e plano na mesma pasta. Evidência do implementador (não substitui a avaliação): `evidencia-implementador.md`.
  - Commit a avaliar: `0fdd42b` (último commit de código e testes); os posteriores só acrescentam evidência e este registro. Branch enviada com push; sem PR e sem merge.
  - Ambiente isolado: `CATRACA_PROJECT=catraca-f05 CATRACA_PORT=18105 ./catraca up --test` (com `WEB=http://localhost:18105` no contrato). Gates: `CATRACA_GATE_PROJECT=catraca-f05-gate CATRACA_GATE_PORT=18115`, sob `flock /tmp/catraca-gates.lock`.
- **Para quem implementa F08, F09 e F10:** declarar `dependsOn: ['manage', ...]`, chamar `getManageApi(ctx).addSection(...)` no próprio `register()` e importar só `../manage/api.ts`; modelo em `src/modules/manage/example-section.ts`. As rotas da seção já nascem guardadas e com leitura de formulário; a raiz usa `'/'` com `prefixTrailingSlash: 'no-slash'`; nos manipuladores, `req as ManageRequest`. Rotas de seção indisponível continuam registradas (a seção responde o erro). Tratar `57014` e `55P03` (503, ADR 0013) é de cada seção.
- **Aviso para testes de outras features:** um `buildApp` por vez por processo (os serviços de F01 e F02 são do último app criado), e o banco de teste é dividido entre arquivos paralelos: não criar organizadores extras (a contagem de F01 exige 2) nem contar todos os eventos das contas da seed. `tests/support/f05-manage.ts` tem sessão, POST de formulário e extração de `data-testid`.
- **Pendências:**
  1. **Contrato de arquitetura (`contratos.md`, dono arquiteto-software; não editei):** (a) §14: acrescentar `example-form` e `example-echo` (só da seção de exemplo) e, em §15, o texto "Informe o texto"; (b) §5: a guarda é um só `preHandler` aplicado a um escopo por seção, e não um único plugin com o prefixo (mesmo comportamento; decisão em spec §6.1); (c) §5: ids de seção `publish` e `cancel` são reservados.
  2. **F06:** `/login` (com `next`) e `/logout` não existem ainda: o 303 do visitante termina em 404 e o botão "Sair" do cabeçalho das páginas de gestão também. No perfil padrão não há como abrir sessão pela interface até F06.
  3. **Documentos que não editei:** `README.md` (status; token `catraca-test-token`, pedido no registro da arquitetura da wave 2); `AGENTS.md` (nada obrigatório); acordo, seção "Estado atual", e `docs/governanca/estado.json` (F05 em avaliação, branch e commit).
  4. **Testador:** no `fluxo-avaliador.md`, nada diverge do que F05 entrega nos passos 2, 3, 4, 11, 12 e 13.
  5. Nenhuma mudança em `src/core/`, em outros módulos, em testes existentes ou em `package.json`.

## Definition of Ready (quem recebe confere)
- [ ] Objetivo e critérios de aceite claros (contrato: V01 a V15, mapa F05-A01 a A09 e XC)
- [ ] Entradas disponíveis por caminho de arquivo (contrato, spec, plano, commit)
- [ ] Dependências resolvidas (F00, F01 e F02 na main)

## Definition of Done (quem entrega confere)
- [x] Critério de saída atendido (F05-A01 a A09 e XC-F05-F01 e F02; o que depende de F03, F06, F08, F09 e F10 está no contrato §4)
- [x] Artefato no lugar certo, sem duplicar informação (`src/modules/manage/`, `tests/integration/f05-*`, `docs/engenharia/features/F05-organizador/`)
- [x] Documentação e testes atualizados (gate rápido 3x e completo em `evidencia-implementador.md`)
- [ ] Estado atual do acordo atualizado (não é meu editar nesta wave paralela: pendência 3)
