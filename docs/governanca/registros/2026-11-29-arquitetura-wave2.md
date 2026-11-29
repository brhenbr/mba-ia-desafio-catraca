# Preparação da wave 2 (arquitetura)
- **De → Para:** arquiteto-software → engenheiro (F03 e F05), testador (cópia: arquiteto-solucao, arquiteto-dados)
- **O quê:** lacunas de testabilidade resolvidas, repasse de `overrides` especificado, documentos alinhados ao código aprovado de F00 a F02 e análise do relógio ([ADR 0013](../../arquitetura/adr/0013-relogio-de-parede.md)).
- **Por quê:** a F03 e a F05 abrem em paralelo e precisam de contrato fechado.
- **Para quê:** o engenheiro implementa e o testador ajusta o roteiro sem adivinhar.
- **Como:** `docs/arquitetura/software/` (`contratos.md`, `c4-codigo.md`, `sequencias.md`), `docs/arquitetura/dados/modelo-fisico.md` §8, `docs/arquitetura/README.md`. Sem commit.

## Lacunas do fluxo do avaliador ([registro](2026-11-28-fluxo-avaliador-alinhado.md))
| # | Decisão (detalhe em `contratos.md`) |
|---|---|
| 1 | Visitante em `/manage...`: 303 para `/login?next=` (§5) |
| 2 | Novos marcadores `purchase-form`, `publish-form`, `cancel-form`, `edit-form`, `checkin-form`; regras de presença na página do evento (§13, §14) |
| 3 | Ids de seção: `dashboard`, `checkin`, `eventedit`, `example` (§5) |
| 4 | `/internal/events` existe, com formato e `invalid_actor` documentados (§2, §12) |
| 5 | `./catraca audit`: 0 com `AUDITORIA OK`; 3 com violação; a saída não é vazia (§12) |
| 6 | Token `catraca-test-token`, a publicar no README (§12) |
| 7 | Catálogo de textos de `form-error` (§15) |
| 8 | Edição vem preenchida no GET; no 422 reexibe o enviado (§13) |
| 9 | Id do evento pelo `Location` do 303 de criação (§13) |

## Outras decisões
- **`renderPage` na `ManageApi` (novo, F05 entrega):** sem ele, o 200 do check-in e o 422 da edição (wave 3) não teriam como devolver a página completa sem alterar `manage/`.
- **`overrides` (F03 implementa, §12):** repasse por `ctx.overrides`; tratadores injetados passam a ser **adicionais** (antes: substitutos). Exceção de fronteira limitada a quatro arquivos.
- **Relógio (ADR 0013):** invariantes não dependem do relógio; o prazo do gateway depende e continua assim. A F03 faz uma nova tentativa em `purchase` para `57014`/`55P03`, testa lógica com `forceDue` e invalida medições com salto. F04 não muda.
- **Alinhamento:** §1 (cookie, `/internal/accounts`), §2, §3, §7 (chave no núcleo), §12 (`buildApp`, `ModuleContext`) e modelo físico §8 (a seed falha alto também para senha divergente; removido o "apenas avisa").

## Pendências
- Testador: no `fluxo-avaliador.md`, `audit` sem violação não tem saída vazia (código 0 e `AUDITORIA OK`); usar o 303, os novos marcadores e os textos da §15.
- Engenheiro: publicar o token no README; F03 implementa §12 e ADR 0013 itens 2, 5 e 6; F05 entrega `getManageApi`, `renderPage`, seção `example` e os marcadores de F05.
- arquiteto-dados (ciência): edição em `modelo-fisico.md` §8.
- arquiteto-solucao (ciência): ADR 0013 complementa 0004 e 0012; ADR 0005 item 11 não muda.
- Pessoa responsável: sincronizar o relógio do Windows antes da fase 5 (pendência já aberta no registro do relógio).
- Não resolvido aqui (defeito de produto apontado na avaliação 2 de F01, não é divergência de documento): byte NUL no cadastro responde 500; logout com `content-type` inválido ou corpo grande não encerra a sessão. Cabe ao engenheiro e ao testador.

## Definition of Ready (quem recebe confere)
- [ ] Objetivo e critérios de aceite claros
- [ ] Entradas disponíveis por caminho de arquivo
- [ ] Dependências resolvidas (F00 a F02 na main; F03 também consome F04, ainda em avaliação)

## Definition of Done (quem entrega confere)
- [x] Os quatro pontos decididos e registrados
- [x] Artefato no lugar certo, sem duplicar informação
- [x] Documentação atualizada; testes: não se aplica (só documentos)
- [ ] Estado atual do acordo atualizado (governança)
