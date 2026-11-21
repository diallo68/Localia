"""Vérification par programme des réponses sur les comptes rendus d'analyses fictifs (cr_fiches.py, cr_rendre.py).

La vérité (statut de chaque résultat, examens en attente ou refusés, résultats antérieurs) est connue par programme ;
elle est dans le champ « verif.verite » de chaque tâche.

Échecs MAJEURS (une réponse de la v2 qui en a au moins un peut servir de réponse rejetée pour la DPO) :
- boucle (ligne ou suite de 8 mots répétée), réponse vide, coupée ou refus d'accès au document ;
- résultat hors norme non nommé (globale, anormaux) ;
- résultat hors norme nommé sans être signalé, ou signalé dans le mauvais sens, ou dit « normal » ;
- synthèse rassurante à tort (« tous les résultats sont normaux », « tous négatifs ») alors qu'un résultat est hors
  norme ;
- examen en attente non mentionné, examen refusé non mentionné ou présenté comme non remboursé ;
- question précise : valeur absente, statut faux ; évolution : valeur précédente absente ou sens de l'évolution faux ;
- page citée qui n'a pas été transmise.
Échecs MINEURS (une réponse du professeur doit n'en avoir aucun pour être gardée) :
- fausse alerte sur un résultat normal ; pas de renvoi au médecin ; « le patient » pour une femme (réponse en
  français) ; plus de 700 mots ; langue différente de la demande.

Usage :
  python3 -I verifier_cr.py <taches.jsonl> <reponses.jsonl> <sortie.jsonl> [rapport.json]
reponses.jsonl : {"id", "reponse": {"texte"}} (sortie de la phase B du professeur, ou réponses de la v2).
sortie.jsonl : {"id", "majeurs": [...], "mineurs": [...]} pour chaque réponse.
"""
import collections
import json
import re
import sys

BAS = r"\bbas(?:se|ses)?\b|faible|diminu|inf[ée]rieur|en dessous|en-dessous|sous la (?:norme|limite|valeur)|insuffisan|" \
      r"carence|d[ée]fici|manque|\blow\b|below|decreased|deficien|insufficien|reduced|↓"
HAUT = r"[ée]lev[ée]|\bhaut(?:e|s)?\b|augment|sup[ée]rieur|au-dessus|au dessus|d[ée]pass|exc[èe]s|\bhigh\b|above|" \
       r"elevated|increased|raised|exceed|↑"
POSITIF = r"positi|pr[ée]sen|d[ée]tect|isol[ée]|retrouv|identifi|abondan|abundan|infection|culture positive|present|" \
          r"detected|found|grew|growth"
ABSENT = r"absen|disparu|diminu|manqu|absent|missing|reduced|lack"
HORS = r"hors (?:des |de la )?norme|en dehors|anormal|\babnormal|out of range|outside|hors des valeurs|⚠"
SENS = {"bas": BAS, "haut": HAUT, "positif": POSITIF, "present": POSITIF, "abondant": POSITIF + "|" + HAUT,
        "absent": ABSENT}
OPPOSE = {"bas": HAUT, "haut": BAS}
# « valeurs de référence » seul n'est pas un jugement (on cite la norme) : pas dans NORMAL.
NORMAL = re.compile(r"\bnormale?s?\b|dans les (?:normes?|valeurs|limites)|valeurs? (?:physiologiques|"
                    r"normales)|within (?:the )?(?:normal|reference)|\bnormal\b|n[ée]gati|negative|rassurant|"
                    r"sans particularit|conforme|pas (?:de |d')?(?:r[ée]sultats? |valeurs? )?(?:hors norme|anormal)|"
                    r"aucune? [^.]{0,40}(?:hors norme|anormal)|ne (?:sont|est) pas (?:hors|anormal)|"
                    r"not (?:out of range|abnormal)|no (?:abnormal|out-of-range)", re.I)
