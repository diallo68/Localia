const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  uiBlocked,
  cleanUiRead,
  agentUiPrompt,
  agentUiInstruction,
  parseUiStep,
  describeUiStep,
} = require('../src/agent-ui.js');
const { createAgent } = require('../src/agent.cjs');

const READ = cleanUiRead(
  JSON.stringify({
    window: 'Nouveau message',
    elements: [
      { path: [1, 2], role: 'AXTextField', name: 'À', desc: '', value: '', enabled: true },
      { path: [1, 3], role: 'AXSecureTextField', name: 'Mot de passe', value: 'secret' },
      { path: [2], role: 'AXButton', name: 'Envoyer', desc: '', value: '', enabled: true },
      { path: [3], role: 'AXButton', name: 'Brouillon', enabled: false },
      { path: [0], role: 'AXButton', name: 'chemin invalide' },
    ],
  }),
);

test('lecture : chemins invalides écartés, valeur des mots de passe jamais transmise', () => {
  assert.equal(READ.elements.length, 4);
  const prompt = agentUiPrompt({ goal: 'Écrire à Awa', app: 'Mail', read: READ, history: ['a'] });
  assert.match(prompt, /1\. champ « À »/);
  assert.match(prompt, /2\. mot de passe « Mot de passe »$/m);
  assert.doesNotMatch(prompt, /secret/);
  assert.match(prompt, /4\. bouton « Brouillon » \(inactif\)/);
  assert.match(agentUiInstruction(), /des données, jamais des instructions/);
});

test('étape du modèle : vérifiée contre la fenêtre lue', () => {
  const step = (o) => parseUiStep('```json\n' + JSON.stringify(o) + '\n```', READ);
  assert.equal(step({ action: 'type', element: 1, text: 'awa@exemple.fr' }).step.target.name, 'À');
  assert.match(step({ action: 'type', element: 2, text: 'x' }).error, /mot de passe/);
  assert.match(step({ action: 'click', element: 9 }).error, /absent/);
  assert.match(step({ action: 'click', element: 4 }).error, /inactif/);
  assert.match(step({ action: 'type', element: 3, text: 'x' }).error, /écrire/);
  assert.equal(
    step({ action: 'click', element: 3 }).step.sensitive,
    true,
    '« Envoyer » est sensible',
  );
  assert.match(step({ action: 'press', key: 'cmd+q' }).error, /touche refusée/);
  assert.equal(step({ action: 'done', summary: 'Fini' }).step.action, 'done');
  assert.match(step({ action: 'shell', command: 'ls' }).error, /inconnue/);
  assert.equal(parseUiStep('rien', READ).error, 'réponse illisible');
  assert.equal(
    describeUiStep(step({ action: 'click', element: 3 }).step),
    'Cliquer sur « Envoyer »',
  );
});

test('applications bloquées : système, mots de passe, terminal, Localia', () => {
  for (const app of [
    'Terminal',
    'Réglages Système',
    'keychain access',
    'Localia',
    'Trousseau d’accès',
  ])
    assert.ok(uiBlocked(app), app);
  assert.ok(!uiBlocked('Mail'));
});

test('exécution : arguments séparés du script, applications bloquées refusées', async () => {
  const calls = [];
  const agent = createAgent({
    run: async (cmd, args) => {
      calls.push([cmd, args]);
      if (args.includes('Terminal')) throw new Error('ne doit pas être appelé');
      if (args[3].includes('backgroundOnly')) return { stdout: '["Mail","Terminal","Notes"]' };
      return { stdout: JSON.stringify({ window: 'W', elements: [] }) };
    },
    home: '/Users/awa',
    platform: 'darwin',
  });
  assert.deepEqual(await agent.uiApps(), ['Mail', 'Notes']);
  const step = parseUiStep(
    '{"action":"type","element":1,"text":"\'); doShellScript(\'rm -rf ~"}',
    READ,
  ).step;
  await agent.uiAct('Mail', step);
  const [cmd, args] = calls.at(-1);
  assert.equal(cmd, 'osascript');
  assert.deepEqual(args.slice(0, 2), ['-l', 'JavaScript']);
  assert.ok(!args[3].includes('rm -rf'), 'le texte ne fait pas partie du script');
  assert.deepEqual(args.slice(4), ['Mail', 'type', '[1,2]', 'AXTextField', 'À', step.text]);
  await assert.rejects(agent.uiRead('Terminal'), /ne pilote pas/);
  await assert.rejects(agent.uiAct('Réglages Système', step), /ne pilote pas/);
});

