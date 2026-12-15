// « Localia agit » : exécution des actions vérifiées par agent-actions.js, sur macOS.
// Les scripts AppleScript sont fixes : les valeurs (titres, dates, textes) leur sont passées en
// arguments (argv), jamais insérées dans le code, si bien qu'un texte ne peut pas devenir une
// commande. Dépendances injectées (exécution de programmes, ouverture) pour les tests.
const path = require('node:path');
const os = require('node:os');
const fsp = require('node:fs/promises');
const {
  checkAgentAction,
  parseAgentDate,
  parseShortcutList,
  findShortcut,
} = require('./agent-actions.js');
const MAX_SHORTCUT_OUTPUT = 4000;

// Date passée en arguments : année, mois, jour, heure, minute (indépendant de la langue du Mac).
const DATE_SETTER = `
on makeDate(y, mo, d, h, mi)
  set t to current date
  set day of t to 1
  set year of t to (y as integer)
  set month of t to (mo as integer)
  set day of t to (d as integer)
  set hours of t to (h as integer)
  set minutes of t to (mi as integer)
  set seconds of t to 0
  return t
end makeDate`;

const SCRIPTS = {
  create_reminder: `${DATE_SETTER}
on run argv
  tell application "Reminders"
    if item 3 of argv is "1" then
      set d to my makeDate(item 4 of argv, item 5 of argv, item 6 of argv, item 7 of argv, item 8 of argv)
      make new reminder with properties {name:item 1 of argv, body:item 2 of argv, due date:d}
    else
      make new reminder with properties {name:item 1 of argv, body:item 2 of argv}
    end if
  end tell
end run`,
  create_event: `${DATE_SETTER}
on run argv
  set s to my makeDate(item 3 of argv, item 4 of argv, item 5 of argv, item 6 of argv, item 7 of argv)
  set e to my makeDate(item 8 of argv, item 9 of argv, item 10 of argv, item 11 of argv, item 12 of argv)
  tell application "Calendar"
    set cal to first calendar whose writable is true
    make new event at end of events of cal with properties {summary:item 1 of argv, location:item 2 of argv, start date:s, end date:e}
  end tell
end run`,
  create_note: `on run argv
  tell application "Notes" to make new note with properties {name:item 1 of argv, body:item 2 of argv}
end run`,
  // Brouillon visible dans Mail : jamais envoyé par Localia.
  draft_mail: `on run argv
  tell application "Mail"
    set m to make new outgoing message with properties {subject:item 2 of argv, content:item 3 of argv, visible:true}
    if item 1 of argv is not "" then
      tell m to make new to recipient at end of to recipients with properties {address:item 1 of argv}
    end if
    activate
  end tell
end run`,
  set_volume: `on run argv
  set volume output volume (item 1 of argv as integer)
end run`,
};

const dateArgs = (text) => {
  const d = parseAgentDate(text);
  return [d.year, d.month, d.day, d.hour, d.minute].map(String);
};
const escapeHtml = (text) =>
  String(text).replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c],
  );

// Arguments du script d'une action.
function scriptArgs(a) {
  switch (a.type) {
    case 'create_reminder':
      return [a.title, a.notes || '', a.due ? '1' : '0', ...(a.due ? dateArgs(a.due) : [])];
    case 'create_event':
      return [a.title, a.location || '', ...dateArgs(a.start), ...dateArgs(a.end)];
    case 'create_note':
      // Notes lit le corps comme du HTML : texte échappé, lignes conservées.
      return [
        a.title,
        `<h1>${escapeHtml(a.title)}</h1>${escapeHtml(a.body).replace(/\n/g, '<br>')}`,
      ];
    case 'draft_mail':
      return [a.to || '', a.subject, a.body];
    case 'set_volume':
      return [String(a.level)];
    default:
      return [];
  }
}

