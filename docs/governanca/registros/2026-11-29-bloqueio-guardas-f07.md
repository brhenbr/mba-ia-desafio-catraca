# Correção dos guardas quebra a F07: opção escolhida
- **De → Para:** sessão principal → engenheiro dos guardas e pessoa responsável (revisão posterior)
- **O quê:** na `fix/core-guards` unida à `main`, o produto não sobe: a correção removeu `isPartnerPath` de `src/core/guards.ts`, usado pela F07. Decisão: restaurar o export no núcleo (opção C do registro `2026-11-29-estabilizacao-testes.md`, na branch), só para recusar formas não canônicas.
- **Por quê:** a quebra nasceu na própria correção; a F07 aprovada fica intacta, inclusive a recusa extra dela. A opção A é a edição de `partner/routes.ts` que o classificador negou ao engenheiro dos testes ("Destructive or Unwanted Actions"): não foi executada por ninguém. A opção B mudaria comportamento de segurança aprovado.
- **Para quê:** integrar a correção de segurança sem contornar a negativa. Conferido no histórico do engenheiro dos testes: depois da negativa ele não voltou a alterar `src/modules/partner` nem `src/core`.
- **Como:** o engenheiro dos guardas altera só o núcleo, na branch dele; gates na branch e avaliação independente antes do merge. Para desfazer: reverter o commit dessa restauração e escolher outra opção.
- **Pendências:** correção, gates, avaliação; revisão da pessoa responsável.

## Definition of Done
- [x] Opções e negativa registradas
- [ ] Branch corrigida, aprovada e integrada
- [ ] Revisão da pessoa responsável