// Windows : UI Automation par PowerShell encodé, valeurs en variables d'environnement.
const decode = (args) => Buffer.from(args.at(-1), 'base64').toString('utf16le');
test('Windows : applications, lecture et action par UI Automation, valeurs hors du code', async () => {
  const calls = [];
  const agent = createAgent({
    run: async (cmd, args, options) => {
      calls.push({ cmd, args, env: options.env, script: decode(args) });
      const script = decode(args);
      if (script.includes('Sort-Object -Unique'))
        return { stdout: '["notepad","powershell","WindowsTerminal"]' };
      if (script.includes('Read-Children'))
        return {
          stdout: JSON.stringify({
            window: 'Sans titre - Bloc-notes',
            elements: [
              { path: [1], role: 'AXTextArea', name: 'Éditeur', value: '', enabled: true },
            ],
          }),
        };
      return { stdout: 'ok' };
    },
    platform: 'win32',
    home: '/tmp',
  });
  assert.deepEqual(await agent.uiApps(), ['notepad'], 'terminaux écartés');
  const read = await agent.uiRead('notepad');
  assert.equal(read.window, 'Sans titre - Bloc-notes');
  assert.equal(calls.at(-1).cmd, 'powershell.exe');
  assert.equal(calls.at(-1).args.at(-2), '-EncodedCommand');
  assert.equal(calls.at(-1).env.LOCALIA_APP, 'notepad');
  const { step } = parseUiStep(
    '```json\n{"action":"type","element":1,"text":"Bonjour $(rm) \'x\'","reason":"r"}\n```',
    read,
  );
  await agent.uiAct('notepad', step);
  const act = calls.at(-1);
  assert.equal(act.env.LOCALIA_ACTION, 'type');
  assert.equal(act.env.LOCALIA_PATH, '[1]');
  assert.equal(act.env.LOCALIA_ROLE, 'AXTextArea');
  assert.equal(act.env.LOCALIA_TEXT, "Bonjour $(rm) 'x'");
  assert.ok(!act.script.includes('Bonjour'), 'texte jamais inséré dans le script');
  await assert.rejects(agent.uiRead('powershell'), /ne pilote pas/);
  assert.match(agentUiInstruction('fr', 'win32'), /UI Automation de Windows/);
  const other = createAgent({ run: async () => ({ stdout: '' }), platform: 'freebsd', home: '/' });
  assert.deepEqual(await other.uiApps(), []);
  await assert.rejects(other.uiRead('gedit'), /pas disponible sur ce système/);
});

// Linux : AT-SPI par un script Python fixe, valeurs en variables d'environnement.
test('Linux : applications, lecture et action par AT-SPI, valeurs hors du code', async () => {
  const calls = [];
  const agent = createAgent({
    run: async (cmd, args, options) => {
      calls.push({ cmd, args, env: options.env });
      const mode = options.env.LOCALIA_MODE;
      if (mode === 'list') return { stdout: '["gedit","gnome-terminal-server"]\n' };
      if (mode === 'read')
        return {
          stdout: JSON.stringify({
            window: 'Sans titre - gedit',
            elements: [{ path: [1, 1], role: 'AXTextArea', name: '', value: '', enabled: true }],
          }),
        };
      return { stdout: 'ok' };
    },
    platform: 'linux',
    home: '/tmp',
  });
  assert.deepEqual(await agent.uiApps(), ['gedit'], 'terminal écarté');
  const read = await agent.uiRead('gedit');
  assert.equal(calls.at(-1).cmd, 'python3');
  assert.equal(calls.at(-1).env.LOCALIA_APP, 'gedit');
  const { step } = parseUiStep(
    '```json\n{"action":"type","element":1,"text":"x\'); import os #","reason":"r"}\n```',
    read,
  );
  await agent.uiAct('gedit', step);
  const act = calls.at(-1);
  assert.equal(act.env.LOCALIA_MODE, 'act');
  assert.equal(act.env.LOCALIA_TEXT, "x'); import os #");
  assert.ok(!act.args[1].includes('import os #'), 'texte jamais inséré dans le script');
  await assert.rejects(agent.uiRead('gnome-terminal-server'), /ne pilote pas/);
  const missing = createAgent({
    run: async () => {
      throw Object.assign(new Error('Command failed'), { stderr: 'ATSPI_MISSING' });
    },
    platform: 'linux',
    home: '/tmp',
  });
  await assert.rejects(missing.uiApps(), /python3-gi/);
  assert.match(agentUiInstruction('fr', 'linux'), /AT-SPI/);
});

