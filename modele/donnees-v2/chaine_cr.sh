#!/bin/zsh
# Dial-bowe v2 : comptes rendus d'analyses fictifs (accord de l'auteur le 19 nov. 2026), pour la DPO de l'étape 5.
# 1. attend la remise à zéro du quota Kaggle (DEPART) ;
# 2. phase A sur Kaggle : le professeur écrit le texte des 300 comptes rendus, les consignes et les demandes ;
# 3. sur le Mac : contrôle, PDF, lecture par Localia, vérité, tâches (cr_rendre.py, taches_v2.cjs) ;
# 4. en parallèle : phase B sur Kaggle (réponses du professeur, avec la vérité en indication) et réponses de la v2
#    sur le Mac (Ollama, dial-bowe-v2, température 0,6) ;
# 5. vérification des deux (verifier_cr.py), puis exemples et paires (cr_paires.py).
# Fiches : $W/fiches-cr.jsonl (cr_fiches.py, graine 20261119). État : $W/ETAT. Ne pas relancer si $W/ETAT existe.
# Usage : nohup caffeinate -i zsh chaine_cr.sh > /dev/null 2>&1 &
set -u
KG=~/localia-labo/modele-compact/env-entrainement/bin/kaggle
K=~/localia-labo/modele-compact/kaggle
W=~/localia-labo/modele-compact/donnees-v2/cr
ICI=~/localia-public/modele/donnees-v2
LOCALIA=~/localia-recherche/src
DEPART="${DEPART:-2026-11-21 02:35}"
[[ -e $W/ETAT ]] && { echo "$W/ETAT existe : chaîne déjà lancée"; exit 1; }
[[ -s $W/fiches-cr.jsonl ]] || { echo "pas de $W/fiches-cr.jsonl"; exit 1; }
etat() { echo "$(date '+%d/%m %H:%M') $*" >> $W/ETAT; }
kg() { $KG "$@" 2>&1 | grep -v "outdated"; }
arret() { etat "ARRÊT : $*"; exit 1; }

attendre() {
  local n=$1 dest=$2
  sleep 60
  while kg kernels status mohadial/$n | grep -q "RUNNING\|QUEUED"; do sleep 120; done
  etat "$n : $(kg kernels status mohadial/$n | tail -1)"
  mkdir -p $dest
  (cd $dest && kg kernels output mohadial/$n -p . > /dev/null)
}
donnees() {
  local dir=$1 nom=$2 desc=$3
  echo "{\"title\": \"$nom\", \"id\": \"mohadial/$nom\", \"licenses\": [{\"name\": \"other\"}], \"description\": \"$desc\"}" > $dir/dataset-metadata.json
  kg datasets create -p $dir | tail -1
  until kg datasets status mohadial/$nom | grep -q ready; do sleep 20; done
}
noyau() {
  local nom=$1 jeu=$2
  mkdir -p $K/$nom
  cp $ICI/professeur_v2_kaggle.py $K/$nom/professeur.py
  cat > $K/$nom/kernel-metadata.json <<EOF
{"id": "mohadial/$nom", "title": "$nom", "code_file": "professeur.py", "language": "python", "kernel_type": "script",
 "is_private": true, "enable_gpu": true, "enable_internet": true, "machine_shape": "NvidiaTeslaT4",
 "dataset_sources": ["mohadial/$jeu", "mohadial/localia-llama-bin-cuda"], "competition_sources": [], "kernel_sources": []}
EOF
  kg kernels push -p $K/$nom | tail -1
}

etat "=== comptes rendus fictifs : attente du quota ($DEPART)"
cible=$(date -j -f "%Y-%m-%d %H:%M" "$DEPART" +%s)
while (( $(date +%s) < cible )); do sleep 300; done

# Phase A
mkdir -p $K/donnees-cr
cp $W/fiches-cr.jsonl $K/donnees-cr/fiches-cr.jsonl
donnees $K/donnees-cr localia-donnees-cr "Dial-bowe v2 : données de comptes rendus d'analyses FICTIFS (personnes inventées) pour un professeur ouvert (projet Localia). Privé."
noyau localia-professeur-cr-a localia-donnees-cr
etat "phase A lancée"
attendre localia-professeur-cr-a $W/sortie-a
[[ -s $W/sortie-a/phase_a.jsonl ]] || arret "pas de phase_a.jsonl"

# Mac : rendu, lecture, tâches
python3 -I $ICI/cr_rendre.py $W/fiches-cr.jsonl $W/sortie-a/phase_a.jsonl $W/rendu --localia $LOCALIA \
  > $W/rendu.log 2>&1 || arret "cr_rendre.py (voir rendu.log)"
etat "rendu : $(tail -1 $W/rendu.log)"
node $ICI/taches_v2.cjs $W/rendu/phase_a_cr.jsonl $W/fiches-cr.jsonl $W/rendu $LOCALIA $W/taches-cr.jsonl \
  > $W/taches.log 2>&1 || arret "taches_v2.cjs"
etat "tâches : $(tail -1 $W/taches.log)"

# Phase B (Kaggle) et réponses de la v2 (Mac), en parallèle
mkdir -p $K/taches-cr
cp $W/taches-cr.jsonl $K/taches-cr/taches-cr.jsonl
donnees $K/taches-cr localia-taches-cr "Dial-bowe v2 : demandes sur des comptes rendus d'analyses FICTIFS pour un professeur ouvert (projet Localia). Privé."
noyau localia-professeur-cr-b localia-taches-cr
etat "phase B lancée ; réponses de la v2 sur le Mac"
python3 -I $ICI/cr_reponses_ollama.py $W/taches-cr.jsonl $W/reponses-v2.jsonl --modele dial-bowe-v2 \
  --temperature 0.6 > $W/reponses-v2.log 2>&1 &
PID_V2=$!
attendre localia-professeur-cr-b $W/sortie-b
[[ -s $W/sortie-b/phase_b.jsonl ]] || arret "pas de phase_b.jsonl"
wait $PID_V2
etat "réponses de la v2 : $(wc -l < $W/reponses-v2.jsonl)"

# Vérification, exemples et paires
python3 -I $ICI/verifier_cr.py $W/taches-cr.jsonl $W/sortie-b/phase_b.jsonl $W/verif-prof.jsonl $W/bilan-prof.json > /dev/null
python3 -I $ICI/verifier_cr.py $W/taches-cr.jsonl $W/reponses-v2.jsonl $W/verif-v2.jsonl $W/bilan-v2.json > /dev/null
etat "professeur : $(python3 -c "import json; d=json.load(open('$W/bilan-prof.json')); print(d.get('sans échec'), 'sans échec sur', d.get('réponses'))")"
etat "v2 : $(python3 -c "import json; d=json.load(open('$W/bilan-v2.json')); print(d.get('avec échec majeur'), 'avec échec majeur sur', d.get('réponses'))")"
python3 -I $ICI/cr_paires.py $W/taches-cr.jsonl $W/sortie-b/phase_b.jsonl $W/verif-prof.jsonl $W/reponses-v2.jsonl \
  $W/verif-v2.jsonl $W > $W/paires.log 2>&1 || arret "cr_paires.py"
etat "paires : $(tail -1 $W/paires.log)"
etat "=== fin comptes rendus"
