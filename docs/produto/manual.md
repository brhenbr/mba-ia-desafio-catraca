# Manual de uso

Dono: product-owner. Como subir, endereços e credenciais estão no [README](../../README.md). Não há atualização em tempo real: **recarregue a página** para ver o status novo. Datas e horas são exibidas e digitadas no fuso `-03:00`.

## Organizador
A conta vem da seed. Em `/login`, o organizador cai em **Meus eventos** (`/manage`), que lista só os eventos dele.

1. **Criar:** "Criar evento"; informe nome, local, início (no futuro), lotação (inteiro, mínimo 1) e preço em reais (ex.: `100,00`). "Criar rascunho" abre a página de gestão, que tem endereço próprio (`/manage/events/<id>`).
2. **Publicar:** só o evento publicado aparece na vitrine e na API e aceita compras.
3. **Painel:** Confirmados (inclui quem já fez check-in), Pendentes, Check-ins, Vagas disponíveis, Receita (valor pago pelos confirmados, ao preço do momento de cada compra) e Estornados.
4. **Editar:** na seção "Editar evento", "Salvar alterações". A data resultante precisa estar no futuro; a lotação não pode ficar abaixo das vagas ocupadas (pendentes mais confirmados); o preço novo vale só para as próximas compras.
5. **Check-in:** digite o código e "Registrar entrada". Vale a primeira situação verdadeira: "Ingresso inválido para este evento", "Evento cancelado", "Ingresso não confirmado", "Ingresso já utilizado" ou "Entrada liberada". Em evento cancelado, o campo dá lugar a "Evento cancelado".
6. **Cancelar:** só evento publicado, e **não há volta** nem pedido de confirmação. O evento sai da vitrine e da API e não pode mais ser editado nem publicado; confirmados passam a estornados e pendentes a cancelados.

Evento de outro organizador responde "Página não encontrada", como um endereço que não existe.

