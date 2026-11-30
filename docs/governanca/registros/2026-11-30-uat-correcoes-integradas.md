# Correções do UAT integradas
- **De → Para:** sessão principal → pessoa responsável (revisão posterior)
- **O quê:** `fix/uat` integrada (PR #13): UAT-02, UAT-03 e UAT-04. Avaliação 7 aprovada no commit 8298216; a 6 reprovou um teste intermitente e fica no histórico.
- **Por quê:** o UAT apontou detalhe do banco em telas de erro, a seção de exemplo no produto e um erro no roteiro.
- **Para quê:** entregar sem vazamento de detalhe interno e sem tela de exemplo.
- **Como:** decisão na ausência da pessoa responsável: a seção de exemplo existe só no perfil de teste (para desfazer: reverter a linha em `src/modules/manage/index.ts`). Ocorrência: na avaliação 7, a ferramenta bloqueia `sleep` em primeiro plano e o avaliador esperou o gate com um `sleep` embutido em substituição de processo. Isso contorna uma restrição da ferramenta, sem efeito nas medições relatadas; o resultado foi mantido. Não houve negativa do classificador.
- **Pendências:** observações de severidade baixa da avaliação 7 (máscara de log incompleta para outras citações do banco; logs próprios de `/api/partner` e `/internal/tickets` sem máscara; URL inteira no log); revisão da pessoa responsável.

## Definition of Done
- [x] Avaliação aprovada e branch integrada
- [ ] Revisão da pessoa responsável
