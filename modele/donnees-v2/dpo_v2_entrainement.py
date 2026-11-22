"""Dial-bowe v2 : DPO LoRA (étape 5, plan §5.3 et §6), lancée par torchrun sur les cartes disponibles (deux T4).

Départ : Qwen3.5-2B + adaptateur du SFT v2, fusionné (le modèle de référence est ce SFT v2). Une nouvelle LoRA
(rang 16, alpha 32, sans dropout) est entraînée par-dessus ; la référence est le même modèle, LoRA désactivée.

Recette : β = 0,1, taux 5e-6, 1 époque, lot effectif de 8 paires, perte sur la réponse seulement, régime sans
réflexion. DPO normalisée par la longueur : chaque log-vraisemblance est la moyenne par jeton de la réponse (et non
la somme), pour que la préférence ne revienne pas à « répondre plus long ».

Mémoire (une T4) : une seule séquence à la fois dans le graphe. Le gradient de la DPO s'écrit
  -β·σ(-Δ)·(∇ℓ_préférée - ∇ℓ_rejetée), Δ = β·[(ℓp - ℓp_ref) - (ℓr - ℓr_ref)].
Pour chaque paire : ℓr sans gradient, puis ℓp avec gradient → poids w = σ(-Δ) → rétropropagation de -β·w·ℓp ;
puis ℓr avec gradient → rétropropagation de +β·w·ℓr. Sans dropout, le calcul est exact (même gradient que la
perte jointe). Les log-vraisemblances de référence sont calculées une fois au début (LoRA désactivée).
Réponse rejetée coupée par le plafond de jetons (« rejetee_coupee ») : pas de jeton de fin ajouté.

Mode « essai » : mémoire et temps d'une paire réelle aux paliers de longueur, puis 4 pas réels, un point de
reprise et son rechargement. Écrit essai.json. Le mode « dpo » écrit aussi un journal par pas (perte, marge,
précision de préférence, écart de log-vraisemblance) et fini.json.

Usage : torchrun --standalone --nproc_per_node N dpo_v2_entrainement.py --base <dossier> --sft <adaptateur SFT>
        --paires <jsonl> --sortie <dossier> [--mode essai|dpo] [--cpu] [--longueur-max 8192] [--beta 0.1]
        [--lr 5e-6] [--limite N] [--heures-max 11] [--reprise <reprise.pt>]
Paires : {"messages": [...sans la réponse...], "preferee": str, "rejetee": str, "rejetee_coupee": bool}
"""
import argparse
import gc
import json
import math
import os
import random
import time

import torch
import torch.distributed as dist
import torch.nn.functional as F
from peft import LoraConfig, PeftModel, get_peft_model, get_peft_model_state_dict, set_peft_model_state_dict
from transformers import AutoModelForImageTextToText, AutoTokenizer

LOT, RANG = 8, 16
SAUVEGARDE = 20
PALIER = 256
CIBLES = r".*language_model.*\.(q_proj|k_proj|v_proj|o_proj|in_proj_qkv|in_proj_z|out_proj|gate_proj|up_proj|down_proj)$"

ap = argparse.ArgumentParser()
ap.add_argument("--base", required=True)
ap.add_argument("--sft", required=True, help="dossier de l'adaptateur du SFT v2")
ap.add_argument("--paires", required=True)
ap.add_argument("--sortie", required=True)
ap.add_argument("--mode", default="dpo", choices=["dpo", "essai"])
ap.add_argument("--cpu", action="store_true")
ap.add_argument("--longueur-max", type=int, default=8192)
ap.add_argument("--beta", type=float, default=0.1)
ap.add_argument("--lr", type=float, default=5e-6)
ap.add_argument("--alpha-sft", type=float, default=0.0,
                help="poids du terme SFT (−log-vraisemblance moyenne de la préférée), à la RPO (0 : DPO pure)")
ap.add_argument("--epoques", type=int, default=1)
ap.add_argument("--seuil-mi", type=float, default=0.0,
                help="arrêt à mi-parcours si la perte moyenne des 5 derniers pas dépasse ce seuil (0 : jamais)")
ap.add_argument("--limite", type=int, default=0, help="nombre de paires au plus (0 : toutes)")
ap.add_argument("--heures-max", type=float, default=11.0)
ap.add_argument("--reprise", default="")
a = ap.parse_args()
EPOQUES = a.epoques

dist.init_process_group("gloo" if a.cpu else "nccl")
RG, NB = dist.get_rank(), dist.get_world_size()
DEV = torch.device("cpu") if a.cpu else torch.device("cuda", RG)
if not a.cpu:
    torch.cuda.set_device(DEV)
