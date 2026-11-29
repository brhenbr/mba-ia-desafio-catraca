# Arquitetura

Dono: arquiteto-solucao, arquiteto-software, arquiteto-dados. Ver a skill `arquitetura` em `.claude/skills/arquitetura/`.

## Solução (arquiteto-solucao)
- [Visão da solução](visao-solucao.md): contexto, stack, topologia, C1 e C2.

| ADR | Decisão |
|---|---|
| [0001](adr/0001-stack-e-topologia.md) | Stack e topologia |
| [0002](adr/0002-concorrencia-lotacao.md) | Concorrência da lotação, guarda de R03 e check-in |
| [0003](adr/0003-cancelamento-transacional.md) | Cancelamento por gancho síncrono na mesma transação |
| [0004](adr/0004-gateway-duravel.md) | Gateway simulado durável, sem guardar o cartão |
| [0005](adr/0005-superficie-de-verificacao.md) | Superfície de verificação das features de domínio |
| [0006](adr/0006-autorizacao-sessao.md) | Autorização única, sessão e segredos |
| [0007](adr/0007-perfil-de-teste-e-gates.md) | Perfil de teste, gates e credenciais |
| [0008](adr/0008-convencoes-de-modulo.md) | Convenções de módulo, migração, seed e seções |
| [0009](adr/0009-tempo-fuso-e-dinheiro.md) | Tempo, fuso e dinheiro |
| [0010](adr/0010-contratos-entre-modulos.md) | Forma dos contratos entre módulos |
| [0011](adr/0011-integridade-do-modelo-fisico.md) | Restrições mínimas do modelo físico |
| [0012](adr/0012-prazos-e-orcamentos.md) | Prazos e orçamentos de tempo |
| [0013](adr/0013-relogio-de-parede.md) | Dependência do relógio de parede |

## Software (arquiteto-software)
- [C3: componentes](software/c3-componentes.md)
- [Contratos entre módulos](software/contratos.md)
- [Estados](software/estados.md)
- [Sequências](software/sequencias.md)
- [C4: código](software/c4-codigo.md)

## Dados (arquiteto-dados)
- [Modelo conceitual](dados/modelo-conceitual.md)
- [Modelo lógico](dados/modelo-logico.md)
- [Modelo físico](dados/modelo-fisico.md)
- [Integridade e concorrência](dados/integridade-concorrencia.md)
