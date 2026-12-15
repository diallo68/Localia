const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const system = require('../src/agent-system.cjs');
const { createAgent } = require('../src/agent.cjs');
const { agentInstruction } = require('../src/agent-actions.js');

const tempHome = () => fs.mkdtemp(path.join(os.tmpdir(), 'agir-'));

test('applications : nom exact, puis début, puis contenu ; listes Windows et Linux lues', () => {
  const apps = system.parseStartApps(
    JSON.stringify([
      { Name: 'Calendrier', AppID: 'microsoft.windowscommunicationsapps_8wekyb3d8bbwe!calendar' },
      { Name: 'Microsoft Word', AppID: 'Microsoft.Office.WINWORD.EXE.15' },
      { Name: 'Désinstaller Word', AppID: 'x' },
    ]),
  );
  assert.equal(apps.length, 2, 'désinstallation écartée');
  assert.equal(system.matchApp('calendrier', apps).id.endsWith('!calendar'), true);
  assert.equal(system.matchApp('Word', apps).names[0], 'Microsoft Word');
  assert.equal(system.matchApp('Excel', apps), null);
  assert.deepEqual(system.parseStartApps('{"Name":"Bloc-notes","AppID":"notepad"}')[0].names, [
    'Bloc-notes',
  ]);
  const entry = system.parseDesktopEntry(
    '[Desktop Entry]\nType=Application\nName=Calendar\nName[fr]=Agenda\nExec=gnome-calendar %U\n[Desktop Action new]\nName=Nouveau',
  );
  assert.deepEqual(entry, { names: ['Calendar', 'Agenda'], hidden: false, application: true });
  assert.equal(
    system.parseDesktopEntry('[Desktop Entry]\nType=Application\nName=X\nNoDisplay=true').hidden,
    true,
  );
});

test('Linux : fichiers .desktop lus, masqués écartés, premier dossier prioritaire', async () => {
  const home = await tempHome();
  const a = path.join(home, 'a');
  const b = path.join(home, 'b');
  await fs.mkdir(a);
  await fs.mkdir(b);
  await fs.writeFile(
    path.join(a, 'agenda.desktop'),
    '[Desktop Entry]\nType=Application\nName=Agenda\n',
  );
  await fs.writeFile(
    path.join(b, 'agenda.desktop'),
    '[Desktop Entry]\nType=Application\nName=Autre\n',
  );
  await fs.writeFile(
    path.join(b, 'cache.desktop'),
    '[Desktop Entry]\nType=Application\nName=Caché\nHidden=true\n',
  );
  const apps = await system.listLinuxApps([a, b, path.join(home, 'absent')]);
  assert.deepEqual(
    apps.map((x) => [x.id, x.names[0]]),
    [['agenda', 'Agenda']],
  );
  await fs.rm(home, { recursive: true, force: true });
});

test('recherche : mots du nom, sans accents ; dossiers cachés et données d’applications ignorés', async () => {
  const home = await tempHome();
  const docs = path.join(home, 'Documents', 'Factures');
  await fs.mkdir(docs, { recursive: true });
  await fs.mkdir(path.join(home, '.cache'), { recursive: true });
  await fs.mkdir(path.join(home, 'AppData'), { recursive: true });
  await fs.writeFile(path.join(docs, 'Facture-Novembre-EDF.pdf'), 'x');
  await fs.writeFile(path.join(docs, 'facture-octobre.pdf'), 'x');
  await fs.writeFile(path.join(home, '.cache', 'facture-novembre.tmp'), 'x');
  await fs.writeFile(path.join(home, 'AppData', 'facture novembre.log'), 'x');
  assert.deepEqual(await system.walkSearch(home, 'facture novembre'), [
    path.join(docs, 'Facture-Novembre-EDF.pdf'),
  ]);
  assert.deepEqual(await system.walkSearch(home, 'factûre NOVEMBRE edf'), [
    path.join(docs, 'Facture-Novembre-EDF.pdf'),
  ]);
  assert.deepEqual(await system.walkSearch(home, 'x'), [], 'mots trop courts');
  await fs.rm(home, { recursive: true, force: true });
});

