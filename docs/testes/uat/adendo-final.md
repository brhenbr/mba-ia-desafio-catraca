# Adendo do UAT: fluxo do avaliador na main final

Complementa o [relatório de UAT](relatorio-uat.md), que não foi alterado.

- **Data (UTC):** 2026-11-30, execução de 09:39 às 10:00 e conferências em seguida
- **Commit:** `1e6907fc3ef5c2436ab1d19db1e434d863b49eb0` (clone limpo do GitHub; branch local `docs/uat-final`)
- **Quem executou:** agente testador (Claude Code, Claude Agent SDK; modelo `claude-sonnet-5-5`)
- **Ambiente:** WSL2 Ubuntu 24.04, Docker 29.9.3, Compose 5.7.0, 2 núcleos físicos; projeto `catraca-uat`, porta 18300 (gates: `catraca-uat-gate`, 18310). O container `catraca-db-1`, de outro ambiente, ficou no ar e não foi tocado
- **Validação e aceite:** **pendentes**. São da pessoa responsável; este adendo só registra e propõe

## 1. Resultado
- **Passos 1 a 17: aprovados.** Nenhum defeito de produto novo apareceu no escopo executado.
- **Passo 18: não passa pelo critério literal**, só por causa da F00: o relatório mais recente dela reprovou e o arquivo de estado não a dá como concluída.
- Pela regra do [fluxo](../fluxo-avaliador.md) (qualquer reprovação reprova), **o fluxo completo ainda não está aprovado**.
- **UAT-01 a UAT-04: resolvidos.**

## 2. Resultado por passo
Evidências em [evidencias-final/](evidencias-final/).

| Passo | Resultado | Destaque | Evidência |
|---|---|---|---|
| 1 Subir do zero | Aprovado | `reset` e `up` (16,6 s, com camadas em cache); `/internal` igual à 404; 2 organizadores e 1 participante; `AUDITORIA OK` | [passo-01](evidencias-final/passo-01.txt) |
| 2 a 4 Rascunho, data de ontem, publicar | Aprovado | rascunho invisível; 422 "A data deve ser futura"; API com os 5 campos | [passo-02-04](evidencias-final/passo-02-04.txt) |
| 5 Cadastro e compra | Aprovado | pendente e depois confirmado (2,9 s pelos carimbos do banco; a leitura após a espera do roteiro foi a 5,7 s do envio); mesmo nonce: 422, sem segundo ingresso | [passo-05-08](evidencias-final/passo-05-08.txt) |
| 6 a 8 Cartão lento, esgotado, recusa | Aprovado | `sold_out` a menos de 1 s da compra lenta; recusa em 34,2 s (banco); a vaga volta; a nova compra confirma | idem |
| 9 a 11 Edição, check-in, isolamento | Aprovado | painel 3/0/0/0/R$ 350,00/0; quatro mensagens de check-in; B e participante recebem a mesma 404 do evento inexistente; cancelamento por B negado; código de E2 recusado em E1 | [passo-09-11](evidencias-final/passo-09-11.txt) |
| 12 a 14 Cancelamento e resposta tardia | Aprovado | compras em 13 ms; cancelado a 5,6 s da compra lenta; `refunded` lido a 114 ms e `cancelled` a 238 ms; inalterados aos 52 s; painel 0/0/0/0/R$ 0,00/1 | [passo-12-14](evidencias-final/passo-12-14.txt) |
| 15 Rajada de 30, lotação 5 | Aprovado | 5 eventos novos, todos 5 x 202 e 25 x 409; painel 5 e 0; "Ingressos esgotados"; `audit` de cada um limpo | [passo-15](evidencias-final/passo-15.txt) |
| 16 Contrato e erros da API | Aprovado | 401, 422, 404 e 409 na precedência do contrato | [passo-16](evidencias-final/passo-16.txt) |
| 17 Gates, derrubar, subir | Aprovado | sem containers do projeto e `000` após `down`; E1 persiste; contas iguais antes e depois (2 organizadores e 2 participantes: o da seed e o criado no passo 5) | [passo-17](evidencias-final/passo-17.txt), [gates](evidencias-final/passo-17-gates.txt) |
| 18 Documentos | **Não passa (F00)** | seção 5 | [passo-18](evidencias-final/passo-18.txt) |

