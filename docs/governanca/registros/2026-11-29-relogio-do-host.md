# Relógio do host salta cerca de 28 s
- **De → Para:** sessão principal → avaliadores, testador e pessoa responsável
- **O quê:** no WSL desta máquina o relógio de parede avança cerca de 28 s e volta cerca de 2 s depois, a cada cerca de 30 s.
- **Por quê:** medição de 75 s (parede x monotônico) mostrou 6 saltos; `timedatectl timesync-status` indica offset de +28,26 s contra `ntp.ubuntu.com`, consulta a cada 32 s; o relógio do Windows estava cerca de 27 s atrás do WSL logo após um salto. Inferência: o `systemd-timesyncd` e a sincronização do Hyper-V (que segue o Windows) disputam o relógio.
- **Para quê:** explica o `statement timeout` em subidas simultâneas e é risco para prazos medidos com o relógio do banco (gateway, 5 s e 10 s).
- **Como:** decisão: não alterar a configuração do sistema (exige privilégio e é da máquina, não do projeto). Medições de prazo contaminadas por salto são descartadas e repetidas. Correção de raiz: sincronizar o relógio do Windows.
- **Resolução (2026-11-29):** a pessoa responsável recusou alterar o Windows e autorizou qualquer mudança no WSL. A sessão principal executou, como root, `systemctl disable --now systemd-timesyncd` no Ubuntu-24.04 (antes: habilitado e ativo). Medição depois: 75 s com um único salto de -27,8 s (reversão do último ajuste) e, em seguida, 150 s sem salto. A hora do WSL passa a seguir só o host. Para desfazer: `sudo systemctl enable --now systemd-timesyncd`.
- **Pendências:** repetir a medição antes da fase 5.
- A proibição de avaliadores alterarem o ambiente continua valendo; esta mudança foi autorizada pela pessoa responsável e feita fora de qualquer avaliação.

## Definition of Done
- [x] Causa investigada com medição
- [x] Disputa de sincronismo eliminada no WSL e medição repetida
