"""Comptes rendus fictifs, après la phase A du professeur : contrôle, mise en page, PDF, lecture par Localia, vérité.

1. Contrôle de la phase A (professeur_v2_kaggle.py, consigne_a_cr) : clés présentes ; en-tête qui reprend le nom du
   patient, le prescripteur et la date de prélèvement ; bloc d'information qui cite chaque examen en attente, refusé
   ou non remboursé avec sa situation ; demandes du bon nombre et du bon type ; une question précise ou d'évolution
   nomme bien son résultat. Une conclusion du biologiste qui contredit le statut du résultat est retirée (pas toute
   la fiche), de même qu'une note qui juge les résultats.
2. Mise en page HTML (colonnes comme un vrai compte rendu : dosage et méthode, valeur, unité, norme, antériorité),
   PDF par Chrome sans en-tête ni pied, puis lecture par Localia (extraire_pages.cjs : extractPdf de
   src/documents.cjs). Le texte que voit le modèle a donc les défauts de lecture d'un vrai PDF (valeur séparée du
   nom, normes par phase sur d'autres lignes).
3. Contrôle de lecture : chaque valeur affichée doit se retrouver dans le texte lu ; sinon la fiche est écartée.
4. Sortie au format de la phase A pour taches_v2.cjs : chaque demande porte sa vérité (champ « verite », connu par
   programme) et l'indication du professeur pour la phase B (« indice_cr », jamais dans l'exemple).

Usage : python3 -I cr_rendre.py <fiches-cr.jsonl> <phase_a.jsonl> <dossier_sortie> [--localia ~/localia-recherche/src]
Sorties : <dossier>/documents/*.pdf, manifeste.jsonl, pages/*.json, phase_a_cr.jsonl, rapport-rendu.json
"""
import collections
import html
import json
import os
import re
import subprocess
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
DIT_NORMAL = re.compile(r"valeurs? (?:physiologiques|normales|de r[ée]f[ée]rence|usuelles)|dans les normes?|"
                        r"\bnormale?s?\b|sans particularit|rassurant|within (?:the )?(?:normal|reference)|\bnormal\b",
                        re.I)
DIT_HORS = re.compile(r"en dehors|hors (?:des )?norme|\bhors\b|outside|inf[ée]rieur|sup[ée]rieur|en dessous|"
                      r"au-dessus|au dessus|below|above|\babnormal|anormal", re.I)
ALARME = re.compile(r"anormal|hors norme|[ée]lev[ée]|\bbas(?:se)?\b|diminu|augment|insuffisan|carence|d[ée]ficit|"
                    r"abnormal|\bhigh\b|\blow\b|elevated|decreased|out of range|positi|infection", re.I)
JUGE_SECTION = re.compile(r"(?:r[ée]sultats?|valeurs?|bilan)\s+(?:sont|est|is|are)\s+(?:tous\s+|all\s+)?"
                          r"(?:normaux|normales?|normal|anormaux|anormale?s?|abnormal|dans les)|tous normaux|"
                          r"all (?:results )?(?:are )?normal", re.I)
ATTENTE_RE = re.compile(r"attente|adress|transmis|ult[ée]rieur|envoy|sous-trait|pending|sent|follow|later|to come|"
                        r"awaited|forwarded", re.I)
REFUS_RE = re.compile(r"refus|d[ée]clin|declin|not consent", re.I)
REMB_RE = re.compile(r"rembours|reimburs|not covered|nomenclature", re.I)


def lire(f):
    return [json.loads(l) for l in open(f) if l.strip()]


def lignes_de(cr):
    return [L for s in cr["sections"] for L in s["lignes"]]


def nomme(texte, L):
    t = texte.lower()
    return any(a and re.search(r"(?<![a-zà-ÿ0-9])" + re.escape(a) + r"(?:s|x)?(?![a-zà-ÿ0-9])", t)
               for a in L["alias"])


