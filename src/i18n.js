// Langue de l'interface (français ou anglais). Le texte de la page est écrit en français ; en
// anglais, chaque texte connu est remplacé à l'affichage (et remis en français au retour).
// Jamais traduits : les conversations, réponses, questions et noms de fichiers.

// Tâches : libellé, effet affiché et exemple de premier message.
const TASKS_EN = {
  extraction: [
    'Extract information from a document',
    'the model answers only from the attached document, cites the page of each piece of information and says when it is missing.',
    'How many images does the dataset contain, and on which page?',
  ],
  relecture: [
    'Review an article and spot inconsistencies',
    'the model compares figures, tables, quotations and references, and lists each inconsistency with its pages.',
    'Review this document and list the inconsistencies between the text and the tables.',
  ],
  synthese: [
    'Summarise',
    'the model summarises faithfully, without adding figures or information absent from the text.',
    'Summarise this document in five points.',
  ],
  calcul: [
    'Calculate or check a calculation',
    'the model writes out every operation; Localia redoes the calculations of the answer.',
    'Check the calculation: 1,802 / 38,745 × 100.',
  ],
  redaction: [
    'Write or translate',
    'the model writes clearly, with exact scientific terminology, without inventing data.',
    'Translate this paragraph into scientific English.',
  ],
  code: [
    'Write or fix code',
    'the model gives complete, runnable code, then briefly explains what it does.',
    'Write a Python function that reads a CSV file and prints its columns.',
  ],
  donnees: [
    'Prepare and analyse data (Python)',
    'the model writes a Python script (pandas) suited to the attached files: cleaning, checks, calculations.',
    'Write the cleaning script for this data file.',
  ],
  question: [
    'General question',
    'no particular instruction: the model answers freely.',
    'Explain the difference between precision and recall.',
  ],
  traduction: [
    'Translate',
    'the model translates faithfully, without summarising or adding, and keeps technical terms exact.',
    'Translate this text into French.',
  ],
  courrier: [
    'Write a letter',
    'the model writes a complete letter (subject, greeting, body, closing), leaving what it does not know in brackets.',
    'Write a letter asking for an appointment.',
  ],
  photo: [
    'Read a photo',
    'the model describes what it sees in the photo, copies the readable text and says what it cannot make out.',
    'What does this photo show? Copy the readable text.',
  ],
  cours: [
    'Prepare a lesson',
    'the model proposes a structured lesson: objectives, prerequisites, timed plan, examples, activities and assessment.',
    'Prepare a one-hour lesson on photosynthesis for 15-year-old pupils.',
  ],
  qcm: [
    'Create a multiple-choice quiz',
    'the model writes multiple-choice questions with a single correct answer, plausible distractors and an explained answer key.',
    'Create a 10-question quiz on the attached chapter.',
  ],
  examen: [
    'Prepare an exam or a test',
    'the model proposes a paper with duration, detailed marking scheme and answer key, suited to the level given.',
    'Prepare a 45-minute test on fractions, year 7, with a marking scheme.',
  ],
  copie: [
    'Mark a student paper',
    'the model marks against your rubric or scheme, scores each criterion and justifies it, without inventing what the paper does not contain.',
    'Mark this paper with the attached scheme.',
  ],
  article: [
    'Write an article',
    'the model writes a clear section of a scientific article, without inventing results or references.',
    'Write the introduction of my article from my notes.',
  ],
  these: [
    'Write a thesis',
    'the model helps write a thesis chapter, keeping it consistent with the other chapters and flagging references to check.',
    'Propose a detailed outline for the literature review chapter of my thesis.',
  ],
  'sante-cr': [
    'Consultation report',
    'the model formats a report from your notes, without adding any diagnosis or treatment that is not there.',
    'Format this report from my notes.',
  ],
  'sante-synthese': [
    'Summary of a medical file',
    'the model summarises the attached file chronologically, citing the pages.',
    'Write a chronological summary of this file.',
  ],
  'sante-courrier': [
    'Letter to a colleague',
    'the model writes a clear medical letter from the information provided.',
    'Write a referral letter to a cardiologist.',
  ],
  'sante-patient': [
    'Explanation for a patient',
    'the model explains simply, without jargon, and reminds the patient to ask their carer.',
    'Explain simply to a patient what high blood pressure is.',
  ],
  'sante-resume': [
    'Summarise a protocol or an article',
    'the model summarises method, results and limitations, citing the pages.',
    'Summarise this protocol: objective, method, results, limitations.',
  ],
  'jur-contrat': [
    'Analyse a contract',
    'the model summarises each party’s obligations, durations, amounts and exit conditions, citing the articles.',
    'Summarise each party’s obligations in this contract.',
  ],
  'jur-clauses': [
    'Spot risky clauses',
    'the model lists unbalanced, ambiguous or unusual clauses, with the article concerned.',
    'Which clauses of this contract are risky for me?',
  ],
  'jur-loi': [
    'Summarise a legal text',
    'the model summarises the text citing each article, without extrapolating.',
    'Summarise this law article by article.',
  ],
  'jur-courrier': [
    'Letter or formal notice',
    'the model writes a precise legal letter, leaving the details to complete in brackets.',
    'Write a formal notice for an unpaid invoice.',
  ],
  'jur-comparer': [
    'Compare two versions',
    'the model lists the differences between two versions of a document, article by article.',
    'Compare these two versions of the contract.',
  ],
  'adm-cr': [
    'Meeting minutes',
    'the model produces minutes: attendees, topics, decisions, actions with owners and deadlines.',
    'Write the minutes of this meeting from my notes.',
  ],
  'adm-rapport': [
    'Report or briefing note',
    'the model writes a structured note: context, findings, options, recommendation.',
    'Write a briefing note on this file for management.',
  ],
  'adm-suivi': [
    'Tracking table',
    'the model proposes a table (columns, statuses, deadlines) from your information.',
    'Make a tracking table of the files from this list.',
  ],
  'adm-formulaire': [
    'Fill in a form from a document',
    'the model fills in each field from the attached document and leaves blank those it cannot find.',
    'Fill in this form from the attached document.',
  ],
  'fin-releve': [
    'Analyse a statement or a ledger',
    'the model categorises the transactions, calculates the totals writing out each operation, and flags anomalies.',
    'Categorise the expenses in this statement and calculate the totals.',
  ],
  'fin-budget': [
    'Forecast budget',
    'the model builds a budget line by line, with explicit assumptions and written calculations.',
    'Prepare a 12-month forecast budget for this project.',
  ],
  'fin-facture': [
    'Check an invoice or a quote',
    'the model redoes the calculations (quantities, prices, discounts, VAT, total) and flags each discrepancy.',
    'Check the calculations on this invoice.',
  ],
  'fin-rapprochement': [
    'Reconcile invoices and payments',
    'the model matches invoices and payments and lists what is missing or differs.',
    'Reconcile these invoices and these payments.',
  ],
  'fin-rapport': [
    'Financial report',
    'the model explains a balance sheet or an income statement in simple terms, with the figures from the document.',
    'Explain this balance sheet simply and its weak points.',
  ],
  'ent-devis': [
    'Quote or commercial offer',
    'the model writes a clear offer with a priced table whose calculations it writes out.',
    'Write a quote for 3 days of training.',
  ],
  'ent-fiche': [
    'Product sheet',
    'the model writes a clear, accurate product sheet, without inventing any feature.',
    'Write the product sheet for this item from its features.',
  ],
  'ent-client': [
    'Reply to a customer',
    'the model proposes a courteous, precise reply that restates the customer’s request.',
    'Propose a reply to this message from an unhappy customer.',
  ],
  'ent-ventes': [
    'Analyse sales',
    'the model analyses the sales table: trends, best products, written calculations.',
    'Analyse this sales table: trend and best products.',
  ],
  'ent-plan': [
    'Business plan',
    'the model structures a business plan and flags every assumption to check.',
    'Help me structure the business plan for my shop.',
  ],
  'ent-reseaux': [
    'Social media post',
    'the model proposes several short posts suited to the chosen network.',
    'Propose three posts announcing our new product.',
  ],
  'ing-cdc': [
    'Requirements specification',
    'the model structures a specification: needs, constraints, verifiable requirements, acceptance criteria.',
    'Write the requirements specification for this application.',
  ],
  'ing-doc': [
    'Technical documentation',
    'the model writes clear documentation (installation, use, troubleshooting) faithful to the code or document provided.',
    'Write the installation documentation for this software.',
  ],
  'ing-calcul': [
    'Sizing calculations',
    'the model writes every formula and calculation with units; Localia redoes the operations.',
    'Size the cable cross-section for 32 A over 25 m.',
  ],
  'ing-schema': [
    'Read a drawing or a part',
    'the model describes the drawing or the photo of the part, notes the readable dimensions and says what it cannot read.',
    'Describe this drawing and note the readable dimensions.',
  ],
  'ing-incident': [
    'Incident or maintenance report',
    'the model structures a report: findings, timeline, probable cause, actions, prevention.',
    'Write the report on this failure from my notes.',
  ],
  'com-article': [
    'Article or press release',
    'the model writes a journalistic text: headline, standfirst, sourced facts, exact quotations.',
    'Write a press release from this information.',
  ],
  'com-faits': [
    'Fact-check',
    'the model checks each statement against the document and says whether it is confirmed, contradicted or unverifiable.',
    'Check these statements against the attached document.',
  ],
  'com-interview': [
    'Summarise an interview',
    'the model summarises the main ideas and keeps the exact quotations.',
    'Summarise this interview in five ideas, with the key quotations.',
  ],
  'com-questions': [
    'Prepare an interview',
    'the model proposes open questions, in order, with follow-ups.',
    'Prepare the questions for an interview with an agronomist.',
  ],
};

// Métiers : nom, sous-titre, groupes et avertissement.
const METIERS_EN = {
  enseignement: { label: 'Teaching / Research', groups: ['Teacher', 'Researcher'] },
  sante: {
    label: 'Health',
    notice:
      'Writing aid, not medical advice. Names, dates of birth, numbers and addresses are masked before being sent to the model.',
  },
  juridique: {
    label: 'Legal',
    notice:
      'Reading and writing aid, not legal advice. Names, numbers and addresses are masked before being sent to the model.',
  },
  administration: {
    label: 'Administration',
    notice: 'Names, numbers and addresses are masked before being sent to the model.',
  },
  finance: {
    label: 'Finance',
    notice:
      'Analysis aid, not tax or investment advice. Localia redoes the calculations of the answers; names, IBANs and numbers are masked before being sent to the model.',
  },
  entreprise: { label: 'Business and trade' },
  ingenierie: { label: 'Engineering', sub: 'IT, telecoms, mechanics…' },
  communication: { label: 'Communication and journalism' },
  general: { label: 'A question?' },
};