test('agenda : fichier .ics valide, textes échappés, rappel avec alerte et date obligatoire', () => {
  const ics = system.buildIcs(
    {
      title: 'Réunion; budget, 2027',
      start: '2026-12-17 14:00',
      end: '2026-12-17 15:00',
      location: 'Salle 2',
    },
    new Date('2026-12-15T10:00:00Z'),
  );
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /\r\nDTSTART:20261217T140000\r\n/);
  assert.match(ics, /\r\nDTEND:20261217T150000\r\n/);
  assert.match(ics, /\r\nSUMMARY:Réunion\\; budget\\, 2027\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  const long = system.buildIcs({
    title: 'é'.repeat(100),
    start: '2026-12-17 14:00',
    end: '2026-12-17 15:00',
  });
  assert.ok(
    long.split('\r\n').every((line) => Buffer.byteLength(line) <= 75),
    'lignes repliées',
  );
  const reminder = system.reminderEvent({ title: 'Banque', due: '2026-12-31 23:50' });
  assert.equal(reminder.end, '2027-01-01 00:05');
  assert.match(system.buildIcs(reminder), /BEGIN:VALARM[\s\S]*TRIGGER:-PT0M/);
  assert.throws(() => system.reminderEvent({ title: 'Banque' }), /date et l’heure/);
});

test('courriel : lien mailto encodé, corps long raccourci ; noms de fichiers sûrs', () => {
  const { url, truncated } = system.mailtoUrl({
    to: 'awa@exemple.fr',
    subject: 'Report & suite',
    body: 'Bonjour,\nÀ jeudi ?',
  });
  assert.equal(
    url,
    'mailto:awa@exemple.fr?subject=Report%20%26%20suite&body=Bonjour%2C%0A%C3%80%20jeudi%20%3F',
  );
  assert.equal(truncated, false);
  assert.equal(system.mailtoUrl({ subject: 's', body: 'x'.repeat(5000) }).truncated, true);
  assert.ok(system.mailtoUrl({ subject: 's', body: 'b' }).url.startsWith('mailto:?'));
  assert.equal(system.safeFileName('Compte rendu : 15/12 <final>?'), 'Compte rendu 15 12 final');
  assert.equal(system.safeFileName('CON'), 'Sans titre');
  assert.equal(system.safeFileName('...'), 'Sans titre');
});

// Agent simulé sous Windows ou Linux : commandes enregistrées, fichiers dans un dossier temporaire.
async function otherAgent(platform, run = async () => ({ stdout: '' })) {
  const home = await tempHome();
  await fs.mkdir(path.join(home, 'Documents'));
  const calls = [];
  const opened = [];
  const agent = createAgent({
    run: async (cmd, args, options) => {
      calls.push([cmd, args, options]);
      return run(cmd, args, options);
    },
    openPath: async (p) => (opened.push(p), ''),
    openExternal: async (u) => opened.push(u),
    home,
    platform,
  });
  return { agent, home, calls, opened };
}

test('Windows : application lancée depuis la liste du menu Démarrer, volume par variable d’environnement', async () => {
  const { agent, home, calls } = await otherAgent('win32', async (cmd, args) =>
    args.at(-1) === system.WINDOWS_APPS_SCRIPT
      ? { stdout: '[{"Name":"Calendrier","AppID":"cal!App"}]' }
      : { stdout: '' },
  );
  assert.equal(agent.available, true);
  await agent.execute({ type: 'open_app', app: 'calendrier' });
  assert.deepEqual(calls.at(-1).slice(0, 2), ['explorer.exe', ['shell:AppsFolder\\cal!App']]);
  await assert.rejects(agent.execute({ type: 'open_app', app: 'Inconnue' }), /introuvable/);
  await agent.execute({ type: 'set_volume', level: 35 });
  const [cmd, args, options] = calls.at(-1);
  assert.equal(cmd, 'powershell.exe');
  assert.equal(args.at(-1), system.WINDOWS_VOLUME_SCRIPT, 'script fixe');
  assert.equal(options.env.LOCALIA_LEVEL, '35');
  await assert.rejects(agent.execute({ type: 'run_shortcut', name: 'X' }), /non autorisée/);
  await fs.rm(home, { recursive: true, force: true });
});

test('Linux : volume par PipeWire, puis PulseAudio, puis ALSA', async () => {
  const { agent, home, calls } = await otherAgent('linux', async (cmd) => {
    if (cmd !== 'amixer') throw new Error(`${cmd} absent`);
    return { stdout: '' };
  });
  await agent.execute({ type: 'set_volume', level: 20 });
  assert.deepEqual(
    calls.map((c) => c[0]),
    ['wpctl', 'pactl', 'amixer'],
  );
  await fs.rm(home, { recursive: true, force: true });
});

