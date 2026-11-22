# Dial-bowe v2 : noyau Kaggle de la DPO (étape 5, plan §5.3 et §6). Lance dpo_v2_entrainement.py par torchrun sur
# les cartes de la machine (deux T4), avec l'adaptateur du SFT v2 comme référence ; puis, une fois la DPO finie
# (fini.json) : fusion base + SFT + DPO, couche MTP recopiée de la base, GGUF F16 (gardé), Q8_0, Q5_K_M, Q4_K_M,
# chacun aussi élagué à 48 000 jetons (vocfr48k). Le gabarit sans réflexion est posé ensuite sur le Mac
# (preparer_gguf.py). MODE (« essai » ou « dpo »), LIMITE et HEURES_MAX sont réécrits par la chaîne qui pousse le noyau.
import glob
import hashlib
import json
import os
import shutil
import subprocess
import sys

MODE = "essai"
LIMITE = 100  # paires de l'essai (0 : toutes)
HEURES_MAX = 11.0
# 22 nov. 2026 : 1re DPO (β 0,1, lr 5e-6, 1 époque) quasi nulle (perte 0,6931 → 0,6909) ; avec la log-vraisemblance
# moyenne par jeton, il faut un β de l'ordre de SimPO. Arrêt si la perte n'est pas sous SEUIL_MI à mi-parcours.
BETA, LR, EPOQUES, SEUIL_MI = 2.0, 5e-5, 2, 0.65
ALPHA_SFT = 0.0  # 3e DPO : terme SFT sur la préférée (la 2e a fait baisser sa vraisemblance de ~2 nats/jeton)
TRAVAIL = "/kaggle/working"
TMP = "/kaggle/tmp" if os.path.isdir("/kaggle/tmp") else "/tmp"
LLAMA_TAG = "v0.7.0"
BASE = "Qwen/Qwen3.5-2B"
os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")


def sh(cmd):
    print("$", cmd, flush=True)
    return subprocess.run(cmd, shell=True, check=True)


def entree(nom):
    trouve = glob.glob(f"/kaggle/input/**/{nom}", recursive=True)
    return trouve[0] if trouve else None


subprocess.run("nvidia-smi --query-gpu=name,memory.total --format=csv", shell=True)
sh(f"{sys.executable} -m pip install -q -U 'transformers>=5.2' 'peft>=0.18' 2>&1 | tail -2")
sh(f"{sys.executable} -m pip uninstall -q -y torchao 2>&1 | tail -2")  # peft >= 0.18 refuse torchao 0.10
import torch  # noqa: E402
from huggingface_hub import snapshot_download  # noqa: E402

base_dir = snapshot_download(BASE, cache_dir=os.path.join(TMP, "hf"))
cartes = torch.cuda.device_count()
sft = os.path.dirname(entree("adapter_config.json"))  # adaptateur du SFT v2 (jeu localia-sft-v2-adaptateur)
reprise = entree("reprise.pt") or ""
commande = (f"torchrun --standalone --nproc_per_node {cartes} {entree('dpo_v2_entrainement.py')} "
            f"--base {base_dir} --sft {sft} --paires {entree('paires.jsonl')} --sortie {TRAVAIL} --mode {MODE} "
            f"--limite {LIMITE} --reprise '{reprise}' --heures-max {HEURES_MAX} "
            f"--beta {BETA} --lr {LR} --epoques {EPOQUES} --seuil-mi {SEUIL_MI} --alpha-sft {ALPHA_SFT}")
r = subprocess.run(commande, shell=True)
print("torchrun :", r.returncode, flush=True)
if MODE == "essai":
    for f in glob.glob(os.path.join(TRAVAIL, "reprise.pt*")):
        os.remove(f)
    print("FIN de l'essai", flush=True)
    sys.exit(0)
if not os.path.exists(os.path.join(TRAVAIL, "fini.json")):
    print("FIN (pas de fusion)", flush=True)
    sys.exit(0)

# Fusion (recette v1 : fp16, fichiers de la base recopiés, couche MTP recopiée de la base).
from peft import PeftModel  # noqa: E402
from safetensors import safe_open  # noqa: E402
from safetensors.torch import save_file  # noqa: E402
from transformers import AutoModelForImageTextToText  # noqa: E402

