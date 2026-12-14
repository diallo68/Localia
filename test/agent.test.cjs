const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  parseAgentPlan,
  checkAgentAction,
  describeAgentAction,
  agentInstruction,
  parseAgentDate,
} = require('../src/agent-actions.js');
const { createAgent, scriptArgs } = require('../src/agent.cjs');

test('plan du modèle : actions connues gardées, inconnues et dangereuses refusées', () => {
  const plan = parseAgentPlan(
    'Voici.\n```json\n' +
      JSON.stringify({
        summary: 'Rappel et calendrier',
        actions: [
          { type: 'create_reminder', title: 'Appeler la banque', due: '2026-12-15 09:00' },
          { type: 'open_app', app: 'Calendrier' },
          { type: 'run_shell', command: 'rm -rf ~' },
          { type: 'open_url', url: 'file:///etc/passwd' },
          { type: 'open_app', app: '../../bin/sh' },
        ],
      }) +
      '\n```',
  );
  assert.equal(plan.summary, 'Rappel et calendrier');
  assert.deepEqual(
    plan.actions.map((c) => [c.action.type, c.risk]),
    [
      ['create_reminder', 'accord'],
      ['open_app', 'sur'],
    ],
  );
  assert.equal(plan.refused.length, 3);
  assert.equal(parseAgentPlan('Pas de plan ici.'), null);
});

test('dates : format strict, dates impossibles refusées, fin par défaut une heure après', () => {
  assert.deepEqual(parseAgentDate('2026-12-15 9:05'), {
    year: 2026,
    month: 12,
    day: 15,
    hour: 9,
    minute: 5,
    time: new Date(2026, 11, 15, 9, 5).getTime(),
  });
  assert.equal(parseAgentDate('2026-12-15').hour, 9);
  assert.throws(() => parseAgentDate('2026-02-30 10:00'));
  assert.throws(() => parseAgentDate('demain'));
  const ev = checkAgentAction({ type: 'create_event', title: 'R', start: '2026-12-31 23:30' });
  assert.equal(ev.action.end, '2027-01-01 00:30');
  assert.match(
    checkAgentAction({
      type: 'create_event',
      title: 'R',
      start: '2026-12-16 14:00',
      end: '2026-12-16 13:00',
    }).error,
    /fin précède/,
  );
});

test('champs : courriel vérifié, volume borné, textes coupés', () => {
  assert.match(
    checkAgentAction({ type: 'draft_mail', to: 'pas une adresse', subject: 's', body: 'b' }).error,
    /courriel/,
  );
  assert.equal(
    checkAgentAction({ type: 'draft_mail', subject: 's', body: 'b' }).action.to,
    undefined,
  );
  assert.equal(checkAgentAction({ type: 'set_volume', level: 250 }).action.level, 100);
  assert.equal(
    checkAgentAction({ type: 'create_note', title: 'x'.repeat(900), body: 'b' }).action.title
      .length,
    300,
  );
  assert.match(
    describeAgentAction({ type: 'draft_mail', subject: 'Report', to: 'a@b.fr' }),
    /non envoyé/,
  );
});

test('consigne : liste des actions et date du moment', () => {
  const text = agentInstruction(new Date(2026, 11, 14, 21, 5));
  assert.match(text, /lundi 2026-12-14 21:05/);
  assert.match(text, /draft_mail/);
  assert.match(text, /jamais envoyé/);
});

test('exécution : arguments séparés du script, jamais insérés dans le code', async () => {
  const calls = [];
  const agent = createAgent({
    run: async (cmd, args) => {
      calls.push([cmd, args]);
      return { stdout: '' };
    },
    openPath: async () => '',
    openExternal: async () => {},
    home: '/Users/awa',
    platform: 'darwin',
  });
  const title = 'Bilan" & do shell script "rm -rf ~';
  await agent.execute({ type: 'create_reminder', title, due: '2026-12-15 09:00' });
  const [cmd, args] = calls[0];
  assert.equal(cmd, 'osascript');
  assert.ok(!args[1].includes('rm -rf'), 'le titre ne fait pas partie du script');
  assert.deepEqual(args.slice(2), [title, '', '1', '2026', '12', '15', '9', '0']);
  await agent.execute({ type: 'open_app', app: 'Calendrier' });
  assert.deepEqual(calls[1], ['open', ['-a', 'Calendrier']]);
  await assert.rejects(agent.execute({ type: 'run_shell', command: 'ls' }), /inconnue/);
  assert.deepEqual(scriptArgs({ type: 'create_note', title: 'T', body: '<b>a\nb' }), [
    'T',
    '<h1>T</h1>&lt;b&gt;a<br>b',
  ]);
});

test('recherche et ouverture : dossier de l’utilisateur seulement, hors Bibliothèque et fichiers cachés', async () => {
  const opened = [];
  const agent = createAgent({
    run: async () => ({
      stdout: [
        '/Users/awa/Documents/facture-nov.pdf',
        '/Users/awa/Library/Caches/facture.tmp',
        '/Users/awa/.cache/facture',
      ].join('\n'),
    }),
    openPath: async (p) => (opened.push(p), ''),
    openExternal: async () => {},
    home: '/Users/awa',
    platform: 'darwin',
  });
  const result = await agent.execute({ type: 'search_files', query: 'facture' });
  assert.deepEqual(
    result.files.map((f) => f.path),
    ['/Users/awa/Documents/facture-nov.pdf'],
  );
  await agent.openFile('/Users/awa/Documents/facture-nov.pdf');
  assert.deepEqual(opened, ['/Users/awa/Documents/facture-nov.pdf']);
  await assert.rejects(agent.openFile('/etc/passwd'), /hors du dossier/);
  await assert.rejects(agent.openFile('/Users/awa/Library/Keychains/x'), /hors du dossier/);
});

test('hors macOS : rien n’est exécuté', async () => {
  const agent = createAgent({ run: async () => assert.fail(), home: '/home/a', platform: 'linux' });
  assert.equal(agent.available, false);
  await assert.rejects(agent.execute({ type: 'open_app', app: 'X' }), /macOS/);
});
