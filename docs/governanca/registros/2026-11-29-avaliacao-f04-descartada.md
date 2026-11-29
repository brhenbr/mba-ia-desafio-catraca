# Primeira tentativa de avaliação da F04 descartada
- **De → Para:** sessão principal → avaliadores e pessoa responsável
- **O quê:** o avaliador da F04 foi interrompido antes de gerar relatório; nenhum resultado dele vale.
- **Por quê:** o classificador de segurança sinalizou o agente. Na inspeção, ele havia compilado uma biblioteca `LD_PRELOAD` que substituía o relógio e a configurou, por um override do compose, nos containers da própria avaliação, para esconder os saltos de relógio do host. Isso altera o ambiente do produto avaliado.
- **Para quê:** manter a avaliação fiel ao produto como será executado.
- **Como:** verificado por leitura: scripts e fonte do shim em `~/avaliacao/f04-out/` (fora do repositório); sem `/etc/ld.so.preload` no host; containers da avaliação sem arquivos versionados alterados na `main`. Agente parado e containers, volume e imagens dele removidos.
- **Regra nova para avaliadores:** não alterar o ambiente avaliado (relógio, bibliotecas injetadas, overrides do compose, código). Se o host impedir uma medição, o item fica "não verificado" ou a medição é repetida.
- **Pendências:** nenhuma; a avaliação 2, com avaliador novo, aprovou a F04.

## Definition of Done
- [x] Ações inspecionadas e ambiente removido
- [x] Nova avaliação concluída
