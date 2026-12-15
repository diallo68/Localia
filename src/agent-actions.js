// « Localia agit » : catalogue fermé d'actions sur le Mac, consigne donnée au modèle, lecture et
// vérification de son plan. Le modèle choisit seulement parmi ces actions ; il n'écrit jamais de
// script. Aucun accès au système ici : chargé par le processus principal, l'interface et les tests.
// risk « sur » : sans effet durable (ouvrir, chercher, régler le volume), exécuté sans attendre ;
// risk « accord » : crée quelque chose (rappel, événement, note, brouillon), attend un clic.
const AGENT_ACTIONS = {
  open_app: {
    risk: 'sur',
    icon: 'grid',
    fields: { app: 'texte' },
    example: { type: 'open_app', app: 'Calendrier' },
    help: 'ouvrir une application (nom affiché dans le Finder)',
    helpOther: 'ouvrir une application (nom affiché dans le menu des applications)',
  },
  open_url: {
    risk: 'sur',
    icon: 'arrow',
    fields: { url: 'adresse' },
    example: { type: 'open_url', url: 'https://www.service-public.fr' },
    help: 'ouvrir un site dans le navigateur',
  },
  search_files: {
    risk: 'sur',
    icon: 'search',
    fields: { query: 'texte' },
    example: { type: 'search_files', query: 'facture novembre' },
    help: 'chercher des fichiers par leur nom (Spotlight), dans le dossier de l’utilisateur',
    helpOther: 'chercher des fichiers par les mots de leur nom, dans le dossier de l’utilisateur',
  },
  set_volume: {
    risk: 'sur',
    icon: 'speaker',
    fields: { level: 'nombre' },
    example: { type: 'set_volume', level: 30 },
    help: 'régler le volume du son, de 0 à 100',
  },
  create_reminder: {
    risk: 'accord',
    icon: 'check',
    fields: { title: 'texte', due: 'date?', notes: 'texte?' },
    example: { type: 'create_reminder', title: 'Appeler la banque', due: '2026-12-15 09:00' },
    help: 'créer un rappel (app Rappels), échéance facultative',
    helpOther:
      'créer un rappel : événement d’agenda à l’échéance, avec alerte ; « due » obligatoire ; l’utilisateur confirme dans son agenda',
  },
  create_event: {
    risk: 'accord',
    icon: 'clock',
    fields: { title: 'texte', start: 'date', end: 'date?', location: 'texte?' },
    example: {
      type: 'create_event',
      title: 'Réunion équipe',
      start: '2026-12-16 14:00',
      end: '2026-12-16 15:00',
    },
    help: 'créer un événement dans le Calendrier (fin : une heure après le début si absente)',
    helpOther:
      'créer un événement dans l’agenda par défaut, que l’utilisateur confirme (fin : une heure après le début si absente)',
  },
  create_note: {
    risk: 'accord',
    icon: 'pencil',
    fields: { title: 'texte', body: 'texte' },
    example: { type: 'create_note', title: 'Idées', body: '…' },
    help: 'créer une note (app Notes)',
    helpOther: 'créer une note (fichier texte dans Documents/Localia/Notes)',
  },
  draft_mail: {
    risk: 'accord',
    icon: 'send',
    fields: { to: 'courriel?', subject: 'texte', body: 'texte' },
    example: { type: 'draft_mail', to: 'nom@exemple.fr', subject: '…', body: '…' },
    help: 'préparer un courriel dans Mail : il reste en brouillon, jamais envoyé par Localia',
    helpOther:
      'préparer un courriel dans la messagerie par défaut : l’utilisateur le relit et l’envoie lui-même ; corps de 1 800 caractères au plus',
  },
  // Raccourci de l'app Raccourcis : seulement ceux que l'utilisateur a cochés ; toujours après un
  // clic, car un raccourci peut tout faire.
  run_shortcut: {
    risk: 'accord',
    icon: 'routine',
    fields: { name: 'texte', input: 'texte?' },
    example: { type: 'run_shortcut', name: 'Facturation', input: 'Client Durand' },
    help: 'lancer un Raccourci de l’utilisateur, seulement parmi ceux de la liste « Raccourcis disponibles » ; « input » : texte transmis au raccourci, facultatif',
    helpOther:
      'lancer une action personnalisée de l’utilisateur (script qu’il a ajouté), seulement parmi la liste « Actions personnalisées disponibles » ; « input » : texte transmis, facultatif',
  },
};
const MAX_AGENT_ACTIONS = 10;
const AGENT_LIMITS = { texte: 300, body: 20000, adresse: 2000 };

// Date « AAAA-MM-JJ HH:MM » (heure facultative : 09:00) → composants, ou erreur.
function parseAgentDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?$/.exec(String(value || '').trim());
  if (!m) throw new Error('date illisible (attendu : AAAA-MM-JJ HH:MM)');
  const [year, month, day, hour = 9, minute = 0] = m.slice(1).map((x) => (x == null ? x : +x));
  const date = new Date(year, month - 1, day, hour ?? 9, minute ?? 0);
  if (date.getMonth() !== month - 1 || date.getDate() !== day || hour > 23 || minute > 59)
    throw new Error('date impossible');
  return { year, month, day, hour: hour ?? 9, minute: minute ?? 0, time: date.getTime() };
}
const agentPad = (n) => String(n).padStart(2, '0');
const agentDateText = (d) =>
  `${d.year}-${agentPad(d.month)}-${agentPad(d.day)} ${agentPad(d.hour)}:${agentPad(d.minute)}`;

