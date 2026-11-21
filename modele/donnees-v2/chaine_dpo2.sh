#!/bin/zsh
# Dial-bowe v2, étape 5 : paires de préférence hors comptes rendus (accord de l'auteur le 20 nov. 2026) :
# - demandes globales vagues (refus à tort sur G : 9 sur 90) : 400 documents du SFT, 2 demandes chacun ;
# - correction du français (« qualite_fr » de dev et dev2) : 400 phrases de documents, une faute introduite par
#   programme (fr_fautes.py), dont environ 20 % sans faute (contre-exemples).
# 1. attend que la chaîne des comptes rendus ait libéré Kaggle (phase B finie, ou arrêt) ;
# 2. phase A sur Kaggle : le professeur écrit les demandes et les consignes ;
# 3. sur le Mac : contrôle des corrections (fr_fautes.py controler), tâches (taches_v2.cjs) ;
# 4. phase B sur Kaggle (réponses du professeur), puis réponses de la v2 sur Kaggle (mode élève du même script :
#    le GGUF d'Ollama, réglages du Modelfile, température 0,6) : sur le Mac, la v2 met environ 3 min par long
#    document (mesuré le 20 nov.) ;
# 5. vérification (verifier_dpo2.py), puis exemples et paires (cr_paires.py).
# Fiches : $W/fiches-vagues.jsonl, $W/fiches-fautes.jsonl (+ $W/pages-modif). État : $W/ETAT. Ne pas relancer si
# $W/ETAT existe.
# Usage : nohup caffeinate -i zsh chaine_dpo2.sh > /dev/null 2>&1 &
set -u
KG=~/localia-labo/modele-compact/env-entrainement/bin/kaggle
K=~/localia-labo/modele-compact/kaggle
W=~/localia-labo/modele-compact/donnees-v2/dpo2
CR=~/localia-labo/modele-compact/donnees-v2/cr/ETAT
SRC=~/localia-labo/modele-compact/donnees-v2/sources
ICI=~/localia-public/modele/donnees-v2
LOCALIA=~/localia-recherche/src
GGUF=$(/usr/local/bin/ollama show dial-bowe-v2 --modelfile | sed -n 's/^FROM //p')
[[ -e $W/ETAT ]] && { echo "$W/ETAT existe : chaîne déjà lancée"; exit 1; }
[[ -s $W/fiches-vagues.jsonl && -s $W/fiches-fautes.jsonl ]] || { echo "fiches manquantes dans $W"; exit 1; }
[[ -s $GGUF ]] || { echo "GGUF de dial-bowe-v2 introuvable"; exit 1; }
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
  local nom=$1 sources=$2
  mkdir -p $K/$nom
  cp $ICI/professeur_v2_kaggle.py $K/$nom/professeur.py
  cat > $K/$nom/kernel-metadata.json <<EOF
{"id": "mohadial/$nom", "title": "$nom", "code_file": "professeur.py", "language": "python", "kernel_type": "script",
 "is_private": true, "enable_gpu": true, "enable_internet": true, "machine_shape": "NvidiaTeslaT4",
 "dataset_sources": [$sources, "mohadial/localia-llama-bin-cuda"], "competition_sources": [], "kernel_sources": []}
EOF
  kg kernels push -p $K/$nom | tail -1
}

etat "=== paires DPO (globales vagues, corrections) : attente de la fin de la phase B des comptes rendus"
until grep -q "localia-professeur-cr-b :\|ARRÊT" $CR 2>/dev/null; do sleep 300; done

# Phase A
mkdir -p $K/donnees-dpo2
cp $W/fiches-vagues.jsonl $W/fiches-fautes.jsonl $K/donnees-dpo2/
donnees $K/donnees-dpo2 localia-donnees-dpo2 "Dial-bowe v2 : fiches de documents publics (demandes globales, corrections du français) pour un professeur ouvert (projet Localia). Privé."
noyau localia-professeur-dpo2-a '"mohadial/localia-donnees-dpo2"'
etat "phase A lancée"
attendre localia-professeur-dpo2-a $W/sortie-a
[[ -s $W/sortie-a/phase_a.jsonl ]] || arret "pas de phase_a.jsonl"

