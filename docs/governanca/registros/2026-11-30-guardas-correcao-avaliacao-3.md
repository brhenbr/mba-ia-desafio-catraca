# fix/core-guards: correção dos achados da avaliação 3
- **De → Para:** engenheiro → avaliador (instância nova), via sessão principal
- **O quê:** correção de G3, T4 e da ressalva de G5 do [relatório 3](../../testes/avaliacoes/F00/2026-11-29-avaliacao-3.md), e revisão das mudanças nos testes antigos.
- **Por quê:** a avaliação reprovou 2 de 22 itens.
- **Para quê:** nova avaliação.
- **Como:** código em `3179bfa` (`8f17642` mais a correção de um tipo); contrato `contrato-correcao-guardas.md`. Nenhum arquivo de `src/` mudou nesta rodada. O relatório não foi alterado.

## Decisões
### G3: o 403 é o comportamento de desenho; corrigida a redação
O que é exigido:
- contratos §1: a checagem de Origin (403) vale para POST, PUT, PATCH e DELETE, exceto `/api/partner` e `/internal`; não há exceção para rota desconhecida.
- ADR 0006 e contratos §13: CSRF por Origin nos métodos que alteram estado.
- Spec da F01 §3.5: `/internal` fica fora da checagem e, no perfil padrão, "a resposta continua a mesma página 404 de rota desconhecida".
- contratos §12 e ADR 0005 item 7: `/internal/*` no perfil padrão igual a rota desconhecida, sem falar do Origin. Era a ambiguidade.

Logo, o 403 em `POST /rota-inexistente` sem `Origin` é exigido pelo §1, e a 404 em `/internal/*` vem da isenção do mesmo §1. O erro estava na redação do G3 ("todos 404"). O §12 passou a dizer em que requisições a igualdade vale e o que ocorre sem `Origin`. O G3 agora exige a matriz inteira (seis alvos em GET, POST com Origin e POST sem Origin), inclusive os 403 e a igualdade entre rota interna existente e inexistente; ganhou teste. Conferido com `curl` no produto: 18 de 18.

**Resíduo:** um POST sem `Origin` mostra que o prefixo `/internal` é isento (404, contra 403 fora dele). Não mostra quais rotas existem; o prefixo já é público nos contratos.

| Alternativa | A favor | Contra | Como desfazer a decisão |
|---|---|---|---|
| 404 em toda rota desconhecida sem `Origin` | "todos 404" literal | muda o §1 e o comportamento aprovado da F01; altera `accounts` | pular a checagem quando não há rota casada |
| não isentar `/internal` no perfil padrão (403) | igualdade em qualquer requisição | contraria o §1 e a spec da F01; altera `accounts` | condicionar a isenção ao perfil |

Mudança em `contratos.md` (dono: arquiteto-software) feita aqui, a pedido da sessão principal: **arquiteto-software, revisar**.

### T4
O `finally` fazia `app.restart()` antes de conferir a recuperação. Agora o gatilho é removido e a recuperação é conferida no mesmo laço; o `finally` só limpa e só religa se a falha ocorreu com o app desligado. A estabilidade continua por condição observada (contador de falhas e status).

### G5
Bloco novo com rotas `/*` e `/:area/:segundo/livre`: caminho sob o prefixo isento, rota casada fora dele; 403 sem Origin e 200 com Origin.

### 414 de parâmetro longo
**Limite conhecido, não corrigido** (contrato e §12). O roteador responde antes dos hooks; corrigir exigiria tratar os erros do framework no núcleo e repetir ali a decisão da guarda, em código de segurança, por um caso em que nenhum manipulador roda, só no perfil de teste, cujo token é público.

### Revisão das mudanças de verificação
- Não declarada, do outro engenheiro: ao mover o F03-A01, perdeu-se o "zero deadlock" do arquivo antigo. **Restaurado.**
- Minha: em `f07-privacy`, a busca do e-mail passou a ler o log limpo. **Voltou ao log bruto.**
- As demais estão agora listadas no contrato ("Mudanças de verificação nos testes antigos"), inclusive o que deixou de ser exercitado (passada manual concorrente com o laço; exclusividade das seções) e os valores certos das folgas (5,6 s no rápido, 7 s no completo).

