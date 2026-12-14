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
