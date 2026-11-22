#!/bin/zsh
# Dial-bowe v2, bancs publics refaits (22 nov. 2026, 14 h de quota lues par l'auteur) : ceux du 21 nov. n'ont aucune
# réponse de la v2 ni de la DPO (libcudart.so.12 absente ; bancs_kaggle.py corrigé). 1. bancs de la v2 tout de suite
# (une session, en parallèle de la 2e DPO) ; 2. bancs de la 2e DPO (noyau localia-dpo-v2b) quand chaine_dpo3.sh a
# fini. Les anciens dossiers sont renommés en *-rate. État : $R/ETAT-bancs. Ne pas relancer si ce fichier existe.
# Usage : nohup caffeinate -i zsh chaine_bancs2.sh > /dev/null 2>&1 &
set -u
M=~/localia-labo/modele-compact
KG=$M/env-entrainement/bin/kaggle
K=$M/kaggle
R=$M/resultats/dpo-v2b
BANCS=~/localia-public/modele/eval/bancs
mkdir -p $R
[[ -e $R/ETAT-bancs ]] && { echo "$R/ETAT-bancs existe : chaîne déjà lancée"; exit 1; }
etat() { echo "$(date '+%d/%m %H:%M') $*" >> $R/ETAT-bancs; }
kg() { $KG "$@" 2>&1 | grep -v "outdated"; }
arret() { etat "ARRÊT : $*"; exit 1; }
for d in bancs-v2 bancs-dpo; do
  [[ -d $M/resultats/dpo-v2/$d ]] && mv $M/resultats/dpo-v2/$d $M/resultats/dpo-v2/$d-rate
done
attendre() {
  local n=$1 dest=$2
  sleep 60
  while kg kernels status mohadial/$n | grep -q "RUNNING\|QUEUED"; do sleep 120; done
  etat "$n : $(kg kernels status mohadial/$n | tail -1)"
  mkdir -p $dest
  (cd $dest && kg kernels output mohadial/$n -p . > /dev/null)
}
bancs() {  # série (v2 ou dpo), sources de noyaux
  local serie=$1 noyaux=$2 nom=localia-bancs-$1
  mkdir -p $K/$nom
  cp $BANCS/bancs_kaggle.py $K/$nom/code.py
  sed -i '' "s/^SERIE = \"principale\"/SERIE = \"$serie\"/" $K/$nom/code.py
  grep -q "^SERIE = \"$serie\"" $K/$nom/code.py || arret "SERIE non réécrite"
  cat > $K/$nom/kernel-metadata.json <<EOF
{"id": "mohadial/$nom", "title": "$nom", "code_file": "code.py", "language": "python", "kernel_type": "script",
 "is_private": true, "enable_gpu": true, "enable_internet": true, "machine_shape": "NvidiaTeslaT4",
 "dataset_sources": ["mohadial/localia-bancs-publics", "mohadial/localia-bancs-anglais", "mohadial/localia-llama-bin-cuda", "mohadial/localia-eleve-v2"],
 "competition_sources": [], "kernel_sources": [$noyaux]}
EOF
  kg kernels push -p $K/$nom | tail -1
  etat "bancs $serie lancés"
  local sortie=$R/bancs-$serie
  attendre $nom $sortie
  for jeu in fr en; do
    local d=$sortie/$jeu q=$K/bancs-publics/bancs.jsonl ref=$M/resultats/bancs/kaggle
    [[ $jeu == en ]] && { q=$K/bancs-anglais/bancs.jsonl; ref=$M/resultats/bancs/anglais; }
    mkdir -p $d
    cp $ref/reponses-base.jsonl $ref/reponses-lot4.jsonl $d/
    if [[ $jeu == fr ]]; then cp $sortie/reponses-$serie.jsonl $d/; else
      cp $sortie/reponses-$serie-anglais.jsonl $d/reponses-$serie.jsonl; fi
    $M/env-bancs/bin/python -I $BANCS/noter_bancs.py $q $d $M/donnees-eval/ifeval_code --details $d/details.jsonl \
      > $d/notes.txt 2>$d/notes.err || etat "bancs $serie $jeu : notation en erreur (voir notes.err)"
  done
  etat "bancs $serie notés : $sortie/{fr,en}/notes.txt"
}

etat "=== bancs v2 puis bancs de la 2e DPO"
bancs v2 ""
until grep -q "=== fin de la 2e DPO\|ARRÊT" $R/ETAT 2>/dev/null; do sleep 300; done
grep -q "=== fin de la 2e DPO" $R/ETAT || arret "2e DPO arrêtée (voir $R/ETAT) : pas de bancs dpo"
bancs dpo '"mohadial/localia-dpo-v2b"'
etat "=== fin des bancs"