// Textes fixes de l'interface (texte exact → anglais).
const EN = {
  'Ouvrir la page du projet': 'Open the project page',
  'Tâche, compétence ou parcours : que choisir ?': 'Task, skill or path: which to choose?',
  'Le type de travail attendu (résumer, extraire, calculer, relire…) : une consigne fournie par Localia, qui sert aussi à conseiller un modèle.':
    'The kind of work expected (summarise, extract, calculate, review…): an instruction provided by Localia, also used to recommend a model.',
  'Une consigne précise et réutilisable, écrite dans un fichier du dossier Compétences ; on l’appelle aussi en tapant son appel, par exemple /article-resume. Elle s’appuie sur une tâche.':
    'A precise, reusable instruction written in a file of the Skills folder; you can also call it by typing its call, for example /article-resume. It builds on a task.',
  'Une compétence en plusieurs étapes, à enchaîner dans l’ordre ; chaque étape peut aussi être appelée seule.':
    'A skill in several steps, to be chained in order; each step can also be called on its own.',
  'Pour une simple question, laissez « Libre » et « Aucune ».':
    'For a simple question, leave “Free” and “None”.',
  Parcours: 'Path',
  'Une compétence donne au modèle des consignes précises pour un type de travail ; elle s’appuie sur une tâche (résumer, extraire, calculer…), la consigne générale fournie par Localia. Un parcours enchaîne plusieurs compétences, étape par étape.':
    'A skill gives the model precise instructions for a kind of work; it builds on a task (summarise, extract, calculate…), the general instruction provided by Localia. A path chains several skills, step by step.',
  OUTILS: 'TOOLS',
  RÉGLAGES: 'SETTINGS',
  'Sauvegarde et restauration': 'Backup and restore',
  'Une sauvegarde réunit dans un seul fichier vos conversations, projets, documents, comparaisons, routines et réglages. Elle est chiffrée par une phrase de passe que vous choisissez : sans elle, personne ne peut la lire, pas même vous. Elle ne dépend pas du trousseau de ce Mac et se restaure aussi sur un autre ordinateur. Les modèles et le dossier Compétences n’en font pas partie.':
    "A backup gathers your conversations, projects, documents, comparisons, routines and settings into a single file. It is encrypted with a passphrase you choose: without it, nobody can read it, not even you. It does not depend on this Mac's keychain and can also be restored on another computer. Models and the Skills folder are not included.",
  'Une sauvegarde réunit dans un seul fichier vos conversations, projets, documents, comparaisons, routines et réglages. Elle est chiffrée par une phrase de passe que vous choisissez : sans elle, personne ne peut la lire, pas même vous. Elle ne dépend pas du coffre de clés du système et se restaure aussi sur un autre ordinateur. Les modèles et le dossier Compétences n’en font pas partie.':
    'A backup gathers your conversations, projects, documents, comparisons, routines and settings into a single file. It is encrypted with a passphrase you choose: without it, nobody can read it, not even you. It does not depend on the system key store and can also be restored on another computer. Models and the Skills folder are not included.',
  'Phrase de passe (10 caractères au moins)': 'Passphrase (at least 10 characters)',
  'Confirmation (pour une nouvelle sauvegarde)': 'Confirmation (for a new backup)',
  'Créer une sauvegarde…': 'Create a backup…',
  'Vérifier une sauvegarde…': 'Check a backup…',
  'Restaurer une sauvegarde…': 'Restore a backup…',
  'Restaurer remplace toutes les données actuelles par celles de la sauvegarde ; elles sont d’abord copiées dans un dossier « avant-restauration » du dossier de Localia. Si le chiffrement est actif, les données restaurées sont chiffrées avec la clé de ce Mac.':
    "Restoring replaces all current data with the backup's; it is first copied into an “avant-restauration” folder in Localia's folder. If encryption is on, the restored data is encrypted with this Mac's key.",
  'Restaurer remplace toutes les données actuelles par celles de la sauvegarde ; elles sont d’abord copiées dans un dossier « avant-restauration » du dossier de Localia. Si le chiffrement est actif, les données restaurées sont chiffrées avec la clé de cet ordinateur.':
    "Restoring replaces all current data with the backup's; it is first copied into an “avant-restauration” folder in Localia's folder. If encryption is on, the restored data is encrypted with this computer's key.",
  'Phrase de passe trop courte : 10 caractères au moins.':
    'Passphrase too short: at least 10 characters.',
  'La confirmation ne correspond pas à la phrase de passe.':
    'The confirmation does not match the passphrase.',
  'Sauvegarde en cours…': 'Backing up…',
  'Restauration…': 'Restoring…',
  'Attendez la fin du traitement en cours avant de restaurer.':
    'Wait for the current job to finish before restoring.',
  'Remplacer toutes les données actuelles par celles de la sauvegarde ? Elles seront d’abord copiées dans un dossier « avant-restauration ». Localia se rechargera.':
    "Replace all current data with the backup's? It will first be copied into an “avant-restauration” folder. Localia will reload.",
  'Phrase de passe incorrecte, ou fichier de sauvegarde modifié ou incomplet.':
    'Wrong passphrase, or backup file modified or incomplete.',
  'Ce fichier n’est pas une sauvegarde Localia.': 'This file is not a Localia backup.',
  'Clé de chiffrement indisponible : importez d’abord la clé de secours.':
    'Encryption key unavailable: import the recovery key first.',
  Reprendre: 'Resume',
  'Projets actifs': 'Active projects',
  'À traiter': 'To do',
  Activité: 'Activity',
  'État technique': 'Technical status',
  'Rien à traiter.': 'Nothing to do.',
  'Départ programmé manqué': 'Missed scheduled start',
  'Série du Benchmark programmée': 'Benchmark series scheduled',
  'Série du Benchmark en cours': 'Benchmark series running',
  Automatisations: 'Automations',
  'TRAVAIL AUTOMATIQUE': 'AUTOMATIC WORK',
  'Automatisations.': 'Automations.',
  'Une routine part d’un déclencheur et prépare un résultat à relire. Elle ne tourne que lorsque Localia est ouverte ; un traitement interrompu (Localia fermée, arrêt) reprend au démarrage suivant. Vos conversations passent avant : une routine en cours s’efface et reprend après. Rien n’est enregistré dans la mémoire d’un projet sans votre accord.':
    "A routine starts from a trigger and prepares a result to review. It only runs while Localia is open; an interrupted job (Localia closed, stopped) resumes at the next start. Your conversations come first: a running routine steps aside and resumes afterwards. Nothing is saved in a project's memory without your consent.",
  'Nouvelle routine': 'New routine',
  Déclencheur: 'Trigger',
  ': un document est ajouté au projet': ': a document is added to the project',
  Lecture: 'Reading',
  'du texte du document, sur cet ordinateur': "of the document's text, on this computer",
  'Synthèse sourcée': 'Sourced summary',
  'par le modèle choisi': 'by the chosen model',
  Vérification: 'Check',
  'automatique des citations': 'of the citations, automatically',
  'Résultat à relire': 'Result to review',
  'ici et sur l’accueil': 'here and on the home page',
  'Projet surveillé': 'Watched project',
  'Modèle de la synthèse': 'Summary model',
  'Créer la routine': 'Create the routine',
  Routines: 'Routines',
  'Historique des exécutions': 'Run history',
  'Marquer comme relu': 'Mark as reviewed',
  'Ajouter à la mémoire du projet': 'Add to the project memory',
  Relancer: 'Run again',
  'En attente': 'Waiting',
  'En cours': 'Running',
  'À relire': 'To review',
  Relu: 'Reviewed',
  Erreur: 'Error',
  Arrêtée: 'Stopped',
  'lecture du document': 'reading the document',
  'chargement du modèle en mémoire': 'loading the model into memory',
  'rédaction de la synthèse': 'writing the summary',
  'vérification des citations': 'checking the citations',
  préparation: 'preparing',
  'en attente': 'waiting',
  'Routines suspendues': 'Routines paused',
  'aucun modèle installé.': 'no model installed.',
  'départ dès que le modèle est libre.': 'starts as soon as the model is free.',
  'Aucun traitement en cours.': 'Nothing running.',
  'Reprendre les routines': 'Resume the routines',
  'Suspendre les routines': 'Pause the routines',
  'Projet surveillé…': 'Watched project…',
  'Modèle des conversations': 'Conversation model',
  'modèle des conversations': 'conversation model',
  'Aucune routine. Créez-en une ci-dessus.': 'No routine. Create one above.',
  supprimé: 'deleted',
  'projet supprimé': 'deleted project',
  'quand un document est ajouté': 'when a document is added',
  Active: 'Active',
  'Lancer sur les documents existants': 'Run on existing documents',
  'Supprimer cette routine ? Son historique est conservé.':
    'Delete this routine? Its history is kept.',
  'Ces documents ont déjà été traités : utilisez « Relancer » dans l’historique.':
    'These documents have already been processed: use “Run again” in the history.',
  'Aucune exécution pour l’instant.': 'No runs yet.',
  'Synthèse de': 'Summary of',
  'reprise après interruption': 'resumed after an interruption',
  'Aucune synthèse.': 'No summary.',
  'Pas encore de résultat.': 'No result yet.',
  'Choisissez le projet à surveiller.': 'Choose the project to watch.',
  'La routine a été supprimée.': 'The routine has been deleted.',
  'Le modèle n’a écrit aucune synthèse.': 'The model wrote no summary.',
  'Lecture des documents…': 'Reading the documents…',
  'Chargement du modèle en mémoire…': 'Loading the model into memory…',
  'Synthèse d’une routine': 'Routine summary',
  'Rechercher dans ce projet': 'Search this project',
  'Autres actions du projet': 'Other project actions',
  Actions: 'Actions',
  'Renommer et décrire': 'Rename and describe',
  'Prochaine étape': 'Next step',
  'Par exemple : relire le chapitre 2 et vérifier les chiffres':
    'For example: reread chapter 2 and check the figures',
  'Conversations du projet': 'Project conversations',
  'Résultats conservés': 'Kept results',
  'Derniers documents': 'Latest documents',
  'Nom et description du projet': 'Project name and description',
  'Aucune étape notée.': 'No step noted.',
  Modifier: 'Edit',
  'Noter la prochaine étape': 'Note the next step',
  'Aucune conversation reliée à ce projet.': 'No conversation linked to this project.',
  'Les réponses ajoutées à la mémoire apparaîtront ici.':
    'Answers added to the memory will appear here.',
  'Ouvrir la conversation': 'Open the conversation',
  Titre: 'Title',
  'Texte à retenir (corrigez-le si besoin)': 'Text to remember (correct it if needed)',
  'Cette note sera envoyée au modèle dans les conversations du projet. Vérifiez qu’elle est juste avant de l’enregistrer.':
    "This note will be sent to the model in the project's conversations. Check that it is correct before saving it.",
  'Enregistrer la note': 'Save the note',
  'Ne pas enregistrer': "Don't save",
  'À mémoriser ?': 'Remember this?',
  Corriger: 'Correct',
  Ignorer: 'Ignore',
  'Rechercher (⌘K)': 'Search (⌘K)',
  'RETROUVER UNE INFORMATION': 'FIND INFORMATION',
  'Rechercher.': 'Search.',
  'Une seule recherche dans vos conversations, les notes de vos projets et le texte de leurs documents. Chaque résultat s’ouvre à son endroit : le message, la note ou la page du document. Tout reste sur cet ordinateur.':
    'One search across your conversations, your project notes and the text of their documents. Each result opens at its place: the message, the note or the page of the document. Everything stays on this computer.',
  'Mots à rechercher': 'Words to search for',
  'Mots à retrouver, par exemple mildiou Dalaba': 'Words to find, for example mildew Dalaba',
  'Type de résultat': 'Result type',
  Tout: 'All',
  'Tous les projets': 'All projects',
  Conversation: 'Conversation',
  Note: 'Note',
  Document: 'Document',
  'Notes des projets': 'Project notes',
  'Documents des projets': 'Project documents',
  'Tapez au moins un mot de deux lettres.': 'Type at least one word of two letters.',
  'Recherche dans les documents…': 'Searching the documents…',
  'résultat(s)': 'result(s)',
  'seuls les 50 premiers de chaque type sont affichés : précisez la recherche.':
    'only the first 50 of each type are shown: refine the search.',
  'Aucun résultat. Essayez d’autres mots ou un autre projet.':
    'No results. Try other words or another project.',
  'Documents non consultés :': 'Documents not searched:',
  'Cette conversation n’existe plus.': 'This conversation no longer exists.',
  'Ce projet n’existe plus.': 'This project no longer exists.',
  Lire: 'Read',
  'Page précédente': 'Previous page',
  'Page suivante': 'Next page',
  sur: 'of',
  page: 'page',
  section: 'section',
  'Ce document ne fait plus partie du projet.': 'This document is no longer part of the project.',
  'Ce document ne contient pas de texte.': 'This document contains no text.',
  'Anonymisation active : aucune donnée personnelle repérée. Vérifiez votre texte, et ajoutez au besoin des mots à masquer dans les réglages.':
    'Anonymisation on: no personal data found. Check your text, and add words to mask in the settings if needed.',
  Retrouvée: 'Found',
  'Chiffres retrouvés': 'Figures found',
  'Mots-clés retrouvés': 'Keywords found',
  'Document retrouvé': 'Document found',
  'Comparaison automatique du texte : elle retrouve les chiffres et les mots dans le passage cité, sans garantir que l’affirmation soit juste.':
    'Automatic text comparison: it finds the figures and words in the cited passage, without guaranteeing that the statement is correct.',
  Partielle: 'Partial',
  'Non retrouvée': 'Not found',
  'Sens contraire': 'Opposite meaning',
  Introuvable: 'Missing',
  'Sans source': 'No source',
  diapositive: 'slide',
  'Voir le passage': 'Show the passage',
  'Masquer le passage': 'Hide the passage',
  'Chiffres sans source citée': 'Figures without a cited source',
  'Calculés ou repris d’ailleurs : à vérifier dans les documents.':
    'Calculated or taken from elsewhere: check them in the documents.',
  'Ce document ne fait pas partie du projet.': 'This document is not part of the project.',
  'Document cité ; la phrase ne contient rien à comparer.':
    'Document cited; the sentence contains nothing to compare.',
  'Chiffres retrouvés dans le passage cité.': 'Figures found in the cited passage.',
  'Mots-clés retrouvés dans le passage cité.': 'Keywords found in the cited passage.',
  'Une partie seulement des mots-clés figure dans le passage cité.':
    'Only some of the keywords appear in the cited passage.',
  'Les mots-clés de la phrase ne figurent pas dans le passage cité.':
    'The sentence’s keywords do not appear in the cited passage.',
  'Vérifications automatiques : aucun problème détecté': 'Automatic checks: no problem detected',
  Bibliothèque: 'Library',
  'Installé ✓': 'Installed ✓',
  Taille: 'Size',
  Pourquoi: 'Why',
  'Gemma 4 conçu pour les petits ordinateurs : léger et rapide.':
    'Gemma 4 built for small computers: light and fast.',
  'Gemma 4 pour ordinateurs moyens : bon compromis entre qualité et vitesse.':
    'Gemma 4 for mid-range computers: a good balance of quality and speed.',
  'Le plus capable des Gemma 4 proposés ; lent sans carte graphique.':
    'The most capable Gemma 4 offered; slow without a graphics card.',
  'Très léger : pour découvrir Localia sur un petit ordinateur.':
    'Very light: to try Localia on a small computer.',
  'Léger et multilingue.': 'Light and multilingual.',
  'Le plus fiable dans les essais menés avec Localia (le moins d’inventions), mais lent.':
    'The most reliable in Localia’s tests (fewest made-up facts), but slow.',
  'Rapide ; raisonne avant de répondre (réflexion désactivable).':
    'Fast; reasons before answering (thinking can be turned off).',
  'Bon en raisonnement et en code.': 'Good at reasoning and code.',
  'Version officielle de Qwen 3.5, petit modèle.': 'Official Qwen 3.5 release, small model.',
  'Version officielle de Qwen 3.5 (à comparer avec la version « abliterated »).':
    'Official Qwen 3.5 release (to compare with the “abliterated” version).',
  'Microsoft : petit modèle fort en raisonnement et en calcul (finance, ingénierie).':
    'Microsoft: small model strong at reasoning and calculation (finance, engineering).',
  'Google, spécialisé santé (janvier 2026). Licence propre à Google : à lire avant tout usage hors test.':
    'Google, specialised in health (January 2026). Google’s own licence: read it before any use beyond testing.',
  'Mémoire vive': 'Memory (RAM)',
  'Carte(s) graphique(s)': 'Graphics card(s)',
  'Accélération des modèles': 'Model acceleration',
  'Système et Ollama': 'System and Ollama',
  'Modèle installé': 'Installed model',
  'Vitesse de réponse': 'Response speed',
  'non mesurée': 'not measured',
  'Mesurer (1 min)': 'Measure (1 min)',
  'Mesurer à nouveau': 'Measure again',
  'Possible, mémoire juste': 'Possible, memory is tight',
  Confortable: 'Comfortable',
  'Trop gros': 'Too large',
  'Non détectée': 'Not detected',
  Processeur: 'Processor',
  Disque: 'Disk',
  'Mac Intel : Ollama n’utilise pas ces cartes graphiques, les modèles tournent sur le processeur.':
    'Intel Mac: Ollama does not use these graphics cards, models run on the processor.',
  'Aucune carte graphique utilisable par Ollama : les modèles tournent sur le processeur.':
    'No graphics card usable by Ollama: models run on the processor.',
  'Ollama arrêté ou absent (voir le Guide de démarrage)':
    'Ollama stopped or missing (see the Getting started guide)',
  'Aucun modèle installé.': 'No model installed.',
  'Les modèles conseillés sont déjà installés.': 'The recommended models are already installed.',
  Rang: 'Rank',
  Chargement: 'Loading',
  'Tous les correcteurs (moyenne)': 'All graders (average)',
  'Classement des modèles': 'Model ranking',
  'La justesse d’abord : classés par part de réponses correctes, puis par part d’inventions (la plus faible d’abord), puis par note moyenne, puis par rapidité. Un modèle lent qui répond juste passe devant un modèle rapide qui invente.':
    'Accuracy first: ranked by share of correct answers, then by share of made-up facts (lowest first), then by average grade, then by speed. A slow model that answers correctly ranks above a fast model that makes things up.',
  'Correctes ou partielles': 'Correct or partial',
  'Note moyenne': 'Average grade',
  'Réponses notées': 'Graded answers',
  'Temps moyen': 'Average time',
  'Résultats par modèle': 'Results by model',
  Réponses: 'Answers',
  Notées: 'Graded',
  'Précision (correct)': 'Accuracy (correct)',
  'Correct ou partiel': 'Correct or partial',
  'Taux d’invention': 'Made-up rate',
  'Note moyenne /5': 'Average grade /5',
  'Temps moyen / réponse': 'Average time / answer',
  'Temps médian': 'Median time',
  'Génération (tokens/s)': 'Generation (tokens/s)',
  'Lecture (tokens/s)': 'Prompt reading (tokens/s)',
  'Tokens générés (moy.)': 'Tokens generated (avg.)',
  Coupées: 'Cut off',
  'Exporter ce tableau (CSV)': 'Export this table (CSV)',
  'Quel modèle pour quelle tâche ?': 'Which model for which task?',
  'Le plus précis, puis le moins inventif, puis le plus rapide, d’après les réponses notées des catégories de chaque tâche. Ce tableau alimente le menu « Tâche » des conversations. En dessous de 10 réponses notées, le conseil reste indicatif.':
    'The most accurate, then the one that makes up the least, then the fastest, based on graded answers in each task’s categories. This table feeds the “Task” menu in conversations. Below 10 graded answers, the advice is only indicative.',
  Précision: 'Accuracy',
  'Plus rapide et presque aussi fiable': 'Faster and almost as reliable',
  'pas assez de données': 'not enough data',
  'Organiser des fichiers (onglet Fichiers)': 'Organise files (Files tab)',
  'Précision (réponses correctes)': 'Accuracy (correct answers)',
  'Part des réponses jugées correctes. Moustaches : écart-type entre répétitions.':
    'Share of answers graded correct. Whiskers: standard deviation across repetitions.',
  'Part des réponses contenant un fait faux présenté comme vrai.':
    'Share of answers containing a false fact presented as true.',
  'Note moyenne (sur 5)': 'Average grade (out of 5)',
  'Vitesse de génération': 'Generation speed',
  'Tokens générés par seconde (mesure d’Ollama).':
    'Tokens generated per second (measured by Ollama).',
  'Qualité et vitesse': 'Quality and speed',
  'En haut à droite : précis et rapide.': 'Top right: accurate and fast.',
  'Temps de réponse': 'Response time',
  'Un point par réponse, trait : médiane. Chargement inclus.':
    'One dot per answer, line: median. Loading included.',
  'Précision par catégorie': 'Accuracy by category',
  'Entre parenthèses : nombre de réponses notées.': 'In brackets: number of graded answers.',
  'Précision et performances par métier': 'Accuracy and performance by profession',
  'Pour chaque modèle : réponses correctes, inventions, puis temps moyen par réponse et vitesse d’écriture (jetons par seconde). « Meilleur choix » : la justesse d’abord, la rapidité seulement à justesse égale. Entre parenthèses : réponses coupées à la longueur maximale.':
    'For each model: correct answers, made-up facts, then average time per answer and writing speed (tokens per second). “Best choice”: accuracy first, speed only when accuracy is equal. In brackets: answers cut off at the maximum length.',
  'Meilleur choix': 'Best choice',
  'Classement par métier': 'Ranking by profession',
  'Pour chaque métier, du meilleur au moins bon : part de réponses correctes, puis moins d’inventions, puis note, puis rapidité.':
    'For each profession, from best to worst: share of correct answers, then fewer made-up facts, then grade, then speed.',
  'Réponses correctes par métier': 'Correct answers by profession',
  'Stabilité entre répétitions': 'Stability across repetitions',
  'Questions comparées': 'Questions compared',
  'Réponses identiques': 'Identical answers',
  'Verdict changé': 'Verdict changed',
  'Écart-type des notes': 'Standard deviation of grades',
  'Accord entre correcteurs': 'Agreement between graders',
  'Réponses notées par les deux': 'Answers graded by both',
  'Même verdict': 'Same verdict',
  'Kappa de Cohen': 'Cohen’s kappa',
  'Même avis sur l’invention': 'Same view on made-up facts',
  'Écart moyen des notes': 'Average grade difference',
  'Comparaison des correcteurs': 'Grader comparison',
  'Précision selon le correcteur': 'Accuracy by grader',
  'Part des réponses jugées correctes par chaque correcteur.':
    'Share of answers graded correct by each grader.',
  'Taux d’invention selon le correcteur': 'Made-up rate by grader',
  'Part des réponses contenant un fait faux, selon chaque correcteur.':
    'Share of answers containing a false fact, according to each grader.',
  'Note moyenne selon le correcteur': 'Average grade by grader',
  'Conditions de l’expérience': 'Experimental conditions',
  'Exporter ce graphique en SVG': 'Export this chart as SVG',
  'réflexion par défaut': 'default thinking',
  'Exporter (CSV)': 'Export (CSV)',
  'Vue d’ensemble': 'Overview',
  'Moyenne des notes de tous les correcteurs, sur les réponses notées.':
    'Average of all graders’ grades, over graded answers.',
  'Tokens générés par seconde, sur l’ensemble des réponses (mesure d’Ollama).':
    'Tokens generated per second, over all answers (measured by Ollama).',
  'Temps total': 'Total time',
  'Somme des temps de réponse, chargement compris.': 'Sum of response times, loading included.',
  'dont chargement': 'of which loading',
  Génération: 'Generation',
  'Tokens générés': 'Tokens generated',
  'Question par question': 'Question by question',
  'Cliquez sur une case pour lire les réponses et les noter.':
    'Click a cell to read the answers and grade them.',
  Détail: 'Details',
  État: 'Status',
  'Lecture de la demande': 'Prompt reading',
  Terminé: 'Done',
  'Votre note :': 'Your grade:',
  'Réutiliser la tâche': 'Reuse the task',
  'Calculs, pages, citations et chiffres vérifiés automatiquement, sans modèle':
    'Calculations, pages, quotes and figures checked automatically, without a model',
  'Question affichée': 'Question shown',
  'Chiffrer mes données': 'Encrypt my data',
  'Pas de mise à jour (version de développement).': 'No updates (development version).',
  'Désactivé : aucun autre appareil ne peut se connecter.': 'Off: no other device can connect.',
  'Projet de la conversation : ses documents et ses notes sont envoyés au modèle':
    'Conversation project: its documents and notes are sent to the model',
  'Projet de la conversation': 'Conversation project',
  // Colonne, en-tête, barre
  'L’IA, chez vous.': 'AI, at home.',
  'Nouvelle conversation': 'New conversation',
  'ESPACE DE TRAVAIL': 'WORKSPACE',
  Conversations: 'Conversations',
  Benchmark: 'Benchmark',
  'Bibliothèque de modèles': 'Model library',
  Bibliographie: 'Bibliography',
  Fichiers: 'Files',
  Compétences: 'Skills',
  'Performances de votre PC': 'Your computer’s performance',
  'Réglages des modèles': 'Model settings',
  Projets: 'Projects',
  'Historique local': 'Local history',
  'Historique des conversations': 'Conversation history',
  'Sur votre Mac': 'On your Mac',
  'Sur votre ordinateur': 'On your computer',
  'Vos conversations restent ici.': 'Your conversations stay here.',
  'Guide de démarrage': 'Getting started',
  'VOTRE ASSISTANT PERSONNEL': 'YOUR PERSONAL ASSISTANT',
  Métier: 'Profession',
  Métiers: 'Professions',
  'Changer de métier': 'Change profession',
  Projet: 'Project',
  Tâche: 'Task',
  Compétence: 'Skill',
  'Modèle actif': 'Active model',
  'Exécution locale': 'Local execution',
  Aucun: 'None',
  Aucune: 'None',
  Libre: 'Free',
  'Aucun modèle installé': 'No model installed',
  'Aucun modèle disponible': 'No model available',
  'Vérification…': 'Checking…',
  Activée: 'On',
  'Moteur intégré': 'Built-in engine',
  'Aucun modèle': 'No model',
  'Ollama arrêté': 'Ollama stopped',
  'Moteur des réponses': 'Answer engine',
  Actualiser: 'Refresh',
  'Actualiser la connexion': 'Refresh the connection',
  'Démarrer Ollama': 'Start Ollama',
  'Réglages du modèle': 'Model settings',
  'Réglages de ce modèle': 'Settings for this model',
  Renommer: 'Rename',
  'Supprimer la conversation': 'Delete conversation',
  'Nouveau titre': 'New title',
  Enregistrer: 'Save',
  Annuler: 'Cancel',
  Retirer: 'Remove',
  'Retirer le PDF de cette conversation': 'Remove the PDF from this conversation',
  'Moteur intégré de Localia': 'Localia built-in engine',
  'Autre métier': 'Other profession',
  'Pour tous': 'For everyone',
  'POUR TOUS LES MÉTIERS': 'FOR ALL PROFESSIONS',
  // Accueil et zone de saisie
  'Que voulez-vous faire aujourd’hui ?': 'What would you like to do today?',
  'Réglages de la réponse': 'Response settings',
  'Modèle conseillé': 'Recommended model',
  'Le plus juste des modèles notés sur ce métier.':
    'The most accurate of the models graded for this profession.',
  'Invente souvent. Plus sûr :': 'Often makes things up. Safer:',
  Correctes: 'Correct',
  Inventions: 'Made up',
  'Par réponse': 'Per answer',
  'Pas installé sur cet ordinateur': 'Not installed on this computer',
  'Utiliser ce modèle': 'Use this model',
  correctes: 'correct',
  inventions: 'made up',
  'par réponse': 'per answer',
  'Mémoire utilisée': 'Memory in use',
  'Exemple :': 'Example:',
  'Comment ça marche ? Quatre étapes pour choisir un modèle':
    'How does it work? Four steps to choose a model',
  'Une série': 'A series',
  Répéter: 'Repeat',
  Noter: 'Grade',
  Choisir: 'Choose',
  ': les mêmes questions posées à plusieurs modèles, sur cet ordinateur. Prenez des questions de votre travail, avec la réponse attendue si vous la connaissez.':
    ': the same questions asked to several models, on this computer. Use questions from your own work, with the expected answer if you know it.',
  ': un modèle ne répond pas toujours de la même façon. Deux ou trois répétitions montrent si son résultat est stable.':
    ': a model does not always answer the same way. Two or three repetitions show whether its result is stable.',
  ': pour chaque réponse, un verdict (correct, partiel, faux, hors sujet), une case « invention » et une note de 1 à 5. La notation à l’aveugle cache le nom du modèle.':
    ': for each answer, a verdict (correct, partial, wrong, off-topic), a “made up” box and a 1 to 5 rating. Blind grading hides the model name.',
  ': le classement met la justesse d’abord, puis les inventions, puis la rapidité. Le modèle le mieux noté pour votre métier est proposé sur l’accueil.':
    ': the ranking puts accuracy first, then made-up facts, then speed. The best-rated model for your profession is suggested on the home screen.',
  'Passer cette étape': 'Skip this step',
  'Chiffrer aussi mes données sur ce Mac': 'Also encrypt my data on this Mac',
  'Données chiffrées. Exportez maintenant la clé de secours (Confidentialité et sécurité → Données sur ce Mac) et gardez-la hors de ce Mac.':
    'Data encrypted. Now export the recovery key (Privacy and security → Data on this Mac) and keep it off this Mac.',
  'Continuer votre travail': 'Pick up where you left off',
  'Dernière conversation': 'Last conversation',
  'Dernier document analysé': 'Last document analysed',
  'Dernier projet': 'Last project',
  'Votre travail récent apparaîtra ici.': 'Your recent work will appear here.',
  'Confidentialité et sécurité': 'Privacy and security',
  'Conversations récentes': 'Recent conversations',
  'Ce que Localia garde sur ce Mac, comment le protéger, et qui peut s’y connecter.':
    'What Localia keeps on this Mac, how to protect it, and who can connect to it.',
  'Stockage local': 'Local storage',
  'Tout est enregistré dans le dossier de Localia, sur cet ordinateur.':
    'Everything is saved in the Localia folder, on this computer.',
  Chiffrement: 'Encryption',
  Activé: 'On',
  'Désactivé : vos données sont enregistrées en clair.': 'Off: your data is saved unencrypted.',
  'Connexions autorisées': 'Allowed connections',
  'Aucun autre appareil': 'No other device',
  'Accès depuis vos autres appareils activé': 'Access from your other devices is on',
  'recherche bibliographique en ligne activée': 'online bibliography search on',
  'aucune recherche en ligne': 'no online search',
  Accueil: 'Home',
  Bonjour: 'Hello',
  'Que puis-je faire pour vous ?': 'What can I do for you?',
  'Passer en mode simple': 'Switch to simple mode',
  'Passer en mode avancé': 'Switch to advanced mode',
  'Profil et métier': 'Profile and profession',
  'Votre prénom': 'Your first name',
  '(facultatif)': '(optional)',
  'Modèle conseillé pour': 'Recommended model for',
  prêt: 'ready',
  'non activé': 'not active',
  actif: 'active',
  'Changer de modèle': 'Change model',
  'Revenir au modèle conseillé': 'Back to the recommended model',
  '· Modèle choisi': '· Chosen model',
  Comparer: 'Compare',
  'Moteur local connecté': 'Local engine connected',
  'Poser une question': 'Ask a question',
  'Une réponse claire, calculée sur cet ordinateur.': 'A clear answer, computed on this computer.',
  'Analyser un document': 'Analyse a document',
  'Résumer, explorer ou extraire les informations d’un fichier.':
    'Summarise, explore or extract information from a file.',
  'Créer un projet': 'Create a project',
  'Réunir notes, documents et conversations d’un même travail.':
    'Bring together the notes, documents and conversations of one piece of work.',
  'Comparer des modèles': 'Compare models',
  'Mesurer la justesse des modèles sur vos propres questions.':
    'Measure how accurate models are on your own questions.',
  'Projets récents': 'Recent projects',
  'Voir tous les projets': 'See all projects',
  'État du système': 'System status',
  'Aucun projet pour l’instant.': 'No projects yet.',
  'Moteur local': 'Local engine',
  'Modèles disponibles': 'Available models',
  ' modèles installés': ' models installed',
  ' modèle installé': ' model installed',
  'Réglages avancés': 'Advanced settings',
  'Projet, tâche, compétence, modèle et moteur': 'Project, task, skill, model and engine',
  'Rédigez, analysez un document ou posez une question : tout se passe sur cet ordinateur.':
    'Write, analyse a document or ask a question: everything stays on this computer.',
  'Ajouter un document': 'Add a document',
  'Une question ?': 'A question?',
  'Demandez à Localia. Vous pouvez joindre un document ou une photo.':
    'Ask Localia. You can attach a document or a photo.',
  'Posez votre question…': 'Ask your question…',
  'Posez votre question, ou collez l’adresse d’une page web…':
    'Ask your question, or paste the address of a web page…',
  'Votre message': 'Your message',
  'Votre question': 'Your question',
  Envoyer: 'Send',
  Arrêter: 'Stop',
  'Joindre un fichier': 'Attach a file',
  'Joindre une photo': 'Attach a photo',
  'Joindre un fichier : PDF (même scanné), Word (.docx), Excel (.xlsx), consignes (.txt, .md), code (.py, .R, .sql…) ou données (.csv, .tsv, .json). Pour une page web, collez son adresse dans le message.':
    'Attach a file: PDF (even scanned), Word (.docx), Excel (.xlsx), instructions (.txt, .md), code (.py, .R, .sql…) or data (.csv, .tsv, .json). For a web page, paste its address in the message.',
  'Sans Internet : clé USB': 'Without Internet: USB drive',
  'Installez un modèle (fichier .gguf) copié depuis un autre ordinateur, ou copiez un modèle installé ici vers une clé USB pour le partager. Le fichier est vérifié et essayé avant d’être utilisé.':
    'Install a model (.gguf file) copied from another computer, or copy a model installed here to a USB drive to share it. The file is checked and tried before use.',
  'Installer depuis un fichier…': 'Install from a file…',
  'Copier vers une clé USB…': 'Copy to a USB drive…',
  'Modèle à copier': 'Model to copy',
  Dicter: 'Dictate',
  'Terminer la dictée': 'Finish dictation',
  'Dicter la question : votre voix est transcrite sur cet ordinateur, sans Internet. Cliquez de nouveau pour terminer.':
    'Dictate your question: your voice is transcribed on this computer, without Internet. Click again to finish.',
  'Téléchargement du modèle de dictée…': 'Downloading the dictation model…',
  'Accès au micro refusé : autorisez Localia dans les réglages du système (Confidentialité › Micro).':
    'Microphone access denied: allow Localia in the system settings (Privacy › Microphone).',
  'Transcription de la dictée sur cet ordinateur…': 'Transcribing your dictation on this computer…',
  'Aucune parole reconnue : rapprochez-vous du micro et réessayez.':
    'No speech recognised: move closer to the microphone and try again.',
  'Parlez… Cliquez de nouveau sur le micro pour terminer (2 minutes au plus).':
    'Speak… Click the microphone again to finish (2 minutes at most).',
  Copier: 'Copy',
  'Copié ✓': 'Copied ✓',
  Écouter: 'Listen',
  'Arrêter la lecture': 'Stop reading',
  'Exporter en PDF': 'Export as PDF',
  'Exporter en Word': 'Export as Word',
  'Enregistrer la question et la réponse dans un fichier Word':
    'Save the question and the answer in a Word file',
  'Copier le texte de la réponse': 'Copy the answer text',
  'Lire la réponse à voix haute (voix de l’ordinateur)': 'Read the answer aloud (computer voice)',
  'Enregistrer la question et la réponse dans un fichier PDF':
    'Save the question and the answer in a PDF file',
  'Réponse enregistrée :': 'Answer saved:',
  'Rechercher…': 'Search…',
  'Rechercher dans les conversations': 'Search conversations',
  'Aucune conversation trouvée.': 'No conversation found.',
  Supprimer: 'Delete',
  Sélectionner: 'Select',
  'Tout sélectionner': 'Select all',
  'Tout désélectionner': 'Deselect all',
  Contraste: 'Contrast',
  Affichage: 'Display',
  'Taille du texte': 'Text size',
  'Contraste élevé': 'High contrast',
  Nouveautés: 'What’s new',
  'Plus tard': 'Later',
  Télécharger: 'Download',
  Ouvrir: 'Open',
  'Redémarrer maintenant': 'Restart now',
  'Mises à jour de Localia': 'Localia updates',
  'Localia peut vérifier au démarrage si une nouvelle version est publiée sur GitHub. Seule la liste publique des versions est lue : aucune donnée ne quitte cet ordinateur. Rien n’est installé sans votre accord.':
    'Localia can check at startup whether a new version is published on GitHub. Only the public list of versions is read: no data leaves this computer. Nothing is installed without your consent.',
  'Rechercher les mises à jour au démarrage': 'Check for updates at startup',
  'Rechercher maintenant': 'Check now',
  'Recherche en cours…': 'Checking…',
  'Localia est à jour.': 'Localia is up to date.',
  'Recherche impossible : ': 'Check failed: ',
  'Image disque ouverte : glissez Localia dans Applications.':
    'Disk image opened: drag Localia into Applications.',
  'Contraste élevé : textes plus foncés et bordures plus visibles':
    'High contrast: darker text and more visible borders',
  'Texte normal': 'Normal text',
  'Texte grand': 'Large text',
  'Texte très grand': 'Very large text',
  'Joindre une photo (JPEG, PNG, WebP), ou la coller dans le message. Lue par les modèles qui savent lire les images.':
    'Attach a photo (JPEG, PNG, WebP), or paste it into the message. Read by models that can read images.',
  'Entrée pour envoyer · Maj + Entrée pour revenir à la ligne · une adresse https://… collée est lue comme page web':
    'Enter to send · Shift + Enter for a new line · a pasted https://… address is read as a web page',
  'Les réponses de l’IA peuvent contenir des erreurs. Vérifiez les informations importantes.':
    'AI answers may contain errors. Check important information.',
  Vous: 'You',
  '＋ Mémoire du projet': '＋ Project memory',
  'Ajouter cette réponse aux notes du projet de la conversation':
    'Add this answer to the notes of the conversation’s project',
  'Préparation de la réponse…': 'Preparing the answer…',
  // Choix du métier
  'PREMIER LANCEMENT · ÉTAPE 1 SUR 2': 'FIRST LAUNCH · STEP 1 OF 2',
  'CHANGER DE MÉTIER': 'CHANGE PROFESSION',
  'Quel est votre métier ?': 'What is your profession?',
  'Localia adapte ses tâches, ses compétences et les modèles conseillés à votre travail. Vous pourrez en changer à tout moment.':
    'Localia adapts its tasks, skills and recommended models to your work. You can change it at any time.',
  'Vos documents et vos photos ne quittent jamais cet ordinateur.':
    'Your documents and photos never leave this computer.',
  'Choisi :': 'Chosen:',
  Continuer: 'Continue',
  'ou, sans choisir de métier': 'or, without choosing a profession',
  Anonymisation: 'Anonymisation',
  'Calculs vérifiés': 'Checked calculations',
  'Bibliographie et Zotero': 'Bibliography and Zotero',
  Langue: 'Language',
  // Suggestions de l'accueil
  ENSEIGNANT: 'TEACHER',
  CHERCHEUR: 'RESEARCHER',
  'Préparer un cours': 'Prepare a lesson',
  'Plan, objectifs, exemples, activités': 'Outline, objectives, examples, activities',
  'Créer un QCM': 'Create a quiz',
  'Questions et corrigé, à partir d’un chapitre': 'Questions and answer key, from a chapter',
  'Préparer un examen ou un contrôle': 'Prepare an exam or a test',
  'Sujet, barème et corrigé': 'Paper, marking scheme and answer key',
  'Corriger une copie': 'Mark a student paper',
  'Avec votre grille, photo de la copie acceptée': 'With your rubric; a photo of the paper is fine',
  'Relire un article': 'Review an article',
  'Incohérences, chiffres et références': 'Inconsistencies, figures and references',
  'Rédiger un article': 'Write an article',
  'Plan, introduction, méthodes, discussion': 'Outline, introduction, methods, discussion',
  'Rédiger une thèse': 'Write a thesis',
  'Chapitres, état de l’art, cohérence': 'Chapters, literature review, consistency',
  'Compte rendu de consultation': 'Consultation report',
  'À partir de vos notes': 'From your notes',
  'Synthèse d’un dossier': 'Summary of a file',
  'Chronologie, avec les pages': 'Timeline, with the pages',
  'Explication pour un patient': 'Explanation for a patient',
  'Des mots simples, sans jargon': 'Simple words, no jargon',
  'Analyser un contrat': 'Analyse a contract',
  'Obligations, durées, montants': 'Obligations, durations, amounts',
  'Repérer les clauses à risque': 'Spot risky clauses',
  'Avec l’article concerné': 'With the article concerned',
  'Courrier ou mise en demeure': 'Letter or formal notice',
  'Précis, à compléter': 'Precise, to complete',
  'Rédiger un courrier': 'Write a letter',
  'Objet, corps, formule de politesse': 'Subject, body, closing',
  'Compte rendu de réunion': 'Meeting minutes',
  'Décisions et actions': 'Decisions and actions',
  'Note de synthèse': 'Briefing note',
  'Constats, options, recommandation': 'Findings, options, recommendation',
  'Analyser un relevé': 'Analyse a statement',
  'Catégories, totaux, anomalies': 'Categories, totals, anomalies',
  'Vérifier une facture': 'Check an invoice',
  'Chaque calcul refait': 'Every calculation redone',
  'Budget prévisionnel': 'Forecast budget',
  'Hypothèses et calculs écrits': 'Written assumptions and calculations',
  'Rédiger un devis': 'Write a quote',
  'Tableau chiffré, calculs vérifiés': 'Priced table, checked calculations',
  'Répondre à un client': 'Reply to a customer',
  'Courtois et précis': 'Courteous and precise',
  'Analyser les ventes': 'Analyse sales',
  'Évolutions et meilleurs produits': 'Trends and best products',
  'Écrire ou corriger du code': 'Write or fix code',
  'Complet et expliqué': 'Complete and explained',
  'Calculs de dimensionnement': 'Sizing calculations',
  'Formules et unités, calculs vérifiés': 'Formulas and units, checked calculations',
  'Lire un schéma ou une pièce': 'Read a drawing or a part',
  'Photo acceptée': 'Photo accepted',
  'Article ou communiqué': 'Article or press release',
  'Faits sourcés, citations exactes': 'Sourced facts, exact quotations',
  'Vérifier les faits': 'Fact-check',
  'Confirmé, contredit ou non vérifiable': 'Confirmed, contradicted or unverifiable',
  'Résumer une interview': 'Summarise an interview',
  'Idées et citations clés': 'Key ideas and quotations',
  'Écrire une lettre': 'Write a letter',
  'Expliquer un document': 'Explain a document',
  'Que montre cette photo ?': 'What does this photo show?',
  'Traduire en anglais': 'Translate into French',
  'Analyser un tableau de données': 'Analyse a data table',
  // Autres pages (Bibliothèque, Benchmark, Projets, Bibliographie, Fichiers, Performances,
  // Guide, Compétences, Réglages)
  'CHOISISSEZ VOTRE INTELLIGENCE': 'CHOOSE YOUR INTELLIGENCE',
  'Une IA à votre mesure.': 'An AI that fits you.',
  'Téléchargez un modèle, puis utilisez-le hors ligne.': 'Download a model, then use it offline.',
  'Commencez par un petit modèle.': 'Start with a small model.',
  'Moteur intégré : télécharger depuis Hugging Face': 'Built-in engine: download from Hugging Face',
  'Ces modèles fonctionnent sans Ollama. Le téléchargement reprend là où il s’est arrêté si la connexion coupe, et le fichier est vérifié (empreinte SHA-256) avant d’être utilisé. Chaque modèle a sa licence : lisez-la avant un usage commercial.':
    'These models work without Ollama. The download resumes where it stopped if the connection drops, and the file is checked (SHA-256 fingerprint) before use. Each model has its own licence: read it before any commercial use.',
  'Mettre en pause': 'Pause',
  'Autre fichier GGUF de Hugging Face (adresse du fichier)':
    'Another GGUF file from Hugging Face (file address)',
  'Avec Ollama (facultatif)': 'With Ollama (optional)',
  'Si Ollama est installé, Localia utilise aussi ses modèles. Téléchargement par Ollama :':
    'If Ollama is installed, Localia also uses its models. Download through Ollama:',
  'POUR COMMENCER': 'TO GET STARTED',
  'Léger et multilingue : un bon début sur un ordinateur de 8 Go.':
    'Light and multilingual: a good start on an 8 GB computer.',
  'Télécharger un autre modèle du catalogue Ollama':
    'Download another model from the Ollama catalogue',
  'Indiquez le nom exact et sa version. La licence dépend du modèle choisi.':
    'Give the exact name and its version. The licence depends on the model chosen.',
  'Installés sur ce Mac': 'Installed on this Mac',
  'Installés sur cet ordinateur': 'Installed on this computer',
  'Internet est nécessaire pour télécharger les modèles. Les modèles cloud sont exclus.':
    'Internet is needed to download models. Cloud models are excluded.',
  'BENCHMARK · ÉTAPE 1': 'BENCHMARK · STEP 1',
  'Lancer une série.': 'Run a series.',
  'Même tâche, plusieurs modèles : chaque modèle choisi traite toutes les questions à la suite, avec ses réglages, puis il est déchargé pour libérer la mémoire. Son temps de chargement est mesuré à part. Les résultats se notent et s’analysent à l’étape 2.':
    'Same task, several models: each chosen model handles all the questions in turn, with its settings, then is unloaded to free memory. Its loading time is measured separately. Results are graded and analysed in step 2.',
  'Tâche à confier aux modèles': 'Task for the models',
  'Plusieurs questions : séparez-les par une ligne': 'Several questions: separate them with a line',
  '. Facultatif :': '. Optional:',
  'en première ligne d’une question, et': 'as the first line of a question, and',
  'pour la réponse attendue (jamais envoyée aux modèles).':
    'for the expected answer (never sent to the models).',
  'Importer des questions (.txt, .md)': 'Import questions (.txt, .md)',
  'Aucun document joint (facultatif).': 'No document attached (optional).',
  'Modèles à comparer': 'Models to compare',
  Répétitions: 'Repetitions',
  Départ: 'Start',
  'Lancer la série': 'Run the series',
  'Annuler le départ programmé': 'Cancel the scheduled start',
  'Séries enregistrées': 'Saved series',
  'BENCHMARK · ÉTAPE 2': 'BENCHMARK · STEP 2',
  'Résultats et notation.': 'Results and grading.',
  'Toutes les séries lancées à l’étape 1, réunies : précision, taux d’invention, notes, durées et vitesses, avec écart-type sur les répétitions. Notez les réponses à l’aveugle, importez les notes d’autres correcteurs, puis exportez données, graphiques et conditions de l’expérience.':
    'All the series run in step 1, together: accuracy, invention rate, grades, durations and speeds, with standard deviation over repetitions. Grade the answers blind, import other graders’ grades, then export data, charts and experimental conditions.',
  'Notes de': 'Grades by',
  Correcteur: 'Grader',
  'Noter à l’aveugle': 'Grade blind',
  'Importer des notes (CSV)': 'Import grades (CSV)',
  'Exporter :': 'Export:',
  'Données (CSV)': 'Data (CSV)',
  'Données (JSON)': 'Data (JSON)',
  'Conditions (Markdown)': 'Conditions (Markdown)',
  'Fiche de notation (CSV)': 'Grading sheet (CSV)',
  'Séries incluses': 'Series included',
  'Afficher la réponse attendue': 'Show the expected answer',
  Verdict: 'Verdict',
  Correct: 'Correct',
  Partiel: 'Partial',
  Faux: 'Wrong',
  'Hors sujet': 'Off topic',
  'Contient une invention (fait faux présenté comme vrai)':
    'Contains an invention (a false fact presented as true)',
  'Note (facultative)': 'Grade (optional)',
  Commentaire: 'Comment',
  'Enregistrer et suivante': 'Save and next',
  Passer: 'Skip',
  Terminer: 'Finish',
  'MÉMOIRE DE VOS TRAVAUX': 'MEMORY OF YOUR WORK',
  'Projets.': 'Projects.',
  'Chaque projet garde vos documents et vos notes : sources, décisions, définitions, résultats. Dans une conversation liée à un projet, les notes et les passages utiles des documents sont envoyés au modèle comme contexte. Tout reste sur cet ordinateur.':
    'Each project keeps your documents and notes: sources, decisions, definitions, results. In a conversation linked to a project, the notes and the useful passages of the documents are sent to the model as context. Everything stays on this computer.',
  'Nom du nouveau projet': 'Name of the new project',
  'Créer le projet': 'Create the project',
  'Nom du projet': 'Project name',
  'Supprimer le projet': 'Delete the project',
  'Description (envoyée avec la mémoire)': 'Description (sent with the memory)',
  Notes: 'Notes',
  'Titre de la note': 'Note title',
  'Texte de la note': 'Note text',
  'Ajouter la note': 'Add the note',
  'Annuler la modification': 'Cancel the change',
  'SOURCES FIABLES': 'RELIABLE SOURCES',
  'Bibliographie.': 'Bibliography.',
  'Vérifiez que les citations d’un article renvoient à la bonne référence, que les références existent vraiment, et trouvez des articles.':
    'Check that an article’s citations point to the right reference, that the references really exist, and find articles.',
  'Autoriser la recherche en ligne (Crossref, OpenAlex)':
    'Allow online search (Crossref, OpenAlex)',
  'Désactivée par défaut. Une fois activée, seul le texte de votre recherche ou de la référence à vérifier est envoyé à api.crossref.org et api.openalex.org ; jamais vos documents, notes ni conversations.':
    'Off by default. Once on, only the text of your search or of the reference to check is sent to api.crossref.org and api.openalex.org; never your documents, notes or conversations.',
  'Citations d’un PDF (sur votre Mac)': 'Citations in a PDF (on your Mac)',
  'Citations d’un PDF (sur votre ordinateur)': 'Citations in a PDF (on your computer)',
  'Chaque citation « Auteur [n] » ou « Auteur et al. [n] » du texte est comparée à la référence [n] de la bibliographie du document.':
    'Each citation “Author [n]” or “Author et al. [n]” in the text is compared with reference [n] of the document’s bibliography.',
  'Choisir un PDF': 'Choose a PDF',
  'Existence des références (en ligne)': 'Do the references exist? (online)',
  'Une référence par ligne, ou celles du PDF ci-dessus. Chacune est comparée à Crossref : titre, premier auteur, année et DOI.':
    'One reference per line, or those of the PDF above. Each is compared with Crossref: title, first author, year and DOI.',
  'Références à vérifier': 'References to check',
  'Vérifier sur Crossref (en ligne)': 'Check on Crossref (online)',
  'Comparer à ma bibliothèque Zotero': 'Compare with my Zotero library',
  'Veille bibliographique': 'Literature watch',
  'Localia cherche les nouveaux articles de vos sujets sur OpenAlex, chaque jour ou chaque semaine, tant qu’elle est ouverte et que la recherche en ligne est autorisée. Seul le texte du sujet est envoyé.':
    'Localia looks for new articles on your topics on OpenAlex, every day or every week, while it is open and online search is allowed. Only the topic text is sent.',
  'Sujet à suivre': 'Topic to follow',
  Fréquence: 'Frequency',
  'Chaque semaine': 'Every week',
  'Chaque jour': 'Every day',
  'Suivre ce sujet': 'Follow this topic',
  '⚠ La recherche en ligne est désactivée : la veille est en attente. Cochez « Autoriser la recherche en ligne » en haut de cet onglet.':
    '⚠ Online search is off: the watch is on hold. Tick “Allow online search” at the top of this tab.',
  'Ma bibliothèque Zotero (sur votre Mac)': 'My Zotero library (on your Mac)',
  'Ma bibliothèque Zotero (sur votre ordinateur)': 'My Zotero library (on your computer)',
  'Recherche dans Zotero': 'Search in Zotero',
  'Chercher dans Zotero': 'Search Zotero',
  'Rechercher des articles (en ligne)': 'Search for articles (online)',
  Recherche: 'Search',
  Rechercher: 'Search',
  'Ajouter au projet': 'Add to project',
  'ACTIONS AVEC VOTRE ACCORD': 'ACTIONS WITH YOUR CONSENT',
  'Fichiers.': 'Files.',
  'Décrivez ce que vous voulez faire dans un dossier (classer, renommer, créer des dossiers ou une note). Le modèle propose un plan, Localia vérifie chaque action, et rien n’est modifié avant que vous ne validiez.':
    'Describe what you want to do in a folder (sort, rename, create folders or a note). The model proposes a plan, Localia checks each action, and nothing is changed before you approve.',
  'Seulement dans les dossiers que vous autorisez ci-dessous.':
    'Only in the folders you allow below.',
  'Le modèle ne voit que les noms, types et tailles des fichiers, jamais leur contenu.':
    'The model only sees file names, types and sizes, never their content.',
  'Aucun fichier n’est écrasé ni supprimé définitivement : ce qui est retiré va à la Corbeille.':
    'No file is overwritten or permanently deleted: what is removed goes to the Bin.',
  'Chaque opération est inscrite au journal et peut être annulée.':
    'Each operation is logged and can be undone.',
  'Dossiers autorisés': 'Allowed folders',
  'Autoriser un dossier…': 'Allow a folder…',
  'Que voulez-vous faire ?': 'What do you want to do?',
  Dossier: 'Folder',
  Modèle: 'Model',
  Demande: 'Request',
  'Proposer un plan': 'Propose a plan',
  'Plan proposé': 'Proposed plan',
  Appliquer: 'Apply',
  Abandonner: 'Discard',
  Journal: 'Log',
  'CHOISIR LE BON MODÈLE': 'CHOOSING THE RIGHT MODEL',
  'Performances de votre ordinateur.': 'Your computer’s performance.',
  'Performances de votre ordinateur': 'Your computer’s performance',
  'Localia analyse le processeur, la mémoire et la carte graphique, puis indique quels modèles tiennent dans la mémoire et à quelle vitesse ils répondent.':
    'Localia analyses the processor, memory and graphics card, then shows which models fit in memory and how fast they answer.',
  'Analyser à nouveau': 'Analyse again',
  'Carte graphique du moteur intégré': 'Graphics card for the built-in engine',
  'Analyser votre PC': 'Analyse your PC',
  Documents: 'Documents',
  'Ajouter des documents': 'Add documents',
  'Sans projet': 'No project',
  'Poser une question sur ce projet': 'Ask a question about this project',
  'ou glissez-les ici · PDF (même scanné), Word, Excel, PowerPoint, CSV, textes et photos (texte lu par reconnaissance de caractères)':
    'or drop them here · PDF (even scanned), Word, Excel, PowerPoint, CSV, text and photos (text read by character recognition)',
  'Aucun document pour l’instant.': 'No documents yet.',
  'Contient des phrases adressées à une IA : relisez ce document, il pourrait chercher à détourner les réponses.':
    'Contains sentences addressed to an AI: review this document, it may try to hijack the answers.',
  PROJETS: 'PROJECTS',
  'Nouveau projet': 'New project',
  'Votre domaine': 'Your field',
  Autres: 'More',
  'Autres domaines': 'Other fields',
  Général: 'General',
  Enseignement: 'Teaching',
  Chercheur: 'Researcher',
  Juridique: 'Legal',
  'Entreprise et commerce': 'Business and trade',
  Ingénierie: 'Engineering',
  'Communication et journalisme': 'Communication and journalism',
  Santé: 'Health',
  'Type de demande': 'Request type',
  'Explorer une idée': 'Explore an idea',
  Joindre: 'Attach',
  Conseillé: 'Recommended',
  'Votre choix': 'Your choice',
  Prêt: 'Ready',
  'Démarrage…': 'Starting…',
  'Reprendre un projet': 'Resume a project',
  'Voir tout →': 'See all →',
  'Documents, consignes et conversations au même endroit.':
    'Documents, instructions and conversations in one place.',
  ', que voulez-vous faire ?': ', what would you like to do?',
  'Posez une question, explorez une idée ou analysez un document.':
    'Ask a question, explore an idea or analyse a document.',
  'Comment puis-je vous aider aujourd’hui ?': 'How can I help you today?',
  'Joignez un PDF, un Word ou un Excel, puis dites ce que vous voulez en savoir…':
    'Attach a PDF, Word or Excel file, then say what you want to know…',
  'Décrivez votre idée : Localia la structure, en relève les forces et les points à vérifier…':
    'Describe your idea: Localia structures it and points out strengths and things to check…',
  'Modèle choisi par vous. Cliquez pour en changer.': 'Model chosen by you. Click to change it.',
  'Automatique (conseillé)': 'Automatic (recommended)',
  Toujours: 'Always',
  'Jamais (processeur seulement)': 'Never (processor only)',
  'Vérification de la carte graphique…': 'Checking the graphics card…',
  'Carte graphique : vérification impossible : ': 'Graphics card: check failed: ',
  'Carte graphique utilisée : non (réglage « Jamais ») : le moteur calcule sur le processeur.':
    'Graphics card used: no (“Never” setting): the engine computes on the processor.',
  'Carte graphique utilisée : non : aucune carte prise en charge par le moteur sur cet ordinateur, le calcul se fait sur le processeur.':
    'Graphics card used: no: no card supported by the engine on this computer, the processor does the work.',
  'Vos modèles': 'Your models',
  'Le verdict est une estimation à partir de la taille du modèle et de la mémoire. La vitesse vient de vos séries du Benchmark (usage réel, avec documents), ou d’un test rapide (« Mesurer » : une courte réponse, puis le modèle est déchargé). Le test rapide donne la meilleure vitesse ; avec un long document ou une longue réponse, elle baisse.':
    'The verdict is an estimate from the model size and memory. The speed comes from your Benchmark series (real use, with documents), or from a quick test (“Measure”: a short answer, then the model is unloaded). The quick test gives the best speed; with a long document or a long answer, it drops.',
  'Modèles conseillés à télécharger': 'Recommended models to download',
  BIENVENUE: 'WELCOME',
  'Guide de démarrage.': 'Getting started.',
  'Localia fait tourner des modèles d’IA sur votre ordinateur, sans Internet une fois le modèle téléchargé. Deux étapes suffisent, sans rien installer d’autre.':
    'Localia runs AI models on your computer, without Internet once the model is downloaded. Two steps are enough, with nothing else to install.',
  '1. Télécharger un modèle': '1. Download a model',
  'Un seul téléchargement depuis Hugging Face (Internet nécessaire, reprise possible si la connexion coupe) ; ensuite le modèle fonctionne hors ligne, avec le moteur intégré de Localia.':
    'A single download from Hugging Face (Internet needed, resumes if the connection drops); then the model works offline, with Localia’s built-in engine.',
  '2. Poser une première question': '2. Ask a first question',
  'Vous utilisez déjà Ollama ? (facultatif)': 'Already using Ollama? (optional)',
  'Localia sait aussi utiliser les modèles d’Ollama ; ceux au format standard peuvent même passer au moteur intégré sans nouveau téléchargement (Bibliothèque de modèles).':
    'Localia can also use Ollama’s models; those in the standard format can even move to the built-in engine without a new download (Model library).',
  'Et ensuite': 'And then',
  'Le trombone sous la zone de message (ou un fichier glissé dans la fenêtre) : un PDF, des consignes (.md, .txt) ou des données (.csv) à joindre à la conversation. Pour une page web, collez son adresse dans le message.':
    'The paperclip under the message box (or a file dragged into the window): a PDF, instructions (.md, .txt) or data (.csv) to attach to the conversation. For a web page, paste its address in the message.',
  'Compétences : tapez': 'Skills: type',
  'au début d’un message, par exemple': 'at the start of a message, for example',
  ou: 'or',
  'Benchmark : comparez vos modèles sur vos propres questions ; Localia conseille ensuite le meilleur modèle pour chaque tâche.':
    'Benchmark: compare your models on your own questions; Localia then recommends the best model for each task.',
  'Vos données restent sur cet ordinateur ; elles peuvent être chiffrées (Réglages).':
    'Your data stays on this computer; it can be encrypted (Settings).',
  'Ne plus afficher ce guide au démarrage': 'Don’t show this guide at startup',
  Fermer: 'Close',
  'RECETTES RÉUTILISABLES': 'REUSABLE RECIPES',
  'Compétences.': 'Skills.',
  'Une compétence donne au modèle des consignes précises pour un type de travail. Un parcours enchaîne plusieurs compétences, étape par étape.':
    'A skill gives the model precise instructions for a type of work. A path chains several skills, step by step.',
  'Pour appeler une compétence': 'To call a skill',
  ', commencez votre message par son appel, par exemple':
    ', start your message with its call, for example',
  ', ou choisissez-la dans le menu': ', or choose it in the menu',
  'd’une conversation. Tapez': 'of a conversation. Type',
  'pour voir les suggestions,': 'to see suggestions,',
  'pour revenir ici.': 'to come back here.',
  'Chaque compétence est un fichier Markdown du dossier':
    'Each skill is a Markdown file in the folder',
  ': modifiez-la dans votre éditeur, ajoutez-en, partagez-les. Le fichier LISEZ-MOI.txt du dossier explique le format.':
    ': edit it in your editor, add more, share them. The folder’s LISEZ-MOI.txt file explains the format.',
  'Nouvelle compétence': 'New skill',
  'Ouvrir le dossier': 'Open the folder',
  Recharger: 'Reload',
  'OPTIMISER VOS MODÈLES': 'TUNE YOUR MODELS',
  'Réglages par modèle.': 'Settings per model.',
  'Ces réglages s’appliquent aux conversations et aux comparaisons. Un champ vide garde la valeur prévue par le modèle, affichée en grisé.':
    'These settings apply to conversations and comparisons. An empty field keeps the model’s own value, shown in grey.',
  Température: 'Temperature',
  'Plus bas : réponses plus précises et régulières. Plus haut : plus variées et créatives.':
    'Lower: more precise and consistent answers. Higher: more varied and creative.',
  'Contexte (tokens)': 'Context (tokens)',
  'Mémoire de travail : historique, document et réponse. Plus grand : plus de mémoire vive utilisée et plus lent.':
    'Working memory: history, document and answer. Larger: more RAM used and slower.',
  'Longueur maximale de réponse (tokens)': 'Maximum answer length (tokens)',
  'Vide : pas de limite fixée par Localia.': 'Empty: no limit set by Localia.',
  'Ne garde que les mots les plus probables dont la probabilité cumulée atteint cette valeur.':
    'Keeps only the most likely words whose cumulative probability reaches this value.',
  'Nombre de mots candidats examinés à chaque étape.':
    'Number of candidate words considered at each step.',
  'Pénalité de répétition': 'Repetition penalty',
  'Au-dessus de 1 : décourage les répétitions.': 'Above 1: discourages repetition.',
  'Graine (seed)': 'Seed',
  'Avec la même graine, la même demande produit le même texte : utile pour comparer.':
    'With the same seed, the same request produces the same text: useful for comparing.',
  'Threads processeur': 'Processor threads',
  'Vide : choix automatique d’Ollama. Sa documentation recommande le nombre de cœurs physiques.':
    'Empty: chosen automatically by Ollama. Its documentation recommends the number of physical cores.',
  'Maintien en mémoire': 'Keep in memory',
  'Par défaut (5 minutes)': 'Default (5 minutes)',
  'Décharger après chaque réponse': 'Unload after each answer',
  '1 heure': '1 hour',
  'Plus long : réponses suivantes plus rapides, mémoire vive occupée.':
    'Longer: faster next answers, RAM stays used.',
  Réflexion: 'Thinking',
  'Par défaut du modèle': 'Model default',
  Désactivée: 'Off',
  'Désactivée : réponses plus rapides, souvent moins raisonnées.':
    'Off: faster answers, often less reasoned.',
  'Consigne permanente': 'Standing instruction',
  'Envoyée au modèle avant chaque conversation.': 'Sent to the model before each conversation.',
  'Revenir aux valeurs du modèle': 'Back to the model’s values',
  'Métiers Santé, Juridique, Administration et Finance : avant l’envoi au modèle, Localia remplace les noms précédés d’une civilité ou écrits « Prénom NOM », les e-mails, téléphones, IBAN, numéros de carte, de sécurité sociale, de dossier ou de pièce, les adresses et les dates de naissance par des étiquettes comme [PERSONNE 1] ; la réponse affichée remet les vraies valeurs. Le repérage ne voit pas tout : ajoutez ici les mots à toujours masquer (noms sans civilité, lieux, sociétés…), un par ligne.':
    'Health, Legal, Administration and Finance professions: before sending to the model, Localia replaces names preceded by a title or written “First LAST”, e-mails, phone numbers, IBANs, card, social security, file or ID numbers, addresses and dates of birth with labels such as [PERSONNE 1]; the answer shown restores the real values. Detection does not catch everything: add here the words to always mask (names without a title, places, companies…), one per line.',
  'Mots toujours masqués': 'Words always masked',
  'Enregistrer la liste': 'Save the list',
  Anonymisation: 'Anonymisation',
  'Données sur ce Mac': 'Data on this Mac',
  'Données sur cet ordinateur': 'Data on this computer',
  'Conversations, comparaisons, projets, textes extraits des PDF, réglages et journal des actions sont enregistrés dans le dossier de Localia. Chiffrés, ils sont illisibles sans la clé, gardée dans le trousseau de macOS : copie du dossier, sauvegarde, autre compte de l’ordinateur.':
    'Conversations, comparisons, projects, text extracted from PDFs, settings and the action log are stored in Localia’s folder. When encrypted, they are unreadable without the key, kept in the macOS keychain: copy of the folder, backup, another account on the computer.',
  'Exporter la clé de secours': 'Export the recovery key',
  'Importer la clé de secours': 'Import the recovery key',
  'Sans le trousseau ni la clé de secours, des données chiffrées sont perdues : exportez la clé de secours et gardez-la hors de ce Mac. Le chiffrement ne protège pas contre un logiciel malveillant qui tourne sur votre session, ni les copies faites avant l’activation (sauvegardes Time Machine) ; FileVault chiffre tout le disque.':
    'Without the keychain or the recovery key, encrypted data is lost: export the recovery key and keep it off this Mac. Encryption does not protect against malware running in your session, nor copies made before it was turned on (Time Machine backups); FileVault encrypts the whole disk.',
  'Accès depuis vos autres appareils': 'Access from your other devices',
  'Utilisez Localia depuis votre téléphone ou un autre ordinateur : les modèles tournent toujours sur ce Mac, et les conversations y restent. Désactivé par défaut.':
    'Use Localia from your phone or another computer: the models still run on this Mac, and the conversations stay there. Off by default.',
  'Autoriser l’accès depuis mes autres appareils': 'Allow access from my other devices',
  'Changer la clé (déconnecte tous les appareils)': 'Change the key (disconnects all devices)',
  'Même Wi-Fi': 'Same Wi-Fi',
  ': scannez le QR code « réseau local » avec l’appareil photo du téléphone. Utilisez un Wi-Fi de confiance (maison, bureau) : sur ce réseau, les échanges ne sont pas chiffrés.':
    ': scan the “local network” QR code with the phone’s camera. Use a trusted Wi-Fi (home, office): on this network, the exchanges are not encrypted.',
  'Depuis l’extérieur': 'From outside',
  ': installez Tailscale (gratuit, tailscale.com) sur ce Mac et sur l’autre appareil, avec le même compte ; une adresse « Tailscale » apparaît alors ici, avec son QR code. Les échanges sont chiffrés, et ce Mac n’est pas ouvert à Internet.':
    ': install Tailscale (free, tailscale.com) on this Mac and on the other device, with the same account; a “Tailscale” address then appears here, with its QR code. The exchanges are encrypted, and this Mac is not opened to the Internet.',
  'Ce Mac doit rester allumé, avec Localia ouverte. Au premier lancement, macOS peut demander d’autoriser les connexions entrantes : acceptez.':
    'This Mac must stay on, with Localia open. On first launch, macOS may ask to allow incoming connections: accept.',
  'Ex. Lis ce document et décris son contenu en cinq points.':
    'E.g. Read this document and describe its content in five points.',
  'Nombre d’exécutions de la série, pour mesurer la variabilité':
    'Number of runs of the series, to measure variability',
  'Vide : départ immédiat. Une heure : la série démarre à cette heure (le lendemain si elle est passée).':
    'Empty: start now. A time: the series starts at that time (the next day if it has passed).',
  'Nom du nouveau projet, par exemple Thèse': 'Name of the new project, for example Thesis',
  'Titre (facultatif)': 'Title (optional)',
  'Une information à retenir : source, décision, définition, résultat…':
    'Something to remember: source, decision, definition, result…',
  'Une référence par ligne': 'One reference per line',
  'Titre, auteur ou année (ex. mildiou, Mahlein, 2016)':
    'Title, author or year (e.g. late blight, Mahlein, 2016)',
  'Ex. Classe les PDF dans un dossier par année d’après leur nom, sans toucher aux autres fichiers.':
    'E.g. Sort the PDFs into folders by year based on their names, without touching the other files.',
  'Ex. Réponds toujours en français, de façon concise.':
    'E.g. Always answer in English, concisely.',
  'Ex. qwen2.5:1.5b': 'E.g. qwen2.5:1.5b',
  'Ex. late blight forecasting machine learning': 'E.g. late blight forecasting machine learning',
  'Ex. late blight deep learning forecasting': 'E.g. late blight deep learning forecasting',
  // Messages proposés par les suggestions de « Une question ? »
  'Aide-moi à écrire une lettre pour ': 'Help me write a letter to ',
  'Explique-moi simplement ce document.': 'Explain this document to me simply.',
  'Traduis en anglais : ': 'Translate into French: ',
  'Analyse ce tableau de données.': 'Analyse this data table.',
  'Pas encore assez de réponses notées dans votre Benchmark pour conseiller un modèle pour cette tâche.':
    'Not enough graded answers in your Benchmark yet to recommend a model for this task.',
  // Benchmark (étapes)
  'Étapes du Benchmark': 'Benchmark steps',
  'Lancer une série': 'Run a series',
  'Résultats et notation': 'Results and grading',
  // Panneau de la conversation à onglets.
  'Panneau de la conversation': 'Conversation panel',
  Panneau: 'Panel',
  Réglages: 'Settings',
  Sources: 'Sources',
  'Réglages, sources citées et projet de la conversation':
    'Settings, cited sources and project of the conversation',
  'Document joint': 'Attached document',
  'Aucune source citée pour l’instant.': 'No source cited yet.',
  'Joignez un document ou choisissez un projet avec des documents : les passages cités dans les réponses s’affichent ici, avec leur vérification.':
    'Attach a document or choose a project with documents: passages cited in the answers appear here, with their check.',
  'Aucun projet pour cette conversation.': 'No project for this conversation.',
  'Un projet garde l’objectif, les étapes, les décisions et les documents : Localia s’en sert pour chaque réponse.':
    'A project keeps the objective, steps, decisions and documents: Localia uses them for every answer.',
  'Choisir un projet': 'Choose a project',
  'Pas encore d’étapes : ajoutez-les depuis la page du projet.':
    'No steps yet: add them from the project page.',
  'Dernière décision': 'Latest decision',
  'Ouvrir le projet': 'Open the project',
  // Benchmark simplifié.
  'Quel modèle pour votre travail ?': 'Which model for your work?',
  'Posez les mêmes questions à plusieurs modèles, sur cet ordinateur, puis notez les réponses à l’étape 2 : Localia vous dit lequel garder.':
    'Ask several models the same questions, on this computer, then grade the answers in step 2: Localia tells you which one to keep.',
  'Les questions': 'The questions',
  'Questions d’essai prêtes (5)': 'Ready-made starter questions (5)',
  'Écrivez une question, ou prenez les questions d’essai prêtes. Ex. Résume ce texte en cinq points.':
    'Write a question, or use the ready-made starter questions. E.g. Summarise this text in five points.',
  'Plusieurs questions, titre, réponse attendue : le format':
    'Several questions, title, expected answer: the format',
  'Les modèles': 'The models',
  'Choisir pour moi (jusqu’à 3, selon la mémoire)': 'Choose for me (up to 3, based on memory)',
  'Tout décocher': 'Clear all',
  'Options : répétitions, départ programmé, document PDF':
    'Options: repetitions, scheduled start, PDF document',
  'Ajoutez au moins une question.': 'Add at least one question.',
  'Choisissez au moins un modèle.': 'Choose at least one model.',
  'Remplacer les questions écrites par les questions d’essai ?':
    'Replace the questions you wrote with the starter questions?',
  'Aucun modèle installé ne tient confortablement dans la mémoire.':
    'No installed model fits comfortably in memory.',
  'Notez les réponses sans savoir quel modèle les a écrites : Localia en déduit le modèle à garder. Les mesures détaillées et les exports sont plus bas.':
    'Grade the answers without knowing which model wrote them: Localia deduces the model to keep. Detailed measures and exports are below.',
  Correcteurs: 'Graders',
  'Notez les réponses pour savoir quel modèle garder.':
    'Grade the answers to know which model to keep.',
  'Commencer la notation': 'Start grading',
  'Ce modèle n’est plus installé sur cet ordinateur.':
    'This model is no longer installed on this computer.',
  'Moins de 10 réponses notées : verdict indicatif.':
    'Fewer than 10 graded answers: indicative verdict.',
  // Preuve locale : journal des connexions, garanties.
  'Preuve locale · 30 derniers jours': 'Local proof · last 30 days',
  'échanges avec le modèle, sur cet ordinateur': 'exchanges with the model, on this computer',
  'connexions à Internet': 'Internet connections',
  'de données dans le dossier de Localia': 'of data in the Localia folder',
  'Connexions à Internet': 'Internet connections',
  'Ce qui est garanti': 'What is guaranteed',
  'Ouvrir le dossier des données': 'Open the data folder',
  'Effacer le journal': 'Clear the log',
  'Rien n’a quitté cet ordinateur.': 'Nothing has left this computer.',
  'Aucune connexion à Internet en 30 jours : conversations, documents et projets sont restés ici.':
    'No Internet connection in 30 days: conversations, documents and projects stayed here.',
  'Vos conversations et vos documents sont restés sur cet ordinateur : ces connexions n’ont transmis aucun de vos textes.':
    'Your conversations and documents stayed on this computer: these connections sent none of your text.',
  'Aucune : rien n’a quitté cet ordinateur.': 'None: nothing has left this computer.',
  Date: 'Date',
  Destination: 'Destination',
  Raison: 'Reason',
  Envoyé: 'Sent',
  Rien: 'Nothing',
  Autre: 'Other',
  'Recherche bibliographique en ligne': 'Online bibliography search',
  'Le texte de la recherche': 'The search text',
  'Vérification des mises à jour': 'Update check',
  'Rien (liste publique des versions lue)': 'Nothing (public release list read)',
  'Téléchargement d’un modèle': 'Model download',
  'Lecture d’une page web demandée': 'Requested web page read',
  'L’adresse de la page': 'The page address',
  'Demande de la fenêtre bloquée': 'Window request blocked',
  'Rien (bloquée)': 'Nothing (blocked)',
  'Le nom du modèle': 'The model name',
  'Conversations traitées ici': 'Conversations processed here',
  'Les questions, documents et réponses ne vont qu’au modèle installé sur cet ordinateur.':
    'Questions, documents and answers only go to the model installed on this computer.',
  'Fenêtre sans accès à Internet': 'Window without Internet access',
  'L’interface ne peut contacter aucun serveur : toute tentative est bloquée et apparaît ci-dessus.':
    'The interface cannot contact any server: any attempt is blocked and shown above.',
  'Chiffrement des données': 'Data encryption',
  'Activé : fichiers illisibles sans la clé de cet ordinateur.':
    'On: files unreadable without this computer’s key.',
  'Désactivé : activez-le plus bas.': 'Off: turn it on below.',
  'Activée : le texte de vos recherches part vers Crossref et OpenAlex.':
    'On: the text of your searches goes to Crossref and OpenAlex.',
  'Désactivée.': 'Off.',
  'Désactivé.': 'Off.',
  'Mises à jour': 'Updates',
  'Vérifiées au démarrage : seule la liste publique des versions est lue.':
    'Checked at startup: only the public release list is read.',
  'Vérification désactivée.': 'Check turned off.',
  'Échanges sur cet ordinateur': 'Exchanges on this computer',
  'Échanges avec le modèle local et connexions à Internet, 14 derniers jours':
    'Exchanges with the local model and Internet connections, last 14 days',
  'Effacer le journal des connexions ? Les données de Localia ne sont pas touchées.':
    'Clear the connection log? Localia’s data is not affected.',
  // Recherche dans les documents : par le sens ou par les mots.
  'Chercher dans les documents': 'Search the documents',
  'Chercher dans les documents du projet': 'Search the project documents',
  'Chercher dans les documents : une idée, une question, un chiffre…':
    'Search the documents: an idea, a question, a figure…',
  Chercher: 'Search',
  'Installer la recherche par le sens (environ 620 Mo, sur cet ordinateur)':
    'Install search by meaning (about 620 MB, on this computer)',
  'Recherche par les mots seulement.': 'Search by words only.',
  'Recherche…': 'Searching…',
  'Aucun passage trouvé.': 'No passage found.',
  'Par le sens': 'By meaning',
  'Par les mots': 'By words',
  'Recherche par le sens installée : les documents seront indexés à la première recherche.':
    'Search by meaning installed: documents will be indexed at the first search.',
  // Livrables : versions, comparaison, export.
  Livrables: 'Deliverables',
  Modifier: 'Edit',
  'Comparer avec': 'Compare with',
  '＋ Nouveau livrable': '＋ New deliverable',
  'Titre du livrable': 'Deliverable title',
  'Version affichée': 'Version shown',
  'Texte du livrable': 'Deliverable text',
  'Enregistrer comme nouvelle version': 'Save as a new version',
  'Améliorer avec l’IA': 'Improve with AI',
  'Revenir à cette version': 'Restore this version',
  'Supprimer le livrable': 'Delete the deliverable',
  'Enregistrer comme livrable': 'Save as a deliverable',
  'Nouveau livrable': 'New deliverable',
  'Rapport, courrier, synthèse… Enregistrez une réponse comme livrable : chaque modification devient une version que vous pouvez comparer.':
    'Report, letter, summary… Save an answer as a deliverable: every change becomes a version you can compare.',
  'Les deux versions sont identiques.': 'The two versions are identical.',
  // Projets par objectif : objectif, échéance, étapes, décisions, chronologie.
  Objectif: 'Goal',
  'Objectif du projet': 'Project goal',
  'Ce que ce projet doit produire, et pour qui (ex. : dossier de prêt à remettre à la banque)':
    'What this project must deliver, and for whom (e.g. a loan file for the bank)',
  Échéance: 'Due date',
  Étapes: 'Steps',
  'Nouvelle étape': 'New step',
  'Ajouter une étape…': 'Add a step…',
  Ajouter: 'Add',
  'Demander à l’IA de proposer les étapes': 'Ask the AI to suggest the steps',
  Décisions: 'Decisions',
  'Nouvelle décision': 'New decision',
  'Ce qui a été décidé, et pourquoi…': 'What was decided, and why…',
  'Noter la décision': 'Record the decision',
  Chronologie: 'Timeline',
  'Découpez l’objectif en étapes à cocher.': 'Break the goal down into steps to tick off.',
  'Gardez ici les choix faits : le modèle les respectera.':
    'Keep the choices made here: the model will follow them.',
  'Retirer la décision': 'Remove the decision',
  'Retirer cette décision ?': 'Remove this decision?',
  'Projet créé': 'Project created',
  'Échéance aujourd’hui': 'Due today',
  'Ajouter aux étapes du projet': 'Add to the project steps',
  'Cette conversation n’est reliée à aucun projet.':
    'This conversation is not linked to a project.',
  'Aucune liste dans cette réponse : rien à ajouter.': 'No list in this answer: nothing to add.',
  Source: 'Source',
  // Refonte direction A : colonne, accueil, historique, actions des réponses, palette ⌘K.
  'Style de réponse': 'Answer style',
  Précis: 'Precise',
  'Faits, calculs, extraction': 'Facts, calculations, extraction',
  Équilibré: 'Balanced',
  'Usage courant': 'Everyday use',
  Créatif: 'Creative',
  'Rédaction, idées': 'Writing, ideas',
  'Paramètres avancés': 'Advanced parameters',
  'Style choisi : cliquez sur Enregistrer pour l’appliquer.':
    'Style chosen: click Save to apply it.',
  'Joindre un document': 'Attach a document',
  Guide: 'Guide',
  Confidentialité: 'Privacy',
  Copié: 'Copied',
  Lancer: 'Start',
  '100 % local': '100% local',
  'Tout est calculé sur cet ordinateur': 'Everything is computed on this computer',
  'Rechercher une conversation, un projet ou une action (⌘K)':
    'Search a conversation, a project or an action (⌘K)',
  'Rechercher ou agir…': 'Search or act…',
  TRAVAILLER: 'WORK',
  'SOURCES ET SAVOIR-FAIRE': 'SOURCES AND KNOW-HOW',
  MODÈLES: 'MODELS',
  'Votre ordinateur': 'Your computer',
  'Décrivez votre besoin, joignez un document ou collez l’adresse d’une page web…':
    'Describe what you need, attach a document or paste a web page address…',
  'Tâches de votre métier': 'Tasks for your profession',
  'Tâches du métier': 'Tasks for',
  'Reprendre là où vous en étiez': 'Pick up where you left off',
  '＋ Nouveau projet': '＋ New project',
  'Rien ne quitte cet ordinateur': 'Nothing leaves this computer',
  'Projet de la demande': 'Project for this request',
  Épinglées: 'Pinned',
  'Aujourd’hui': 'Today',
  Hier: 'Yesterday',
  '7 derniers jours': 'Previous 7 days',
  '30 derniers jours': 'Previous 30 days',
  'Plus anciennes': 'Older',
  Désépingler: 'Unpin',
  'Épingler en haut de la liste': 'Pin to the top of the list',
  'Copier le code': 'Copy code',
  'Régénérer la réponse': 'Regenerate the answer',
  Exporter: 'Export',
  'jetons/s': 'tokens/s',
  'Copier la question': 'Copy the question',
  'Modifier la question': 'Edit the question',
  'Aller à la fin de la conversation': 'Go to the end of the conversation',
  'Aller à': 'Go to',
  'dans le texte': 'in the text',
  'Aucun résultat.': 'No results.',
  'Lire la page': 'Read the page',
  'Rechercher dans tout le contenu': 'Search all content',
  'Rechercher partout': 'Search everywhere',
  'dans les conversations, notes et documents': 'in conversations, notes and documents',
  'Rechercher dans les conversations, notes et documents':
    'Search conversations, notes and documents',
  '↑ ↓ pour choisir': '↑ ↓ to choose',
  'Entrée pour ouvrir': 'Enter to open',
  'Échap pour fermer': 'Esc to close',
  'Rechercher ou lancer une action': 'Search or run an action',
  'Rechercher une conversation, un projet ou une action':
    'Search a conversation, a project or an action',
  'Rechercher une conversation, un projet ou une action…':
    'Search a conversation, a project or an action…',
  Résultats: 'Results',
  'Joindre un document à une nouvelle conversation': 'Attach a document to a new conversation',
  'Interface en français': 'Interface in French',
  'Interface en anglais': 'Interface in English',
  'Contraste élevé (activer ou désactiver)': 'High contrast (turn on or off)',
  // Fenêtre « Agir »
  Agir: 'Act',
  'Demander à Localia d’agir sur l’ordinateur': 'Ask Localia to act on the computer',
  'Agir sur l’ordinateur (rappel, agenda, mail, fichiers)':
    'Act on the computer (reminder, calendar, email, files)',
  'Dites ce que vous voulez faire sur votre ordinateur. Localia propose les actions ; tout ce qui crée quelque chose attend votre accord.':
    'Say what you want to do on your computer. Localia proposes the actions; anything that creates something waits for your approval.',
  'Ex. : rappelle-moi d’appeler la banque demain à 9 h':
    'E.g. remind me to call the bank tomorrow at 9 am',
  'Rappelle-moi d’appeler la banque demain à 9 h': 'Remind me to call the bank tomorrow at 9 am',
  'Ajoute une réunion d’équipe jeudi à 14 h': 'Add a team meeting on Thursday at 2 pm',
  'Prépare un mail pour reporter le rendez-vous de vendredi':
    'Draft an email to postpone Friday’s appointment',
  'Retrouve mes factures de novembre': 'Find my November invoices',
  Préparer: 'Prepare',
  'Tout faire': 'Do all',
  Faire: 'Do it',
  'À valider': 'To approve',
  'En cours…': 'Running…',
  Fait: 'Done',
  Échec: 'Failed',
  Ignoré: 'Skipped',
  'Arrêté.': 'Stopped.',
  'Relire le texte': 'Review the text',
  'Refusé par Localia': 'Refused by Localia',
  'Aucun fichier trouvé.': 'No file found.',
  'Journal des actions': 'Action log',
  'Raccourcis macOS': 'macOS Shortcuts',
  'Actions personnalisées': 'Custom actions',
  'Ajoutez vos scripts, puis cochez ceux que Localia peut proposer. Localia garde une copie de chaque script ajouté : modifier l’original ne change pas l’action. Un script peut tout faire : il est toujours lancé après votre clic, jamais tout seul. Le texte de la demande lui est transmis dans la variable LOCALIA_INPUT.':
    'Add your scripts, then tick those Localia may propose. Localia keeps a copy of each added script: changing the original does not change the action. A script can do anything: it only ever runs after your click, never on its own. The request text is passed to it in the LOCALIA_INPUT variable.',
  'Ajouter un script…': 'Add a script…',
  'Aucune action personnalisée : ajoutez un script.': 'No custom action: add a script.',
  'Piloter une application (expérimental)': 'Control an app (experimental)',
  'Localia lit les boutons et les champs d’une fenêtre et propose une action à la fois, avec l’objectif écrit ci-dessus ; vous validez chaque étape. Échap arrête tout. Les terminaux, les mots de passe et les réglages du système ne sont jamais pilotés.':
    'Localia reads the buttons and fields of a window and proposes one action at a time, using the goal written above; you approve each step. Esc stops everything. Terminals, passwords and system settings are never controlled.',
  'Activer le pilotage des applications': 'Turn on app control',
  'macOS doit autoriser Localia dans Accessibilité pour lire les fenêtres et cliquer à votre place. La fenêtre du système va s’ouvrir : activez Localia, puis revenez ici.':
    'macOS must allow Localia in Accessibility to read windows and click for you. The system window will open: turn Localia on, then come back here.',
  'Ouvrir l’autorisation': 'Open the permission',
  'J’ai autorisé Localia': 'I allowed Localia',
  Application: 'App',
  'Actualiser la liste': 'Refresh the list',
  Piloter: 'Control',
  'Arrêter (Échap)': 'Stop (Esc)',
  'Action sensible : vérifiez': 'Sensitive action: check',
  'Pilotage arrêté.': 'Control stopped.',
  'Lecture de la fenêtre et choix de l’étape suivante…':
    'Reading the window and choosing the next step…',
  'Étape refusée par Localia': 'Step refused by Localia',
  'Le modèle n’a pas proposé d’étape utilisable. Reformulez l’objectif ou essayez un autre modèle.':
    'The model did not propose a usable step. Rephrase the goal or try another model.',
  'Objectif atteint, d’après le modèle : vérifiez dans l’application.':
    'Goal reached, according to the model: check in the app.',
  'Le modèle a besoin de vous : précisez l’objectif, puis relancez.':
    'The model needs you: clarify the goal, then start again.',
  '{n} éléments lus dans la fenêtre. Validez l’étape, ou Échap pour arrêter.':
    '{n} elements read in the window. Approve the step, or Esc to stop.',
  'Pilotage arrêté après une erreur.': 'Control stopped after an error.',
  'Pas encore autorisé : activez Localia dans Réglages Système → Confidentialité et sécurité → Accessibilité.':
    'Not allowed yet: turn Localia on in System Settings → Privacy & Security → Accessibility.',
  'Écrivez d’abord l’objectif dans le champ du haut.': 'First write the goal in the field above.',
  'Choisissez une application et un modèle.': 'Choose an app and a model.',
  'Cochez les Raccourcis que Localia peut proposer. Un raccourci peut tout faire : il est toujours lancé après votre clic, jamais tout seul.':
    'Tick the Shortcuts Localia may propose. A shortcut can do anything: it only ever runs after your click, never on its own.',
  'Aucun raccourci dans l’app Raccourcis. Créez-en un, puis rouvrez cette fenêtre.':
    'No shortcut in the Shortcuts app. Create one, then reopen this window.',
  'Le modèle prépare les actions…': 'The model is preparing the actions…',
  'Les actions sur l’ordinateur ne sont pas disponibles sur ce système.':
    'Actions on the computer are not available on this system.',
  'Le modèle n’a pas proposé d’actions lisibles. Reformulez la demande ou essayez un autre modèle.':
    'The model did not propose readable actions. Rephrase the request or try another model.',
  'Aucune action proposée : cette demande sort de ce que Localia sait faire sur l’ordinateur.':
    'No action proposed: this request is beyond what Localia can do on the computer.',
};
// Libellés des tâches et des métiers ajoutés au dictionnaire.
if (typeof TASKS !== 'undefined')
  for (const task of TASKS) if (TASKS_EN[task.id]) EN[task.label] = TASKS_EN[task.id][0];
