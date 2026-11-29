# F04: Gateway simulado: plano

Dono: engenheiro. Spec: [spec.md](spec.md). Verificação: [contrato.md](contrato.md). Cada etapa é um commit pequeno, em português, na branch `feat/f04-gateway`.

| # | Etapa | Entrega | Verificação da etapa |
|---|---|---|---|
| 1 | Documentos | spec, plano e contrato | revisão do avaliador |
| 2 | Sorteador puro | `domain/delays.ts` (resultado e faixa pelo final, sorteio, atraso fixado) e testes de unidade (1000 sorteios por final dentro da faixa) | `vitest` na unidade |
| 3 | Domínio e migração | migração, `domain/gateway.ts` (`authorize`, `resultsFor`), `api.ts`, `index.ts`, ligação com config e pool | `tsc --noEmit` |
| 4 | Superfície de teste | `internal.ts` (`/internal/gateway`) e `probe.ts` | integração por HTTP em processo |
| 5 | Testes de integração | F04-A01 a A09, rajada de 30, retomada após reinício, privacidade (banco e logs de processo real), padrão ignora configuração de teste, rede | `./catraca gates` |
| 6 | Evidência e passagem | gate rápido 3x, gate completo, `evidencia-implementador.md`, registro de passagem, push | saídas dos gates |

## Decisões
- **Estado do módulo:** `api.ts` usa a configuração e o pool do último `register`. Sem `register`, `authorize` usa os atrasos de `loadConfig()` (única leitura de ambiente) e `resultsFor` sem `tx` falha com mensagem clara. O núcleo da lógica é `createGateway`, testável sem app.
- **Folga inferior de 250 ms** no sorteio (spec §3): o sorteio rápido fica em 2,25 a 4,0 s, dentro da faixa do PRD, em troca de uma garantia de mínimo visto pelo cliente sob rajada.
- **Medição de tempo nos testes** pelo relógio de parede, o mesmo do banco (ADR 0012), com amostra dupla que descarta recuo transitório do relógio.
- **Nível do gate** (ADR 0007): o rápido fixa atrasos em 100 a 300 ms; o completo mede em tempo real (20 de 0001, 0002 e outros finais em rajada, 10 de 0003/0004, 30 simultâneas, XC-F04-F00).
- **Sem seed:** F04 não tem dado de demonstração.
- **Isolamento de execução em paralelo:** projeto `catraca-f04` na porta 18104 e gate `catraca-f04-gate` na porta 18114. A tag de imagem `catraca-app:local` é comum a todos os projetos (fixa em `compose.yaml`, do núcleo); anotado no registro como risco.

## Riscos
- Medição de prazo em máquina carregada: a tolerância superior dos testes de tempo real cobre o intervalo de sondagem; o limite inferior é estrito.
- `POST /internal/gateway/authorize` cria autorização órfã para a auditoria A4 (esperado; documentado).