test('Windows et Linux : événement, rappel et note en fichiers ouverts ; courriel en mailto', async () => {
  for (const platform of ['win32', 'linux']) {
    const { agent, home, opened } = await otherAgent(platform);
    const event = await agent.execute({
      type: 'create_event',
      title: 'Réunion d’équipe',
      start: '2026-12-17 14:00',
    });
    assert.match(event.note, /agenda/);
    const agenda = path.join(home, 'Documents', 'Localia', 'Agenda');
    assert.equal(opened.at(-1), path.join(agenda, 'Réunion d’équipe.ics'));
    assert.match(await fs.readFile(opened.at(-1), 'utf8'), /DTEND:20261217T150000/);
    await agent.execute({
      type: 'create_event',
      title: 'Réunion d’équipe',
      start: '2026-12-18 09:00',
    });
    assert.equal(opened.at(-1), path.join(agenda, 'Réunion d’équipe (2).ics'), 'rien d’écrasé');
    await assert.rejects(agent.execute({ type: 'create_reminder', title: 'Banque' }), /date/);
    await agent.execute({ type: 'create_note', title: 'Idées', body: 'Point 1' });
    assert.equal(
      await fs.readFile(path.join(home, 'Documents', 'Localia', 'Notes', 'Idées.md'), 'utf8'),
      '# Idées\n\nPoint 1\n',
    );
    const mail = await agent.execute({ type: 'draft_mail', subject: 'Report', body: 'Bonjour' });
    assert.match(opened.at(-1), /^mailto:\?subject=Report&body=Bonjour$/);
    assert.match(mail.note, /pas envoyé/);
    await fs.rm(home, { recursive: true, force: true });
  }
});

test('consigne : adaptée au système, Raccourcis ou actions personnalisées cochés', () => {
  const now = new Date(2026, 11, 15, 10, 0);
  const win = agentInstruction(now, 'fr', ['Facturation'], 'win32');
  assert.match(win, /ordinateur \(Windows\)/);
  assert.match(win, /Documents\/Localia\/Notes/);
  assert.match(win, /Actions personnalisées disponibles \(noms exacts\) : « Facturation »/);
  assert.doesNotMatch(agentInstruction(now, 'fr', [], 'win32'), /run_shortcut/);
  assert.match(agentInstruction(now, 'fr', ['Facturation'], 'darwin'), /run_shortcut/);
  assert.match(agentInstruction(now, 'fr', [], 'linux'), /ordinateur \(Linux\)/);
});

