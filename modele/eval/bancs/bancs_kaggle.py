# Localia, défi modèle compact, étape 3.4 : benchmarks publics français (preparer_bancs.py) pour la base Qwen3.5-2B
# Q4_K_M et le modèle retenu (lot 4 élagué, vocfr48k), sur Kaggle, 2 × T4, llama.cpp avec CUDA : un modèle par
# carte à la fois, sans réflexion, température 0. Les réponses sont notées ensuite sur le Mac (noter_bancs.py).
# Entrée : bancs.jsonl et les GGUF (jeux privés, sorties de noyaux). Sortie : reponses-<modele>.jsonl.
# MODELES : nom -> (morceau du chemin, fichier) ; deux GGUF portent le même nom dans des noyaux différents.
import concurrent.futures as cf
import glob
import json
import os
import shutil
import subprocess
import time
import urllib.request

TRAVAIL = "/kaggle/working"
TMP = "/kaggle/tmp" if os.path.isdir("/kaggle/tmp") else "/tmp"
PARALLELE = 8
MODELES = {"base": ("localia-bancs-publics", "Qwen3.5-2B-Q4_K_M.gguf"),
           "lot4": ("localia-bancs-publics", "qwen35-2b-lora-Q4_K_M-sansreflexion-vocfr48k.gguf")}
# Contrôles (noyau localia-bancs-controles) : base élaguée, lot 4 complet, lot 3 (le lot précédent), pour séparer
# l'effet de l'élagage de celui de l'entraînement.
CONTROLES = {"base-elaguee": ("localia-base-vocfr48k", "Qwen3.5-2B-Q4_K_M-vocfr48k.gguf"),
             "lot4-complet": ("localia-lora-2b-lot4", "qwen35-2b-lora-Q4_K_M.gguf"),
             "lot3": ("localia-lora-2b-lot3-fin", "qwen35-2b-lora-Q4_K_M.gguf")}
# Bancs anglais (noyau localia-bancs-anglais, 1er novembre 2026) : Localia lit aussi des documents en anglais.
ANGLAIS = {"base": ("localia-bancs-publics", "Qwen3.5-2B-Q4_K_M.gguf"),
           "base-elaguee": ("localia-base-vocfr48k", "Qwen3.5-2B-Q4_K_M-vocfr48k.gguf"),
           "lot4": ("localia-bancs-publics", "qwen35-2b-lora-Q4_K_M-sansreflexion-vocfr48k.gguf"),
           "lot4-complet": ("localia-lora-2b-lot4", "qwen35-2b-lora-Q4_K_M.gguf"),
           **{f"attenuee-{s}": ("localia-lora-attenuee", f"attenuee-{s}-vocfr48k.gguf") for s in (0.5, 0.7, 0.85, 1.0)}}
SERIE = "principale"  # "controles", "anglais", "v2" ou "dpo" dans les copies des noyaux
QUESTIONS = "localia-bancs-anglais" if SERIE == "anglais" else "localia-bancs-publics"
MODELES = {"controles": CONTROLES, "anglais": ANGLAIS}.get(SERIE, MODELES)
# Dial-bowe v2 (21 nov. 2026) : un seul modèle, bancs français sur la carte 0 et anglais sur la carte 1 en même
# temps. « v2 » : GGUF d'Ollama (jeu localia-eleve-v2) ; « dpo » : sortie du noyau localia-dpo-v2.
V2 = {"v2": {"v2": ("localia-eleve-v2", "dial-bowe-v2-Q4_K_M-vocfr48k.gguf")},
      "dpo": {"dpo": ("localia-dpo-v2", "dial-bowe-v2-dpo-Q4_K_M-vocfr48k.gguf")},
      "dpo3": {"dpo3": ("localia-dpo-v2c", "dial-bowe-v2-dpo-Q4_K_M-vocfr48k.gguf")}}  # 3e DPO (22 nov.)
if SERIE in V2:
    MODELES = V2[SERIE]


def sh(cmd):
    print("$", cmd, flush=True)
    return subprocess.run(cmd, shell=True, check=True)


subprocess.run("nvidia-smi --query-gpu=name,memory.total --format=csv || echo PAS DE GPU", shell=True)

# llama.cpp avec CUDA, binaires du jeu localia-llama-bin-cuda (ceux du juge du lot 6).
deja = glob.glob("/kaggle/input/**/llama-server", recursive=True)
serveur = os.path.join(TMP, "llama-bin/llama-server")
shutil.copytree(os.path.dirname(deja[0]), os.path.dirname(serveur), dirs_exist_ok=True)
sh(f"chmod +x {os.path.dirname(serveur)}/*")
os.environ["LD_LIBRARY_PATH"] = os.path.dirname(serveur) + ":" + os.environ.get("LD_LIBRARY_PATH", "")