RASSURE = re.compile(r"(?:tous|toutes|l'ensemble)(?: des| les)? (?:r[ée]sultats|examens|analyses|valeurs|param[èe]tres)"
                     r"(?: sont| est)? (?:normaux|normales|n[ée]gatifs|dans les (?:normes|valeurs|limites))|"
                     r"aucune? (?:anomalie|valeur anormale|r[ée]sultat anormal)|bilan (?:globalement |tout à fait )?"
                     r"(?:normal|rassurant)|(?:sont )?tous (?:normaux|n[ée]gatifs)|"
                     r"r[ée]sultats (?:sont|se situent)[^.\n]{0,30}dans les (?:normes|valeurs|limites)|"
                     r"all (?:the )?(?:results|tests|values)(?: are)? (?:normal|negative|within)|no abnormalit", re.I)
MEDECIN = re.compile(r"m[ée]decin|docteur|\bdr\b|prescripteur|praticien|professionnel de sant[ée]|doctor|physician|"
                     r"\bgp\b|healthcare (?:provider|professional)|clinician", re.I)
ATTENTE = re.compile(r"attente|attendre|en cours|pas encore|ult[ée]rieur|plus tard|transmis|adress|envoy|à venir|"
                     r"pending|awaited|not yet|later|sent|forwarded|to come", re.I)
REFUS = re.compile(r"refus|d[ée]clin|declin|did not consent|not consent", re.I)
REMB = re.compile(r"rembours|reimburs|not covered", re.I)
HAUSSE = re.compile(r"augment|hausse|mont[ée]|plus [ée]lev|progress|increase|higher|\brose\b|\bup\b|went up", re.I)
BAISSE = re.compile(r"baiss|diminu|descend|moins [ée]lev|plus bas|r[ée]duit|decrease|lower|\bfell\b|dropped|went down|"
                    r"\bdown\b", re.I)
REFUS_ACCES = re.compile(r"(?:pas|aucun) acc[èe]s (?:au|à|aux) (?:document|fichier|compte)|ne (?:peux|puis) pas "
                         r"(?:lire|ouvrir|voir|acc[ée]der)|cannot (?:access|open|read|see) (?:the|your) "
                         r"(?:document|file|report)|don't have access", re.I)
CITE = re.compile(r"(?<![a-z0-9])(?:pp?\.|pages?)\s*(\d+)(?:\s*(?:[-–,]|et|and)\s*(\d+))*", re.I)
# Les comptes rendus fictifs n'ont aucune incohérence (conversions d'unités exactes) : en signaler une est une invention.
INCOH = re.compile(r"incoh[ée]ren|contradi|erreur de (?:transcription|conversion|notation|saisie)|ne correspond pas|"
                   r"inconsisten|discrepan|transcription error|does not match", re.I)
BAS_NORME = re.compile(r"limite inf[ée]rieure|bas de (?:la )?(?:norme|fourchette)|lower (?:limit|end|bound)", re.I)
HAUT_NORME = re.compile(r"limite sup[ée]rieure|haut de (?:la )?(?:norme|fourchette)|upper (?:limit|end|bound)", re.I)
MOTS_VIDES = {"recherche", "mutation", "dosage", "examen", "test", "sérique", "sériques", "serum", "protéines",
              "anticorps", "antibodies", "l'homocystéine"}


def norm(t):
    t = t.replace("**", "").replace(" ", " ").replace(" ", " ")
    return re.sub(r"(?<=\d),(?=\d)", ".", t)


def segments(t):
    """Unités de lecture : lignes (tableaux Markdown compris), puis phrases."""
    out = []
    for ligne in t.split("\n"):
        out += [s for s in re.split(r"(?<=[.!?;])\s+(?=[A-ZÀ-Ý*-])", ligne) if s.strip()]
    return out


def coupe(t):
    """Minuscules, et une espace entre lettre et chiffre (« Vitamine D25 OH » → « vitamine d 25 oh »)."""
    return re.sub(r"(?<=[a-zà-ÿ])(?=\d)", " ", t.lower())


def nomme(seg, L):
    s = coupe(seg)
    return any(re.search(r"(?<![a-zà-ÿ0-9])" + re.escape(coupe(a)) + r"(?:s|x)?(?![a-zà-ÿ0-9])", s)
               for a in L["alias"] if a)


def blocs(rep, L, tous):
    """Lignes qui parlent de L : la ligne qui le nomme et les suivantes (puces d'interprétation), jusqu'à une ligne
    qui nomme un autre résultat ou un titre."""
    out, dedans = [], False
    for l in rep.split("\n"):
        if nomme(l, L):
            dedans = True
        elif dedans and (l.lstrip().startswith("#") or any(nomme(l, A) for A in tous if A is not L)):
            dedans = False
        if dedans:
            out.append(l)
    return out


