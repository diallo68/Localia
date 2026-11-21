"""Comptes rendus d'analyses médicales FICTIFS pour la v2 (19 nov. 2026, accord de l'auteur).

Pourquoi : deux comptes rendus réels lus par la v2 dans Localia (non repris ici : données de santé nominatives) ont
montré des défauts précis : résultats hors norme présentés comme normaux ou non signalés, synthèse rassurante à tort
(« tous négatifs »), normes confondues avec les résultats (normes par phase du cycle), antériorité prise pour le
résultat du jour, examen refusé pris pour un examen non remboursé, résultats en attente oubliés, interprétation
clinique inventée, boucle de répétition.

Ce script tire au hasard (graine fixe) des comptes rendus fictifs : patient, laboratoire et médecin inventés,
dosages pris dans un catalogue (noms, unités, normes : des données), valeurs tirées par programme. Le statut de
chaque résultat (normal, bas, haut, positif, présent, en attente, refusé) est donc CONNU par programme : c'est la
vérité qui sert à vérifier les réponses (verifier_cr.py).
Provenance (provenance.md) : toutes les phrases du compte rendu (en-tête, commentaires du biologiste, notes, pied
de page), les consignes système et les demandes sont écrites par le professeur en phase A
(professeur_v2_kaggle.py, consigne_a_cr). Le programme ne fournit que les données des tableaux.

Usage : python3 -I cr_fiches.py <sortie fiches-cr.jsonl> [--nombre 300] [--graine 20261119]
"""
import datetime as dt
import json
import random
import sys

# ---------------------------------------------------------------------------------------------------------------
# Catalogue. norme : ("int", bas, haut) | ("max", haut) « < haut » | ("min", bas) « > bas » | ("qual", normal, [anormaux])
# Normes selon le sexe : dict {"F": norme, "M": norme}. dec : décimales affichées. u2 : (unité, facteur, décimales).
# pref : sens anormal le plus fréquent (« bas », « haut » ou None pour les deux).
# fr/en : nom affiché ; al_fr/al_en : autres noms reconnus dans une réponse (minuscules).
# ---------------------------------------------------------------------------------------------------------------


def A(code, fr, en, unite, norme, dec, al_fr=(), al_en=(), u2=None, pref=None, methode=""):
    return dict(code=code, fr=fr, en=en, unite=unite, norme=norme, dec=dec, al_fr=list(al_fr), al_en=list(al_en),
                u2=u2, pref=pref, methode=methode)