// Vérifie et nettoie une action ; renvoie { action } ou { error }.
function checkAgentAction(raw) {
  const spec = AGENT_ACTIONS[raw?.type];
  if (!spec) return { error: `action inconnue « ${String(raw?.type || '').slice(0, 40)} »` };
  const action = { type: raw.type };
  try {
    for (const [field, kind] of Object.entries(spec.fields)) {
      const optional = kind.endsWith('?');
      const base = kind.replace('?', '');
      const value = raw[field];
      if (value == null || value === '') {
        if (optional) continue;
        throw new Error(`« ${field} » manquant`);
      }
      if (base === 'nombre') {
        const n = Number(value);
        if (!Number.isFinite(n)) throw new Error(`« ${field} » doit être un nombre`);
        action[field] = Math.max(0, Math.min(100, Math.round(n)));
      } else if (base === 'date') {
        action[field] = agentDateText(parseAgentDate(value));
      } else if (base === 'adresse') {
        const url = new URL(String(value).trim());
        if (!['https:', 'http:'].includes(url.protocol)) throw new Error('adresse web refusée');
        action[field] = url.href.slice(0, AGENT_LIMITS.adresse);
      } else if (base === 'courriel') {
        const mail = String(value).trim();
        if (!/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(mail))
          throw new Error('adresse courriel invalide');
        action[field] = mail.slice(0, 200);
      } else {
        const text = String(value).trim();
        if (!text) throw new Error(`« ${field} » vide`);
        action[field] = text.slice(
          0,
          ['body', 'notes', 'input'].includes(field) ? AGENT_LIMITS.body : AGENT_LIMITS.texte,
        );
      }
    }
    if (action.type === 'open_app' && /[/\\]|^\./.test(action.app))
      throw new Error('nom d’application invalide');
    if (action.type === 'create_event') {
      const start = parseAgentDate(action.start);
      const end = action.end ? parseAgentDate(action.end) : null;
      if (end && end.time <= start.time) throw new Error('la fin précède le début');
      if (!end) {
        const d = new Date(start.time + 3600000);
        action.end = agentDateText({
          year: d.getFullYear(),
          month: d.getMonth() + 1,
          day: d.getDate(),
          hour: d.getHours(),
          minute: d.getMinutes(),
        });
      }
    }
  } catch (error) {
    return { error: `${raw.type} : ${error.message}` };
  }
  return { action, risk: spec.risk };
}