if (typeof METIERS !== 'undefined')
  for (const metier of METIERS) {
    const en = METIERS_EN[metier.id];
    if (!en) continue;
    EN[metier.label] = en.label;
    if (metier.sub && en.sub) EN[metier.sub] = en.sub;
    metier.groups.forEach((g, i) => {
      if (en.groups?.[i]) EN[g.label] = en.groups[i];
      if (en.groups?.[i]) EN[g.label.toUpperCase()] = en.groups[i].toUpperCase();
    });
    if (metier.groups.length === 1 && !en.groups) EN[metier.groups[0].label] = en.label;
    if (metier.notice && en.notice) EN[metier.notice] = en.notice;
  }

// Textes avec une partie variable.
const EN_PATTERNS = [
  [/^(\d+) conversation\(s\) du projet « (.*) »$/, '$1 conversation(s) of project “$2”'],
  [/^Projet « (.*) »$/, 'Project “$1”'],
  [
    /^(\d+) document\(s\) et (\d+) note\(s\) envoyés au modèle selon la question\.$/,
    '$1 document(s) and $2 note(s) sent to the model depending on the question.',
  ],
  [/^Et (\d+) autre\(s\) document\(s\)\.$/, 'And $1 other document(s).'],
  [
    /^Sauvegarde enregistrée et relue : (.*) — (\d+) fichier\(s\) de données et (\d+) document\(s\), sauvegarde du (.*)\. Gardez la phrase de passe à part : elle ne peut pas être retrouvée\.$/,
    'Backup saved and read back: $1 — $2 data file(s) and $3 document(s), backup of $4. Keep the passphrase separately: it cannot be recovered.',
  ],
  [
    /^Sauvegarde intacte, phrase de passe correcte : (\d+) fichier\(s\) de données et (\d+) document\(s\), sauvegarde du (.*)\.$/,
    'Backup intact, passphrase correct: $1 data file(s) and $2 document(s), backup of $3.',
  ],
  [
    /^Restauration terminée : (\d+) fichier\(s\) de données et (\d+) document\(s\), sauvegarde du (.*)\. Données précédentes gardées dans « (.*) »\. Rechargement…$/,
    'Restore complete: $1 data file(s) and $2 document(s), backup of $3. Previous data kept in “$4”. Reloading…',
  ],
  [
    /^Sauvegarde endommagée : (\d+) élément\(s\) ne correspondent pas à leur empreinte\.$/,
    'Damaged backup: $1 item(s) do not match their fingerprint.',
  ],
  [/^(\d+) autre\(s\) résultat\(s\)$/, '$1 other result(s)'],
  [/^(\d+) nouvel\(s\) article\(s\) de la veille$/, '$1 new article(s) from the watch'],
  [
    /^moteur (prêt|non prêt) · (\d+) modèles?$/,
    (t) =>
      t
        .replace('moteur prêt', 'engine ready')
        .replace('moteur non prêt', 'engine not ready')
        .replace(/modèles?$/, (m) => (m === 'modèles' ? 'models' : 'model')),
  ],
  [
    /^Série du Benchmark prévue (.*) : Localia était fermée\. Cliquez pour la lancer maintenant\.$/,
    'Benchmark series planned $1: Localia was closed. Click to start it now.',
  ],
  [/^Synthèse de (.*)$/, 'Summary of $1'],
  [
    /^En cours — (.*)$/,
    (t) => 'Running — ' + tr(t.replace(/^En cours — /, '').replace(/…$/, '')) + '…',
  ],
  [/^À relire · (.*)$/, 'To review · $1'],
  [/^Erreur : (.*)$/, 'Error: $1'],
  [/^(\d+) document\(s\) mis en attente\.$/, '$1 document(s) queued.'],
  [
    /^Routine créée : chaque document ajouté à « (.*) » sera résumé et vérifié, puis proposé à la relecture\.$/,
    'Routine created: each document added to “$1” will be summarised and checked, then offered for review.',
  ],
  [/^Synthèse des nouveaux documents de « (.*) »$/, 'Summary of new documents of “$1”'],
  [/^Ajouter à la mémoire du projet « (.*) »$/, 'Add to the memory of project “$1”'],
  [/^Note ajoutée à la mémoire du projet « (.*) »\.$/, 'Note added to the memory of project “$1”.'],
  [/^Voir les (\d+) conversations$/, 'See the $1 conversations'],
  [
    /^Provenance : /,
    (text) =>
      text
        .replace(/^Provenance : /, 'Source: ')
        .replace('Proposée par Localia', 'Proposed by Localia')
        .replace('Synthèse d’une routine', 'Routine summary')
        .replace('Réponse enregistrée', 'Saved answer')
        .replace(/conversation « (.*?) »/, 'conversation “$1”')
        .replace(/ · modèle /, ' · model '),
  ],
  [
    /^Sources utilisées : (\d+) retrouvée\(s\) dans le passage, (\d+) document\(s\) seulement, (\d+) partielle\(s\), (\d+) à vérifier$/,
    'Sources used: $1 found in the passage, $2 document(s) only, $3 partial, $4 to check',
  ],
  [
    /^Cet endroit n’existe pas : le document compte (\d+) (page|section|diapositive|photo)\(s\)\.$/,
    (t) =>
      t.replace(
        /^Cet endroit n’existe pas : le document compte (\d+) (page|section|diapositive|photo)\(s\)\.$/,
        (m, n, p) =>
          `This place does not exist: the document has ${n} ${p === 'diapositive' ? 'slide' : p}(s).`,
      ),
  ],
  [
    /^Sens contraire dans le passage cité : (.*)\.$/,
    (t) =>
      t
        .replace(
          /^Sens contraire dans le passage cité : /,
          'Opposite meaning in the cited passage: ',
        )
        .replaceAll(' dans la réponse, ', ' in the answer, ')
        .replaceAll(' dans le document)', ' in the document)'),
  ],
  [
    /^Chiffre\(s\) absent\(s\) du passage cité : (.*)\.$/,
    'Figure(s) missing from the cited passage: $1.',
  ],
  [/^Vérifications automatiques : (\d+) alerte\(s\)$/, 'Automatic checks: $1 alert(s)'],
  [/^Calcul faux : (.*)\. Résultat exact : (.*)\.$/, 'Wrong calculation: $1. Exact result: $2.'],
  [
    /^(\d+) calcul\(s\) refait\(s\) par Localia : juste\(s\)\.$/,
    '$1 calculation(s) redone by Localia: correct.',
  ],
  [/^Référence impossible : « (.*) » \((.*)\)\.$/, 'Impossible reference: “$1” ($2).'],
  [
    /^(\d+) citation\(s\) retrouvée\(s\) mot pour mot \(page\(s\) (.*)\)\.$/,
    '$1 quote(s) found word for word (page(s) $2).',
  ],
  [
    /^Citation introuvable mot pour mot : « (.*) » \(traduction, reformulation ou invention \?\)\.$/,
    'Quote not found word for word: “$1” (translation, rewording or invention?).',
  ],
  [
    /^Nombres absents du document, calculés ou inventés, à vérifier : (.*)$/,
    'Numbers absent from the document, calculated or made up, to check: $1',
  ],
  [
    /^Sur ce (Mac|PC|ordinateur) de (\d+) Go de mémoire, nous conseillons (.*)\.$/,
    (t) =>
      t.replace(
        /^Sur ce (Mac|PC|ordinateur) de (\d+) Go de mémoire, nous conseillons (.*)\.$/,
        (m, a, n, b) =>
          `On this ${a === 'ordinateur' ? 'computer' : a} with ${n} GB of memory, we recommend ${b}.`,
      ),
  ],
  [
    /^([\d,]+) Go · licence (.*)$/,
    (t) =>
      t
        .replace(/^([\d,]+) Go · licence/, (m, n) => `${n.replace(',', '.')} GB · licence`)
        .replace('(conditions propres à lire)', '(own terms, read them)'),
  ],
  [
    /^(Confortable|Possible, mémoire juste|Trop gros) — (.*)$/,
    (t) =>
      t.replace(
        /^(Confortable|Possible, mémoire juste|Trop gros) — (.*)$/,
        (m, a, b) => `${tr(a)} — ${tr(b)}`,
      ),
  ],
  [/^([\d.,]+) Go$/, (t) => `${t.replace(',', '.').replace(' Go', ' GB')}`],
  [/^(\d+) cœurs physiques, (\d+) logiques · (.*)$/, '$1 physical cores, $2 logical · $3'],
  [/^(\d+) Go au total$/, '$1 GB in total'],
  [
    /^([\d,]+) Go libres en ce moment$/,
    (t) =>
      t.replace(
        /^([\d,]+) Go libres en ce moment$/,
        (m, n) => `${n.replace(',', '.')} GB free right now`,
      ),
  ],
  [
    /^([\d,]+) Go libres$/,
    (t) => t.replace(/^([\d,]+) Go libres$/, (m, n) => `${n.replace(',', '.')} GB free`),
  ],
  [
    /^(.*) · ([\d,]+) Go partagés$/,
    (t) =>
      t.replace(
        /^(.*) · ([\d,]+) Go partagés$/,
        (m, a, n) => `${a} · ${n.replace(',', '.')} GB shared`,
      ),
  ],
  [/^Ollama actif · (\d+) modèle\(s\)$/, 'Ollama running · $1 model(s)'],
  [/^En mémoire maintenant : (.*)$/, 'In memory now: $1'],
  [/^(.*) — conseillé$/, '$1 — recommended'],
  [
    /^([\d,]+) tokens\/s — (rapide|confortable|lent|très lent)/,
    (t) =>
      t
        .replace(/^([\d,]+)/, (n) => n.replace(',', '.'))
        .replace('rapide, plus vite que la lecture', 'fast, quicker than reading')
        .replace(
          'confortable, à peu près la vitesse de lecture',
          'comfortable, about reading speed',
        )
        .replace('lent, réponses longues à attendre', 'slow, long waits for answers')
        .replace('très lent', 'very slow')
        .replace(/\(Benchmark, (\d+) réponses\)/, '(Benchmark, $1 answers)')
        .replace('(test rapide)', '(quick test)'),
  ],
  [
    /^(Environ ([\d,]+) Go de mémoire sur (\d+)\.|Il faudrait environ ([\d,]+) Go de mémoire ; l’ordinateur en a (\d+)\.)/,
    (t) =>
      t
        .replace(/(\d),(\d)/g, '$1.$2')
        .replace(/^Environ ([\d.]+) Go de mémoire sur (\d+)\./, 'About $1 GB of memory out of $2.')
        .replace(
          /^Il faudrait environ ([\d.]+) Go de mémoire ; l’ordinateur en a (\d+)\./,
          'It would need about $1 GB of memory; the computer has $2.',
        )
        .replace(' Tient dans la carte graphique : rapide.', ' Fits in the graphics card: fast.')
        .replace(' Accéléré par la puce Apple.', ' Accelerated by the Apple chip.')
        .replace(
          ' Dépasse la mémoire de la carte graphique : en partie sur le processeur, plus lent.',
          ' Exceeds the graphics card memory: partly on the processor, slower.',
        )
        .replace(
          ' Sur le processeur : comptez quelques mots par seconde.',
          ' On the processor: expect a few words per second.',
        )
        .replace(
          ' Fermez les autres applications pendant l’utilisation.',
          ' Close other applications while using it.',
        ),
  ],
  [
    /^Pour ce (Mac|PC|ordinateur) \((\d+) Go, (calcul sur le processeur|accélération graphique)\), le modèle idéal pour commencer est (.*) \(([\d,]+) Go\)\. /,
    (t) =>
      t
        .replace(
          /^Pour ce (Mac|PC|ordinateur) \((\d+) Go, (calcul sur le processeur|accélération graphique)\), le modèle idéal pour commencer est (.*) \(([\d,]+) Go\)\. /,
          (m, machine, ram, how, model, size) =>
            `For this ${machine === 'ordinateur' ? 'computer' : machine} (${ram} GB, ${how === 'calcul sur le processeur' ? 'running on the processor' : 'graphics acceleration'}), the ideal model to start with is ${model} (${size.replace(',', '.')} GB). `,
        )
        .replace(
          'Sans accélération graphique, un modèle plus petit répond plus vite mais se trompe plus souvent ; le Benchmark vous dira lequel est le meilleur compromis pour vos tâches.',
          'Without graphics acceleration, a smaller model answers faster but makes more mistakes; the Benchmark will tell you which is the best trade-off for your tasks.',
        )
        .replace(
          'Les modèles qui tiennent dans la mémoire graphique répondent nettement plus vite.',
          'Models that fit in graphics memory answer much faster.',
        ),
  ],
  [
    /^Anonymisation : (.*) remplacés par des étiquettes avant l’envoi au modèle\.$/,
    (t) =>
      t.replace(
        /^Anonymisation : (.*) remplacés par des étiquettes avant l’envoi au modèle\.$/,
        (m, list) =>
          `Anonymisation: ${list
            .replace(
              /(\d+) numéros? de dossier ou de pièce/g,
              (x, n) => `${n} file or document number${n > 1 ? 's' : ''}`,
            )
            .replace(
              /(\d+) numéros? de sécurité sociale/g,
              (x, n) => `${n} social security number${n > 1 ? 's' : ''}`,
            )
            .replace(/(\d+) numéros? de carte/g, (x, n) => `${n} card number${n > 1 ? 's' : ''}`)
            .replace(/(\d+) adresses? e-mail/g, (x, n) => `${n} email address${n > 1 ? 'es' : ''}`)
            .replace(
              /(\d+) dates? de naissance/g,
              (x, n) => `${n} date${n > 1 ? 's' : ''} of birth`,
            )
            .replace(/(\d+) adresses?/g, (x, n) => `${n} address${n > 1 ? 'es' : ''}`)
            .replace(/(\d+) téléphones?/g, (x, n) => `${n} phone number${n > 1 ? 's' : ''}`)
            .replace(
              /(\d+) mots? de votre liste/g,
              (x, n) => `${n} word${n > 1 ? 's' : ''} from your list`,
            )
            .replace(
              /(\d+) personnes?/g,
              (x, n) => `${n} person${n > 1 ? 's' : ''}`,
            )} replaced with labels before being sent to the model.`,
      ),
  ],
  [
    /^(.*) · (.*) · (\d+) question\(s\) × (\d+) modèle\(s\) × (\d+) répétition\(s\) · (\d+)\/(\d+) réponses notées$/,
    '$1 · $2 · $3 question(s) × $4 model(s) × $5 repetition(s) · $6/$7 graded answers',
  ],
  [
    /^Moyenne ± écart-type sur (\d+) répétitions\.$/,
    'Mean ± standard deviation over $1 repetitions.',
  ],
  [
    /^(\d+) % justes · (\d+) % inventions · (.*) · ([\d,]+) jetons\/s(.*)$/,
    (t) =>
      t.replace(
        /^(\d+) % justes · (\d+) % inventions · (.*) · ([\d,]+) jetons\/s/,
        (m, a, b, c, d) => `${a}% correct · ${b}% made up · ${c} · ${d.replace(',', '.')} tokens/s`,
      ),
  ],
  [/^(.*) \((\d+) % justes · (.*)\)$/, '$1 ($2% correct · $3)'],
  [
    /^(.*) · (.*) : (\d+) % sur (\d+) réponse\(s\)$/,
    (t) =>
      t.replace(
        /^(.*) · (.*) : (\d+) % sur (\d+) réponse\(s\)$/,
        (m, row, column, value, n) => `${tr(row)} · ${tr(column)}: ${value}% over ${n} answer(s)`,
      ),
  ],
  [/^(ChatGPT|Claude|Gemini|Mistral|Vous) :$/, (t) => `${tr(t.slice(0, -2))}:`],
  [
    /^([\d,]+) \((\d+) notées\)$/,
    (t) =>
      t.replace(/^([\d,]+) \((\d+) notées\)$/, (m, a, n) => `${a.replace(',', '.')} (${n} graded)`),
  ],
  [/^Vérifier les réponses \((\d+)\)$/, 'Check the answers ($1)'],
  [/^(\d+) questions × (\d+) modèles?$/, '$1 questions × $2 models'],
  [
    /^(.*) · répétition (\d+)\/(\d+) · (.*) · (\d+) questions × (\d+) modèle\(s\)$/,
    '$1 · repetition $2/$3 · $4 · $5 questions × $6 model(s)',
  ],
  [/^(.*) · (\d+) questions × (\d+) modèle\(s\)$/, '$1 · $2 questions × $3 model(s)'],
  [/^(\d) sur 5$/, '$1 out of 5'],
  [
    /^(correct|partiel|faux) · (sans invention|invention) · (\d)\/5$/,
    (t) =>
      t
        .replace('partiel', 'partial')
        .replace('faux', 'wrong')
        .replace('sans invention', 'nothing made up')
        .replace(/· invention ·/, '· made up ·'),
  ],
  [/^(.*) · ([\d.]+) Go$/, '$1 · $2 GB'],
  [/^(\d+) réponses notées · Benchmark$/, '$1 graded answers · Benchmark'],
  [/^Supprimer la conversation « (.*) »$/, 'Delete the conversation “$1”'],
  [/^Épingler « (.*) »$/, 'Pin “$1”'],
  [/^Désépingler « (.*) »$/, 'Unpin “$1”'],
  [/^Échéance dépassée \((.*)\)$/, 'Overdue ($1)'],
  [/^Échéance dans (\d+) jour\(s\)$/, 'Due in $1 day(s)'],
  [/^Échéance : (.*)$/, 'Due: $1'],
  [/^(\d+) sur (\d+) · (\d+) %$/, '$1 of $2 · $3%'],
  [/^Retirer l’étape « (.*) »$/, 'Remove the step “$1”'],
  [/^Document ajouté : (.*)$/, 'Document added: $1'],
  [/^Décision : (.*)$/, 'Decision: $1'],
  [/^Étape terminée : (.*)$/, 'Step done: $1'],
  [/^Conversation : (.*)$/, 'Conversation: $1'],
  [/^Note : (.*)$/, 'Note: $1'],
  [/^(\d+) modèle\(s\) choisi\(s\)$/, '$1 model(s) chosen'],
  [
    /^(\d+) source\(s\) citée\(s\) · (\d+) confirmée\(s\), (\d+) à vérifier$/,
    '$1 cited source(s) · $2 confirmed, $3 to check',
  ],
  [/^Étapes : (\d+)\/(\d+)$/, 'Steps: $1/$2'],
  [
    /^(\d+) question\(s\) × (\d+) modèle\(s\) × (\d+) répétition\(s\) = (\d+) réponse\(s\) à noter ensuite\.$/,
    '$1 question(s) × $2 model(s) × $3 repetition(s) = $4 answer(s) to grade afterwards.',
  ],
  [
    /^(\d+) réponse\(s\) attendent une note\. Environ 10 secondes par réponse, sans voir le nom du modèle\.$/,
    '$1 answer(s) awaiting a grade. About 10 seconds per answer, without seeing the model name.',
  ],
  [/^Le meilleur pour vos questions : (.*)$/, 'The best for your questions: $1'],
  [/^(.*) de réponses correctes$/, '$1 correct answers'],
  [/^(.*) d’inventions$/, '$1 made-up facts'],
  [/^(.*) par réponse$/, '$1 per answer'],
  [/^(.*) est maintenant le modèle des conversations\.$/, '$1 is now the conversation model.'],
  [
    /^Devant (.*?) \((.*) de réponses correctes\)\.(?: Plus rapide et presque aussi juste : (.*) \((.*) par réponse\)\.)?(?: Moins de 10 réponses notées : verdict indicatif\.)?$/,
    (t) =>
      t
        .replace(
          /^Devant (.*?) \((.*?) de réponses correctes\)\./,
          'Ahead of $1 ($2 correct answers).',
        )
        .replace(
          /Plus rapide et presque aussi juste : (.*) \((.*) par réponse\)\./,
          'Faster and almost as accurate: $1 ($2 per answer).',
        )
        .replace(
          'Moins de 10 réponses notées : verdict indicatif.',
          'Fewer than 10 graded answers: indicative verdict.',
        ),
  ],
  [
    /^(\d+) connexion\(s\) à Internet, détaillées ci-dessous\.$/,
    '$1 Internet connection(s), detailed below.',
  ],
  [
    /^Vos conversations et vos documents sont restés sur cet ordinateur\. (\d+) connexion\(s\) ont transmis un texte que vous avez saisi : une recherche ou une adresse\.$/,
    'Your conversations and documents stayed on this computer. $1 connection(s) sent text you typed: a search or an address.',
  ],
  [
    /^Activé sur le réseau local \((\d+) appareil\(s\) connu\(s\)\)\.$/,
    'On, on the local network ($1 known device(s)).',
  ],
  [/^Et (\d+) autre\(s\), plus ancienne\(s\)\.$/, 'And $1 more, older.'],
  [/^(.*) \(par Ollama\)$/, '$1 (through Ollama)'],
  [/^Téléchargement d’un modèle : (.*)$/, 'Model download: $1'],
  [
    /^Recherche par le sens active \((.*)\) : les passages proches par l’idée sont trouvés même sans les mêmes mots\.$/,
    'Search by meaning on ($1): passages close in meaning are found even without the same words.',
  ],
  [
    /^Indexation par le sens : (.*) \((\d+)\/(\d+) passages\)…$/,
    'Indexing by meaning: $1 ($2/$3 passages)…',
  ],
  [
    /^Recherche par le sens indisponible \((.*)\) : recherche par les mots\.$/,
    'Search by meaning unavailable ($1): searching by words.',
  ],
  [
    /^Version (\d+) · (.*?)( · IA)?$/,
    (t) => t.replace(/^Version/, 'Version').replace(/ · IA$/, ' · AI'),
  ],
  [/^(\d+) version\(s\) · (.*)$/, '$1 version(s) · $2'],
  [/^Nouvelle version de « (.*) »$/, 'New version of “$1”'],
  [
    /^Par rapport à la version (\d+) : (\d+) mot\(s\) ajouté\(s\), (\d+) retiré\(s\)\.$/,
    'Compared with version $1: $2 word(s) added, $3 removed.',
  ],
  [
    /^« (.*) » : version (\d+) enregistrée dans le projet « (.*) »\.$/,
    '“$1”: version $2 saved in the project “$3”.',
  ],
  [/^« (.*) » : version (\d+) enregistrée\.$/, '“$1”: version $2 saved.'],
  [
    /^« (.*) » : la version (\d+) redevient la version en cours \(version (\d+)\)\.$/,
    '“$1”: version $2 is the current version again (version $3).',
  ],
  [/^Livrable : (.*) \(version (\d+)\)$/, 'Deliverable: $1 (version $2)'],
  [/^Livrable (\d+)$/, 'Deliverable $1'],
  [
    /^Supprimer le livrable « (.*) » et ses (\d+) version\(s\) \?$/,
    'Delete the deliverable “$1” and its $2 version(s)?',
  ],
  [/^(\d+) étape\(s\) ajoutée\(s\) au projet « (.*) »\.$/, '$1 step(s) added to the project “$2”.'],
  [
    /^Objectif, étapes et décisions du projet « (.*) » transmis\.$/,
    'Goal, steps and decisions of the project “$1” sent.',
  ],
  [/^Source (\d+) : (.*), (.*)$/, 'Source $1: $2, $3'],
  [/^(.*) · (\d+) note\(s\)$/, '$1 · $2 note(s)'],
  [
    /^(?:(\d+\/\d+) étape\(s\) · )?(\d+) document\(s\) · (\d+) note\(s\) · (\d+) conversation\(s\)(.*)$/,
    (t) => t.replace(/^(\d+\/\d+) étape\(s\)/, '$1 step(s)'),
  ],
  [
    /^(\d+) page\(s\) · Texte lu localement\./,
    (t) =>
      t
        .replace(/^(\d+) page\(s\) · Texte lu localement\./, '$1 page(s) · Text read locally.')
        .replace(
          'Document long : seuls des extraits seront transmis selon la question.',
          'Long document: only extracts relevant to the question will be sent.',
        )
        .replace('Pages sans texte non analysées : ', 'Pages without text not analysed: ')
        .replace('Images et mise en page non analysées.', 'Images and layout not analysed.')
        .replace(
          / ⚠ Ce document contient une instruction adressée à l’IA \(page (.*)\) : elle ne doit pas être suivie\./,
          ' ⚠ This document contains an instruction addressed to the AI (page $1): it must not be followed.',
        ),
  ],
  [
    /^Document Word · (\d+) section\(s\) · Texte lu localement\./,
    (t) =>
      t
        .replace(
          /^Document Word · (\d+) section\(s\) · Texte lu localement\./,
          'Word document · $1 section(s) · Text read locally.',
        )
        .replace(
          'Document long : seuls des extraits seront transmis selon la question.',
          'Long document: only extracts relevant to the question will be sent.',
        )
        .replace('Images et mise en page non analysées.', 'Images and layout not analysed.')
        .replace(
          / ⚠ Ce document contient une instruction adressée à l’IA \(section (.*)\) : elle ne doit pas être suivie\./,
          ' ⚠ This document contains an instruction addressed to the AI (section $1): it must not be followed.',
        ),
  ],
  [
    /^(Aucun autre appareil|Accès depuis vos autres appareils activé) · (aucune recherche en ligne|recherche bibliographique en ligne activée)$/,
    (t) =>
      t
        .replace('Aucun autre appareil', 'No other device')
        .replace('Accès depuis vos autres appareils activé', 'Access from your other devices on')
        .replace('aucune recherche en ligne', 'no online search')
        .replace('recherche bibliographique en ligne activée', 'online bibliography search on'),
  ],
  [
    /^Chiffrement désactivé : (\d+) fichier\(s\) enregistré\(s\) en clair\./,
    (t) =>
      t
        .replace(
          /^Chiffrement désactivé : (\d+) fichier\(s\) enregistré\(s\) en clair\./,
          'Encryption off: $1 file(s) saved unencrypted.',
        )
        .replace('FileVault est activé sur ce Mac.', 'FileVault is on for this Mac.'),
  ],
  [
    /^(.*), (conseillé|votre choix) : changer de modèle$/,
    (t) =>
      t
        .replace(/, conseillé : changer de modèle$/, ', recommended: change model')
        .replace(/, votre choix : changer de modèle$/, ', your choice: change model'),
  ],
  [/^le mieux noté en (.*) dans vos séries$/, 'the best graded in $1 in your series'],
  [
    /^(Précision \(réponses correctes\)|Taux d’invention|Note moyenne \(sur 5\)|Vitesse de génération|Qualité et vitesse|Temps de réponse|Précision selon le correcteur|Taux d’invention selon le correcteur|Note moyenne selon le correcteur|Temps total) : /,
    (t) => {
      const [title, rest] = t.split(/ : (.*)/s);
      return `${tr(title)}: ${rest
        .replace(/(\d),(\d)/g, '$1.$2')
        .replace(/ %/g, '%')
        .replace(/ médiane /g, ' median ')
        .replace(/\((\d+) notées\)/g, '($1 graded)')
        .replace(/ ; /g, '; ')}`;
    },
  ],
  [
    /^Mémoire : ([\d\s\u202f]+) caractères\./,
    (text) =>
      text
        .replace(/(\d)[\s\u202f](?=\d{3}\b)/g, '$1,')
        .replace(/^Mémoire : ([\d,]+) caractères\./, 'Memory: $1 characters.')
        .replace(
          / Tout est envoyé au modèle \(limite : ([\d,]+) caractères\)\./,
          ' Everything is sent to the model (limit: $1 characters).',
        )
        .replace(
          / Au-delà de ([\d,]+), seules les notes les plus proches de chaque question sont envoyées au modèle\./,
          ' Beyond $1, only the notes closest to each question are sent to the model.',
        ),
  ],
  [
    /^(PDF|Word|Excel|PowerPoint|Tableau|Texte|Photo|Document) · /,
    (text) =>
      text
        .replace(/^Tableau/, 'Table')
        .replace(/^Texte/, 'Text')
        .replace(/(\d+) diapositives?/, (m, n) => `${n} slide${n > 1 ? 's' : ''}`)
        .replace(/(\d)[\s\u202f](?=\d{3}\b)/g, '$1,')
        .replace(/ caractères\b/, ' characters')
        .replace(/texte lu par reconnaissance de caractères/, 'text read by character recognition')
        .replace(
          /(\d+) pages? scannées? lues? par reconnaissance de caractères/,
          (m, n) => `${n} scanned page${n > 1 ? 's' : ''} read by character recognition`,
        ),
  ],
  [/^(\d+) questions détectées : (.*)$/, '$1 questions detected: $2'],
  [/^Choisi : (.*)$/, 'Chosen: $1'],
  [/^Aujourd’hui, (.*)$/, 'Today, $1'],
  [/^Hier, (.*)$/, 'Yesterday, $1'],
  [/^● Ollama connecté$/, '● Ollama connected'],
  [/^● Moteur intégré \(Ollama arrêté\)$/, '● Built-in engine (Ollama stopped)'],
  [/^○ Ollama arrêté$/, '○ Ollama stopped'],
  [/^○ Aucun modèle installé$/, '○ No model installed'],
  [/^Modèle : (.*)$/, 'Model: $1'],
  [
    /^(\d+) modèles? installés?$/,
    (text) =>
      text.replace(
        / modèles? installés?$/,
        parseInt(text) > 1 ? ' models installed' : ' model installed',
      ),
  ],
  [/^([\d,]+) \/ ([\d,]+) Go$/, (text) => text.replace(/,/g, '.').replace(/ Go$/, ' GB')],
  [/^Localia : (.*)$/, 'Localia: $1'],
  [/^Lecture de (.*) \((\d+) sur (\d+)\)…$/, 'Reading $1 ($2 of $3)…'],
  [
    /^Reconnaissance de caractères : page (\d+) sur (\d+)…$/,
    'Character recognition: page $1 of $2…',
  ],
  [/^Reconnaissance de caractères : (.*)…$/, 'Character recognition: $1…'],
  [
    /^(\d+) documents? ajoutés?\./,
    (text) =>
      text
        .replace(
          /^(\d+) documents? ajoutés?\./,
          (m, n) => `${n} document${n > 1 ? 's' : ''} added.`,
        )
        .replace(/ Non ajoutés? : /, ' Not added: '),
  ],
  [
    /^Documents du projet « (.*) » transmis/,
    (text) =>
      text
        .replace(/^Documents du projet « (.*) » transmis/, 'Documents of project “$1” sent')
        .replace(/ Anonymisation : .*$/, (m) => ` ${tr(m.trim())}`)
        .replace(/ : /, ': ')
        .replace(
          ' (passages les plus proches de la question, par le sens et par les mots)',
          ' (passages closest to the question, by meaning and by words)',
        )
        .replace(
          ' (passages les plus proches de la question)',
          ' (passages closest to the question)',
        )
        .replace(
          ' Aucun extrait ne contient les mots de la question : la réponse risque de manquer d’appui ; reformulez ou précisez le document.',
          ' No extract contains the words of the question: the answer may lack support; rephrase or name the document.',
        ),
  ],
  [
    /^Carte graphique utilisée : (.*) \((.*)\)(.*)\. (Tout le modèle|La partie du modèle)/,
    (text) =>
      text
        .replace(/^Carte graphique utilisée : /, 'Graphics card used: ')
        .replace(/ de mémoire graphique/, ' of graphics memory')
        .replace(/ Go/, ' GB')
        .replace(
          /Tout le modèle est placé sur la carte : s’il ne tient pas dans sa mémoire, le chargement échoue\./,
          'The whole model is placed on the card: if it does not fit in its memory, loading fails.',
        )
        .replace(
          /La partie du modèle qui tient dans sa mémoire y est placée, le reste sur le processeur\./,
          'The part of the model that fits in its memory goes there, the rest on the processor.',
        ),
  ],
  // Ligne d'informations d'un modèle (Réglages).
  [
    /^Famille /,
    (text) =>
      text
        .replace(/^Famille /, 'Family ')
        .replace(/ paramètres/, ' parameters')
        .replace(/quantification /, 'quantisation ')
        .replace(/contexte maximal /, 'maximum context ')
        .replace(/capacités : /, 'capabilities: '),
  ],
];