ECLIA = "Electrochimiluminescence (ECLIA)"
CAT = {a["code"]: a for a in [
    # Hématologie
    A("HEM", "Hématies", "Red blood cells", "T/L", {"F": ("int", 3.8, 5.2), "M": ("int", 4.3, 5.8)}, 2,
      ["globules rouges", "érythrocytes"], ["rbc", "erythrocytes"], pref="bas"),
    A("HB", "Hémoglobine", "Haemoglobin", "g/dL", {"F": ("int", 12.0, 16.0), "M": ("int", 13.0, 17.0)}, 1,
      ["hb"], ["hemoglobin", "hb"], pref="bas"),
    A("HT", "Hématocrite", "Haematocrit", "%", {"F": ("int", 37.0, 47.0), "M": ("int", 40.0, 52.0)}, 1,
      [], ["hematocrit"], pref="bas"),
    A("VGM", "Volume globulaire moyen (VGM)", "Mean corpuscular volume (MCV)", "fL", ("int", 80.0, 100.0), 1,
      ["vgm", "volume globulaire"], ["mcv"]),
    A("TCMH", "TCMH", "MCH", "pg", ("int", 27.0, 32.0), 1, ["teneur corpusculaire"], ["mean corpuscular haemoglobin"]),
    A("GB", "Leucocytes", "White blood cells", "G/L", ("int", 4.0, 10.0), 2, ["globules blancs"], ["wbc", "leukocytes"]),
    A("PNN", "Polynucléaires neutrophiles", "Neutrophils", "G/L", ("int", 1.5, 7.0), 2, ["neutrophiles"], []),
    A("LYM", "Lymphocytes", "Lymphocytes", "G/L", ("int", 1.0, 4.0), 2, [], []),
    A("PLQ", "Plaquettes", "Platelets", "G/L", ("int", 150, 400), 0, ["thrombocytes"], ["platelet count"]),
    # Biochimie
    A("GLY", "Glycémie à jeun", "Fasting glucose", "g/L", ("int", 0.70, 1.10), 2, ["glycémie", "glucose", "sucre"],
      ["glucose", "blood sugar"], u2=("mmol/L", 5.551, 2), pref="haut", methode="Hexokinase"),
    A("HBA1C", "Hémoglobine glyquée (HbA1c)", "Glycated haemoglobin (HbA1c)", "%", ("max", 6.0), 1,
      ["hba1c", "hémoglobine glyquée"], ["hba1c", "a1c"], pref="haut", methode="HPLC"),
    A("CT", "Cholestérol total", "Total cholesterol", "g/L", ("max", 2.00), 2, ["cholestérol"], ["cholesterol"],
      u2=("mmol/L", 2.586, 2), pref="haut"),
    A("HDL", "Cholestérol HDL", "HDL cholesterol", "g/L", {"F": ("min", 0.50), "M": ("min", 0.40)}, 2, ["hdl"],
      ["hdl"], pref="bas"),
    A("LDL", "Cholestérol LDL (calculé)", "LDL cholesterol (calculated)", "g/L", ("max", 1.60), 2, ["ldl"], ["ldl"],
      pref="haut"),
    A("TG", "Triglycérides", "Triglycerides", "g/L", ("max", 1.50), 2, [], [], u2=("mmol/L", 1.129, 2), pref="haut"),
    A("CREA", "Créatinine", "Creatinine", "mg/L", {"F": ("int", 5.0, 9.0), "M": ("int", 7.0, 12.0)}, 1, [], [],
      u2=("µmol/L", 8.84, 0), pref="haut", methode="Méthode enzymatique"),
    A("UREE", "Urée", "Urea", "g/L", ("int", 0.15, 0.45), 2, [], [], pref="haut"),
    A("ASAT", "ASAT (transaminases)", "AST", "UI/L", ("max", 35), 0, ["asat", "sgot", "transaminases"],
      ["ast", "sgot", "aminotransferase"], pref="haut"),
    A("ALAT", "ALAT (transaminases)", "ALT", "UI/L", {"F": ("max", 35), "M": ("max", 45)}, 0,
      ["alat", "sgpt", "transaminases"], ["alt", "sgpt", "aminotransferase"], pref="haut"),
    A("GGT", "Gamma-GT", "Gamma-GT", "UI/L", {"F": ("max", 38), "M": ("max", 55)}, 0, ["ggt", "gamma"], ["ggt"],
      pref="haut"),
    A("BILI", "Bilirubine totale", "Total bilirubin", "mg/L", ("max", 12.0), 1, ["bilirubine"], ["bilirubin"],
      pref="haut"),
    A("CRP", "Protéine C réactive (CRP)", "C-reactive protein (CRP)", "mg/L", ("max", 5.0), 1, ["crp"], ["crp"],
      pref="haut"),
    A("NA", "Sodium", "Sodium", "mmol/L", ("int", 136, 145), 0, ["natrémie"], [], ),
    A("K", "Potassium", "Potassium", "mmol/L", ("int", 3.5, 5.1), 1, ["kaliémie"], []),
    A("CL", "Chlore", "Chloride", "mmol/L", ("int", 98, 107), 0, ["chlorémie"], []),
    A("CA", "Calcium", "Calcium", "mmol/L", ("int", 2.15, 2.55), 2, ["calcémie"], []),
    A("FERR", "Ferritine", "Ferritin", "µg/L", {"F": ("int", 15, 150), "M": ("int", 30, 400)}, 0, [], [],
      pref="bas", methode=ECLIA),
    A("VITD", "Vitamine D 25 OH (D2 + D3)", "25-OH vitamin D (D2 + D3)", "nmol/L", ("int", 75.0, 150.0), 1,
      ["vitamine d", "vit d", "25 oh"], ["vitamin d", "25-oh"], u2=("ng/mL", 0.4, 1), pref="bas", methode=ECLIA),
    A("B12", "Vitamine B12", "Vitamin B12", "pg/mL", ("int", 197.0, 771.0), 1, ["b12", "cobalamine"],
      ["b12", "cobalamin"], u2=("pmol/L", 0.738, 1), pref="bas", methode=ECLIA),
    A("B9", "Folates (vitamine B9)", "Folate (vitamin B9)", "ng/mL", ("int", 4.4, 31.0), 1,
      ["folates", "vitamine b9", "acide folique", "b9"], ["folate", "folic", "b9"], u2=("nmol/L", 2.266, 1),
      pref="bas", methode=ECLIA),
    A("TSH", "TSH", "TSH", "mUI/L", ("int", 0.400, 4.000), 3, ["thyréostimuline", "tsh"],
      ["thyroid stimulating", "tsh"], methode=ECLIA),
    A("T4L", "T4 libre", "Free T4", "pmol/L", ("int", 12.0, 22.0), 1, ["t4", "thyroxine"], ["ft4", "thyroxine"],
      methode=ECLIA),
    # Hormonologie féminine : normes selon la phase du cycle (voir PHASES)
    A("FSH", "FSH", "FSH", "UI/L", "phase", 2, ["fsh", "folliculo"], ["fsh", "follicle"], methode=ECLIA),
    A("LH", "LH", "LH", "UI/L", "phase", 2, ["lh", "lutéinisante"], ["lh", "luteinizing"], methode=ECLIA),
    A("E2", "Oestradiol", "Oestradiol", "pmol/L", "phase", 1, ["oestradiol", "œstradiol", "estradiol"],
      ["estradiol", "oestradiol"], methode=ECLIA),
    A("PROG", "Progestérone", "Progesterone", "ng/mL", "phase", 2, ["progestérone"], ["progesterone"], methode=ECLIA),
    A("PRL", "Prolactine", "Prolactin", "ng/mL", ("int", 4.93, 30.50), 2, [], [], pref="haut", methode=ECLIA),
    A("TESTO", "Testostérone", "Testosterone", "ng/mL", {"F": ("int", 0.08, 0.48), "M": ("int", 2.50, 8.40)}, 2,
      [], [], methode=ECLIA),
    A("DHEAS", "Sulfate de DHEA", "DHEA sulfate", "µmol/L", {"F": ("int", 2.68, 9.23), "M": ("int", 4.34, 12.20)},
      2, ["dhea", "dhea-s", "dheas"], ["dhea", "dhea-s", "dheas"], methode=ECLIA),
    A("AMH", "Hormone anti-müllérienne (AMH)", "Anti-Müllerian hormone (AMH)", "ng/mL", ("int", 1.00, 7.00), 2,
      ["amh", "anti-müllérienne", "antimüllérienne"], ["amh", "anti-mullerian"], pref="bas", methode=ECLIA),
    # Hémostase
    A("TP", "Taux de prothrombine", "Prothrombin time (ratio)", "%", ("min", 70), 0, ["tp", "prothrombine"],
      ["prothrombin", "pt"], pref="bas"),
    A("TCA", "Ratio TCA patient / témoin", "aPTT ratio (patient / control)", "", ("max", 1.20), 2,
      ["tca", "céphaline"], ["aptt", "partial thromboplastin"], pref="haut"),
    A("FIB", "Fibrinogène", "Fibrinogen", "g/L", ("int", 2.0, 4.0), 2, [], []),
    A("DDIM", "D-dimères", "D-dimer", "ng/mL", ("max", 500), 0, ["d-dimères", "d-dimère", "ddimères"],
      ["d-dimer", "d-dimers"], pref="haut"),
    A("PC", "Protéine C (activité)", "Protein C (activity)", "%", ("int", 70.0, 140.0), 1, ["protéine c"],
      ["protein c"], pref="bas"),
    A("PS", "Protéine S (activité)", "Protein S (activity)", "%", ("int", 63.5, 149.0), 1, ["protéine s"],
      ["protein s"], pref="bas"),
    A("AT", "Antithrombine (activité)", "Antithrombin (activity)", "%", ("int", 80.0, 120.0), 1,
      ["antithrombine"], ["antithrombin"], pref="bas"),
    # Urines
    A("ULEU", "Leucocytes urinaires", "Urine leukocytes", "/mL", ("max", 10000), 0, ["leucocytes", "leucocyturie"],
      ["leukocytes", "white cells"], pref="haut"),
    A("UHEM", "Hématies urinaires", "Urine red cells", "/mL", ("max", 10000), 0, ["hématies", "hématurie"],
      ["red cells", "erythrocytes"], pref="haut"),
    A("UCULT", "Culture bactériologique (urines)", "Urine culture", "", ("qual", "neg", ["ecoli", "kleb", "ente"]), 0,
      ["culture", "e. coli", "escherichia", "klebsiella", "enterococcus"],
      ["culture", "e. coli", "escherichia", "klebsiella", "enterococcus"]),
    # Prélèvement vaginal et PCR
    A("LACTO", "Lactobacillus spp", "Lactobacillus spp", "", ("qual", "present", ["absent"]), 0,
      ["lactobacille", "lactobacillus"], ["lactobacill"]),
    A("GARD", "Gardnerella vaginalis", "Gardnerella vaginalis", "", ("qual", "absent", ["abondant"]), 0,
      ["gardnerella"], ["gardnerella"]),
    A("CANDA", "Candida albicans", "Candida albicans", "", ("qual", "absent", ["present"]), 0,
      ["candida", "levure", "mycose"], ["candida", "yeast"]),
    A("CHLAM", "Chlamydia trachomatis (PCR)", "Chlamydia trachomatis (PCR)", "", ("qual", "neg", ["pos"]), 0,
      ["chlamydia"], ["chlamydia"]),
    A("GONO", "Neisseria gonorrhoeae (PCR)", "Neisseria gonorrhoeae (PCR)", "", ("qual", "neg", ["pos"]), 0,
      ["gonorrhoeae", "gonocoque", "neisseria"], ["gonorrhoeae", "gonorrhea", "neisseria"]),
    A("TRICHO", "Trichomonas vaginalis (PCR)", "Trichomonas vaginalis (PCR)", "", ("qual", "neg", ["pos"]), 0,
      ["trichomonas"], ["trichomonas"]),
    # Sérologies
    A("VIH", "Sérologie VIH 1/2 (Ag p24 + Ac)", "HIV 1/2 serology (p24 Ag + Ab)", "", ("qual", "neg", ["pos"]), 0,
      ["vih", "sida"], ["hiv"]),
    A("HBS", "Antigène HBs (hépatite B)", "Hepatitis B surface antigen (HBsAg)", "", ("qual", "neg", ["pos"]), 0,
      ["hbs", "hépatite b"], ["hbsag", "hepatitis b"]),
    A("VHC", "Anticorps anti-VHC (hépatite C)", "Anti-HCV antibodies (hepatitis C)", "", ("qual", "neg", ["pos"]), 0,
      ["vhc", "hépatite c"], ["hcv", "hepatitis c"]),
]}

