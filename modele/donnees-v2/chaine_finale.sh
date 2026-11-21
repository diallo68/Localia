#!/bin/zsh
# Dial-bowe v2, fin de l'étape 5 (décision de l'auteur le 20 nov. 2026 : tout faire cette semaine, avant la
# publication sur Hugging Face) :
# 1. dès que la v2 a fini de répondre sur Kaggle (chaine_dpo2.sh) : bancs publics de la v2 (français et anglais,
#    une carte chacun ; eval/bancs/bancs_kaggle.py, SERIE « v2 »), notés sur le Mac contre la base ;
# 2. quand les paires sont prêtes (chaine_cr.sh et chaine_dpo2.sh) : assemblage, essai de la DPO (100 paires :
#    mémoire, débit) puis DPO complète (dpo_v2_kaggle.py), fusion et GGUF ;
# 3. bancs publics du modèle DPO (SERIE « dpo »).
# Restent ensuite, sur le Mac : gabarit (preparer_gguf.py), G et dev/dev2 du modèle DPO, choix SFT ou DPO.
# État : $R/ETAT. Ne pas relancer si $R/ETAT existe.
# Usage : nohup caffeinate -i zsh chaine_finale.sh > /dev/null 2>&1 &
set -u
M=~/localia-labo/modele-compact
KG=$M/env-entrainement/bin/kaggle
K=$M/kaggle
R=$M/resultats/dpo-v2
CR=$M/donnees-v2/cr
D2=$M/donnees-v2/dpo2
ICI=~/localia-public/modele/donnees-v2
BANCS=~/localia-public/modele/eval/bancs
mkdir -p $R
[[ -e $R/ETAT ]] && { echo "$R/ETAT existe : chaîne déjà lancée"; exit 1; }
etat() { echo "$(date '+%d/%m %H:%M') $*" >> $R/ETAT; }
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
noyau() {  # nom, fichier de code, sources de données, sources de noyaux, internet
  local nom=$1 code=$2 sources=$3 noyaux=$4 net=$5
  mkdir -p $K/$nom
  cp $code $K/$nom/code.py
  cat > $K/$nom/kernel-metadata.json <<EOF
{"id": "mohadial/$nom", "title": "$nom", "code_file": "code.py", "language": "python", "kernel_type": "script",
 "is_private": true, "enable_gpu": true, "enable_internet": $net, "machine_shape": "NvidiaTeslaT4",
 "dataset_sources": [$sources], "competition_sources": [], "kernel_sources": [$noyaux]}
EOF
}
bancs() {  # série (v2 ou dpo), sources de noyaux
  local serie=$1 noyaux=$2 nom=localia-bancs-$1
  noyau $nom $BANCS/bancs_kaggle.py '"mohadial/localia-bancs-publics", "mohadial/localia-bancs-anglais", "mohadial/localia-llama-bin-cuda", "mohadial/localia-eleve-v2"' "$noyaux" false
  sed -i '' "s/^SERIE = \"principale\"/SERIE = \"$serie\"/" $K/$nom/code.py
  kg kernels push -p $K/$nom | tail -1
  etat "bancs $serie lancés"
  attendre $nom $R/bancs-$serie
  for jeu in fr en; do
    local d=$R/bancs-$serie/$jeu q=$K/bancs-publics/bancs.jsonl ref=$M/resultats/bancs/kaggle
    [[ $jeu == en ]] && { q=$K/bancs-anglais/bancs.jsonl; ref=$M/resultats/bancs/anglais; }
    mkdir -p $d
    cp $ref/reponses-base.jsonl $ref/reponses-lot4.jsonl $d/
    if [[ $jeu == fr ]]; then cp $R/bancs-$serie/reponses-$serie.jsonl $d/; else
      cp $R/bancs-$serie/reponses-$serie-anglais.jsonl $d/reponses-$serie.jsonl; fi
    $M/env-bancs/bin/python -I $BANCS/noter_bancs.py $q $d $M/donnees-eval/ifeval_code --details $d/details.jsonl \
      > $d/notes.txt 2>$d/notes.err || etat "bancs $serie $jeu : notation en erreur (voir notes.err)"
  done
  etat "bancs $serie notés : $R/bancs-$serie/{fr,en}/notes.txt"
}