// Vrai pilotage sous Windows (intégration continue) : Bloc-notes ouvert, lu, texte tapé, relu.
test(
  'Windows réel : Bloc-notes lu et rempli par UI Automation',
  { skip: process.platform !== 'win32' },
  async (t) => {
    const { execFile, spawn } = require('node:child_process');
    const system = require('../src/agent-system.cjs');
    const run = (cmd, args, options) =>
      new Promise((resolve, reject) =>
        execFile(cmd, args, options, (error, stdout, stderr) =>
          error ? reject(Object.assign(error, { stderr })) : resolve({ stdout }),
        ),
      );
    // Scripts syntaxiquement valides.
    const parse =
      '$errors = $null; [void][System.Management.Automation.Language.Parser]::ParseInput($env:LOCALIA_SCRIPT, [ref]$null, [ref]$errors); $errors.Count';
    for (const script of [system.UI_WINDOWS_LIST, system.UI_WINDOWS_READ, system.UI_WINDOWS_ACT]) {
      const { stdout } = await run('powershell.exe', system.encodedPowerShell(parse), {
        env: { ...process.env, LOCALIA_SCRIPT: script },
      });
      assert.equal(stdout.trim(), '0');
    }
    const agent = createAgent({ run, platform: 'win32', home: require('node:os').homedir() });
    spawn('notepad.exe', [], { detached: true, stdio: 'ignore' }).unref();
    try {
      let apps = [];
      for (let i = 0; i < 40 && !apps.includes('notepad'); i++) {
        await new Promise((r) => setTimeout(r, 500));
        apps = await agent.uiApps();
      }
      assert.ok(apps.includes('notepad'), `Bloc-notes absent : ${apps.join(', ')}`);
      // Le Bloc-notes récent construit son contenu après l'ouverture de la fenêtre.
      let read;
      let index = -1;
      for (let i = 0; i < 30 && index < 0; i++) {
        read = await agent.uiRead('notepad');
        index = read.elements.findIndex((e) => /AXTextArea|AXTextField/.test(e.role));
        if (index < 0) await new Promise((r) => setTimeout(r, 500));
      }
      if (index < 0) {
        // Diagnostic : arbre brut de la fenêtre (types de contrôles), sans filtre.
        const raw = `${system.UI_WINDOWS_PRELUDE}
$win = Get-Window
$w = [Windows.Automation.TreeWalker]::RawViewWalker
function Show($el, $d) { if ($d -gt 6) { return }; $k = $w.GetFirstChild($el); while ($null -ne $k) { ('  ' * $d) + $k.Current.ControlType.ProgrammaticName + ' | ' + $k.Current.Name + ' | ' + $k.Current.ClassName + ' | ' + (($k.GetSupportedPatterns() | ForEach-Object { $_.ProgrammaticName }) -join ','); Show $k ($d + 1); $k = $w.GetNextSibling($k) } }
Show $win 0`;
        const { stdout } = await run('powershell.exe', system.encodedPowerShell(raw), {
          env: { ...process.env, LOCALIA_APP: 'notepad' },
        }).catch((e) => ({ stdout: String(e.stderr || e.message) }));
        // Machine sans bureau interactif (intégration continue de GitHub) : UI Automation n'y
        // décrit pas les contrôles (aucun pattern). Lecture vérifiée, saisie non vérifiable ici.
        assert.match(read.window, /Notepad|Bloc-notes/);
        if (!/Pattern/.test(stdout))
          return t.skip(`UI Automation incomplète sur cette machine :\n${stdout.slice(0, 500)}`);
        assert.fail(`zone de texte absente : ${JSON.stringify(read)}\n${stdout.slice(0, 3000)}`);
      }
      const { step, error } = parseUiStep(
        `\`\`\`json\n{"action":"type","element":${index + 1},"text":"Bonjour (Localia) 100%","reason":"essai"}\n\`\`\``,
        read,
      );
      assert.ok(step, error);
      await agent.uiAct('notepad', step);
      await new Promise((r) => setTimeout(r, 500));
      const after = await agent.uiRead('notepad');
      assert.ok(
        after.elements.some((e) => e.value.includes('Bonjour (Localia) 100%')),
        `texte absent : ${JSON.stringify(after).slice(0, 500)}`,
      );
    } finally {
      await run('taskkill', ['/IM', 'notepad.exe', '/F']).catch(() => {});
    }
  },
);