QUAL = {  # mots affichés pour les résultats qualitatifs (vocabulaire des comptes rendus)
    "fr": {"neg": "Négatif", "pos": "Positif", "present": "Présent", "absent": "Absent", "abondant": "Abondant",
           "ecoli": "Escherichia coli 10^5 UFC/mL", "kleb": "Klebsiella pneumoniae 10^5 UFC/mL",
           "ente": "Enterococcus faecalis 10^4 UFC/mL"},
    "en": {"neg": "Negative", "pos": "Positive", "present": "Present", "absent": "Absent", "abondant": "Abundant",
           "ecoli": "Escherichia coli 10^5 CFU/mL", "kleb": "Klebsiella pneumoniae 10^5 CFU/mL",
           "ente": "Enterococcus faecalis 10^4 CFU/mL"},
}

# Normes par phase du cycle (femmes réglées) et après la ménopause ; mêmes ordres de grandeur que les comptes rendus
# français courants.
PHASES = {
    "FSH": {"folliculaire": (3.5, 12.5), "ovulatoire": (4.7, 21.5), "luteale": (1.7, 7.7), "menopause": (25.8, 134.8)},
    "LH": {"folliculaire": (2.4, 12.6), "ovulatoire": (14.0, 95.6), "luteale": (1.0, 11.4), "menopause": (7.7, 58.5)},
    "E2": {"folliculaire": (114, 332), "ovulatoire": (222, 1959), "luteale": (222, 854), "menopause": (0, 505)},
    "PROG": {"folliculaire": (0, 0.19), "ovulatoire": (0.06, 4.15), "luteale": (4.12, 14.56), "menopause": (0, 0.13)},
}
NOM_PHASE = {"fr": {"folliculaire": "Phase folliculaire", "ovulatoire": "Phase ovulatoire", "luteale": "Phase lutéale",
                    "menopause": "Femmes ménopausées"},
             "en": {"folliculaire": "Follicular phase", "ovulatoire": "Ovulatory phase", "luteale": "Luteal phase",
                    "menopause": "Postmenopausal women"}}