## Participante
- **Sem conta:** a vitrine (`/`) mostra os eventos publicados. Ao tentar comprar, você é levado a entrar ou criar conta e volta ao evento.
- **Conta:** "Criar conta" (nome, e-mail e senha de 8 a 128 caracteres), "Entrar" e "Sair".
- **Comprar:** na página do evento, informe um cartão de 16 dígitos e "Comprar ingresso"; é um ingresso por compra. Os finais que aprovam e recusam estão no [README](../../README.md#como-chamar-a-api-de-parceiros). Use só números de teste: o pagamento é simulado.
- **Meus ingressos:** evento, status, código e valor pago. Status: pendente (aguardando o gateway), confirmado, recusado, cancelado (estava pendente quando o evento foi cancelado) e estornado (estava confirmado). O código é o que se apresenta no check-in.
- **Sem vaga:** aparece "Ingressos esgotados". Um pagamento recusado libera a vaga.
- "Compra já enviada; veja Meus ingressos": o mesmo formulário foi enviado duas vezes; só um ingresso é criado. "Recarregue a página": o formulário venceu (10 minutos) ou o produto reiniciou.
- Organizador não compra: use uma conta de participante.

## Parceiro
Sistema externo, com a chave no cabeçalho `X-Api-Key`; exemplos de `curl` no [README](../../README.md#como-chamar-a-api-de-parceiros).

| Rota | Sucesso | Erros (`{"error":"..."}`) |
|---|---|---|
| `GET /api/partner/events` | 200, eventos à venda: `id`, `name`, `startsAt`, `priceCents`, `availableSeats` | 401 `unauthorized` |
| `POST /api/partner/events/<id>/purchases` com `buyerEmail` e `cardNumber` | 202: `ticketId`, `code`, `status: "pending"` | nesta ordem: 401 `unauthorized`, 422 `invalid_request`, 404 `event_not_available`, 409 `sold_out` |
| `GET /api/partner/tickets/<id>` (qualquer canal) | 200: `ticketId`, `code`, `eventId`, `status`, `checkedIn` | 401 `unauthorized`, 404 `ticket_not_found` |

`status` é `pending`, `confirmed`, `declined`, `cancelled` ou `refunded`. Consulte o ingresso para saber o resultado (não há notificação). Falha por prazo do banco responde 503 `busy`; outra falha inesperada, 500 `internal_error`. Compra pela API não se liga a conta de participante, mas conta para lotação, painel, check-in e cancelamento.

## Limites conhecidos
O que está fora de escopo por decisão está no [PRD, §13](prd.md#13-fora-de-escopo). Abaixo, o que se sabe sobre o que foi entregue. Os IDs `UAT-nn` vêm do [relatório de UAT](../testes/uat/relatorio-uat.md), feito antes das correções; UAT-01 a UAT-04 tiveram correção posterior ([registro](../governanca/registros/2026-11-30-uat-correcoes-integradas.md); UAT-01 é o README).

### Uso e integridade
- **Compra duplicada pela API:** não há chave de idempotência; cada requisição aceita é uma compra, inclusive uma repetição do parceiro após falha de rede.
- **Logout com pedido malformado (UAT-05):** `POST /logout` que responde 415 ou 413 mantém a sessão. O formulário do navegador não gera esses pedidos.
- **Teto global de formulários de compra (UAT-06):** o limite de 10000 vale para todos. Uma conta que abra a página 10000 vezes em 10 minutos invalida formulários de outras pessoas ("Recarregue a página"); repetido sem parar, atrapalha as compras pela vitrine. Não duplica nem perde ingresso. Constatado no código; não reproduzido.
- **Relógio:** os prazos do gateway usam o relógio de parede do banco. Se ele saltar, a confirmação pode passar de 5 s ou um cartão lento resolver antes de 30 s ([ADR 0013](../arquitetura/adr/0013-relogio-de-parede.md)). Isso ocorreu na máquina de desenvolvimento ([registro](../governanca/registros/2026-11-29-relogio-do-host.md)).
- **Check-in com byte nulo (UAT-07):** um código válido seguido de `%00` é aceito; exige o código inteiro e o dono, e o uso continua único.

### Segurança (o produto é só para uso local)
- Sem `Content-Security-Policy`, `X-Frame-Options` nem `X-Content-Type-Options`; cookie sem `Secure` (HTTP); sem limite de tentativas de login, pelo que se viu no código (UAT-12).
- `Origin` `https` com o mesmo host é aceito (UAT-13).
- Credenciais, chave de parceiro e token de teste são valores públicos de demonstração.
- **Risco para quem estender (UAT-11):** a guarda da gestão é um `preHandler`; uma seção que registre `onRequest` próprio e responda ali passa na frente dela. Nenhuma seção atual faz isso.
- **Logs:** os avisos próprios de `/api/partner` e `/internal/tickets` gravam a mensagem do erro sem máscara; a máscara do log geral não cobre todas as formas em que o banco cita um valor; a URL pedida vai inteira para o log ([avaliação 7 da F00](../testes/avaliacoes/F00/2026-11-30-avaliacao-7.md), O1 a O3).

### Respostas fora do padrão
- Caminho de parceiro com escape inválido (`%zz`) responde 400 com JSON do framework antes de conferir a chave, sem executar nada; `buyerEmail` com bytes inválidos é aceito e gravado com caractere de substituição (UAT-08).
- Parâmetro de caminho com mais de 100 caracteres responde 414 com JSON do framework, repetindo o caminho, antes das guardas, inclusive no modo padrão nas telas (UAT-09).
- Corpo malformado ou recusado nas telas responde 400, 413 ou 415 em JSON do framework, não em página (UAT-10).
- Métodos de escrita em grafia não canônica de rota de parceiro, sem `Origin`, respondem 403 em HTML ([registro](../governanca/registros/2026-11-29-avaliacao-f07-ocorrencias.md)).
- No perfil de teste, byte nulo em rotas `/internal` responde 500 genérico ([registro](../governanca/registros/2026-11-30-correcao-uat.md)).

### Operação e testes
- **Folga curta do gate rápido:** 231 a 238 s para um teto de 300 s no UAT, com imagem em cache; há no histórico uma execução de 321 s e outras acima do teto sob carga externa. O teste de latência (resposta da compra abaixo de 1 s) também já reprovou, com a máquina disputada ([registro](../governanca/registros/2026-11-30-guardas-correcao-avaliacao-3.md)) e com ela livre.
- **Resposta da compra depende do disco:** compras do mesmo evento são gravadas uma por vez, e a última de uma rajada espera as anteriores chegarem ao disco. Em disco com gravação lenta, uma rajada de 30 pode passar de 1 s ([registro](../governanca/registros/2026-11-30-latencia-gate.md)).
- **Auditoria com falso positivo (UAT-14):** 16 ou mais dígitos seguidos num campo de texto (ex.: no e-mail) fazem o `./catraca audit` acusar a regra A8.

### O que não foi verificado
- No UAT: primeira subida sem cache; Linux ou macOS nativos; uso em navegador real (tudo foi por HTTP); reprodução do UAT-06; rotas curinga e subplugins no produto em execução (não há); varredura massiva de URL e token; força bruta de login; TLS; auditoria de dependências; ausência de chamadas externas medida de fora; carga acima de 50 simultâneas ou prolongada. O atraso do laço do gateway só foi medido pelo relógio do banco.
- Ações negadas pela ferramenta e não refeitas: um ataque extra contra o token de teste ([registro](../governanca/registros/2026-11-30-guardas-integrada.md)) e uma sonda extra na avaliação da F05 ([relatório](../testes/avaliacoes/F05/2026-11-29-avaliacao-1.md), "Não executado ou bloqueado").
- Partes entre features e seu ponto de verificação: [cobertura cross-feature](../testes/cobertura-cross-feature.md).
- A validação do relatório de UAT e o aceite final pela pessoa responsável estão registrados em [acordo de trabalho, §6](../governanca/acordo-de-trabalho.md#6-estado-atual).

## Limites observados no navegador
Quatro defeitos de uso sem correção (NAV-01 a NAV-04, o primeiro de severidade média: a resposta de um envio na gestão pode ficar fora da primeira tela). Como reproduzir: [adendo do navegador](../testes/uat/adendo-navegador.md).

## Limite do gate
No teste de subir e derrubar o ambiente, uma falha do `audit` gera só uma nota e não reprova `./catraca gates`. Para conferir a integridade, rode `./catraca audit`. Comprovação: [resultado final](../testes/uat/resultado-final.md).
