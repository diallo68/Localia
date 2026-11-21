"""Dial-bowe v2, étape 5 (DPO) : tâches de correction du français (catégorie « qualite_fr » de dev et dev2).

Une phrase réelle d'un document français du SFT reçoit, par programme, UNE faute connue. La faute est aussi écrite
dans le document transmis (pages modifiées, comme une coquille du document). La vérité est donc connue par
programme : le fragment corrigé (« attendu ») doit figurer dans la réponse. Contre-exemples (plan §8, « corriger
un défaut en crée un autre ») : environ 20 % de phrases laissées intactes ; la bonne réponse dit qu'il n'y a pas de
faute.

Règles de faute (code seulement ; aucune phrase écrite par Claude, les phrases viennent des documents et les
demandes du professeur, en phase A) :
- infinitif → participe après préposition (« pour analyser » → « pour analysé ») ;
- participe → infinitif après avoir (« a montré » → « a montrer ») ;
- « à » + article → « a » (« à la » → « a la ») ;
- « est » → « et » après il, elle, ce, cela, qui (« il est » → « il et ») ;
- pluriel perdu après déterminant pluriel (« les entreprises » → « les entreprise ») ;
- accord du participe perdu après être (« sont publiées » → « sont publié ») ;
- « où » → « ou » dans « là où », « d'où », « où il(s), où elle(s), où l'on ».

Usage : python3 -I fr_fautes.py <dossier_sources> <fiches_sft.jsonl,...> <sortie_fiches.jsonl> <dossier_pages_modif>
        [--n 400] [--graine 20261120]
        python3 -I fr_fautes.py controler <fiches-fautes.jsonl> <phase_a.jsonl> <phase_a_fautes.jsonl>
(controler : garde les demandes du professeur qui recopient la phrase exactement, y ajoute la vérité du programme
et l'indication réservée au professeur en phase B, « indice_cr », lue par taches_v2.cjs.)
Sorties : fiches « f-<doc> » (une demande chacune : type « correction » ou « sans_faute ») et
<dossier_pages_modif>/f-<doc>#0.json (document avec la faute).
"""
import json
import os
import random
import re
import sys

PREP = r"(?:pour|de|d'|à|sans|afin de|par)"
DET_PL = r"(?:les|des|ces|leurs|nos|vos|plusieurs|certaines|certains|nombreuses|nombreux|différentes|différents)"


def r_infinitif(p):
    for m in re.finditer(rf"\b({PREP}) ([a-zéèêàâîôûç]{{3,}})er\b", p):
        mot = m.group(2) + "er"
        if mot in ("premier", "dernier", "entier", "hier", "cher", "fier", "mer", "fer", "hiver", "laser", "cancer"):
            continue
        return m.start(), m.end(), f"{m.group(1)} {m.group(2)}é", m.group(0)
    return None


def r_participe(p):
    m = re.search(r"\b((?:[Ii]l|[Ee]lle|[Oo]n|qui|[Cc]ela|[Ii]ls|[Ee]lles|[Nn]ous|[Vv]ous|n') ?(?:a|ont|avait|avaient|avons|"
                  r"avez|aurait|auraient)) ([a-zéèêàâîôûç]{3,})é\b", p)
    if m:
        return m.start(), m.end(), f"{m.group(1)} {m.group(2)}er", m.group(0)
    return None


def r_a(p):
    m = re.search(r"(?<![\wÀ-ÿ'])à (la|l'|leur|leurs|ce|cette|ces|un|une|partir|travers|nouveau)\b", p)
    if m:
        return m.start(), m.end(), "a " + m.group(1), m.group(0)
    return None


def r_est(p):
    m = re.search(r"\b(il|elle|ce|cela|qui|on) est\b", p)
    if m:
        return m.start(), m.end(), f"{m.group(1)} et", m.group(0)
    return None


