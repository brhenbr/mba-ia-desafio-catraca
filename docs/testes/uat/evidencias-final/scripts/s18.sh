. /home/bruno/avaliacao/uat2-tools/env.sh
export EVFILE="$EVD/passo-18.txt"; : > "$EVFILE"
cd "$REPO" || exit 1
note "# Passo 18: verificacao documental no commit $(git rev-parse --short HEAD)"
ev ls docs/produto/prd.md AGENTS.md CLAUDE.md docs/governanca/estado.json
ev cat CLAUDE.md
ev bash -c 'git log --format="%h %ad %s" --date=iso -- docs/produto/prd.md | head'
ev grep -E '^## ' docs/produto/prd.md
ev bash -c 'grep -cE "Prov[êe]|Consome" docs/produto/prd.md'
note "## spec, plano e contrato por feature"
ev bash -c 'for d in docs/engenharia/features/*/; do echo "$d $(cd $d && ls | tr "\n" " ")"; done'
note "## criterios do PRD nos contratos"
grep -oE 'F[0-9]{2}-A[0-9]{2}|XC-[A-Z0-9]+-[A-Z0-9]+(\.[0-9]+)?' docs/produto/prd.md | sort -u > "$RUN/ids.txt"
note "identificadores distintos no PRD: $(wc -l < $RUN/ids.txt)"
miss=0; : > "$RUN/miss.txt"
while read -r id; do grep -qF "$id" docs/engenharia/features/*/contrato*.md || { echo "$id" >> "$RUN/miss.txt"; miss=$((miss+1)); }; done < "$RUN/ids.txt"
note "sem ocorrencia literal em contrato: $miss: $(tr '\n' ' ' < $RUN/miss.txt)"
for id in $(cat "$RUN/miss.txt"); do f=${id%%-*}; a=${id#*-}
  case $id in XC-*) note "$id: sem ocorrencia literal" ;; *) d=$(ls -d docs/engenharia/features/$f-*/); note "$id: linha '| $a ' na tabela de $(basename $d)/contrato.md: $(grep -cE "(^\| *|[ ,(])$a([^0-9]|$)" $d/contrato.md)" ;; esac
done
note "## arquivo de estado"
ev cat docs/governanca/estado.json
node -e 'for (const f of require(process.argv[1]).features) console.log(f.id, f.status, f.relatorio_avaliacao, f.commit_avaliado)' "$REPO/docs/governanca/estado.json" > "$RUN/estado.txt"
while read -r id st rel c; do
  latest=$(ls docs/testes/avaliacoes/$id/*.md | sort -t- -k3 | awk '{n=$0; sub(/.*avaliacao-/,"",n); sub(/\.md/,"",n); print n" "$0}' | sort -n | tail -1 | cut -d' ' -f2)
  note "### $id status=$st relatorio=$rel existe=$([ -f $rel ] && echo sim || echo NAO) e_o_mais_recente=$([ "$latest" = "$rel" ] && echo sim || echo "NAO ($latest)") commit_avaliado=$c"
  note "$(head -20 $rel | grep -E '^- \*\*(Data|Commit|Ferramenta|Modelo)' | cut -c1-170)"
  note "veredito: $(awk '/^## Veredito/{f=1;next} f&&NF{print;exit}' $rel | cut -c1-260)"
  [ -z "$(awk '/^## Veredito/{print}' $rel)" ] && note "$(grep -m3 -iE 'veredito' $rel | cut -c1-200)"
  note "itens: APROVADO nos titulos/linhas=$(grep -cE 'APROVADO' $rel) | titulos com REPROVADO ou NAO VERIFICADO=$(grep -cE '^#+ .*(REPROVADO|NÃO VERIFICADO)' $rel)"
done < "$RUN/estado.txt"
note "## imutabilidade: commits por relatorio (esperado 1)"
ev bash -c 'cd "$REPO"; for r in docs/testes/avaliacoes/*/*.md; do echo "$(git log --format=%h -- "$r" | wc -l) commit(s) $(git log -1 --format="%h %ad" --date=iso -- "$r") $r"; done'
note "## PRs: primeiro e ultimo commit de cada PR (sem merges), pelos merges do historico"
for n in 1 2 3 4 5 6 7 8 9 10 11 12 13 14; do
  m=$(git log --merges --format='%h %s' | awk -v n="#$n" '$0 ~ ("Merge pull request " n " ") {print $1}')
  [ -z "$m" ] && { note "PR #$n: sem merge no historico"; continue; }
  note "PR #$n merge=$m ($(git log -1 --format=%ad --date=iso $m)) primeiro=$(git log --no-merges --format=%aI $m^1..$m^2 | sort | head -1) ultimo=$(git log --no-merges --format=%aI $m^1..$m^2 | sort | tail -1) $(git log -1 --format=%s $m | sed 's/.* from brhenbr\///')"
done
note "## README: PRs paralelos listados"
ev sed -n '/### PRs das waves paralelas/,/## Decisões/p' README.md
note "## links locais do README que nao existem"
for l in $(grep -oE '\]\([^)#]+' README.md | cut -c3- | grep -v '^http'); do [ -e "$l" ] || echo "FALTA $l"; done > "$RUN/links.txt"; note "quebrados: $(wc -l < $RUN/links.txt) $(tr '\n' ' ' < $RUN/links.txt)"
note "## acordo de trabalho, secao Estado atual (linhas sobre pendencias)"
ev bash -c 'grep -E "pendente|Próximo passo" docs/governanca/acordo-de-trabalho.md'