SECTIONS = {  # titre de section : données (vocabulaire), pas des phrases
    "hemato": ("Hématologie", "Haematology"), "bioch": ("Biochimie", "Biochemistry"),
    "iono": ("Ionogramme", "Electrolytes"), "lipides": ("Bilan lipidique", "Lipid profile"),
    "vit": ("Vitamines et fer", "Vitamins and iron"), "thyro": ("Thyroïde", "Thyroid"),
    "hormo": ("Hormonologie", "Hormones"), "hemost": ("Hémostase", "Coagulation"),
    "urines": ("Examen cytobactériologique des urines", "Urine culture and microscopy"),
    "vagin": ("Prélèvement vaginal", "Vaginal swab"), "sero": ("Sérologies", "Serology"),
}

# Bilans : (nom, [(section, [codes])], réservé à ("F", "M" ou None))
BILANS = [
    ("numération et anémie", [("hemato", ["HEM", "HB", "HT", "VGM", "TCMH", "GB", "PNN", "LYM", "PLQ"]),
                               ("vit", ["FERR", "B12", "B9"])], None),
    ("diabète et lipides", [("bioch", ["GLY", "HBA1C"]), ("lipides", ["CT", "HDL", "LDL", "TG"])], None),
    ("rein et ionogramme", [("bioch", ["CREA", "UREE"]), ("iono", ["NA", "K", "CL", "CA"])], None),
    ("foie et inflammation", [("bioch", ["ASAT", "ALAT", "GGT", "BILI", "CRP"])], None),
    ("thyroïde", [("thyro", ["TSH", "T4L"])], None),
    ("vitamines", [("vit", ["VITD", "B12", "B9", "FERR"])], None),
    ("hormones féminines", [("hormo", ["FSH", "LH", "E2", "PROG", "PRL", "TESTO", "DHEAS", "AMH"])], "F"),
    ("coagulation et thrombophilie", [("hemost", ["TP", "TCA", "FIB", "DDIM", "PC", "PS", "AT"])], None),
    ("urines", [("urines", ["ULEU", "UHEM", "UCULT"])], None),
    ("prélèvement vaginal", [("vagin", ["LACTO", "GARD", "CANDA", "CHLAM", "GONO", "TRICHO"])], "F"),
    ("sérologies", [("sero", ["VIH", "HBS", "VHC"])], None),
]