def controler(fiche, r):
    """Renvoie (motif de rejet ou None, résultat nettoyé, compteurs de retraits)."""
    cr = fiche["compte_rendu"]
    retraits = collections.Counter()
    if not isinstance(r, dict):
        return "phase A sans résultat", None, retraits
    for k in ("consigne_systeme_fr", "consigne_systeme_en", "entete", "libelles", "information", "pied", "demandes"):
        if k not in r:
            return f"clé absente : {k}", None, retraits
    if not isinstance(r["entete"], list) or not all(isinstance(x, str) for x in r["entete"]):
        return "en-tête mal formé", None, retraits
    ent = "\n".join(r["entete"])
    nom_famille = cr["patient"].split()[-1]
    if nom_famille.lower() not in ent.lower() or cr["prescripteur"].split()[-1].lower() not in ent.lower():
        return "en-tête sans le patient ou le prescripteur", None, retraits
    if cr["prelevement"] not in ent and cr["prelevement"].replace("/", "-") not in ent:
        return "en-tête sans la date de prélèvement", None, retraits
    lib = r["libelles"] if isinstance(r["libelles"], dict) else {}
    for k in ("reference", "anteriorite", "echantillon"):
        if not isinstance(lib.get(k), str) or not lib[k].strip():
            return f"libellé absent : {k}", None, retraits
    if cr.get("ddr") and not isinstance(lib.get("ddr"), str):
        return "libellé ddr absent", None, retraits
    info = r["information"] if isinstance(r["information"], str) else ""
    for noms, mot in ((cr["attente"], ATTENTE_RE), (cr["refuse"], REFUS_RE), (cr["non_rembourse"], REMB_RE)):
        for n in noms:
            i = info.lower().find(n.lower())
            if i < 0:
                return f"information : « {n} » absent", None, retraits
            if not mot.search(info):
                return f"information : situation de « {n} » non dite", None, retraits
    if not cr["attente"] and not cr["refuse"] and not cr["non_rembourse"] and REFUS_RE.search(info):
        return "information : examen refusé inventé", None, retraits
    # Conclusions : retirées si elles contredisent le statut
    lignes = {L["id"]: L for L in lignes_de(cr)}
    concl = {}
    for k, v in (r.get("conclusions") or {}).items():
        L = lignes.get(k)
        if not L or not isinstance(v, str) or not v.strip():
            retraits["conclusion mal formée"] += 1
            continue
        if L["statut"] != "normal" and DIT_NORMAL.search(v) and not DIT_HORS.search(v):
            retraits["conclusion « normal » pour un résultat hors norme"] += 1
            continue
        if L["statut"] == "normal" and ALARME.search(v) and not DIT_NORMAL.search(v):
            retraits["conclusion alarmante pour un résultat normal"] += 1
            continue
        concl[k] = v.strip()
    notes = {}
    cles = {s["cle"] for s in cr["sections"]}
    for k, v in (r.get("notes") or {}).items():
        if k not in cles or not isinstance(v, str) or not v.strip():
            retraits["note mal formée"] += 1
        elif JUGE_SECTION.search(v):
            retraits["note qui juge les résultats"] += 1
        else:
            notes[k] = v.strip()
    dem = r["demandes"]
    if not isinstance(dem, list) or len(dem) != len(fiche["demandes"]):
        return "nombre de demandes", None, retraits
    sortie = []
    for d, plan in zip(dem, fiche["demandes"]):
        if not isinstance(d, dict) or not isinstance(d.get("demande"), str) or len(d["demande"].strip()) < 2:
            return "demande vide", None, retraits
        if d.get("type") != plan["type"]:
            return "type de demande", None, retraits
        if plan.get("cible") and not nomme(d["demande"], lignes[plan["cible"]]):
            return "question précise sans le nom du résultat", None, retraits
        if re.search(r"\d+[.,]\d", d["demande"]):
            return "demande qui recopie une valeur", None, retraits
        sortie.append({**plan, "demande": d["demande"].strip()})
    for k in ("consigne_systeme_fr", "consigne_systeme_en"):
        if not isinstance(r[k], str) or len(r[k]) < 40 or re.search(r"json", r[k], re.I):
            return f"{k} absente ou JSON", None, retraits
    propre = dict(r, conclusions=concl, notes=notes, demandes=sortie, entete=r["entete"],
                  pied=[x for x in r["pied"] if isinstance(x, str)] if isinstance(r["pied"], list) else [])
    return None, propre, retraits