fusion = os.path.join(TMP, "fusion")
modele = AutoModelForImageTextToText.from_pretrained(base_dir, dtype=torch.float16, device_map={"": 0})
modele = PeftModel.from_pretrained(modele, sft).merge_and_unload()
modele = PeftModel.from_pretrained(modele, os.path.join(TRAVAIL, "adaptateur-dpo")).merge_and_unload()
modele.save_pretrained(fusion, safe_serialization=True)
del modele
torch.cuda.empty_cache()
for f in glob.glob(os.path.join(base_dir, "*")):
    if os.path.isfile(f) and not f.endswith((".safetensors", ".safetensors.index.json")) \
            and not os.path.exists(os.path.join(fusion, os.path.basename(f))):
        shutil.copy(f, fusion)
mtp = {}
for f in glob.glob(os.path.join(base_dir, "*.safetensors")):
    with safe_open(f, "pt") as st:
        for k in st.keys():
            if k.startswith("mtp."):
                mtp[k] = st.get_tensor(k)
if mtp:
    save_file(mtp, os.path.join(fusion, "model-mtp.safetensors"), metadata={"format": "pt"})
    index = os.path.join(fusion, "model.safetensors.index.json")
    if os.path.exists(index):
        ix = json.load(open(index))
        ix["weight_map"].update({k: "model-mtp.safetensors" for k in mtp})
        json.dump(ix, open(index, "w"), indent=1)
print(f"couche MTP : {len(mtp)} tenseurs recopiés de la base", flush=True)

# GGUF : F16 complet gardé, puis quantifications ; chaque variante aussi élaguée (vocfr48k).
src = os.path.join(TMP, "llama.cpp")
sh(f"git clone --depth 1 --branch {LLAMA_TAG} https://github.com/ggml-org/llama.cpp {src} > /dev/null 2>&1")
sh(f"cmake -S {src} -B {src}/build-cpu -DGGML_CUDA=OFF -DLLAMA_CURL=OFF -DCMAKE_BUILD_TYPE=Release > /dev/null "
   f"&& cmake --build {src}/build-cpu -j4 --target llama-quantize > /dev/null")
os.environ["PYTHONPATH"] = os.path.join(src, "gguf-py")
sortie = os.path.join(TRAVAIL, "gguf")
os.makedirs(sortie, exist_ok=True)
f16 = os.path.join(sortie, "dial-bowe-v2-dpo-F16.gguf")
sh(f"{sys.executable} {src}/convert_hf_to_gguf.py {fusion} --outtype f16 --outfile {f16} 2>&1 | tail -2")
shutil.rmtree(fusion)


def elaguer(chemin, nom):
    dest = os.path.join(sortie, f"dial-bowe-v2-dpo-{nom}-vocfr48k.gguf")
    sh(f"{sys.executable} {entree('elaguer_vocab.py')} {chemin} {entree('qwen35-tokenizer.json')} "
       f"{entree('fineweb2-fra-test-000.parquet')} {dest} --k 48000 2>&1 | tail -2")
    return dest


fichiers = {"F16": f16, "F16-vocfr48k": elaguer(f16, "F16")}
for q in ("Q8_0", "Q5_K_M", "Q4_K_M"):
    complet = os.path.join(TMP, f"v2-dpo-{q}.gguf")
    sh(f"{src}/build-cpu/bin/llama-quantize {f16} {complet} {q} 2>&1 | tail -1")
    fichiers[q + "-vocfr48k"] = elaguer(complet, q)
    os.remove(complet)
releve = {}
for nom, chemin in fichiers.items():
    h = hashlib.sha256()
    with open(chemin, "rb") as fh:
        for bloc in iter(lambda: fh.read(1 << 24), b""):
            h.update(bloc)
    releve[nom] = {"fichier": os.path.basename(chemin), "octets": os.path.getsize(chemin), "sha256": h.hexdigest()}
    print(nom, releve[nom], flush=True)
json.dump(releve, open(os.path.join(TRAVAIL, "fichiers.json"), "w"), indent=1)
print("FIN", flush=True)