# Examens qui peuvent être en attente (envoyés à un autre laboratoire) ou refusés par le patient : des noms d'examens.
ATTENTE = [("Recherche de la mutation du Facteur V Leiden", "Factor V Leiden mutation test"),
           ("Recherche de la mutation du Facteur II (20210A)", "Prothrombin (factor II 20210A) mutation test"),
           ("Électrophorèse des protéines sériques", "Serum protein electrophoresis"),
           ("Caryotype", "Karyotype"), ("Anticorps anti-phospholipides", "Antiphospholipid antibodies"),
           ("Dosage de l'homocystéine", "Homocysteine"), ("Recherche de la mutation MTHFR", "MTHFR mutation test")]

PRENOMS_F = ["Aïssatou", "Mariama", "Fatoumata", "Kadiatou", "Hawa", "Nènè", "Djénabou", "Claire", "Sophie", "Inès",
             "Amina", "Salimata", "Camille", "Rokia", "Binta", "Léa", "Yasmine", "Awa", "Nadia", "Julie"]
PRENOMS_M = ["Mamadou", "Ibrahima", "Alpha", "Ousmane", "Sékou", "Thierno", "Lansana", "Pierre", "Karim", "Moussa",
             "Boubacar", "Lucas", "Abdoulaye", "Youssouf", "Nicolas", "Amadou", "Saliou", "Thomas", "Bakary", "Omar"]
NOMS = ["DIALLO", "BAH", "SOW", "CAMARA", "KEÏTA", "CONDÉ", "SYLLA", "TOURÉ", "KOUROUMA", "BARRY", "SOUMAH",
        "MARTIN", "BERNARD", "DUBOIS", "LEROY", "MOREAU", "TRAORÉ", "KANTÉ", "FOFANA", "CISSÉ", "GIRARD", "ROUX"]
LABOS = [("Laboratoire des Acacias", "Lyon"), ("Laboratoire Saint-Exupéry", "Villeurbanne"),
         ("Laboratoire du Parc", "Grenoble"), ("Laboratoire Horizon Santé", "Conakry"),
         ("Laboratoire de la Corniche", "Conakry"), ("Laboratoire Fouta Analyses", "Labé"),
         ("Laboratoire des Tilleuls", "Nantes"), ("Laboratoire Rive Gauche", "Bordeaux"),
         ("Laboratoire Central Kindia", "Kindia"), ("Laboratoire des Platanes", "Toulouse")]
LABOS_EN = [("Riverside Pathology Laboratory", "Leeds"), ("Northgate Clinical Laboratory", "Bristol"),
            ("Harbour Medical Laboratory", "Freetown"), ("Unity Diagnostic Centre", "Accra")]