DT = torch.float32 if a.cpu else torch.float16
T0 = time.time()
os.makedirs(a.sortie, exist_ok=True)


def dire(*x):
    if RG == 0:
        print(*x, flush=True)


def mem():
    return 0.0 if a.cpu else torch.cuda.max_memory_allocated(DEV) / 1e9


# Données : (ids préférée, ids rejetée, longueur du préfixe commun).
tok = AutoTokenizer.from_pretrained(a.base)
FIN = tok.convert_tokens_to_ids("<|im_end|>")


def encoder(messages, reponse, coupee):
    m = messages + [{"role": "assistant", "content": reponse}]
    prefixe = tok.apply_chat_template(messages, tokenize=False, add_generation_prompt=True, enable_thinking=False)
    complet = tok.apply_chat_template(m, tokenize=False, enable_thinking=False)
    ids_p = tok(prefixe, add_special_tokens=False)["input_ids"]
    ids = tok(complet.rstrip("\n"), add_special_tokens=False)["input_ids"]
    if not complet.startswith(prefixe) or ids[:len(ids_p)] != ids_p:
        return None, len(ids_p)
    if coupee and ids[-1] == FIN:
        ids = ids[:-1]
    return ids, len(ids_p)


donnees, ecartes = [], {"gabarit": 0, "longueur": 0, "identiques": 0}
for ligne in open(a.paires, encoding="utf-8"):
    if not ligne.strip():
        continue
    p = json.loads(ligne)
    if p["preferee"].strip() == p["rejetee"].strip():
        ecartes["identiques"] += 1
        continue
    ip, n_p = encoder(p["messages"], p["preferee"], False)
    ir, n_r = encoder(p["messages"], p["rejetee"], bool(p.get("rejetee_coupee")))
    if ip is None or ir is None or n_p != n_r:
        ecartes["gabarit"] += 1
    elif max(len(ip), len(ir)) > a.longueur_max:
        ecartes["longueur"] += 1
    else:
        donnees.append((ip, ir, n_p))
ordre = list(range(len(donnees)))
random.Random(1).shuffle(ordre)
if a.limite:
    ordre = ordre[:a.limite]
jetons = sum(len(donnees[i][0]) + len(donnees[i][1]) for i in ordre)
dire(f"paires : {len(ordre)} gardées ({jetons} jetons), écartées {ecartes} ; {NB} carte(s)")
PAD = tok.pad_token_id if tok.pad_token_id is not None else tok.eos_token_id

# Modèle : base + SFT v2 fusionné (référence), puis nouvelle LoRA.
modele = AutoModelForImageTextToText.from_pretrained(a.base, dtype=DT, device_map={"": DEV})
modele = PeftModel.from_pretrained(modele, a.sft, torch_device=str(DEV)).merge_and_unload()
modele.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
modele.enable_input_require_grads()
torch.manual_seed(1234)
modele = get_peft_model(modele, LoraConfig(r=RANG, lora_alpha=2 * RANG, lora_dropout=0.0, target_modules=CIBLES,
                                           task_type="CAUSAL_LM"))
params = [p for p in modele.parameters() if p.requires_grad]
for p in params:
    p.data = p.data.float()
    dist.broadcast(p.data, 0)
if RG == 0:
    modele.print_trainable_parameters()
opt = torch.optim.AdamW(params, lr=a.lr, weight_decay=0.0)
pas_total = math.ceil(len(ordre) * EPOQUES / LOT)
sched = torch.optim.lr_scheduler.LambdaLR(
    opt, lambda s: min(1.0, (s + 1) / 5) * 0.5 * (1 + math.cos(math.pi * min(s, pas_total) / pas_total)))
scaler = torch.amp.GradScaler("cuda", enabled=not a.cpu)