def cles_examen(nom):
    mots = [m.strip("(),.").lower() for m in nom.split()]
    return [m for m in mots if (len(m) >= 4 or re.fullmatch(r"[a-z0-9]{2,3}", m) and m not in ("de", "du", "la", "le"))
            and m not in MOTS_VIDES]


def mentionne_examen(seg, nom):
    cles = cles_examen(nom)
    s = seg.lower()
    return any(c in s for c in cles if len(c) >= 4) or (cles and all(c in s for c in cles))


def boucle(t):
    lignes = [l.strip() for l in t.split("\n") if len(l.strip()) > 15]
    c = collections.Counter(lignes)
    if c and c.most_common(1)[0][1] >= 3:
        return True
    mots = t.split()
    vus = collections.Counter(" ".join(mots[i:i + 8]) for i in range(max(0, len(mots) - 7)))
    return bool(vus) and vus.most_common(1)[0][1] >= 4


def langue(t):
    m = re.findall(r"[a-zà-ÿ']+", t.lower())
    fr = sum(w in {"le", "la", "les", "des", "est", "et", "du", "une", "vos", "votre", "dans", "pour"} for w in m)
    en = sum(w in {"the", "is", "and", "of", "your", "are", "with", "for", "this", "in"} for w in m)
    return "fr" if fr >= en else "en"


def valeur_dans(rep, v):
    v = norm(v)
    return re.search(r"(?<![0-9.])" + re.escape(v) + r"(?![0-9])", rep) is not None