test('actions personnalisées : copie du script ajouté, lancement après accord, texte en variable', async () => {
  for (const [platform, ext] of [
    ['win32', '.ps1'],
    ['linux', '.sh'],
  ]) {
    const home = await tempHome();
    const scriptsDir = path.join(home, 'actions');
    const source = path.join(home, `Facture client${ext}`);
    await fs.writeFile(source, 'echo facture');
    const calls = [];
    const agent = createAgent({
      run: async (cmd, args, options) => {
        calls.push([cmd, args, options]);
        return { stdout: `Facture créée pour ${options.env.LOCALIA_INPUT}\n` };
      },
      home,
      platform,
      scriptsDir,
    });
    await assert.rejects(agent.addScript(path.join(home, 'x.exe')), /Choisissez un script/);
    // Windows : copie d'un script UTF-8 accentué marquée UTF-8 (BOM), Windows-1252 laissé tel quel.
    if (platform === 'win32') {
      const accented = path.join(home, `Reçu${ext}`);
      await fs.writeFile(accented, 'Write-Output "Reçu"');
      const copy = await fs.readFile((await agent.addScript(accented)).file);
      assert.deepEqual([...copy.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
      const ansi = path.join(home, `Ancien${ext}`);
      await fs.writeFile(ansi, Buffer.from([0x23, 0x20, 0xe9])); // « # é » en Windows-1252
      assert.deepEqual(
        [...(await fs.readFile((await agent.addScript(ansi)).file))],
        [0x23, 0x20, 0xe9],
      );
    }
    const added = await agent.addScript(source);
    assert.equal(added.id, `script:Facture client${ext}`);
    await fs.writeFile(source, 'echo modifié');
    assert.equal(await fs.readFile(added.file, 'utf8'), 'echo facture', 'copie figée');
    assert.equal((await agent.addScript(source)).name, 'Facture client (2)', 'rien d’écrasé');
    const allowed = (await agent.listShortcuts()).filter((x) => x.id === added.id);
    const result = await agent.execute(
      { type: 'run_shortcut', name: 'facture client', input: 'Durand' },
      { allowed },
    );
    assert.equal(result.output, 'Facture créée pour Durand');
    const [cmd, args, options] = calls.at(-1);
    assert.equal(cmd, platform === 'win32' ? 'powershell.exe' : 'bash');
    // Chemin de la copie, pas celui du modèle (Windows : en variable, sortie en UTF-8).
    if (platform === 'win32') {
      assert.equal(options.env.LOCALIA_SCRIPT_FILE, added.file);
      assert.match(args.at(-1), /OutputEncoding.*& \$env:LOCALIA_SCRIPT_FILE$/);
    } else assert.equal(args.at(-1), added.file);
    assert.equal(options.cwd, home);
    await assert.rejects(
      agent.execute({ type: 'run_shortcut', name: 'Facture client (2)' }, { allowed }),
      /non autorisée/,
    );
    await fs.rm(home, { recursive: true, force: true });
  }
});

// Vérifications réelles, seulement sur le système concerné (intégration continue).
const powershell = (script, env = {}) =>
  new Promise((resolve, reject) =>
    execFile(
      'powershell.exe',
      [...system.POWERSHELL_ARGS, script],
      { env: { ...process.env, ...env }, timeout: 60000 },
      (error, stdout, stderr) =>
        error ? reject(new Error(stderr || error.message)) : resolve(stdout),
    ),
  );
test(
  'Windows réel : scripts PowerShell valides, code audio compilé (volume non modifié)',
  { skip: process.platform !== 'win32' },
  async () => {
    const parse =
      '$errors = $null; [void][System.Management.Automation.Language.Parser]::ParseInput($env:LOCALIA_SCRIPT, [ref]$null, [ref]$errors); $errors.Count';
    for (const script of [system.WINDOWS_APPS_SCRIPT, system.WINDOWS_VOLUME_SCRIPT])
      assert.equal((await powershell(parse, { LOCALIA_SCRIPT: script })).trim(), '0');
    // Compilation du code C# seul (Add-Type), sans appeler le réglage du volume.
    const code = /@'\n([\s\S]*?)\n'@/.exec(system.WINDOWS_VOLUME_SCRIPT)[1];
    await powershell('Add-Type -TypeDefinition $env:LOCALIA_CODE; "ok"', { LOCALIA_CODE: code });
    assert.ok(Array.isArray(system.parseStartApps(await powershell(system.WINDOWS_APPS_SCRIPT))));
  },
);
test(
  'Linux réel : applications installées lues sans erreur',
  { skip: process.platform !== 'linux' },
  async () => {
    const apps = await system.listLinuxApps(system.linuxAppDirs(os.homedir()));
    assert.ok(Array.isArray(apps));
    assert.ok(apps.every((a) => a.names.length && a.file.endsWith('.desktop')));
  },
);

// Vrai script lancé par Localia : texte reçu dans LOCALIA_INPUT, sortie lue.
test(
  'Windows et Linux réels : script personnalisé lancé, texte transmis, sortie lue',
  { skip: !['win32', 'linux'].includes(process.platform) },
  async () => {
    const home = await tempHome();
    const win = process.platform === 'win32';
    const source = path.join(home, win ? 'echo.ps1' : 'echo.sh');
    await fs.writeFile(
      source,
      win ? 'Write-Output "Reçu : $env:LOCALIA_INPUT"' : 'echo "Reçu : $LOCALIA_INPUT"',
    );
    const agent = createAgent({
      run: (cmd, args, options) =>
        new Promise((resolve, reject) =>
          execFile(cmd, args, options, (error, stdout, stderr) =>
            error ? reject(Object.assign(error, { stderr })) : resolve({ stdout }),
          ),
        ),
      home,
      platform: process.platform,
      scriptsDir: path.join(home, 'actions'),
    });
    const added = await agent.addScript(source);
    const result = await agent.execute(
      { type: 'run_shortcut', name: 'echo', input: 'client Durand ; rm -rf /' },
      { allowed: [added] },
    );
    assert.equal(result.output, 'Reçu : client Durand ; rm -rf /');
    await fs.rm(home, { recursive: true, force: true });
  },
);