def logvrais(ids, n_p):
    """Log-vraisemblance moyenne par jeton de la réponse (normalisée par la longueur)."""
    L = -(-len(ids) // PALIER) * PALIER
    x = torch.tensor([ids + [PAD] * (L - len(ids))], device=DEV)
    cible = x[0, n_p:len(ids)]
    with torch.autocast(DEV.type, dtype=DT, enabled=not a.cpu):
        logits = modele(input_ids=x, logits_to_keep=L - n_p + 1).logits[0, :len(ids) - n_p].float()
    return -F.cross_entropy(logits, cible)


# Référence : LoRA désactivée, une fois pour toutes les paires (réparties entre cartes, puis rassemblées).
REF = {}
t = time.time()
modele.eval()
with torch.no_grad(), modele.disable_adapter():
    for k, i in enumerate(ordre):
        if k % NB == RG:
            ip, ir, n = donnees[i]
            REF[i] = (logvrais(ip, n).item(), logvrais(ir, n).item())
tout = [None] * NB
dist.all_gather_object(tout, REF)
for d in tout:
    REF.update(d)
modele.train()
dire(f"référence : {len(REF)} paires en {time.time() - t:.0f} s")


def repartir(groupe):
    charge, parts = [0] * NB, [[] for _ in range(NB)]
    for i in sorted(groupe, key=lambda i: -(len(donnees[i][0]) + len(donnees[i][1]))):
        r = charge.index(min(charge))
        parts[r].append(i)
        charge[r] += len(donnees[i][0]) + len(donnees[i][1])
    return parts[RG]


def paire(i, n_groupe):
    """Gradient DPO d'une paire, une séquence à la fois. Renvoie perte, marge (Δ/β), préférée gagnante, jetons."""
    ip, ir, n = donnees[i]
    rp, rr = REF[i]
    with torch.no_grad():
        lr0 = logvrais(ir, n).item()
    lp = logvrais(ip, n)
    delta = a.beta * ((lp.item() - rp) - (lr0 - rr))
    w = torch.sigmoid(torch.tensor(-delta)).item()
    scaler.scale(-(a.beta * w + a.alpha_sft) * lp / n_groupe).backward()
    del lp
    lr1 = logvrais(ir, n)
    scaler.scale(a.beta * w * lr1 / n_groupe).backward()
    perte = -F.logsigmoid(torch.tensor(delta)).item()
    return perte, delta / a.beta, float(delta > 0), len(ip) + len(ir), (lr1.item() - rr)


def pas_entrainement(groupe):
    s = torch.zeros(6, dtype=torch.float64)
    for i in repartir(groupe):
        perte, marge, gagne, n, dr = paire(i, len(groupe))
        s += torch.tensor([perte, marge, gagne, 1.0, float(n), dr], dtype=torch.float64)
    for p in params:
        if p.grad is None:
            p.grad = torch.zeros_like(p.data)
    if NB > 1:
        plats = torch.cat([p.grad.reshape(-1) for p in params])
        dist.all_reduce(plats)
        k = 0
        for p in params:
            p.grad.copy_(plats[k:k + p.numel()].view_as(p.grad))
            k += p.numel()
        del plats
    scaler.unscale_(opt)
    torch.nn.utils.clip_grad_norm_(params, 1.0)
    scaler.step(opt)
    scaler.update()
    opt.zero_grad(set_to_none=True)
    sched.step()
    s = s.to(DEV)
    if NB > 1:
        dist.all_reduce(s)
    s = s.cpu().tolist()
    nb = max(s[3], 1.0)
    return {"perte": s[0] / nb, "marge": s[1] / nb, "précision": s[2] / nb, "jetons": int(s[4]),
            "écart_rejetée": s[5] / nb}


def sauver(chemin, k, pas):
    if RG == 0:
        torch.save({"lora": get_peft_model_state_dict(modele), "opt": opt.state_dict(), "sched": sched.state_dict(),
                    "scaler": scaler.state_dict(), "k": k, "pas": pas}, chemin + ".tmp")
        os.replace(chemin + ".tmp", chemin)
    dist.barrier()


def charger(chemin):
    etat = torch.load(chemin, map_location=DEV, weights_only=False)
    set_peft_model_state_dict(modele, etat["lora"])
    for p in params:
        p.data = p.data.float()
    opt.load_state_dict(etat["opt"])
    sched.load_state_dict(etat["sched"])
    scaler.load_state_dict(etat["scaler"])
    return etat["k"], etat["pas"]


# Une liste de groupes par époque, ordre remélangé à chaque époque (graine fixe) ; pas_total en tient compte.
groupes = []
for e in range(EPOQUES):
    o = ordre[:] if e == 0 else random.Random(100 + e).sample(ordre, len(ordre))
    groupes += [o[k:k + LOT] for k in range(0, len(o), LOT)]
pas_total = len(groupes)
reprise = os.path.join(a.sortie, "reprise.pt")

if a.mode == "essai":
    res = {"cartes": NB, "paires": len(ordre), "jetons": jetons, "pas_total": pas_total, "mesures": []}
    paliers = [1024, 2048] if a.cpu else [4096, 6144, 8192]
    for lim in paliers:
        cand = [i for i in ordre if max(len(donnees[i][0]), len(donnees[i][1])) <= lim]
        if not cand:
            continue
        i = max(cand, key=lambda i: max(len(donnees[i][0]), len(donnees[i][1])))
        if not a.cpu:
            torch.cuda.reset_peak_memory_stats(DEV)
            torch.cuda.synchronize(DEV)
        t = time.time()
        try:
            perte, marge, _, n, _ = paire(i, 1)
            if not a.cpu:
                torch.cuda.synchronize(DEV)
            m = {"palier": lim, "jetons_paire": n, "secondes": round(time.time() - t, 1), "mém_Go": round(mem(), 2),
                 "perte": round(perte, 4)}
        except torch.OutOfMemoryError:
            m = {"palier": lim, "erreur": "mémoire GPU insuffisante"}
        opt.zero_grad(set_to_none=True)
        gc.collect()
        if not a.cpu:
            torch.cuda.empty_cache()
        m["carte"] = RG
        tout = [None] * NB
        dist.all_gather_object(tout, m)
        res["mesures"] += tout
        dire(json.dumps(tout, ensure_ascii=False))
        if any("erreur" in x for x in tout):
            break
    if not any("erreur" in x for x in res["mesures"]):
        if not a.cpu:
            torch.cuda.reset_peak_memory_stats(DEV)
        t, total, suivi = time.time(), 0, []
        for g in groupes[:4]:
            r = pas_entrainement(g)
            suivi.append({k: round(v, 4) for k, v in r.items()})
            total += r["jetons"]
        duree = time.time() - t
        sauver(reprise, 4 * LOT, 4)
        avant = [p.detach().clone() for p in params[:3]]
        k, pas = charger(reprise)
        ok = all(torch.equal(x, p.detach()) for x, p in zip(avant, params[:3])) and (k, pas) == (4 * LOT, 4)
        mems = [None] * NB
        dist.all_gather_object(mems, round(mem(), 2))
        res["pas"] = {"suivi": suivi, "secondes": round(duree), "jetons_par_s": round(total / duree),
                      "mém_Go_par_carte": mems, "reprise_relue": ok,
                      "heures_estimées": round(jetons / (total / duree) / 3600, 2)}
        dire(json.dumps(res["pas"], ensure_ascii=False))
    if RG == 0:
        json.dump(res, open(os.path.join(a.sortie, "essai.json"), "w"), ensure_ascii=False, indent=1)
    dist.destroy_process_group()
    raise SystemExit(0)

k_debut, pas = 0, 0
if a.reprise and os.path.exists(a.reprise):
    k_debut, pas = charger(a.reprise)
    dire(f"reprise au pas {pas} (paire {k_debut})")
journal = open(os.path.join(a.sortie, "entrainement.log"), "a") if RG == 0 else None
t0 = time.time()
pertes_recentes = []
for g_num, g in enumerate(groupes):
    if (g_num + 1) * LOT <= k_debut:
        continue
    r = pas_entrainement(g)
    pas += 1
    ligne = (f"pas {pas}/{pas_total} perte {r['perte']:.4f} marge {r['marge']:+.4f} précision {r['précision']:.2f} "
             f"écart_rejetée {r['écart_rejetée']:+.4f} lr {sched.get_last_lr()[0]:.2e} jetons {r['jetons']} "
             f"{time.time() - t0:.0f} s mém {mem():.1f} Go")
    dire(ligne)
    if journal:
        journal.write(ligne + "\n")
        journal.flush()
    if pas % 10 == 0 and not a.cpu:
        gc.collect()
        torch.cuda.empty_cache()
    fin_session = time.time() - T0 > a.heures_max * 3600
    if pas % SAUVEGARDE == 0 or fin_session or pas == pas_total:
        sauver(reprise, (g_num + 1) * LOT, pas)
    pertes_recentes = (pertes_recentes + [r["perte"]])[-5:]
    if a.seuil_mi and pas == pas_total // 2 and sum(pertes_recentes) / len(pertes_recentes) > a.seuil_mi:
        dire(f"ARRÊT à mi-parcours : perte moyenne {sum(pertes_recentes) / len(pertes_recentes):.4f} > {a.seuil_mi}")
        if RG == 0:
            json.dump({"pas": pas, "pertes": pertes_recentes, "seuil": a.seuil_mi},
                      open(os.path.join(a.sortie, "arret.json"), "w"))
        break
    if fin_session and pas < pas_total:
        dire(f"INCOMPLET : arrêt avant la limite de session, au pas {pas}/{pas_total}")
        break
if pas == pas_total and RG == 0:
    modele.save_pretrained(os.path.join(a.sortie, "adaptateur-dpo"))
    json.dump({"pas": pas, "pas_total": pas_total, "paires": len(ordre), "jetons": jetons, "écartés": ecartes,
               "beta": a.beta, "lr": a.lr, "époques": EPOQUES, "alpha_sft": a.alpha_sft}, open(os.path.join(a.sortie, "fini.json"), "w"), ensure_ascii=False)
    dire("FIN de la DPO")
dist.destroy_process_group()