const isEnglish = () => typeof settings !== 'undefined' && settings.lang === 'en';
// Traduction d'un texte (espaces autour gardés) ; texte inconnu : inchangé.
function tr(text) {
  if (!isEnglish() || typeof text !== 'string') return text;
  const trimmed = text.trim();
  if (!trimmed) return text;
  // Texte écrit sur plusieurs lignes dans la page : espaces ramenés à un seul pour la recherche.
  const key = trimmed.replace(/\s+/g, ' ');
  let out = EN[key];
  if (out === undefined)
    for (const [pattern, replacement] of EN_PATTERNS)
      if (pattern.test(key)) {
        out =
          typeof replacement === 'function' ? replacement(key) : key.replace(pattern, replacement);
        break;
      }
  return out === undefined ? text : text.replace(trimmed, out);
}
// Tâche dans la langue de l'interface : 0 libellé, 1 effet, 2 exemple.
function taskText(task, index) {
  if (!task) return '';
  const fr = [task.label, task.effect, task.example][index];
  return isEnglish() ? TASKS_EN[task.id]?.[index] || fr : fr;
}

// Parties de la page jamais traduites : contenu des conversations et des documents.
const NEVER_TRANSLATED =
  '.message, .markdown, #history .history-title, textarea, pre, code, .task, .expected, .thinking, #compare-prompt';