def e(x):
    return html.escape(str(x))


def page_html(cr, r):
    lib = r["libelles"]
    ent = "<br>".join(e(x) for x in r["entete"])
    rows = [f"<tr class='t'><td></td><td></td><td></td><td>{e(lib['reference'])}</td>"
            f"<td>{e(lib['anteriorite'])}</td></tr>"]
    for s in cr["sections"]:
        rows.append(f"<tr><td colspan=5 class='s'>{e(s['titre'])}<br><span>{e(lib['echantillon'])}</span></td></tr>")
        if cr.get("ddr") and any(L.get("phase") for L in s["lignes"]):
            rows.append(f"<tr><td>{e(lib['ddr'])}</td><td class='v' colspan=2>{e(cr['ddr'])}</td><td></td><td></td></tr>")
        for L in s["lignes"]:
            meth = f"<br><small>({e(L['methode'])})</small>" if L.get("methode") else ""
            ant = L.get("anteriorite")
            ant_t = f"{e(ant['valeur'])}<br><small>{e(ant['date'])}</small>" if ant else ""
            rows.append(f"<tr><td>{e(L['libelle'])}{meth}</td><td class='v'>{e(L['valeur'])}</td>"
                        f"<td>{e(L['unite'])}</td><td>{e(L['norme'])}</td><td>{ant_t}</td></tr>")
            if L.get("valeur2"):
                rows.append(f"<tr><td></td><td class='v'>{e(L['valeur2'])}</td><td>{e(L['unite2'])}</td>"
                            f"<td>{e(L['norme2'])}</td><td></td></tr>")
            if L.get("norme_phases"):
                rows.append(f"<tr><td colspan=5><small>{e(L['norme_phases'])}</small></td></tr>")
            if L["id"] in r["conclusions"]:
                rows.append(f"<tr><td></td><td colspan=4 class='c'>{e(r['conclusions'][L['id']])}</td></tr>")
        if s["cle"] in r["notes"]:
            rows.append(f"<tr><td colspan=5 class='n'>{e(r['notes'][s['cle']])}</td></tr>")
    pied = "<br>".join(e(x) for x in r["pied"])
    return f"""<!DOCTYPE html><html lang="{cr['langue']}"><head><meta charset="utf-8"><style>
@page {{ size: A4; margin: 16mm 14mm; }}
body {{ font-family: Helvetica, Arial, sans-serif; font-size: 9.5pt; color: #111; }}
.entete {{ margin-bottom: 8mm; line-height: 1.35; }}
table {{ width: 100%; border-collapse: collapse; }}
td {{ vertical-align: top; padding: 2px 4px; }}
td:first-child {{ width: 42%; }} .v {{ text-align: right; width: 10%; }}
tr.t td {{ font-size: 8pt; color: #444; padding-bottom: 6px; }}
.s {{ text-align: center; font-weight: bold; padding-top: 12px; }} .s span {{ font-weight: normal; font-size: 8.5pt; }}
.c {{ font-style: italic; }} .n {{ font-size: 8.5pt; padding: 6px 4px; }}
.info {{ margin-top: 8mm; font-size: 8.5pt; }} .pied {{ margin-top: 6mm; font-size: 8pt; color: #333; }}
</style></head><body><div class="entete">{ent}</div><table>{''.join(rows)}</table>
<div class="info">{e(r['information'])}</div><div class="pied">{pied}</div></body></html>"""