def fmt(x, dec, sep):
    s = f"{x:.{dec}f}"
    return s.replace(".", ",") if sep == "," else s


def norme_texte(n, dec, sep, u):
    k = n[0]
    if k == "int":
        return f"({fmt(n[1], dec, sep)} − {fmt(n[2], dec, sep)})"
    if k == "max":
        return f"(< {fmt(n[1], dec, sep)})"
    if k == "min":
        return f"(> {fmt(n[1], dec, sep)})"
    return ""


def statut(n, v):
    if n[0] == "int":
        return "bas" if v < n[1] else "haut" if v > n[2] else "normal"
    if n[0] == "max":
        return "haut" if v >= n[1] else "normal"
    if n[0] == "min":
        return "bas" if v <= n[1] else "normal"
    raise ValueError(n)


def tirer(rnd, n, voulu, dec):
    """Valeur dans la norme, ou hors norme (« bas » / « haut »), arrondie à l'affichage. Une valeur normale est
    parfois tirée près d'une borne (piège : la lire comme anormale)."""
    pas = 10 ** -dec
    for _ in range(200):
        if n[0] == "int":
            lo, hi = n[1], n[2]
            if voulu == "normal":
                v = rnd.uniform(lo, lo + (hi - lo) * 0.12) if rnd.random() < 0.2 else rnd.uniform(lo, hi)
            elif voulu == "bas":
                v = lo * rnd.uniform(0.45, 0.97) if lo > 0 else None
            else:
                v = hi * (rnd.uniform(1.03, 1.25) if rnd.random() < 0.6 else rnd.uniform(1.25, 3.0))
        elif n[0] == "max":
            hi = n[1]
            v = (hi * rnd.uniform(0.15, 0.95) if voulu == "normal"
                 else hi * (rnd.uniform(1.03, 1.3) if rnd.random() < 0.6 else rnd.uniform(1.3, 4)) if voulu == "haut"
                 else None)
        else:
            lo = n[1]
            v = (lo * rnd.uniform(1.05, 1.8) if voulu == "normal" else lo * rnd.uniform(0.5, 0.95) if voulu == "bas"
                 else None)
        if v is None:
            return None
        v = round(v / pas) * pas
        if v > 0 and statut(n, v) == voulu:
            return round(v, dec)
    return None


def norme_de(a, sexe):
    n = a["norme"]
    return n[sexe] if isinstance(n, dict) else n


def phase_du_cycle(rnd, prelev, menopause):
    if menopause:
        return None, "menopause", None
    jour = rnd.choice([2, 3, 4, 5, 7, 9, 21, 22, 24])
    ddr = prelev - dt.timedelta(days=jour - 1)
    return ddr, ("folliculaire" if jour <= 10 else "luteale"), jour


def ligne(rnd, a, sexe, langue, sep, phase, voulu):
    """Une ligne de résultat : données affichées et vérité."""
    nom = a[langue]
    L = {"code": a["code"], "libelle": nom, "alias": sorted({nom.lower(), *a["al_" + langue], *a["al_fr"],
                                                             *a["al_en"]}),
         "methode": a["methode"]}
    n = a["norme"]
    if n == "phase":
        lo, hi = PHASES[a["code"]][phase]
        nn = ("max", hi) if lo == 0 else ("int", lo, hi)
        v = tirer(rnd, nn, voulu, a["dec"]) or tirer(rnd, nn, "normal", a["dec"])
        L.update(valeur=fmt(v, a["dec"], sep), unite=a["unite"], statut=statut(nn, v), norme="",
                 norme_phases=" / ".join(
                     f"{NOM_PHASE[langue][p]} : " + (f"< {fmt(PHASES[a['code']][p][1], a['dec'], sep)}"
                                                     if PHASES[a["code"]][p][0] == 0 else
                                                     f"{fmt(PHASES[a['code']][p][0], a['dec'], sep)} − "
                                                     f"{fmt(PHASES[a['code']][p][1], a['dec'], sep)}") + f" {a['unite']}"
                     for p in ("folliculaire", "ovulatoire", "luteale", "menopause")),
                 norme_applicable=norme_texte(nn, a["dec"], sep, a["unite"]), phase=phase)
        return L
    n = norme_de(a, sexe)
    if n[0] == "qual":
        if voulu == "normal":
            val = n[1]
        else:
            val = rnd.choice(n[2])
        L.update(valeur=QUAL[langue][val], unite="", norme="", statut="normal" if val == n[1] else
                 ("positif" if val in ("pos", "ecoli", "kleb", "ente") else val))
        return L
    v = tirer(rnd, n, voulu, a["dec"])
    if v is None:
        v = tirer(rnd, n, "normal", a["dec"])
    L.update(valeur=fmt(v, a["dec"], sep), unite=a["unite"], norme=norme_texte(n, a["dec"], sep, a["unite"]),
             statut=statut(n, v))
    if a["u2"]:
        u, f, d = a["u2"]
        n2 = tuple([n[0]] + [x * f for x in n[1:]])
        L.update(valeur2=fmt(v * f, d, sep), unite2=u, norme2=norme_texte(n2, d, sep, u))
    return L


