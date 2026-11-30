# Correção dos guardas integrada
- **De → Para:** sessão principal → pessoa responsável (revisão posterior)
- **O quê:** `fix/core-guards` integrada (PR #11). Avaliação 5 aprovada no commit 9a9414c. Avaliações 3 e 4 reprovaram e ficam no histórico.
- **Por quê:** a avaliação 4 reprovou só porque a sessão principal juntou a `main` à branch sem atualizar a base de comparação do contrato; a sessão principal corrigiu o documento (único ajuste, fora do produto e dos testes) e pediu avaliação nova.
- **Para quê:** fechar o contorno por URL codificada ou absoluta e dar estabilidade aos gates.
- **Como:** na avaliação 5, o classificador negou ("Destructive or Unwanted Actions") um ataque extra, fora do contrato, contra `/internal`, com cerca de 29 mil requisições por perfil. O avaliador parou, sem refazê-lo por outro caminho (conferido no histórico). A sessão principal não pediu a repetição: o contrato cobre o token de teste (G2, G3, G5, G6) e as avaliações 3 e 4 relataram não ter contornado essa proteção. Para desfazer: autorizar o ataque com uma matriz menor.
- **Pendências:** limites registrados (414 em parâmetro longo; 500 no perfil de teste para `ids=%00`; `Origin` com https e o mesmo host é aceito); folga do gate rápido; revisão do arquiteto de software ao contratos §12.

## Definition of Done
- [x] Avaliação aprovada e branch integrada
- [x] Negativa conferida e registrada
- [ ] Revisão da pessoa responsável