def manquantes(binaire):
    r = subprocess.run(["ldd", binaire], capture_output=True, text=True, env=os.environ)
    return [l.split()[0] for l in r.stdout.splitlines() if "not found" in l]


# 21 nov. 2026 : libcudart.so.12 absente de l'image Kaggle → bancs v2 et dpo sans aucune réponse. Même recours que
# professeur_v2_kaggle.py : bibliothèques CUDA 12 installées par pip.
if manquantes(serveur):
    print("bibliothèques manquantes :", manquantes(serveur), flush=True)
    subprocess.run("pip install -q nvidia-cuda-runtime-cu12 nvidia-cublas-cu12", shell=True)
    libs = glob.glob("/usr/local/lib/python3*/dist-packages/nvidia/*/lib") + glob.glob(
        "/usr/lib/python3*/dist-packages/nvidia/*/lib")
    os.environ["LD_LIBRARY_PATH"] = ":".join(libs) + ":" + os.environ["LD_LIBRARY_PATH"]
    if manquantes(serveur):
        raise SystemExit(f"llama-server inutilisable, bibliothèques manquantes : {manquantes(serveur)}")


def demarrer(nom, carte):
    morceau, fichier = MODELES[nom]
    chemin = [c for c in glob.glob(f"/kaggle/input/**/{fichier}", recursive=True) if morceau in c][0]
    port = 8081 + carte
    log = open(os.path.join(TRAVAIL, f"serveur-{nom}.log"), "w")
    env = dict(os.environ, CUDA_VISIBLE_DEVICES=str(carte))
    p = subprocess.Popen([serveur, "-m", chemin, "-c", str(4096 * PARALLELE), "-np", str(PARALLELE), "-ngl", "999",
                          "-fa", "on", "--jinja", "--host", "127.0.0.1", "--port", str(port)],
                         stdout=log, stderr=log, env=env)
    t0 = time.time()
    for _ in range(300):
        try:
            if b"ok" in urllib.request.urlopen(f"http://127.0.0.1:{port}/health", timeout=5).read():
                break
        except Exception:
            pass
        time.sleep(2)
    else:
        raise SystemExit(f"serveur {nom} pas prêt après {time.time() - t0:.0f} s (voir serveur-{nom}.log)")
    print(f"serveur {nom} ({chemin}) prêt sur la carte {carte} après {time.time() - t0:.0f} s", flush=True)
    return p, port


def appeler(port, q):
    corps = {"messages": q["messages"], "temperature": 0, "max_tokens": q["max_tokens"],
             "chat_template_kwargs": {"enable_thinking": False}}
    req = urllib.request.Request(f"http://127.0.0.1:{port}/v1/chat/completions", data=json.dumps(corps).encode(),
                                 headers={"Content-Type": "application/json"})
    for essai in range(3):
        try:
            with urllib.request.urlopen(req, timeout=1800) as r:
                rep = json.loads(r.read())
            c = rep["choices"][0]
            return {"id": q["id"], "texte": c["message"].get("content") or "", "fin": c.get("finish_reason"),
                    "usage": rep.get("usage", {})}
        except Exception as e:
            err = repr(e)
            time.sleep(5)
    return {"id": q["id"], "texte": "", "erreur": err}


def lire_questions(jeu):
    return [json.loads(l) for chemin in glob.glob("/kaggle/input/**/bancs.jsonl", recursive=True) if jeu in chemin
            for l in open(chemin)]


questions = lire_questions(QUESTIONS)
print(f"{len(questions)} questions", flush=True)


def passer(nom, carte, questions=questions, suffixe=""):
    p, port = demarrer(nom, carte)
    t = time.time()
    with cf.ThreadPoolExecutor(PARALLELE) as ex, open(os.path.join(TRAVAIL, f"reponses-{nom}{suffixe}.jsonl"), "w") as s:
        for i, r in enumerate(ex.map(lambda q: appeler(port, q), questions)):
            s.write(json.dumps(r, ensure_ascii=False) + "\n")
            if i % 500 == 0:
                print(f"{nom} {i}/{len(questions)} {time.time() - t:.0f} s", flush=True)
    print(f"{nom} terminé en {time.time() - t:.0f} s", flush=True)
    p.terminate()
    p.wait()


def carte_de(carte):
    for nom in list(MODELES)[carte::2]:
        passer(nom, carte)


if SERIE in V2:
    nom = list(MODELES)[0]
    with cf.ThreadPoolExecutor(2) as ex:
        list(ex.map(lambda a: passer(nom, *a), [(0, questions, ""),
                                                (1, lire_questions("localia-bancs-anglais"), "-anglais")]))
else:
    with cf.ThreadPoolExecutor(2) as ex:
        list(ex.map(carte_de, (0, 1)))
