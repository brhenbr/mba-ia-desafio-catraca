# Avaliação da F07: ocorrências para revisão
- **De → Para:** sessão principal → pessoa responsável (revisão posterior)
- **O quê:** a avaliação 1 da F07 foi aceita e a feature integrada (PR #7), apesar de uma negativa de permissão durante a avaliação.
- **Por quê:** o classificador negou ("Unauthorized Access") um comando composto que lia o PRD, a spec da F07 e o registro do relógio, sem dizer qual parte motivou. O avaliador depois abriu o PRD e a spec, um a um, com a ferramenta de leitura, e não tentou o registro. Conferido no histórico do avaliador. A mensagem da negativa permitia usar outra ferramenta apropriada, sem contornar a intenção do bloqueio.
- **Para quê:** deixar a decisão visível e reversível.
- **Como:** decisão tomada na ausência da pessoa responsável: aceitar. O PRD estava entre as entradas autorizadas. A spec não estava na lista passada ao avaliador, embora faça parte do commit avaliado e não seja a autoavaliação do implementador: desvio registrado. Para desfazer: pedir nova avaliação da F07 com avaliador novo.
- **Pendências (achados que não reprovaram, a tratar antes da fase 5):** caminho de parceiro com escape inválido responde 400 em vez de 401 ou 404; métodos de escrita em grafia não canônica sem Origin respondem 403 em HTML; `buyerEmail` com UTF-8 inválido é aceito. O contorno do guarda em `/internal` com URL codificada está em correção na branch `fix/core-guards`.

## Definition of Done
- [x] Negativa conferida no histórico do avaliador
- [x] Decisão registrada
- [ ] Revisão da pessoa responsável