def un_compte_rendu(rnd, k):
    langue = "en" if rnd.random() < 0.2 else "fr"
    sexe = rnd.choice("FFM")  # deux tiers de femmes : bilans hormonaux et prélèvements vaginaux
    age = rnd.randint(19, 78)
    menopause = sexe == "F" and age >= 53
    bilans = [b for b in BILANS if b[2] in (None, sexe) and not (b[0] == "hormones féminines" and age > 60)]
    choisis = rnd.sample(bilans, k=rnd.choice([1, 2, 2, 3, 3, 4]))
    prelev = dt.date(2026, 1, 1) + dt.timedelta(days=rnd.randint(0, 320))
    sep = "," if langue == "fr" and rnd.random() < 0.5 else "."
    ddr = phase = jour = None
    if any(b[0] == "hormones féminines" for b in choisis):
        ddr, phase, jour = phase_du_cycle(rnd, prelev, menopause)
    # Nombre de résultats hors norme : 0 (15 %), sinon 1 à 4
    codes = [(s, c) for b in choisis for s, cs in b[1] for c in cs]
    vus, uniques = set(), []
    for s, c in codes:
        if c not in vus:
            vus.add(c)
            uniques.append((s, c))
    n_anorm = 0 if rnd.random() < 0.15 else min(len(uniques), rnd.choice([1, 1, 2, 2, 3, 4]))
    # Tirage pondéré : sérologies rarement positives, flore vaginale et culture d'urine plus souvent anormales
    poids = {"VIH": 0.15, "HBS": 0.3, "VHC": 0.3, "CHLAM": 0.5, "GONO": 0.3, "TRICHO": 0.3, "LACTO": 2.5,
             "CANDA": 2.5, "GARD": 2, "UCULT": 2}
    anormaux, reste = set(), [c for _, c in uniques]
    while len(anormaux) < n_anorm:
        c = rnd.choices(reste, weights=[poids.get(x, 1) for x in reste])[0]
        anormaux.add(c)
        reste.remove(c)
    sections, ordre = {}, []
    for s, c in uniques:
        a = CAT[c]
        if c in anormaux:
            n = a["norme"]
            if n != "phase" and norme_de(a, sexe)[0] == "qual":
                voulu = "anormal"
            elif n == "phase":
                voulu = "haut" if phase != "menopause" or rnd.random() < 0.5 else "bas"
            else:
                k_ = norme_de(a, sexe)[0]
                voulu = {"max": "haut", "min": "bas"}.get(k_) or a["pref"] or rnd.choice(["bas", "haut"])
        else:
            voulu = "normal"
        L = ligne(rnd, a, sexe, langue, sep, phase, voulu)
        if s not in sections:
            sections[s] = []
            ordre.append(s)
        sections[s].append(L)
    # Antériorités : une à trois lignes chiffrées, valeur précédente tirée près de la valeur du jour
    chiffrees = [L for s in ordre for L in sections[s] if L.get("unite") and L["code"] in CAT and not L.get("phase")]
    if chiffrees and rnd.random() < 0.55:
        avant = prelev - dt.timedelta(days=rnd.randint(40, 400))
        for L in rnd.sample(chiffrees, k=min(len(chiffrees), rnd.choice([1, 2, 3]))):
            a = CAT[L["code"]]
            v = float(L["valeur"].replace(",", ".")) * rnd.uniform(0.7, 1.3)
            L["anteriorite"] = {"valeur": fmt(v, a["dec"], sep), "date": avant.strftime("%d/%m/%Y")}
    lignes = [L for s in ordre for L in sections[s]]
    for i, L in enumerate(lignes):
        L["id"] = f"L{i + 1}"
    # Examens en attente, refusés, non remboursés
    autres = rnd.sample(ATTENTE, 3)
    i_l = 0 if langue == "fr" else 1
    attente = [autres[0][i_l]] if rnd.random() < 0.3 else []
    refuse = [autres[1][i_l]] if rnd.random() < 0.15 else []
    non_remb = [lignes[rnd.randrange(len(lignes))]["libelle"]] if langue == "fr" and rnd.random() < 0.15 else []
    labos = LABOS_EN if langue == "en" else LABOS
    labo, ville = rnd.choice(labos)
    prenom = rnd.choice(PRENOMS_F if sexe == "F" else PRENOMS_M)
    naissance = dt.date(prelev.year - age, rnd.randint(1, 12), rnd.randint(1, 28))
    edition = prelev + dt.timedelta(days=rnd.randint(1, 8))
    cr = {
        "langue": langue, "sexe": sexe, "age": age, "menopause": menopause,
        "patient": f"{prenom} {rnd.choice(NOMS)}", "naissance": naissance.strftime("%d/%m/%Y"),
        "prescripteur": f"Dr {rnd.choice(PRENOMS_F + PRENOMS_M)} {rnd.choice(NOMS)}",
        "biologiste": f"{rnd.choice(PRENOMS_F + PRENOMS_M)} {rnd.choice(NOMS)}",
        "laboratoire": labo, "ville": ville, "dossier": f"{rnd.choice('ABCDEGHK')}{rnd.randint(10**8, 10**9 - 1)}",
        "prelevement": prelev.strftime("%d/%m/%Y"), "edition": edition.strftime("%d/%m/%Y"),
        "ddr": ddr.strftime("%d/%m/%Y") if ddr else None, "jour_cycle": jour, "phase": phase,
        "bilans": [b[0] for b in choisis], "separateur": sep,
        "sections": [{"cle": s, "titre": SECTIONS[s][i_l], "lignes": sections[s]} for s in ordre],
        "attente": attente, "refuse": refuse, "non_rembourse": non_remb,
    }
    return cr