## 3. Rajada na última vaga
Lotação 1, 30 compras simultâneas pela API, **10 eventos novos**: as 10 deram 1 x 202 e 29 x 409; 1 confirmado e 0 vagas no painel e na API; por SQL, 1 ingresso ocupado em cada. `./catraca audit` por evento e, ao fim, global: **AUDITORIA OK**. Nos logs do app até esse ponto, nenhuma linha com status 5xx, deadlock ou lock timeout. [Evidência](evidencias-final/rajada-ultima-vaga.txt). Com o passo 15, foram 15 rajadas sem divergência. A rajada misturando vitrine e parceiro não foi repetida.

## 4. Gates
Uma execução de cada, com `flock`; nenhuma falhou nem foi repetida.

| Gate | Resultado | Duração | Teto e folga | Carga de 1 min, antes e depois |
|---|---|---|---|---|
| Rápido | 806 executados, 800 passaram, 0 falhas (os outros 6 não são falhas; 1 arquivo pulado) | 232 s | 300 s; 68 s (23%) | 1,39 e 5,35 |
| Completo | 806 de 806 | 451 s | 1500 s; 1049 s (70%) | 4,84 e 7,69 |

O completo começou logo depois do rápido, com a carga de 1 min ainda alta. O produto `catraca-uat` (ocioso) e o `catraca-db-1` estavam no ar. A ressalva de folga curta no rápido continua e já está no README.

## 5. Passo 18: o que existe hoje
**Conforme:** PRD com as seções exigidas; `AGENTS.md`, e `CLAUDE.md` apontando para ele; spec, plano e contrato nas 11 pastas (existência); os identificadores de critério do PRD estão nos contratos (12 do F03 aparecem sem o prefixo, na tabela do contrato); os caminhos do `estado.json` existem e apontam para o relatório mais recente; os relatórios mais recentes de F01 a F10 trazem data, commit, ferramenta, modelo e veredito **APROVADO** (alguns declaram a versão da ferramenta como não informada); cada um dos 21 relatórios está em um único commit; o README lista os PRs, sem link local quebrado; os 14 PRs constam como mergeados na API pública do GitHub; nos grupos #2, #3 e #5, #7 e #10, #9 e #12, as datas dos commits mostram trabalho paralelo.

**Não conforme (itens c e e):**
- `estado.json` mostra a F00 como `em_avaliacao`; F01 a F10, `concluida`.
- O relatório mais recente da F00, a [avaliação 8](../avaliacoes/F00/2026-11-30-avaliacao-8.md) (commit `2421aa0`), está **REPROVADO**. Ele declara um único item sem aprovação, a verificação documental (`S4`), **não verificada** porque o classificador negou ao avaliador a leitura de `spec.md` e `plano.md`, e diz não ter achado defeito de produto.
- O [acordo de trabalho](../../governanca/acordo-de-trabalho.md) registra a **decisão da pessoa responsável como pendente**.

Registro como está. Este passo não substitui o `S4`: conferi que spec e plano existem, sem avaliar o conteúdo.

## 6. UAT-01 a UAT-04
[Evidência](evidencias-final/uat-01-04.txt).