const ATTRIBUTES = ['placeholder', 'title', 'aria-label'];
// Pour chaque texte : l'original français et ce qui est affiché. Un texte affiché différent de
// ce que Localia y avait mis a été changé par la page : c'est la nouvelle source française.
const originals = new WeakMap(); // nœud de texte → { fr, shown }
const originalAttributes = new WeakMap(); // élément → { attribut: { fr, shown } }

function translateNode(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    const parent = node.parentElement;
    if (!parent || parent.closest(NEVER_TRANSLATED)) return;
    const known = originals.get(node);
    const fr = known && node.nodeValue === known.shown ? known.fr : node.nodeValue;
    const shown = isEnglish() ? tr(fr) : fr;
    originals.set(node, { fr, shown });
    if (node.nodeValue !== shown) node.nodeValue = shown;
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  // Zone de saisie : son texte n'est jamais traduit, mais son exemple (placeholder) l'est.
  const field = node.matches('textarea');
  if (field ? node.parentElement?.closest(NEVER_TRANSLATED) : node.closest(NEVER_TRANSLATED))
    return;
  const saved = originalAttributes.get(node) || {};
  for (const name of ATTRIBUTES) {
    if (!node.hasAttribute(name)) continue;
    const current = node.getAttribute(name);
    const known = saved[name];
    const fr = known && current === known.shown ? known.fr : current;
    const shown = isEnglish() ? tr(fr) : fr;
    saved[name] = { fr, shown };
    if (current !== shown) node.setAttribute(name, shown);
  }
  originalAttributes.set(node, saved);
  if (!field) for (const child of node.childNodes) translateNode(child);
}

let translating = false;
function applyLanguage() {
  document.documentElement.lang = isEnglish() ? 'en' : 'fr';
  translating = true;
  translateNode(document.body);
  translating = false;
  if (typeof applyMetier === 'function' && typeof models !== 'undefined') applyMetier();
}
// Textes ajoutés ou changés par la page : traduits au passage.
new MutationObserver((mutations) => {
  if (translating || !isEnglish()) return;
  translating = true;
  for (const m of mutations) {
    if (m.type === 'characterData') translateNode(m.target);
    else if (m.type === 'attributes') translateNode(m.target);
    else for (const node of m.addedNodes) translateNode(node);
  }
  translating = false;
}).observe(document.body, {
  subtree: true,
  childList: true,
  characterData: true,
  attributes: true,
  attributeFilter: ATTRIBUTES,
});
