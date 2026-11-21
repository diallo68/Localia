"""Réponses d'un modèle d'Ollama (par défaut la v2, « dial-bowe-v2 ») aux tâches des comptes rendus fictifs, sur le
Mac. Elles servent de réponses candidates « rejetées » pour la DPO quand verifier_cr.py y trouve un échec majeur.

Mêmes messages que dans Localia (taches_v2.cjs), contexte de la tâche (num_ctx), sans réflexion, température
TEMPERATURE. Plafond de 1 500 jetons : une réponse qui boucle doit pouvoir se voir. Reprise automatique : une tâche
déjà répondue n'est pas refaite.

Usage : python3 -I cr_reponses_ollama.py <taches.jsonl> <sortie.jsonl> [--modele dial-bowe-v2] [--temperature 0.6]
"""
import json
import os
import sys
import time
import urllib.request

OLLAMA = "http://127.0.0.1:11434/api/chat"


def main():
    taches_f, sortie = sys.argv[1], sys.argv[2]
    opt = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d  # noqa: E731
    modele = opt("--modele", "dial-bowe-v2")
    temperature = float(opt("--temperature", "0.6"))
    faites = set()
    if os.path.exists(sortie):
        faites = {json.loads(l)["id"] for l in open(sortie) if l.strip()}
    taches = [json.loads(l) for l in open(taches_f) if l.strip()]
    with open(sortie, "a") as s:
        for i, t in enumerate(taches):
            if t["id"] in faites:
                continue
            corps = {"model": modele, "messages": t["messages"], "stream": False, "think": False,
                     "options": {"num_ctx": t.get("num_ctx", 8192), "temperature": temperature, "num_predict": 1500}}
            t0 = time.time()
            try:
                req = urllib.request.Request(OLLAMA, data=json.dumps(corps).encode(),
                                             headers={"Content-Type": "application/json"})
                with urllib.request.urlopen(req, timeout=3600) as r:
                    rep = json.loads(r.read())
                out = {"texte": rep["message"]["content"], "fin": rep.get("done_reason"),
                       "jetons": rep.get("eval_count"), "duree_s": round(time.time() - t0, 1)}
            except Exception as e:  # noqa: BLE001
                out = {"texte": "", "erreur": repr(e)[:300]}
            s.write(json.dumps({"id": t["id"], "modele": modele, "temperature": temperature, "reponse": out},
                               ensure_ascii=False) + "\n")
            s.flush()
            print(f"{i + 1}/{len(taches)} {t['id']} {out.get('duree_s')} s {out.get('fin')}", flush=True)


if __name__ == "__main__":
    main()