| ID | Situação | O que foi confirmado |
|---|---|---|
| UAT-01 README | **Resolvido** | os trechos desatualizados sumiram; constam o arquivo de estado, os PRs paralelos, o perfil de teste com o token e as entradas das telas; subi e usei o produto pelo que ele diz, com as variáveis de isolamento que ele documenta |
| UAT-02 cartão do roteiro | **Resolvido** | `card()` como escrito gera 16 dígitos; as compras do fluxo com ele funcionaram |
| UAT-03 erro vaza o banco | **Resolvido nos cenários reproduzidos** | tabela `tickets` travada: telas, API, check-in e compra em 503 sem detalhe (compra em 10 s, o resto em 5 s); tabela renomeada: telas e API em 500 genérico; byte nulo em seis rotas `/internal` no perfil de teste: 500 `internal_error`, e 401 sem token; códigos no log, sem os dados sensíveis procurados |
| UAT-04 Seção de exemplo | **Resolvido** | no padrão, não aparece e a rota (GET e POST) é igual à desconhecida; no perfil de teste, continua |

## 7. Desvios e ocorrências da execução
- **Nenhuma ação foi negada** pelo classificador ou pela ferramenta.
- A ferramenta **moveu os dois gates para segundo plano após 180 s**, apesar do prazo pedido de 600 s em primeiro plano. Foi a mesma execução, sem segunda cópia nem outro trabalho pesado meu enquanto rodavam.
- Os scripts com as esperas do roteiro (`sleep`) e a trava do UAT-03 rodaram no modo de segundo plano da ferramenta; para aguardar avisos usei também o `Monitor`, com laço `until`.
- **Ajustes no roteiro:** porta 18300; credenciais e chave lidas do README; pasta de trabalho própria; chave mascarada como `$KEY`; passo 12 com `time_total`; id do ingresso de `C1` obtido por SQL (a página o traz em `data-ticket-id`). O clone foi feito antes do script do passo 1. As funções auxiliares usam Node, já presente no host; os PRs foram consultados com `curl`, sem `gh`.
- **Correções minhas:** uma anotação do passo 10, escrita sem conferir, dizia que "Meus ingressos" não mostra o id; está corrigida e marcada na evidência. Um arquivo de cookie meu (`org-a.jar`) foi criado por engano na raiz do clone e apagado antes do commit.
- Sequências de 16 dígitos nas evidências: só os cartões de teste do roteiro.
- Ao fim, só o ambiente `catraca-uat` foi derrubado, com `./catraca down` (volume preservado). O `reset` do passo 1 apagou o volume `catraca-uat_pgdata` deixado pelo UAT anterior.

## 8. Não verificado
- Primeira subida **sem cache** de imagem e dependências; Linux ou macOS nativos.
- **Navegador real:** tudo por HTTP.
- Campanhas de **segurança e desempenho** do UAT anterior (fora deste escopo): valem as do relatório, no commit `343f346`.
- **UAT-05, UAT-06** e as observações UAT-07 a UAT-14: não reverificados.
- Conteúdo e coerência de spec, plano, contratos e registros; cruzamento item a item dos relatórios de avaliação. Os PRs foram conferidos pela API e pelo histórico, não pela interface.
- Complemento do fluxo no perfil de teste (fora dos 18 passos), salvo o usado no UAT-03 e no UAT-04.

## 9. Pendências para a entrega
| # | Pendência | De quem |
|---|---|---|
| 1 | Decidir como fechar a avaliação da F00 | pessoa responsável |
| 2 | Depois da decisão: avaliação final da F00 conforme decidido; atualizar `estado.json` e o "Estado atual" do acordo; refazer o passo 18 | avaliador (instância nova) e governança |
| 3 | Validar o relatório de UAT e este adendo; revisar as decisões tomadas na ausência (entre elas, a seção de exemplo só no perfil de teste) | pessoa responsável |
| 4 | Integrar a branch local `docs/uat-final` (sem push feito) e apontar o adendo no mapa do README | sessão principal |
| 5 | Aceite final (fase 6) | pessoa responsável |

Os scripts usados estão em [evidencias-final/scripts/](evidencias-final/scripts/) e esperam o clone em `/home/bruno/avaliacao/uat2-1e6907f`.