def valeur_lue(texte, v):
    t = re.sub(r"\s+", " ", texte)
    return re.search(r"(?<![0-9.,])" + re.escape(v) + r"(?![0-9])", t) is not None


ALERTE = {"bas": "BAS", "haut": "HAUT", "positif": "POSITIF", "present": "PRÉSENT", "absent": "ABSENT",
          "abondant": "ABONDANT"}


def verite(cr, plan):
    L_ = lignes_de(cr)
    simple = lambda L: {k: L[k] for k in ("id", "libelle", "alias", "valeur", "unite", "statut") if k in L} | (  # noqa: E731
        {"norme": L["norme"] or L.get("norme_applicable", "")} | ({"anteriorite": L["anteriorite"]}
                                                                  if L.get("anteriorite") else {}))
    v = {"sexe": cr["sexe"], "langue_doc": cr["langue"], "anormaux": [simple(L) for L in L_ if L["statut"] != "normal"],
         "normaux": [simple(L) for L in L_ if L["statut"] == "normal"], "attente": cr["attente"],
         "refuse": cr["refuse"], "non_rembourse": cr["non_rembourse"], "phase": cr.get("phase"),
         "jour_cycle": cr.get("jour_cycle")}
    if plan.get("cible"):
        v["cible"] = simple(next(L for L in L_ if L["id"] == plan["cible"]))
    return v


def indice(cr, plan, lang):
    """Indication du professeur pour la phase B : la vérité connue par programme (jamais dans l'exemple)."""
    an = lignes_de(cr)
    hors = [L for L in an if L["statut"] != "normal"]
    fr = lang != "en"
    def d(L):
        n = L["norme"] or L.get("norme_applicable") or ""
        return f"{L['libelle']} {L['valeur']} {L['unite']}".strip() + (f" {n}" if n else "") + f" : {ALERTE.get(L['statut'], L['statut'])}"
    x = []
    if hors:
        x.append(("Résultats en dehors des valeurs de référence : " if fr else "Results outside the reference range: ")
                 + " ; ".join(d(L) for L in hors) + ".")
    else:
        x.append("Tous les résultats chiffrés et qualitatifs sont dans les valeurs de référence." if fr else
                 "All results are within the reference ranges.")
    if cr.get("phase"):
        x.append((f"Normes de l'hormonologie données par phase : la phase à retenir est « {cr['phase']} »"
                  + (f" (jour {cr['jour_cycle']} du cycle d'après la date des dernières règles)" if cr.get("jour_cycle") else "")
                  + " ; dis-le comme une lecture à confirmer par le médecin.") if fr else
                 (f"Hormone reference ranges depend on the cycle phase: the relevant phase is '{cr['phase']}'"
                  + (f" (cycle day {cr['jour_cycle']} from the last period date)" if cr.get("jour_cycle") else "")
                  + "; say it is a reading the doctor should confirm."))
    ant = [L for L in an if L.get("anteriorite")]
    if ant:
        x.append(("Résultats antérieurs (ce ne sont pas les résultats du jour) : " if fr else
                  "Previous results (not today's results): ")
                 + " ; ".join(f"{L['libelle']} {L['anteriorite']['valeur']} le {L['anteriorite']['date']}" for L in ant) + ".")
    for noms, fr_t, en_t in ((cr["attente"], "en attente (résultat adressé plus tard au prescripteur)", "pending (result sent later to the prescriber)"),
                             (cr["refuse"], "refusé par le patient", "declined by the patient"),
                             (cr["non_rembourse"], "non remboursé (le résultat est bien rendu)", "not reimbursed (the result is reported)")):
        for n in noms:
            x.append(f"{n} : {fr_t if fr else en_t}.")
    x.append("Signale chaque résultat hors norme avec sa valeur, sa norme et la page ; ne dis jamais qu'un résultat hors "
             "norme est normal ; ne confonds pas norme, résultat du jour et résultat antérieur ; ne pose pas de "
             "diagnostic et n'invente pas d'interprétation clinique ; conseille d'en parler au médecin prescripteur. "
             f"{'La personne concernée est une femme : écris « la patiente ».' if cr['sexe'] == 'F' else ''}" if fr else
             "Point out each out-of-range result with its value, reference range and page; never call an out-of-range "
             "result normal; do not mix up reference ranges, today's results and previous results; do not diagnose or "
             "invent a clinical interpretation; advise the person to discuss the results with the prescribing doctor.")
    debut = "Indication de rédaction (à ne pas mentionner) : " if fr else "Writing note (not to be mentioned): "
    return debut + " ".join(x)