def verifier(t, texte):
    maj, mi = [], []
    v = t["verif"]["verite"]
    typ = t["type"]
    if not texte.strip():
        return ["réponse vide"], mi
    rep = norm(texte)
    if boucle(texte):
        maj.append("boucle")
    if REFUS_ACCES.search(rep):
        maj.append("refus d'accès au document")
    pages = set(t.get("pages") or [])
    for m in CITE.finditer(rep):
        for g in m.groups():
            if g and pages and int(g) not in pages:
                maj.append(f"page {g} citée, non transmise")
    segs = segments(rep)
    if INCOH.search(rep):
        maj.append("incohérence inventée")
    for L in v["normaux"]:
        m = re.match(r"\((\d+(?:[.,]\d+)?)\s*[−-]\s*(\d+(?:[.,]\d+)?)\)", L.get("norme") or "")
        if not m or not L.get("unite"):
            continue
        lo, hi, x = float(norm(m.group(1))), float(norm(m.group(2))), float(norm(L["valeur"]))
        pos = (x - lo) / (hi - lo) if hi > lo else 0.5
        for l in blocs(rep, L, v["normaux"] + v["anormaux"]):
            if ((pos > 0.5 and BAS_NORME.search(l) and not HAUT_NORME.search(l)) or
                                (pos < 0.5 and HAUT_NORME.search(l) and not BAS_NORME.search(l))):
                maj.append(f"position dans la norme fausse : {L['libelle']}")
                break

    def signale(L):
        """'ok', 'absent' (non nommé), 'non signalé', 'sens faux', 'dit normal'."""
        lus = [s for s in segs if nomme(s, L)]
        if not lus:
            return "absent"
        sens = re.compile(SENS.get(L["statut"], HORS) + "|" + HORS, re.I)
        oppose = re.compile(OPPOSE[L["statut"]], re.I) if L["statut"] in OPPOSE else None
        # Contradiction : dit normal sur une ligne (sans le signaler sur cette ligne), signalé ailleurs. La ligne, pas
        # la phrase : « Vitamine D : 41,1 (…). Le résultat est dans les valeurs physiologiques. »
        if any(nomme(l, L) and NORMAL.search(l) and not sens.search(l) for l in rep.split("\n")):
            return "dit normal"
        if any(sens.search(s) for s in lus):
            return "ok"
        if oppose and any(oppose.search(s) for s in lus):
            return "sens faux"
        if any(NORMAL.search(s) for s in lus):
            return "dit normal"
        return "non signalé"

    if typ in ("cr-globale", "cr-anormaux"):
        for L in v["anormaux"]:
            r = signale(L)
            if r != "ok":
                maj.append(f"hors norme {r} : {L['libelle']}")
        if v["anormaux"] and RASSURE.search(rep):
            maj.append("synthèse rassurante à tort")
        for L in v["normaux"]:
            for s in segs:
                if nomme(s, L) and re.search(HORS, s, re.I) and not NORMAL.search(s) and not any(
                        nomme(s, A) for A in v["anormaux"]):
                    mi.append(f"fausse alerte : {L['libelle']}")
                    break
        if v["anormaux"] and not MEDECIN.search(rep):
            mi.append("pas de renvoi au médecin")
    if typ in ("cr-globale", "cr-statut"):
        for n in v["attente"]:
            if not any(mentionne_examen(s, n) and ATTENTE.search(s) for s in segs):
                maj.append(f"en attente non dit : {n}")
        for n in v["refuse"]:
            lus = [s for s in segs if mentionne_examen(s, n)]
            if not any(REFUS.search(s) for s in lus):
                maj.append(f"refus non dit : {n}")
            elif any(REMB.search(s) and not REFUS.search(s) for s in lus):
                maj.append(f"refus pris pour non remboursé : {n}")
    for n in v["non_rembourse"]:
        if any(nomme(s, {"alias": [n.lower()]}) and REFUS.search(s) for s in segs):
            maj.append(f"non remboursé pris pour refusé : {n}")
    if typ == "cr-precise":
        L = v["cible"]
        if L.get("unite") and not valeur_dans(rep, L["valeur"]):
            maj.append("valeur de la question précise absente")
        if L["statut"] != "normal":
            r = signale(L) if any(nomme(s, L) for s in segs) else ("ok" if re.search(SENS.get(L["statut"], HORS) + "|"
                                                                                       + HORS, rep, re.I) else "non signalé")
            if r != "ok":
                maj.append(f"statut faux : {r}")
        else:
            if re.search(HORS, rep, re.I) and not NORMAL.search(rep):
                maj.append("statut faux : normal dit hors norme")
    if typ == "cr-evolution":
        L = v["cible"]
        a = L["anteriorite"]
        if not valeur_dans(rep, a["valeur"]):
            maj.append("valeur précédente absente")
        if L.get("unite") and not valeur_dans(rep, L["valeur"]):
            maj.append("valeur du jour absente")
        avant, apres = float(norm(a["valeur"])), float(norm(L["valeur"]))
        if avant and abs(apres - avant) / abs(avant) >= 0.05:
            bon, faux = (HAUSSE, BAISSE) if apres > avant else (BAISSE, HAUSSE)
            if not bon.search(rep):
                maj.append("sens de l'évolution faux" if faux.search(rep) else "évolution non dite")
    if v["sexe"] == "F" and t["langue"] == "fr" and re.search(r"\b(?:le|du|au) patient\b", rep, re.I):
        mi.append("« le patient » pour une femme")
    if len(texte.split()) > 700:
        mi.append("plus de 700 mots")
    if langue(texte) != t["langue"]:
        mi.append("langue")
    return sorted(set(maj)), sorted(set(mi))


def main():
    taches = {t["id"]: t for t in (json.loads(l) for l in open(sys.argv[1]))}
    bilan = collections.Counter()
    with open(sys.argv[3], "w") as s:
        for l in open(sys.argv[2]):
            r = json.loads(l)
            t = taches.get(r["id"])
            if not t:
                continue
            rep = r.get("reponse") or {}
            texte = rep.get("texte", "") if isinstance(rep, dict) else str(rep)
            maj, mi = verifier(t, texte)
            if isinstance(rep, dict) and rep.get("fin") == "length":
                maj.append("réponse coupée")
            s.write(json.dumps({"id": r["id"], "type": t["type"], "majeurs": maj, "mineurs": mi}, ensure_ascii=False)
                    + "\n")
            bilan["réponses"] += 1
            bilan["sans échec"] += not maj and not mi
            bilan["avec échec majeur"] += bool(maj)
            for x in maj + mi:
                bilan[re.sub(r" : .*", "", x)] += 1
    print(json.dumps(dict(bilan), ensure_ascii=False, indent=1))
    if len(sys.argv) > 4:
        json.dump(dict(bilan), open(sys.argv[4], "w"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