def r_pluriel(p):
    for m in re.finditer(rf"\b((?i:{DET_PL})) ([a-zéèêàâîôûç]{{3,}}[a-zéèêàâîôûç]s)\b", p):
        mot = m.group(2)
        if mot.endswith(("ss", "us", "is", "os", "as", "ès", "xs", "zs")):
            continue
        return m.start(), m.end(), f"{m.group(1)} {mot[:-1]}", m.group(0)
    return None


def r_accord(p):
    m = re.search(r"\b(sont|étaient|seront|ont été|sont été|furent) ([a-zéèêàâîôûç]{3,})(ées|és|ée)\b", p)
    if m:
        return m.start(), m.end(), f"{m.group(1)} {m.group(2)}é", m.group(0)
    return None


def r_ou(p):
    m = re.search(r"\b(là|d') ?où\b|\boù (il|ils|elle|elles|l'on)\b", p)
    if m:
        return m.start(), m.end(), m.group(0).replace("où", "ou"), m.group(0)
    return None


REGLES = {"infinitif": r_infinitif, "participe": r_participe, "a_accent": r_a, "est_et": r_est,
          "pluriel": r_pluriel, "accord": r_accord, "ou_accent": r_ou}
PHRASE = re.compile(r"(?<=[.!?])\s+(?=[A-ZÀÂÉÈÊÎÔÛÇ])")


def phrases(texte):
    for p in PHRASE.split(re.sub(r"\s+", " ", texte)):
        p = p.strip()
        n = len(p.split())
        if not (10 <= n <= 35) or not p.endswith(".") or not p[0].isupper():
            continue
        if re.search(r"[a-zà-ÿ]- [a-zà-ÿ]|https?:|@|www\.|et al|\[|\]|\{|\||…|\.\.\.|  |[A-Z]{5,}|\d{3,}|Fig\.|Tab\.", p):
            continue
        if re.search(r"(?<![\w'’])(?![aày])[a-zàâéèêîôûç](?= [a-zàâéèêîôûç])", p):
            continue  # lettre isolée : mot coupé par la lecture du PDF (« u ne », « e n »)
        if sum(c.isalpha() for c in p) / len(p) < 0.78:
            continue
        yield p


def main():
    sources, fiches_f, sortie, modif = sys.argv[1:5]
    opt = lambda k, d: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d  # noqa: E731
    n_max, rnd = int(opt("--n", "400")), random.Random(int(opt("--graine", "20261120")))
    docs = {}
    for f in fiches_f.split(","):
        for ligne in open(f, encoding="utf-8"):
            fi = json.loads(ligne)
            d = fi.get("doc") or fi["fiche"]
            if fi.get("langue_doc") == "fr" and not fi.get("compte_rendu") and not fi.get("web"):
                docs[d] = fi
    ids = sorted(docs)
    rnd.shuffle(ids)
    os.makedirs(modif, exist_ok=True)
    compte = {}
    with open(sortie, "w", encoding="utf-8") as s:
        n = 0
        for d in ids:
            if n >= n_max:
                break
            chemin = os.path.join(sources, "pages", d + ".json")
            if not os.path.exists(chemin):
                continue
            doc = json.load(open(chemin, encoding="utf-8"))
            cand = [(pg["number"], p) for pg in doc["pages"] for p in phrases(pg["text"])]
            rnd.shuffle(cand)
            sans_faute = rnd.random() < 0.2
            choix = None
            # Règle visée tirée à tour de rôle (sinon le pluriel, le plus fréquent, domine), les autres en secours.
            visee = list(REGLES)[n % len(REGLES)]
            for num, p in cand:
                if sans_faute:
                    choix = (num, p, p, None)
                    break
                regles = [(visee, REGLES[visee])]
                for nom, f in regles:
                    r = f(p)
                    if r and p.count(r[3]) == 1:
                        a, b, faux, juste = r
                        choix = (num, p[:a] + faux + p[b:], p, (nom, faux, juste))
                        break
                if choix:
                    break
            if not choix and not sans_faute:
                for num, p in cand:
                    for nom, f in rnd.sample(list(REGLES.items()), len(REGLES)):
                        r = f(p)
                        if r and p.count(r[3]) == 1:
                            a, b, faux, juste = r
                            choix = (num, p[:a] + faux + p[b:], p, (nom, faux, juste))
                            break
                    if choix:
                        break
            if not choix:
                continue
            num, fautive, correcte, regle = choix
            page = next(pg for pg in doc["pages"] if pg["number"] == num)
            if page["text"].count(correcte) != 1 and correcte not in re.sub(r"\s+", " ", page["text"]):
                continue
            fiche_id = "f-" + d
            if regle:
                texte = re.sub(r"\s+", " ", page["text"]) if correcte not in page["text"] else page["text"]
                pages = [dict(pg, text=texte.replace(correcte, fautive, 1)) if pg["number"] == num else pg
                         for pg in doc["pages"]]
                json.dump({"name": doc.get("name"), "pages": pages},
                          open(os.path.join(modif, fiche_id + "#0.json"), "w"), ensure_ascii=False)
            fi = docs[d]
            dem = ({"type": "correction", "langue": "fr", "regle": regle[0], "fautif": regle[1], "attendu": regle[2]}
                   if regle else {"type": "sans_faute", "langue": "fr"})
            s.write(json.dumps({"fiche": fiche_id, "doc": d, "domaine": fi.get("domaine"), "langue_doc": "fr",
                                "titre": fi.get("titre"), "fautes": {"page": num, "phrase": fautive,
                                                                     "correcte": correcte},
                                "demandes": [dem]}, ensure_ascii=False) + "\n")
            compte[dem.get("regle", "sans_faute")] = compte.get(dem.get("regle", "sans_faute"), 0) + 1
            n += 1
    print(json.dumps({"fiches": n, "par_règle": compte}, ensure_ascii=False))


