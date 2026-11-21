"""Comptes rendus fictifs : exemples et paires de préférence à partir des réponses vérifiées (verifier_cr.py).

- Exemple (SFT, si besoin) : réponse du professeur sans aucun échec, majeur ou mineur.
- Paire (DPO) : pour une même tâche, réponse préférée = celle du professeur sans échec ; réponse rejetée = celle de
  la v2 avec au moins un échec majeur. Les motifs de rejet sont gardés pour le bilan.
Garde-fou de longueur (plan §5.3) : le bilan donne l'écart de longueur moyen entre préférées et rejetées ; une paire
dont la réponse rejetée a été coupée (plafond de jetons) est gardée mais marquée, pour pouvoir l'écarter si l'écart
dépasse 20 %.

Usage : python3 -I cr_paires.py <taches.jsonl> <prof.jsonl> <verif-prof.jsonl> <v2.jsonl> <verif-v2.jsonl> <dossier>
Sorties : <dossier>/exemples-cr.jsonl, <dossier>/paires-cr.jsonl, <dossier>/bilan-paires.json
"""
import collections
import json
import os
import sys


def lire(f):
    return {json.loads(l)["id"]: json.loads(l) for l in open(f) if l.strip()}


def texte(r):
    rep = r.get("reponse") or {}
    return rep.get("texte", "") if isinstance(rep, dict) else str(rep)


def main():
    taches, prof, vprof, v2, vv2 = (lire(f) for f in sys.argv[1:6])
    dossier = sys.argv[6]
    os.makedirs(dossier, exist_ok=True)
    bilan = collections.Counter()
    motifs = collections.Counter()
    long_pref, long_rej = [], []
    with open(os.path.join(dossier, "exemples-cr.jsonl"), "w") as ex, \
            open(os.path.join(dossier, "paires-cr.jsonl"), "w") as pa:
        for i, t in taches.items():
            vp = vprof.get(i)
            bon = vp is not None and not vp["majeurs"] and not vp["mineurs"]
            bilan["tâches"] += 1
            if not bon:
                continue
            pref = texte(prof[i]).strip()
            base = {"id": i, "type": t["type"], "domaine": t.get("domaine", "sante"), "langue": t["langue"]}
            ex.write(json.dumps({**base, "messages": t["messages"] + [{"role": "assistant", "content": pref}]},
                                ensure_ascii=False) + "\n")
            bilan["exemples"] += 1
            vr = vv2.get(i)
            if not vr or not vr["majeurs"]:
                bilan["v2 sans échec majeur"] += vr is not None
                continue
            rej = texte(v2[i]).strip()
            coupee = (v2[i].get("reponse") or {}).get("fin") == "length"
            pa.write(json.dumps({**base, "messages": t["messages"], "preferee": pref, "rejetee": rej,
                                 "motifs": vr["majeurs"], "rejetee_coupee": coupee}, ensure_ascii=False) + "\n")
            bilan["paires"] += 1
            bilan["dont rejetée coupée"] += coupee
            motifs.update(m.split(" : ")[0] for m in vr["majeurs"])
            long_pref.append(len(pref.split()))
            long_rej.append(len(rej.split()))
    if long_pref:
        mp, mr = sum(long_pref) / len(long_pref), sum(long_rej) / len(long_rej)
        bilan_long = {"mots préférée (moyenne)": round(mp), "mots rejetée (moyenne)": round(mr),
                      "écart relatif": round((mp - mr) / mr, 3) if mr else None}
    else:
        bilan_long = {}
    sortie = {"bilan": dict(bilan), "motifs de rejet": dict(motifs.most_common()), "longueurs": bilan_long}
    json.dump(sortie, open(os.path.join(dossier, "bilan-paires.json"), "w"), ensure_ascii=False, indent=1)
    print(json.dumps(sortie, ensure_ascii=False))


if __name__ == "__main__":
    main()
