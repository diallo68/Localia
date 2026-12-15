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
const system = require('./agent-system.cjs');
const SYSTEMS = ['darwin', 'win32', 'linux'];
const { uiBlocked, cleanUiRead, UI_MAX_ELEMENTS } = require('./agent-ui.js');

// Étape 3 : scripts JXA fixes (osascript -l JavaScript), valeurs passées en arguments.
// Applications ouvertes avec une fenêtre (pas les processus d'arrière-plan).
const UI_LIST_APPS = `function run() {
  const se = Application('System Events');
  return JSON.stringify(se.applicationProcesses.whose({ backgroundOnly: false }).name());
}`;
// Éléments de la première fenêtre : rôle, nom, description, valeur (jamais celle d'un champ de
// mot de passe), chemin d'indices depuis la fenêtre.
const UI_READ = `function run(argv) {
  const max = Number(argv[1]);
  const se = Application('System Events');
  const procs = se.applicationProcesses.whose({ name: argv[0] });
  if (!procs.length) throw new Error('APP_NOT_RUNNING');
  const wins = procs[0].windows();
  if (!wins.length) return JSON.stringify({ window: '', elements: [] });
  const win = wins[0];
  const keep = ['AXButton', 'AXTextField', 'AXTextArea', 'AXSearchField', 'AXComboBox', 'AXCheckBox',
    'AXRadioButton', 'AXPopUpButton', 'AXMenuButton', 'AXMenuItem', 'AXLink', 'AXTab', 'AXRow',
    'AXCell', 'AXStaticText', 'AXSecureTextField', 'AXDisclosureTriangle', 'AXSlider'];
  const out = [];
  const get = (f) => { try { const v = f(); return v == null ? '' : v; } catch (e) { return ''; } };
  function walk(el, path, depth) {
    if (out.length >= max || depth > 9) return;
    let kids = [];
    try { kids = el.uiElements(); } catch (e) { return; }
    for (let i = 0; i < kids.length && out.length < max; i++) {
      const k = kids[i];
      const p = path.concat(i + 1);
      const role = String(get(() => k.role()));
      if (keep.indexOf(role) >= 0) {
        const name = String(get(() => k.name()));
        const desc = String(get(() => k.description()));
        const value = role === 'AXSecureTextField' ? '' : String(get(() => k.value()));
        const enabled = get(() => k.enabled()) !== false;
        if (role !== 'AXStaticText' || name || value)
          out.push({ path: p, role: role, name: name, desc: desc, value: value, enabled: enabled });
      }
      walk(k, p, depth + 1);
    }
  }
  walk(win, [], 0);
  return JSON.stringify({ window: String(get(() => win.name())), elements: out });
}`;
// Action sur un élément : l'application passe au premier plan, l'élément est retrouvé par son
// chemin et doit avoir encore le même rôle et le même nom, sinon rien n'est fait.
const UI_ACT = `function run(argv) {
  const [app, action, pathText, role, name, text] = argv;
  const se = Application('System Events');
  const procs = se.applicationProcesses.whose({ name: app });
  if (!procs.length) throw new Error('APP_NOT_RUNNING');
  const proc = procs[0];
  proc.frontmost = true;
  delay(0.2);
  const keys = { return: 36, tab: 48, escape: 53, space: 49, up: 126, down: 125, left: 123, right: 124 };
  if (action === 'press') { se.keyCode(keys[text]); return 'ok'; }
  let el = proc.windows[0];
  for (const i of JSON.parse(pathText)) el = el.uiElements[i - 1];
  let actual = '';
  let actualName = '';
  try { actual = el.role(); actualName = el.name() || ''; } catch (e) { throw new Error('ELEMENT_GONE'); }
  if (actual !== role || String(actualName) !== name) throw new Error('ELEMENT_CHANGED');
  if (actual === 'AXSecureTextField') throw new Error('SECURE_FIELD');
  if (action === 'click') {
    try { el.actions['AXPress'].perform(); } catch (e) { se.click(el); }
    return 'ok';
  }
  if (action === 'type') {
    try { el.focused = true; } catch (e) {}
    try { el.value = text; } catch (e) { se.keystroke(text); }
    return 'ok';
  }
  throw new Error('UNKNOWN_ACTION');
}`;
const UI_ERRORS = {
  APP_NOT_RUNNING: 'Application fermée : ouvrez-la, puis recommencez.',
  ELEMENT_GONE: 'L’élément n’est plus dans la fenêtre : relecture nécessaire.',
  ELEMENT_CHANGED:
    'La fenêtre a changé depuis la lecture : rien n’a été fait, relecture nécessaire.',
  SECURE_FIELD: 'Champ de mot de passe : Localia n’y touche jamais.',
  NOT_CLICKABLE: 'Cet élément ne se clique pas par l’accessibilité : essayez une touche.',
  UNKNOWN_ACTION: 'Action de pilotage inconnue.',
  NOT_EDITABLE: 'Ce champ ne se remplit pas par l’accessibilité.',
  ATSPI_MISSING:
    'Pilotage sous Linux : installez python3-gi et gir1.2-atspi-2.0 (paquets de votre distribution), puis recommencez.',
  ATSPI_UNAVAILABLE:
    'Accessibilité du bureau indisponible : activez-la (GNOME : Réglages → Accessibilité), puis recommencez.',
};
function uiError(error) {
  const text = String(error?.stderr || error?.message || error);
  const code = Object.keys(UI_ERRORS).find((c) => text.includes(c));
  if (code) return UI_ERRORS[code];
  if (/-1719|-25211|assistive|accessibilit/i.test(text))
    return 'macOS n’a pas autorisé Localia à utiliser l’accessibilité : Réglages Système → Confidentialité et sécurité → Accessibilité → Localia.';
  if (/-1743|not authori[sz]ed|n’est pas autorisé|not allowed/i.test(text))
    return 'macOS n’a pas autorisé Localia à piloter « Événements système » : Réglages Système → Confidentialité et sécurité → Automatisation → Localia.';
  return text.split('\n')[0].slice(0, 300) || 'Échec de l’action.';
}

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
  if (a.type === 'run_shortcut' && /non autorisée?/.test(text)) return text;
  if (a.type === 'run_shortcut')
    return `« ${a.name} » a échoué : ${text.split('\n')[0].slice(0, 200)}`;
  if (a.type === 'open_app') return `Application « ${a.app} » introuvable sur cet ordinateur.`;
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
  scriptsDir = null,
}) {
  // platform : nom du système, ou fonction (tests : système simulé choisi au moment de l'appel).
  const sys = () => (typeof platform === 'function' ? platform() : platform);
  const isMac = () => sys() === 'darwin';
  // Résultats de recherche : Spotlight (macOS) ou parcours limité (Windows, Linux), dans le
  // dossier de l'utilisateur, hors Bibliothèque, données d'applications et fichiers cachés.
  async function searchFiles(query) {
    const paths = isMac()
      ? String((await run('mdfind', ['-onlyin', home, '-name', query])).stdout).split('\n')
      : await system.walkSearch(home, query);
    return paths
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
  // Sous Windows et Linux : actions personnalisées (scripts ajoutés par l'utilisateur).
  async function listShortcuts() {
    if (!isMac()) return scriptsDir ? system.listScripts(scriptsDir, sys()) : [];
    const { stdout } = await run('shortcuts', ['list', '--show-identifiers']);
    return parseShortcutList(stdout);
  }
  // Lance un raccourci autorisé, par son identifiant ; texte en entrée et en sortie par des
  // fichiers temporaires, effacés ensuite.
  async function runShortcut(a, allowed) {
    const shortcut = findShortcut(a.name, allowed);
    if (!shortcut)
      throw new Error(
        isMac()
          ? `Raccourci « ${a.name} » non autorisé : cochez-le dans « Raccourcis macOS » de la fenêtre Agir.`
          : `Action « ${a.name} » non autorisée : cochez-la dans « Actions personnalisées » de la fenêtre Agir.`,
      );
    if (!isMac()) return runScript(shortcut, a.input);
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
  // Script coché : texte d'entrée en variable d'environnement (LOCALIA_INPUT), sortie lue.
  async function runScript(script, input) {
    const [cmd, args, env] = system.scriptCommand(sys(), script.file);
    const { stdout } = await run(cmd, args, {
      timeout: 120000,
      cwd: home,
      env: { ...process.env, ...env, LOCALIA_INPUT: input || '' },
    });
    const text = String(stdout || '').trim();
    return {
      done: true,
      shortcut: script.name,
      output: text.slice(0, MAX_SHORTCUT_OUTPUT),
      truncated: text.length > MAX_SHORTCUT_OUTPUT,
    };
  }
  async function addScript(source) {
    if (!scriptsDir) throw new Error('Dossier des actions personnalisées indisponible.');
    return system.addScript(scriptsDir, source, sys());
  }

  // --- Windows et Linux ---
  async function otherApps() {
    if (sys() === 'win32') {
      const { stdout } = await run('powershell.exe', [
        ...system.POWERSHELL_ARGS,
        system.WINDOWS_APPS_SCRIPT,
      ]);
      return system.parseStartApps(stdout);
    }
    return system.listLinuxApps(system.linuxAppDirs(home));
  }
  // Fichier créé par Localia dans Documents/Localia/<dossier>, puis ouvert.
  async function writeAndOpen(folder, base, extension, content) {
    const dir = path.join(await system.documentsDir(home), 'Localia', folder);
    await fsp.mkdir(dir, { recursive: true });
    const file = await system.freeName(dir, system.safeFileName(base), extension);
    await fsp.writeFile(file, content, 'utf8');
    const error = await openPath(file);
    return { file, error };
  }
  async function executeOther(a, allowed) {
    const win = sys() === 'win32';
    switch (a.type) {
      case 'open_url':
        await openExternal(a.url);
        return { done: true };
      case 'search_files':
        return { done: true, files: await searchFiles(a.query) };
      case 'open_app': {
        const app = system.matchApp(a.app, await otherApps());
        if (!app) throw new Error(`Application « ${a.app} » introuvable sur cet ordinateur.`);
        // Lancée depuis la liste du système : identifiant du menu Démarrer ou fichier .desktop.
        if (win) await run('explorer.exe', [`shell:AppsFolder\\${app.id}`]);
        else await run('gio', ['launch', app.file]).catch(() => run('gtk-launch', [app.id]));
        return { done: true, note: app.names[0] };
      }
      case 'set_volume': {
        if (win) {
          await run('powershell.exe', [...system.POWERSHELL_ARGS, system.WINDOWS_VOLUME_SCRIPT], {
            env: { ...process.env, LOCALIA_LEVEL: String(a.level) },
          });
          return { done: true };
        }
        let last = null;
        for (const [cmd, args] of system.linuxVolumeCommands(a.level)) {
          try {
            await run(cmd, args);
            return { done: true };
          } catch (error) {
            last = error;
          }
        }
        throw new Error(
          `Volume non réglé : ni wpctl, ni pactl, ni amixer n’ont fonctionné (${String(last?.message || last).split('\n')[0]}).`,
        );
      }
      case 'create_reminder':
      case 'create_event': {
        const event =
          a.type === 'create_reminder'
            ? system.reminderEvent(a)
            : { title: a.title, start: a.start, end: a.end, location: a.location };
        const { file, error } = await writeAndOpen(
          'Agenda',
          a.title,
          '.ics',
          system.buildIcs(event),
        );
        return {
          done: true,
          note: error
            ? `Aucune application d’agenda ne s’est ouverte. Le fichier est ici : ${file}`
            : 'Ouvert dans votre agenda : confirmez l’ajout dans l’application.',
        };
      }
      case 'create_note': {
        const { file, error } = await writeAndOpen(
          'Notes',
          a.title,
          '.md',
          `# ${a.title}\n\n${a.body}\n`,
        );
        return {
          done: true,
          note: error ? `Note enregistrée : ${file}` : `Note enregistrée et ouverte : ${file}`,
        };
      }
      case 'draft_mail': {
        const { url, truncated } = system.mailtoUrl(a);
        await openExternal(url);
        return {
          done: true,
          note: truncated
            ? 'Message ouvert dans votre messagerie, texte raccourci : complétez-le avant l’envoi.'
            : 'Message ouvert dans votre messagerie : relisez-le, il n’est pas envoyé.',
        };
      }
      case 'run_shortcut':
        return runShortcut(a, allowed);
      default:
        throw new Error(`Action « ${a.type} » indisponible sur ce système.`);
    }
  }

  // --- Étape 3 : pilotage d'une application ---
  const osa = (script, args, options) =>
    run('osascript', ['-l', 'JavaScript', '-e', script, ...args], options);
  // Windows : UI Automation par PowerShell, valeurs en variables d'environnement.
  const uia = (script, values, options = {}) =>
    run('powershell.exe', system.encodedPowerShell(script), {
      timeout: 60000,
      ...options,
      env: { ...process.env, ...values },
    });
  // Linux : AT-SPI par un script Python fixe, mode et valeurs en variables d'environnement.
  const atspi = (mode, values = {}) =>
    run('python3', ['-c', system.UI_LINUX_SCRIPT], {
      timeout: 60000,
      env: { ...process.env, ...values, LOCALIA_MODE: mode },
    });
  const uiSupported = () => SYSTEMS.includes(sys());
  const UI_UNSUPPORTED = 'Le pilotage des applications n’est pas disponible sur ce système.';
  async function uiApps() {
    if (!uiSupported()) return [];
    try {
      const { stdout } = isMac()
        ? await osa(UI_LIST_APPS, [])
        : sys() === 'win32'
          ? await uia(system.UI_WINDOWS_LIST, {})
          : await atspi('list');
      return [...new Set(JSON.parse(stdout))].filter((n) => n && !uiBlocked(n)).sort();
    } catch (error) {
      throw new Error(uiError(error));
    }
  }
  async function uiRead(app) {
    if (!uiSupported()) throw new Error(UI_UNSUPPORTED);
    if (uiBlocked(app)) throw new Error(`Localia ne pilote pas « ${app} ».`);
    const values = { LOCALIA_APP: app, LOCALIA_MAX: String(UI_MAX_ELEMENTS) };
    try {
      const { stdout } = isMac()
        ? await osa(UI_READ, [app, String(UI_MAX_ELEMENTS)], { timeout: 60000 })
        : await (sys() === 'win32' ? uia(system.UI_WINDOWS_READ, values) : atspi('read', values));
      return cleanUiRead(stdout);
    } catch (error) {
      throw new Error(uiError(error));
    }
  }
  // step : étape vérifiée par parseUiStep (élément pris dans la dernière lecture).
  async function uiAct(app, step) {
    if (!uiSupported()) throw new Error(UI_UNSUPPORTED);
    if (uiBlocked(app)) throw new Error(`Localia ne pilote pas « ${app} ».`);
    const t = step.target;
    const args =
      step.action === 'press'
        ? [app, 'press', '[]', '', '', step.key]
        : [app, step.action, JSON.stringify(t.path), t.role, t.name, step.text || ''];
    try {
      const values = {
        LOCALIA_APP: app,
        LOCALIA_ACTION: args[1],
        LOCALIA_PATH: args[2],
        LOCALIA_ROLE: args[3],
        LOCALIA_NAME: args[4],
        LOCALIA_TEXT: args[5],
      };
      if (isMac()) await osa(UI_ACT, args);
      else if (sys() === 'win32') await uia(system.UI_WINDOWS_ACT, values);
      else await atspi('act', values);
    } catch (error) {
      throw new Error(uiError(error));
    }
  }

  // Exécute une action (revérifiée ici : l'interface n'est pas crue sur parole).
  // allowed : raccourcis cochés par l'utilisateur ({ name, id }).
  async function execute(raw, { allowed = [] } = {}) {
    if (!SYSTEMS.includes(sys()))
      throw new Error('Les actions sur l’ordinateur ne sont pas disponibles sur ce système.');
    const checked = checkAgentAction(raw);
    if (checked.error) throw new Error(checked.error);
    const a = checked.action;
    try {
      if (!isMac()) return await executeOther(a, allowed);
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
      return SYSTEMS.includes(sys());
    },
    get system() {
      return sys();
    },
    execute,
    openFile,
    listShortcuts,
    addScript,
    uiApps,
    uiRead,
    uiAct,
  };
}

module.exports = { createAgent, scriptArgs, SCRIPTS, UI_LIST_APPS, UI_READ, UI_ACT };
