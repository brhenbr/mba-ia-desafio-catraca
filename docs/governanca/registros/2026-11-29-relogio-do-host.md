# Relógio do host salta cerca de 28 s
- **De → Para:** sessão principal → avaliadores, testador e pessoa responsável
- **O quê:** no WSL desta máquina o relógio de parede avança cerca de 28 s e volta cerca de 2 s depois, a cada cerca de 30 s.
- **Por quê:** medição de 75 s (parede x monotônico) mostrou 6 saltos; `timedatectl timesync-status` indica offset de +28,26 s contra `ntp.ubuntu.com`, consulta a cada 32 s; o relógio do Windows estava cerca de 27 s atrás do WSL logo após um salto. Inferência: o `systemd-timesyncd` e a sincronização do Hyper-V (que segue o Windows) disputam o relógio.
- **Para quê:** explica o `statement timeout` em subidas simultâneas e é risco para prazos medidos com o relógio do banco (gateway, 5 s e 10 s).
- **Como:** decisão: não alterar a configuração do sistema (exige privilégio e é da máquina, não do projeto). Medições de prazo contaminadas por salto são descartadas e repetidas. Correção de raiz: sincronizar o relógio do Windows.
- **Pendências:** sincronizar o relógio do Windows (ação da pessoa responsável) antes da validação da fase 5; repetir a medição depois.

## Definition of Done
- [x] Causa investigada com medição
- [ ] Relógio do Windows sincronizado e medição repetida