// Plan du modèle : bloc JSON { summary, actions } (ou liste seule), vérifié action par action.
function parseAgentPlan(text) {
  const source = String(text || '');
  const candidates = [...source.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((m) => m[1]);
  const start = source.indexOf('{');
  if (start >= 0) candidates.push(source.slice(start, source.lastIndexOf('}') + 1));
  for (const candidate of candidates) {
    let data;
    try {
      data = JSON.parse(candidate);
    } catch {
      continue;
    }
    const list = Array.isArray(data) ? data : data?.actions;
    if (!Array.isArray(list)) continue;
    const checked = list.slice(0, MAX_AGENT_ACTIONS).map(checkAgentAction);
    return {
      summary: typeof data.summary === 'string' ? data.summary.trim().slice(0, 1000) : '',
      actions: checked.filter((c) => c.action),
      refused: checked.filter((c) => c.error).map((c) => c.error),
      truncated: list.length > MAX_AGENT_ACTIONS,
    };
  }
  return null;
}

// Phrase affichée pour une action (avant et après exécution).
function describeAgentAction(a, lang = 'fr', platform = 'darwin') {
  const en = lang === 'en';
  // « 15/12/2026 à 9 h » ou « 9 h 30 » ; en anglais « 15/12/2026 at 09:00 ».
  const when = (d) => {
    const [, y, mo, day, h, mi] = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(d);
    return en
      ? `${day}/${mo}/${y} at ${h}:${mi}`
      : `${day}/${mo}/${y} à ${+h} h${mi === '00' ? '' : ` ${mi}`}`;
  };
  const q = (text) => (en ? `“${text}”` : `« ${text} »`);
  switch (a.type) {
    case 'open_app':
      return en ? `Open the ${a.app} app` : `Ouvrir l’application ${a.app}`;
    case 'open_url':
      return `${en ? 'Open' : 'Ouvrir'} ${a.url}`;
    case 'search_files':
      return en ? `Search files ${q(a.query)}` : `Chercher les fichiers ${q(a.query)}`;
    case 'set_volume':
      return en ? `Set the volume to ${a.level}%` : `Régler le volume à ${a.level} %`;
    case 'create_reminder':
      return en
        ? `Create the reminder ${q(a.title)}${a.due ? ` for ${when(a.due)}` : ''}`
        : `Créer le rappel ${q(a.title)}${a.due ? ` pour le ${when(a.due)}` : ''}`;
    case 'create_event':
      return `${en ? 'Create the event' : 'Créer l’événement'} ${q(a.title)} ${en ? 'on' : 'le'} ${when(a.start)}${a.location ? `, ${a.location}` : ''}`;
    case 'create_note':
      return `${en ? 'Create the note' : 'Créer la note'} ${q(a.title)}`;
    case 'draft_mail':
      return en
        ? `Draft the email ${q(a.subject)}${a.to ? ` to ${a.to}` : ''} (draft, not sent)`
        : `Préparer le courriel ${q(a.subject)}${a.to ? ` pour ${a.to}` : ''} (brouillon, non envoyé)`;
    case 'run_shortcut': {
      // macOS : Raccourci ; Windows, Linux : action personnalisée (script).
      const what =
        platform === 'darwin'
          ? en
            ? 'the shortcut'
            : 'le raccourci'
          : en
            ? 'the action'
            : 'l’action';
      return en
        ? `Run ${what} ${q(a.name)}${a.input ? ` with ${q(a.input.slice(0, 80))}` : ''}`
        : `Lancer ${what} ${q(a.name)}${a.input ? ` avec ${q(a.input.slice(0, 80))}` : ''}`;
    }
    default:
      return a.type;
  }
}

// Consigne du modèle : catalogue, format de réponse, date du moment pour « demain », « jeudi ».
// Liste de « shortcuts list --show-identifiers » : une ligne « Nom (IDENTIFIANT) » par raccourci.
function parseShortcutList(text) {
  return String(text || '')
    .split('\n')
    .map((line) =>
      /^(.+?) \(([0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12})\)$/i.exec(
        line.trim(),
      ),
    )
    .filter(Boolean)
    .map((m) => ({ name: m[1], id: m[2].toUpperCase() }));
}

// Raccourci demandé par le modèle, parmi ceux autorisés : nom exact, sinon sans tenir compte de
// la casse ni des espaces.
function findShortcut(name, allowed) {
  const fold = (t) => String(t).toLowerCase().replace(/\s+/g, ' ').trim();
  return (
    allowed.find((s) => s.name === name) || allowed.find((s) => fold(s.name) === fold(name)) || null
  );
}

// shortcuts : noms des raccourcis autorisés (aucun : l'action n'est pas proposée au modèle).
// platform : darwin, win32 ou linux (aides adaptées ; Raccourcis seulement sur macOS).
function agentInstruction(now = new Date(), lang = 'fr', shortcuts = [], platform = 'darwin') {
  const mac = platform === 'darwin';
  const days = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const today = `${days[now.getDay()]} ${now.getFullYear()}-${agentPad(now.getMonth() + 1)}-${agentPad(now.getDate())} ${agentPad(now.getHours())}:${agentPad(now.getMinutes())}`;
  return [
    `Tu transformes la demande de l’utilisateur en actions sur son ordinateur (${mac ? 'macOS' : platform === 'win32' ? 'Windows' : 'Linux'}), choisies uniquement dans cette liste :`,
    ...Object.entries(AGENT_ACTIONS)
      .filter(([type]) => type !== 'run_shortcut' || shortcuts.length)
      .map(
        ([type, s]) =>
          `- ${type} : ${mac ? s.help : s.helpOther || s.help}. Exemple : ${JSON.stringify(s.example)}`,
      ),
    shortcuts.length
      ? `${mac ? 'Raccourcis disponibles' : 'Actions personnalisées disponibles'} (noms exacts) : ${shortcuts.map((n) => `« ${n} »`).join(', ')}. Propose run_shortcut seulement si la demande correspond clairement à l’un d’eux.`
      : null,
    `Nous sommes le ${today} (heure locale). Les dates s’écrivent AAAA-MM-JJ HH:MM ; « demain », « jeudi prochain » se calculent à partir de cette date.`,
    'Réponds par une phrase de résumé, puis un seul bloc ```json de la forme {"summary": "…", "actions": [ … ]}.',
    `Règles : ${MAX_AGENT_ACTIONS} actions au plus, dans l’ordre où elles doivent se faire ; n’invente aucune adresse courriel ni aucun lien : si l’information manque, laisse le champ vide ou ne propose pas l’action ; un courriel est toujours un brouillon ; si la demande sort de la liste (envoyer, payer, supprimer, cliquer dans une application), explique-le dans le résumé et renvoie une liste d’actions vide.`,
    lang === 'en'
      ? 'Write the summary and the texts (titles, notes, emails) in English.'
      : 'Écris le résumé et les textes (titres, notes, courriels) en français.',
  ]
    .filter(Boolean)
    .join('\n');
}

if (typeof module !== 'undefined')
  module.exports = {
    AGENT_ACTIONS,
    MAX_AGENT_ACTIONS,
    parseAgentDate,
    checkAgentAction,
    parseAgentPlan,
    describeAgentAction,
    parseShortcutList,
    findShortcut,
    agentInstruction,
  };