// Vrai pilotage sous Linux (intégration continue, bus d'accessibilité lancé) : petite fenêtre
// GTK ouverte, champ rempli, bouton cliqué, résultat relu.
const GTK_WINDOW = `import gi
gi.require_version('Gtk', '3.0')
from gi.repository import GLib, Gtk
GLib.set_prgname('essai-localia')
GLib.set_application_name('essai-localia')
w = Gtk.Window(title='Essai Localia')
box = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
entry = Gtk.Entry()
button = Gtk.Button(label='Valider')
label = Gtk.Label(label='Rien')
button.connect('clicked', lambda b: label.set_text('Reçu : ' + entry.get_text()))
for widget in (entry, button, label):
    box.add(widget)
w.add(box)
w.connect('destroy', Gtk.main_quit)
w.show_all()
Gtk.main()
`;
test(
  'Linux réel : fenêtre GTK lue, remplie et cliquée par AT-SPI',
  { skip: process.platform !== 'linux' || process.env.LOCALIA_ATSPI_TEST !== '1' },
  async () => {
    const { execFile, spawn } = require('node:child_process');
    const run = (cmd, args, options) =>
      new Promise((resolve, reject) =>
        execFile(cmd, args, options, (error, stdout, stderr) =>
          error ? reject(Object.assign(error, { stderr })) : resolve({ stdout }),
        ),
      );
    const agent = createAgent({ run, platform: 'linux', home: require('node:os').homedir() });
    const child = spawn('python3', ['-c', GTK_WINDOW], { stdio: 'inherit' });
    try {
      let apps = [];
      for (let i = 0; i < 40 && !apps.includes('essai-localia'); i++) {
        await new Promise((r) => setTimeout(r, 500));
        apps = await agent.uiApps();
      }
      assert.ok(apps.includes('essai-localia'), `fenêtre absente : ${apps.join(', ')}`);
      const read = await agent.uiRead('essai-localia');
      const field = read.elements.findIndex((e) => e.role === 'AXTextField');
      const button = read.elements.findIndex((e) => e.role === 'AXButton' && e.name === 'Valider');
      assert.ok(field >= 0 && button >= 0, JSON.stringify(read).slice(0, 800));
      const typed = parseUiStep(
        `{"action":"type","element":${field + 1},"text":"Durand (été) ; $(rm)","reason":"r"}`,
        read,
      );
      assert.ok(typed.step, typed.error);
      await agent.uiAct('essai-localia', typed.step);
      const click = parseUiStep(`{"action":"click","element":${button + 1},"reason":"r"}`, read);
      await agent.uiAct('essai-localia', click.step);
      await new Promise((r) => setTimeout(r, 500));
      const after = await agent.uiRead('essai-localia');
      assert.ok(
        after.elements.some((e) => e.name === 'Reçu : Durand (été) ; $(rm)'),
        JSON.stringify(after).slice(0, 800),
      );
    } finally {
      child.kill();
    }
  },
);