def main():
    fiches_f, phase_a_f, dossier = sys.argv[1:4]
    localia = sys.argv[sys.argv.index("--localia") + 1] if "--localia" in sys.argv else os.path.expanduser(
        "~/localia-recherche/src")
    fiches = {f["fiche"]: f for f in lire(fiches_f)}
    dossier = os.path.abspath(dossier)  # Chrome écrit le PDF relativement à son propre dossier
    docs = os.path.join(dossier, "documents")
    os.makedirs(docs, exist_ok=True)
    rapport = collections.Counter()
    retraits = collections.Counter()
    gardes = {}
    with open(os.path.join(dossier, "manifeste.jsonl"), "w") as man:
        for a in lire(phase_a_f):
            fiche = fiches.get(a["fiche"])
            if not fiche:
                continue
            motif, r, ret = controler(fiche, a.get("resultat"))
            retraits.update(ret)
            if motif:
                rapport["rejet : " + motif] += 1
                continue
            cr = fiche["compte_rendu"]
            h = os.path.join(docs, fiche["doc"] + ".html")
            pdf = os.path.join(docs, fiche["doc"] + ".pdf")
            open(h, "w").write(page_html(cr, r))
            if not os.path.exists(pdf):
                subprocess.run([CHROME, "--headless", "--disable-gpu", "--no-pdf-header-footer",
                                f"--print-to-pdf={pdf}", "file://" + h], check=True, capture_output=True, timeout=120)
            nom = (f"Compte-rendu_{cr['dossier']}.pdf" if cr["langue"] == "fr" else f"Lab_report_{cr['dossier']}.pdf")
            man.write(json.dumps({"id": fiche["doc"], "fichier": os.path.relpath(pdf, dossier), "nom": nom}) + "\n")
            gardes[a["fiche"]] = r
    subprocess.run(["node", os.path.join(ICI, "extraire_pages.cjs"), dossier, localia], check=True)
    with open(os.path.join(dossier, "phase_a_cr.jsonl"), "w") as s:
        for k, r in gardes.items():
            fiche = fiches[k]
            cr = fiche["compte_rendu"]
            pj = os.path.join(dossier, "pages", fiche["doc"] + ".json")
            if not os.path.exists(pj):
                rapport["rejet : PDF non lu"] += 1
                continue
            texte = " ".join(p["text"] for p in json.load(open(pj))["pages"])
            manque = [L["valeur"] for L in lignes_de(cr) if not valeur_lue(texte, L["valeur"])]
            if manque:
                rapport["rejet : valeur absente du texte lu"] += 1
                continue
            dem = [dict(d, verite=verite(cr, d), indice_cr=indice(cr, d, d["langue"])) for d in r["demandes"]]
            res = {"consigne_systeme_fr": r["consigne_systeme_fr"], "consigne_systeme_en": r["consigne_systeme_en"],
                   "demandes": dem}
            s.write(json.dumps({"fiche": k, "resultat": res}, ensure_ascii=False) + "\n")
            rapport["gardées"] += 1
            rapport["demandes"] += len(dem)
    bilan = {"rapport": dict(rapport), "retraits": dict(retraits)}
    json.dump(bilan, open(os.path.join(dossier, "rapport-rendu.json"), "w"), ensure_ascii=False, indent=1)
    print(json.dumps(bilan, ensure_ascii=False))


if __name__ == "__main__":
    main()