# Mac : contrôle et tâches
python3 -I $ICI/fr_fautes.py controler $W/fiches-fautes.jsonl $W/sortie-a/phase_a.jsonl $W/phase_a_fautes.jsonl \
  > $W/controle.log 2>&1 || arret "fr_fautes.py controler"
etat "corrections : $(tail -1 $W/controle.log)"
grep '"fiche": "v-' $W/sortie-a/phase_a.jsonl > $W/phase_a_vagues.jsonl
node $ICI/taches_v2.cjs $W/phase_a_vagues.jsonl $W/fiches-vagues.jsonl $SRC $LOCALIA $W/taches-vagues.jsonl \
  > $W/taches.log 2>&1 || arret "taches_v2.cjs (vagues)"
node $ICI/taches_v2.cjs $W/phase_a_fautes.jsonl $W/fiches-fautes.jsonl $SRC $LOCALIA $W/taches-fautes.jsonl \
  $W/pages-modif >> $W/taches.log 2>&1 || arret "taches_v2.cjs (corrections)"
cat $W/taches-vagues.jsonl $W/taches-fautes.jsonl > $W/taches-dpo2.jsonl
etat "tâches : $(wc -l < $W/taches-dpo2.jsonl) ($(tr '\n' ' ' < $W/taches.log))"

# Phase B (professeur), puis réponses de la v2 (élève), l'une après l'autre sur Kaggle
mkdir -p $K/taches-dpo2
cp $W/taches-dpo2.jsonl $K/taches-dpo2/taches-dpo2.jsonl
donnees $K/taches-dpo2 localia-taches-dpo2 "Dial-bowe v2 : demandes sur des documents publics pour un professeur ouvert (projet Localia). Privé."
noyau localia-professeur-dpo2-b '"mohadial/localia-taches-dpo2"'
etat "phase B lancée"
mkdir -p $K/eleve-v2
cp $GGUF $K/eleve-v2/dial-bowe-v2-Q4_K_M-vocfr48k.gguf
donnees $K/eleve-v2 localia-eleve-v2 "Dial-bowe v2 : GGUF Q4_K_M vocfr48k installé dans Ollama (gabarit sans réflexion), pour produire ses réponses sur GPU (projet Localia). Privé."
attendre localia-professeur-dpo2-b $W/sortie-b
[[ -s $W/sortie-b/phase_b.jsonl ]] || arret "pas de phase_b.jsonl"
noyau localia-eleve-dpo2 '"mohadial/localia-taches-dpo2", "mohadial/localia-eleve-v2"'
etat "réponses de la v2 lancées (Kaggle)"
attendre localia-eleve-dpo2 $W/sortie-v2
[[ -s $W/sortie-v2/phase_b.jsonl ]] || arret "pas de réponses de la v2"

# Vérification, exemples et paires
python3 -I $ICI/verifier_dpo2.py $W/taches-dpo2.jsonl $W/sortie-b/phase_b.jsonl $W/verif-prof.jsonl $W/bilan-prof.json > /dev/null
python3 -I $ICI/verifier_dpo2.py $W/taches-dpo2.jsonl $W/sortie-v2/phase_b.jsonl $W/verif-v2.jsonl $W/bilan-v2.json > /dev/null
etat "professeur : $(python3 -c "import json; d=json.load(open('$W/bilan-prof.json')); print(d.get('sans échec'), 'sans échec sur', d.get('réponses'))")"
etat "v2 : $(python3 -c "import json; d=json.load(open('$W/bilan-v2.json')); print(d.get('avec échec majeur'), 'avec échec majeur sur', d.get('réponses'), d.get('motifs majeurs'))")"
python3 -I $ICI/cr_paires.py $W/taches-dpo2.jsonl $W/sortie-b/phase_b.jsonl $W/verif-prof.jsonl $W/sortie-v2/phase_b.jsonl \
  $W/verif-v2.jsonl $W > $W/paires.log 2>&1 || arret "cr_paires.py"
etat "paires : $(tail -1 $W/paires.log)"
etat "=== fin paires DPO"
