#!/bin/zsh
# Dial-bowe v2, 2e DPO (accord de l'auteur le 22 nov. 2026) : la 1re (β 0,1, lr 5e-6, 1 époque) n'a presque rien
# appris (perte 0,6931 → 0,6909). Mêmes 339 paires (resultats/dpo-v2/paires.jsonl), β 2, lr 5e-5, 2 époques,
# arrêt si la perte moyenne des 5 derniers pas dépasse 0,65 à mi-parcours. Noyau localia-dpo-v2b (le 1er noyau et
# ses sorties restent intacts). Pas de bancs dans cette chaîne : ils attendent le quota lu par l'auteur.
# État : $R/ETAT. Ne pas relancer si $R/ETAT existe.
# Usage : nohup caffeinate -i zsh chaine_dpo3.sh > /dev/null 2>&1 &
set -u
M=~/localia-labo/modele-compact
KG=$M/env-entrainement/bin/kaggle
K=$M/kaggle
R=$M/resultats/dpo-v2b
ICI=~/localia-public/modele/donnees-v2
NOM=localia-dpo-v2b
mkdir -p $R
[[ -e $R/ETAT ]] && { echo "$R/ETAT existe : chaîne déjà lancée"; exit 1; }
etat() { echo "$(date '+%d/%m %H:%M') $*" >> $R/ETAT; }
kg() { $KG "$@" 2>&1 | grep -v "outdated"; }
arret() { etat "ARRÊT : $*"; exit 1; }

etat "=== 2e DPO (β 2, lr 5e-5, 2 époques, seuil 0,65 à mi-parcours)"
cp $ICI/dpo_v2_entrainement.py $K/dpo-v2-donnees/
kg datasets version -p $K/dpo-v2-donnees -m "dpo_v2_entrainement.py : époques, seuil à mi-parcours" | tail -1
sleep 60
until kg datasets status mohadial/localia-dpo-v2-donnees | grep -q ready; do sleep 30; done

mkdir -p $K/$NOM
cp $ICI/dpo_v2_kaggle.py $K/$NOM/code.py
sed -i '' 's/^MODE = "essai"/MODE = "dpo"/; s/^LIMITE = 100 /LIMITE = 0 /' $K/$NOM/code.py
grep -q '^MODE = "dpo"' $K/$NOM/code.py && grep -q '^LIMITE = 0 ' $K/$NOM/code.py || arret "MODE ou LIMITE non réécrits"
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
etat "=== fin de la 2e DPO : GGUF dans $R/final/gguf"
