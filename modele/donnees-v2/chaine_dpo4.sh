#!/bin/zsh
# Dial-bowe v2, 3e DPO (accord de l'auteur le 22 nov. 2026) : la 2e (β 2, lr 5e-5, 2 époques) a trop appris (perte
# 0,005 ; vraisemblance de la préférée −2 nats/jeton ; correction ratée et ajouts inventés sur 3 essais). Ici : β 2,
# lr 2e-5, 1 époque, terme SFT α 1 sur la préférée (à la RPO), arrêt si perte > 0,68 à mi-parcours (pas 17).
# Puis bancs publics (SERIE « dpo3 », noyau localia-bancs-dpo3). Noyau localia-dpo-v2c.
# État : $R/ETAT. Ne pas relancer si $R/ETAT existe.
# Usage : nohup caffeinate -i zsh chaine_dpo4.sh > /dev/null 2>&1 &
set -u
M=~/localia-labo/modele-compact
KG=$M/env-entrainement/bin/kaggle
K=$M/kaggle
R=$M/resultats/dpo-v2c
BANCS=~/localia-public/modele/eval/bancs
ICI=~/localia-public/modele/donnees-v2
NOM=localia-dpo-v2c
mkdir -p $R
[[ -e $R/ETAT ]] && { echo "$R/ETAT existe : chaîne déjà lancée"; exit 1; }
etat() { echo "$(date '+%d/%m %H:%M') $*" >> $R/ETAT; }
kg() { $KG "$@" 2>&1 | grep -v "outdated"; }
arret() { etat "ARRÊT : $*"; exit 1; }

# --- fonctions des bancs (copiées de chaine_bancs2.sh)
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


etat "=== 3e DPO (β 2, lr 2e-5, 1 époque, α SFT 1, seuil 0,68 à mi-parcours)"
cp $ICI/dpo_v2_entrainement.py $K/dpo-v2-donnees/
kg datasets version -p $K/dpo-v2-donnees -m "dpo_v2_entrainement.py : terme SFT (--alpha-sft)" | tail -1
sleep 60
until kg datasets status mohadial/localia-dpo-v2-donnees | grep -q ready; do sleep 30; done

mkdir -p $K/$NOM
cp $ICI/dpo_v2_kaggle.py $K/$NOM/code.py
sed -i '' 's/^MODE = "essai"/MODE = "dpo"/; s/^LIMITE = 100 /LIMITE = 0 /; s/^BETA, LR, EPOQUES, SEUIL_MI = .*/BETA, LR, EPOQUES, SEUIL_MI = 2.0, 2e-5, 1, 0.68/; s/^ALPHA_SFT = 0.0 /ALPHA_SFT = 1.0 /' $K/$NOM/code.py
grep -q '^MODE = "dpo"' $K/$NOM/code.py && grep -q '^LIMITE = 0 ' $K/$NOM/code.py && grep -q '^BETA, LR, EPOQUES, SEUIL_MI = 2.0, 2e-5, 1, 0.68$' $K/$NOM/code.py && grep -q '^ALPHA_SFT = 1.0 ' $K/$NOM/code.py || arret "réglages non réécrits"
cat > $K/$NOM/kernel-metadata.json <<EOF
{"id": "mohadial/$NOM", "title": "$NOM", "code_file": "code.py", "language": "python", "kernel_type": "script",
 "is_private": true, "enable_gpu": true, "enable_internet": true, "machine_shape": "NvidiaTeslaT4",
 "dataset_sources": ["mohadial/localia-dpo-v2-donnees", "mohadial/localia-elagage"], "competition_sources": [],
 "kernel_sources": []}
EOF
kg kernels push -p $K/$NOM | tail -1
etat "DPO lancée ($NOM)"
sleep 60
while kg kernels status mohadial/$NOM | grep -q "RUNNING\|QUEUED"; do sleep 120; done
etat "$NOM : $(kg kernels status mohadial/$NOM | tail -1)"
mkdir -p $R/final
(cd $R/final && kg kernels output mohadial/$NOM -p . > /dev/null)
[[ -s $R/final/arret.json ]] && arret "perte trop haute à mi-parcours : $(cat $R/final/arret.json) ; dernier pas : $(tail -1 $R/final/entrainement.log)"
[[ -s $R/final/fini.json ]] || arret "DPO incomplète (voir $R/final/entrainement.log)"
etat "DPO finie : $(cat $R/final/fini.json) ; dernier pas : $(tail -1 $R/final/entrainement.log)"
[[ -s $R/final/fichiers.json ]] || arret "pas de GGUF (voir $R/final)"
etat "DPO 3 : GGUF dans $R/final/gguf"
bancs dpo3 '"mohadial/localia-dpo-v2c"'
etat "=== fin de la 3e DPO et de ses bancs"