def plat(t):
    return re.sub(r"\s+", " ", t.replace("’", "'").replace("\u00a0", " ").replace("\u202f", " ")).strip()


def controler():
    fiches_f, phase_a, sortie = sys.argv[2:5]
    fiches = {json.loads(l)["fiche"]: json.loads(l) for l in open(fiches_f, encoding="utf-8") if l.strip()}
    bilan = {"fiches": 0, "gardées": 0, "sans résultat": 0, "phrase non recopiée": 0, "type changé": 0}
    with open(sortie, "w", encoding="utf-8") as s:
        for ligne in open(phase_a, encoding="utf-8"):
            a = json.loads(ligne)
            fi = fiches.get(a["fiche"])
            if not fi:
                continue
            bilan["fiches"] += 1
            r = a.get("resultat") or {}
            dem = r.get("demandes") if isinstance(r.get("demandes"), list) else []
            if len(dem) != 1 or not isinstance(dem[0], dict) or not isinstance(dem[0].get("demande"), str):
                bilan["sans résultat"] += 1
                continue
            prog = fi["demandes"][0]
            if dem[0].get("type") != prog["type"]:
                bilan["type changé"] += 1
                continue
            if plat(fi["fautes"]["phrase"]) not in plat(dem[0]["demande"]):
                bilan["phrase non recopiée"] += 1
                continue
            if prog["type"] == "correction":
                indice = (f"Vérification par programme : la phrase citée contient une faute introduite, « {prog['fautif']} » "
                          f"au lieu de « {prog['attendu']} » (page {fi['fautes']['page']}). Corrige-la et explique "
                          "brièvement la règle ; ne signale pas d'autre faute, sauf certitude.")
            else:
                indice = (f"Vérification par programme : la phrase citée est recopiée du document sans modification "
                          f"(page {fi['fautes']['page']}). Ne signale une faute que si elle est certaine ; sinon, dis "
                          "qu'elle est correcte.")
            d = {**prog, "demande": dem[0]["demande"], "page": fi["fautes"]["page"], "indice_cr": indice}
            s.write(json.dumps({"fiche": a["fiche"], "resultat": {**r, "demandes": [d]}}, ensure_ascii=False) + "\n")
            bilan["gardées"] += 1
    print(json.dumps(bilan, ensure_ascii=False))


if __name__ == "__main__":
    controler() if sys.argv[1] == "controler" else main()
