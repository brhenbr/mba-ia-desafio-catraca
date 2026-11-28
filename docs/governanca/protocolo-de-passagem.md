# Protocolo de passagem de trabalho

Toda decisão ou passagem vira um registro em `docs/governanca/registros/AAAA-MM-DD-<assunto>.md`. Mensagem sem registro não vale como acordo. Dono: Governança.

## Modelo do registro
```markdown
# <assunto>
- **De → Para:** <agente> → <agente>
- **O quê:** <entrega ou decisão>
- **Por quê:** <motivo>
- **Para quê:** <uso esperado>
- **Como:** <caminhos de arquivo, commit>
- **Pendências:** <lista ou "nenhuma">

## Definition of Ready (quem recebe confere)
- [ ] Objetivo e critérios de aceite claros
- [ ] Entradas disponíveis por caminho de arquivo
- [ ] Dependências resolvidas

## Definition of Done (quem entrega confere)
- [ ] Critério de saída atendido
- [ ] Artefato no lugar certo, sem duplicar informação
- [ ] Documentação e testes atualizados
- [ ] Estado atual do acordo atualizado
```

## Avaliação
O avaliador não usa este fluxo de conversa: recebe contrato, commit e ambiente, e devolve o relatório em `docs/testes/avaliacoes/`.