// Message clair quand macOS refuse l'accès à une application (réglage Automatisation).
function explain(error, a) {
  const text = String(error?.stderr || error?.message || error);
  if (/-1743|not authori[sz]ed|n’est pas autorisé|not allowed/i.test(text))
    return 'macOS n’a pas autorisé Localia à piloter cette application : Réglages Système → Confidentialité et sécurité → Automatisation → Localia.';
  if (/-1728|can’t get|Can't get|introuvable/i.test(text) && a.type === 'create_event')
    return 'Aucun calendrier modifiable trouvé dans l’app Calendrier.';
  if (a.type === 'run_shortcut' && /non autorisé/.test(text)) return text;
  if (a.type === 'run_shortcut')
    return `Le raccourci « ${a.name} » a échoué : ${text.split('\n')[0].slice(0, 200)}`;
  if (a.type === 'open_app') return `Application « ${a.app} » introuvable sur ce Mac.`;
  return text.split('\n')[0].slice(0, 300) || 'Échec de l’action.';
}

function createAgent({
  run,
  openPath,
  openExternal,
  home,
  platform = process.platform,
  exists,
  tmpdir = os.tmpdir(),
}) {
  // platform : nom du système, ou fonction (tests : système simulé choisi au moment de l'appel).
  const isMac = () => (typeof platform === 'function' ? platform() : platform) === 'darwin';
  // Résultats de recherche (Spotlight, par le nom) : dossier de l'utilisateur, hors Bibliothèque
  // et fichiers cachés.
  async function searchFiles(query) {
    const { stdout } = await run('mdfind', ['-onlyin', home, '-name', query]);
    return String(stdout)
      .split('\n')
      .filter(Boolean)
      .filter(
        (p) =>
          !path
            .relative(home, p)
            .split(path.sep)
            .some((part) => part.startsWith('.')),
      )
      .filter((p) => !p.startsWith(path.join(home, 'Library') + path.sep))
      .slice(0, 20)
      .map((p) => ({
        path: p,
        name: path.basename(p),
        folder: path.dirname(p).replace(home, '~'),
      }));
  }
  // Ouvre un fichier trouvé : seulement dans le dossier de l'utilisateur, hors Bibliothèque.
  async function openFile(file) {
    const full = path.resolve(String(file || ''));
    const rel = path.relative(home, full);
    if (
      !rel ||
      rel.startsWith('..') ||
      path.isAbsolute(rel) ||
      rel.split(path.sep)[0] === 'Library'
    )
      throw new Error('Fichier hors du dossier de l’utilisateur.');
    if (exists && !(await exists(full))) throw new Error('Fichier introuvable.');
    const error = await openPath(full);
    if (error) throw new Error(error);
  }
  // Raccourcis de l'app Raccourcis (nom et identifiant), dans l'ordre de l'app.
  async function listShortcuts() {
    if (!isMac()) return [];
    const { stdout } = await run('shortcuts', ['list', '--show-identifiers']);
    return parseShortcutList(stdout);
  }
  // Lance un raccourci autorisé, par son identifiant ; texte en entrée et en sortie par des
  // fichiers temporaires, effacés ensuite.
  async function runShortcut(a, allowed) {
    const shortcut = findShortcut(a.name, allowed);
    if (!shortcut)
      throw new Error(
        `Raccourci « ${a.name} » non autorisé : cochez-le dans « Raccourcis macOS » de la fenêtre Agir.`,
      );
    const dir = await fsp.mkdtemp(path.join(tmpdir, 'localia-raccourci-'));
    try {
      const args = ['run', shortcut.id];
      if (a.input) {
        const input = path.join(dir, 'entree.txt');
        await fsp.writeFile(input, a.input, 'utf8');
        args.push('--input-path', input);
      }
      const output = path.join(dir, 'sortie.txt');
      args.push('--output-path', output, '--output-type', 'public.plain-text');
      await run('shortcuts', args, { timeout: 120000 });
      const text = await fsp.readFile(output, 'utf8').catch(() => '');
      return {
        done: true,
        shortcut: shortcut.name,
        output: text.trim().slice(0, MAX_SHORTCUT_OUTPUT),
        truncated: text.trim().length > MAX_SHORTCUT_OUTPUT,
      };
    } finally {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  }
  // Exécute une action (revérifiée ici : l'interface n'est pas crue sur parole).
  // allowed : raccourcis cochés par l'utilisateur ({ name, id }).
  async function execute(raw, { allowed = [] } = {}) {
    if (!isMac()) throw new Error('Les actions sur l’ordinateur sont disponibles sur macOS.');
    const checked = checkAgentAction(raw);
    if (checked.error) throw new Error(checked.error);
    const a = checked.action;
    try {
      if (a.type === 'open_app') {
        await run('open', ['-a', a.app]);
        return { done: true };
      }
      if (a.type === 'open_url') {
        await openExternal(a.url);
        return { done: true };
      }
      if (a.type === 'search_files') return { done: true, files: await searchFiles(a.query) };
      if (a.type === 'run_shortcut') return await runShortcut(a, allowed);
      await run('osascript', ['-e', SCRIPTS[a.type], ...scriptArgs(a)]);
      return { done: true };
    } catch (error) {
      throw new Error(explain(error, a));
    }
  }
  return {
    get available() {
      return isMac();
    },
    execute,
    openFile,
    listShortcuts,
  };
}

module.exports = { createAgent, scriptArgs, SCRIPTS };