## Mutações temporárias (clone descartável, apagado)
| Quebra | Teste | Resultado |
|---|---|---|
| nenhuma | "erro em um lote" novo; `f00-guards-bypass` novo (104 casos) | aprovados |
| laço de fundo para após a 2ª falha | "erro em um lote" **novo** | **reprova** na recuperação (`"pending" após 30000 ms`) |
| a mesma | versão reprovada (`cca7dd7`) | passa: era o que ela não via |
| `isExempt` = rota **ou** caminho | `f00-guards-bypass` **novo** | **reprova** (8 casos) |
| a mesma | versão de `cca7dd7` | passa: confirma a ressalva |

## Gates: todas as execuções desta rodada
Sob a trava, i7-4500U. Outras avaliações usaram a mesma máquina. Antes de começar, esperei a avaliação da F10 liberá-la. Carga = média de 1 minuto.

| Execução | Commit | Resultado | Duração | Carga inicial / média / máxima | F03-A01 máx. |
|---|---|---|---|---|---|
| A1 | `8f17642` | **reprovado** no `tsc`: erro de tipo no meu teste novo | 15 s | 1,1 / 1,8 / 2,1 | não rodou |
| B1 | `3179bfa` | aprovado, 679 (6 pulados) | 223 s | 0,9 / 4,3 / 5,5 | 495 ms |
| B2 | `3179bfa` | aprovado, 679 (6 pulados); avaliação da F06 entrou na máquina | 265 s | 8,0 / 7,4 / 9,3 | 580 ms |
| B3 | `3179bfa` | **reprovado**: F03-A01, uma resposta em 1080 ms; 672 aprovados; ciclo de vida concluído, grupo isolado com a F06 no ar | 192 s | 7,4 / 10,0 / 13,7 | acima de 1000 ms |
| C1 | `3179bfa` | aprovado, 679 (6 pulados) | 203 s | 0,7 / 4,1 / 6,6 | 533 ms |
| C2 | `3179bfa` | aprovado, 679 (6 pulados) | 209 s | 6,2 / 5,0 / 6,6 | 449 ms |
| C3 | `3179bfa` | aprovado, 679 (6 pulados) | 194 s | 6,6 / 5,2 / 6,3 | 559 ms |
| C completo | `3179bfa` | aprovado, 679 | 434 s (teto 1500 s) | 6,2 / 4,3 / 7,1 | 498 ms |

A série C é a repetição pedida, feita depois de a máquina liberar; C1 a C completo rodaram em sequência direta (a carga inicial alta é da anterior).

**B3:** no início, os contêineres `catraca-ev-f06-*` estavam no ar; cerca de 3 minutos depois do fim ainda usavam CPU (app 20%, banco 14%) e a carga era 9,3. Com a máquina livre, o F03-A01 ficou entre 449 e 559 ms. A causa pela carga externa é inferência, apoiada nesses números; não houve investigação no produto. Limite inalterado.

Fora do gate, sob a trava: as mutações acima, e `tsc` mais os 4 arquivos alterados (125 casos, aprovados) antes do commit `3179bfa`.

## Pendências
- Nova avaliação.
- F03-A01 pode falhar com outra avaliação usando a máquina: **sessão principal**, não sobrepor avaliações a gates.
- A união com F06, F09 e F10 não foi medida de novo; esta rodada soma 17 casos rápidos.
- Arquiteto-software: revisar o §12.
- Estado atual do acordo e `estado.json`: não alterados (Governança).

## Definition of Ready (quem recebe confere)
- [ ] Contrato, commit e ambiente

## Definition of Done (quem entrega confere)
- [x] Cada achado tratado, com mutação onde cabia
- [x] Gate rápido 3 vezes seguidas e completo aprovados (série C), com as reprovações informadas
- [ ] Estado atual do acordo: não alterado (Governança)
