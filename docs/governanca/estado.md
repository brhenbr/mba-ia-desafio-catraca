# Estado do projeto

Fonte única do status das features (F00 a F10): `estado.json`, dono Governança. Dependências e waves vêm do PRD (§4, coluna Consome) e não mudam aqui.
Status: `pendente`, `em_implementacao`, `em_avaliacao`, `aprovada` (avaliação aprovada, ainda não integrada) e `concluida` (aprovada e integrada à `main`).
Como atualizar: mude só o `estado.json`, no mesmo passo em que a mudança acontece, e troque `atualizado_em` pela data.
Campos: `branch` é a branch da feature; `relatorio_avaliacao` é o caminho do relatório mais recente da feature; `commit_avaliado` é o commit que esse relatório avaliou, não o HEAD da branch.
Regra do relatório: vale o mais recente em `docs/testes/avaliacoes/<feature>/`; os anteriores são histórico e não são apagados nem editados.
Regra de entrega: antes de fechar um passo, confira cada campo com a realidade (`git` para branch e merge na `main`, pasta de avaliações para o relatório).
Nova avaliação gera novo arquivo; o relatório commitado nunca é alterado.
Quem altera o estado é a governança, conforme o protocolo de passagem.
Outros documentos apontam para este arquivo e não copiam o status.