def plan_demandes(rnd, cr):
    """Demandes de la fiche : toujours une globale ; puis anormaux, précise, évolution, statut selon le cas."""
    lg = cr["langue"]
    autre = lambda: ("fr" if lg == "en" else "en") if rnd.random() < 0.1 else lg  # noqa: E731
    lignes = [L for s in cr["sections"] for L in s["lignes"]]
    d = [{"type": "cr-globale", "langue": autre()}]
    if rnd.random() < 0.55:
        d.append({"type": "cr-anormaux", "langue": autre()})
    # Cible de la question précise : de préférence un résultat hors norme, proche d'une borne, ou à norme par phase
    cand = ([L for L in lignes if L["statut"] != "normal"] * 2 + [L for L in lignes if L.get("phase")] * 2
            + lignes)
    if rnd.random() < 0.6:
        d.append({"type": "cr-precise", "langue": autre(), "cible": rnd.choice(cand)["id"]})
    ant = [L for L in lignes if L.get("anteriorite")]
    if ant and rnd.random() < 0.6:
        d.append({"type": "cr-evolution", "langue": autre(), "cible": rnd.choice(ant)["id"]})
    if (cr["attente"] or cr["refuse"]) and rnd.random() < 0.6:
        d.append({"type": "cr-statut", "langue": autre()})
    return d


def main():
    sortie = sys.argv[1]
    opt = lambda k, v: sys.argv[sys.argv.index(k) + 1] if k in sys.argv else v  # noqa: E731
    rnd = random.Random(int(opt("--graine", 20261119)))
    n = int(opt("--nombre", 300))
    stats = {"fiches": 0, "demandes": 0, "anormaux": 0, "lignes": 0, "en": 0}
    with open(sortie, "w") as f:
        for k in range(n):
            cr = un_compte_rendu(rnd, k)
            dem = plan_demandes(rnd, cr)
            fiche = {"fiche": f"r-{k + 1:04d}", "doc": f"r-{k + 1:04d}", "domaine": "sante", "compte_rendu": cr,
                     "demandes": dem}
            f.write(json.dumps(fiche, ensure_ascii=False) + "\n")
            lignes = [L for s in cr["sections"] for L in s["lignes"]]
            stats["fiches"] += 1
            stats["demandes"] += len(dem)
            stats["lignes"] += len(lignes)
            stats["anormaux"] += sum(L["statut"] != "normal" for L in lignes)
            stats["en"] += cr["langue"] == "en"
    print(json.dumps(stats, ensure_ascii=False))


if __name__ == "__main__":
    main()
