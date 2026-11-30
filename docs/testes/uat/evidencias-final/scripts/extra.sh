. /home/bruno/avaliacao/uat2-tools/env.sh
export EVFILE="$EVD/passo-09-11.txt"
note ""
note "## Conferencia posterior ao fluxo: o HTML de Meus ingressos traz ids de ingresso?"
EM=$(grep -o 'novo[0-9]*@example.com' "$EVD/passo-05-08.txt" | head -1)
login novo2 "$EM" senha-forte-123
note "ingressos listados: $(get novo2 /my-tickets | tid ticket-status | wc -l) | ocorrencias de tkt_ no HTML: $(get novo2 /my-tickets | grep -c 'tkt_')"
export EVFILE="$EVD/passo-18.txt"
note "## PRs no GitHub (API publica, sem autenticacao)"
curl -s -m 20 "https://api.github.com/repos/brhenbr/mba-ia-desafio-catraca/pulls?state=all&per_page=50" > "$RUN/prs.json"
note "$(node -e 'const j=require(process.argv[1]);if(!Array.isArray(j)){console.log(JSON.stringify(j).slice(0,300))}else for(const p of j.sort((a,b)=>a.number-b.number))console.log("#"+p.number,p.state,"merged_at="+p.merged_at,p.head.ref)' "$RUN/prs.json")"