etat "=== fin de l'étape 5 : attente des réponses de la v2 sur Kaggle (chaine_dpo2.sh)"
until grep -q "localia-eleve-dpo2 :\|ARRÊT" $D2/ETAT 2>/dev/null; do sleep 300; done
grep -q "localia-eleve-v2\|réponses de la v2 lancées" $D2/ETAT || arret "jeu localia-eleve-v2 absent (chaine_dpo2.sh arrêtée tôt)"

# 1. Bancs publics de la v2
bancs v2 ""

# 2. Paires, essai, DPO
until grep -q "=== fin comptes rendus\|ARRÊT" $CR/ETAT 2>/dev/null && grep -q "=== fin paires DPO\|ARRÊT" $D2/ETAT 2>/dev/null; do
  sleep 300; done
cat $CR/paires-cr.jsonl $D2/paires-cr.jsonl 2>/dev/null > $R/paires.jsonl
python3 - $R/paires.jsonl > $R/bilan-paires.txt <<'EOF'
import collections, json, sys
P = [json.loads(l) for l in open(sys.argv[1]) if l.strip()]
c = collections.Counter(p["type"] for p in P)
lp = sum(len(p["preferee"].split()) for p in P) / max(len(P), 1)
lr = sum(len(p["rejetee"].split()) for p in P) / max(len(P), 1)
print(len(P), "paires", dict(c), f"mots préférée {lp:.0f}, rejetée {lr:.0f}, écart {((lp - lr) / lr if lr else 0):+.0%}")
EOF
etat "paires : $(cat $R/bilan-paires.txt)"
(( $(wc -l < $R/paires.jsonl) >= 100 )) || arret "moins de 100 paires"
mkdir -p $K/dpo-v2-donnees
cp $R/paires.jsonl $ICI/dpo_v2_entrainement.py $M/resultats/sft-v2/final/adaptateur/adapter_config.json \
   $M/resultats/sft-v2/final/adaptateur/adapter_model.safetensors $K/dpo-v2-donnees/
echo '{"title": "localia-dpo-v2-donnees", "id": "mohadial/localia-dpo-v2-donnees", "licenses": [{"name": "other"}], "description": "Dial-bowe v2 : paires de préférence et adaptateur SFT pour la DPO (projet Localia). Privé."}' > $K/dpo-v2-donnees/dataset-metadata.json
kg datasets create -p $K/dpo-v2-donnees | tail -1
until kg datasets status mohadial/localia-dpo-v2-donnees | grep -q ready; do sleep 30; done
SRC_DPO='"mohadial/localia-dpo-v2-donnees", "mohadial/localia-elagage"'

noyau localia-dpo-v2-essai $ICI/dpo_v2_kaggle.py "$SRC_DPO" "" true
kg kernels push -p $K/localia-dpo-v2-essai | tail -1
etat "essai de la DPO lancé (100 paires)"
attendre localia-dpo-v2-essai $R/essai
[[ -s $R/essai/essai.json ]] || arret "pas d'essai.json (voir $R/essai)"
grep -q '"erreur"' $R/essai/essai.json && arret "essai : mémoire insuffisante ($(grep -o '"palier": [0-9]*, "erreur"' $R/essai/essai.json | head -1))"
etat "essai : $(python3 -c "import json; d=json.load(open('$R/essai/essai.json'))['pas']; print('mém', d['mém_Go_par_carte'], 'Go ;', d['jetons_par_s'], 'jetons/s ; suivi', [(s['perte'], s['marge']) for s in d['suivi']])")"

noyau localia-dpo-v2 $ICI/dpo_v2_kaggle.py "$SRC_DPO" "" true
sed -i '' 's/^MODE = "essai"/MODE = "dpo"/; s/^LIMITE = 100 /LIMITE = 0 /' $K/localia-dpo-v2/code.py
kg kernels push -p $K/localia-dpo-v2 | tail -1
etat "DPO lancée"
attendre localia-dpo-v2 $R/final
[[ -s $R/final/fini.json ]] || arret "DPO incomplète (voir $R/final/entrainement.log)"
etat "DPO finie : $(cat $R/final/fini.json) ; dernier pas : $(tail -1 $R/final/entrainement.log)"
[[ -s $R/final/fichiers.json ]] || arret "pas de GGUF (voir $R/final)"

# 3. Bancs publics du modèle DPO
bancs dpo '"mohadial/localia-dpo-v2"'
etat "=== fin de l'étape 5 sur Kaggle"
