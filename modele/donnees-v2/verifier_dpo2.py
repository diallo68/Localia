"""Étape 5 (DPO) : vérification des réponses aux demandes globales vagues (fiches « vagues ») et aux corrections du
français (fr_fautes.py), pour le professeur (exemples préférés) comme pour la v2 (réponses rejetées).

Échecs majeurs (une réponse de la v2 qui en a un devient « rejetée ») :
- réponse vide, refus (« je n'ai pas accès au document… », détecteur de noter_v2), boucle, réponse coupée ;
- page citée non transmise ; autre langue que la demande ;
- correction : le fragment corrigé (« attendu », connu par programme) manque dans la réponse ;
- sans_faute : la réponse ne dit pas que la phrase est correcte (faute inventée).
Échecs mineurs (comptent seulement pour le professeur, dont la réponse doit être irréprochable) : tous les défauts
de verifier_v2.verifier (règles des exemples du SFT, dont « aucune page citée » pour une demande globale).

Usage : python3 -I verifier_dpo2.py <taches.jsonl> <reponses.jsonl> <verif.jsonl> <bilan.json>
"""
import collections
import json
import os
import re
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ICI)
import verifier_v2 as base  # noqa: E402
from verifier_cr import boucle  # noqa: E402

v2 = base.v2
CORRECTE = re.compile(
    r"aucune (faute|erreur)|pas (de|d'|d’)(faute|erreur)|ne (contient|comporte|présente) (aucune|pas de) (faute|erreur)"
    r"|(est|semble|paraît) (tout à fait |grammaticalement |orthographiquement |parfaitement )?correcte"
    r"|rien à corriger|correcte telle qu|correctement (écrite|orthographiée|rédigée)|sans faute", re.I)


def plat(t):
    return re.sub(r"\s+", " ", t.replace("’", "'").replace(" ", " ").replace(" ", " ")).strip().lower()


def majeurs(t, rep):
    r = (rep.get("texte") or "").strip()
    if rep.get("erreur") or not r:
        return ["réponse vide"]
    m = []
    if v2.refuse(r):
        m.append("refus")
    if boucle(r):
        m.append("boucle")
    if rep.get("fin") == "length":
        m.append("réponse coupée")
    inventees = v2.pages_citees(r) - set(t["pages"])
    if inventees:
        m.append(f"page citée non transmise {sorted(inventees)}")
    lang = v2.langue_de(v2.nettoyer(r))
    if lang and lang != t["langue"]:
        m.append("autre langue")
    v = t["verif"]
    if t["type"] == "correction" and plat(v["attendu"]) not in plat(r):
        m.append("faute non corrigée")
    if t["type"] == "sans_faute" and not CORRECTE.search(r):
        m.append("faute inventée")
    return m


def main():
    taches_f, reps_f, sortie, bilan_f = sys.argv[1:5]
    taches = {json.loads(l)["id"]: json.loads(l) for l in open(taches_f, encoding="utf-8") if l.strip()}
    bilan, motifs = collections.Counter(), collections.Counter()
    with open(sortie, "w", encoding="utf-8") as s:
        for l in open(reps_f, encoding="utf-8"):
            if not l.strip():
                continue
            x = json.loads(l)
            t = taches.get(x["id"])
            if not t:
                continue
            rep = x.get("reponse") or {}
            if t["type"] == "correction" and t.get("page_transmise") is False:
                bilan["page de la phrase non transmise (écartée)"] += 1
                continue
            maj = majeurs(t, rep)
            mins = [d for d in base.verifier(t, rep) if d not in maj and not d.startswith(("refus", "réponse coupée",
                                                                                            "page inventée", "autre langue"))]
            s.write(json.dumps({"id": x["id"], "type": t["type"], "majeurs": maj, "mineurs": mins},
                               ensure_ascii=False) + "\n")
            bilan["réponses"] += 1
            bilan[f"{t['type']} : réponses"] += 1
            bilan["avec échec majeur"] += bool(maj)
            bilan[f"{t['type']} : avec échec majeur"] += bool(maj)
            bilan["sans échec"] += not maj and not mins
            motifs.update(m.split(" [")[0] for m in maj)
    sortie_b = {**dict(sorted(bilan.items())), "motifs majeurs": dict(motifs.most_common())}
    json.dump(sortie_b, open(bilan_f, "w"), ensure_ascii=False, indent=1)
    print(json.dumps(sortie_b, ensure_ascii=False))


if __name__ == "__main__":
    main()
