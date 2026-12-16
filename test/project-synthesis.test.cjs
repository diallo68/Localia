const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  isOverviewQuestion,
  ficheMessages,
  overviewContext,
} = require('../src/project-synthesis.cjs');
const { projectDocumentsContext } = require('../src/project-docs.cjs');

const doc = (name, pages, id = name) => ({ id, name, type: 'pdf', pages });
const docs = [
  doc('2a6436bb-875a-4273-97db-c3a706bd2fd2-meca.pdf', [
    { number: 1, text: 'Planar dew condensers. Abstract: the optimal tilt angle is 30°.' },
  ]),
  doc('Rutter-PredictiveModelRainfall-1977.pdf', [
    {
      number: 3,
      text: 'The rate of drainage (D) from the canopy is described by D = D’exp(bC) (4).',
    },
  ]),
  doc('Shuttleworth-MicrometeorologyTemperateTropical-1989.pdf', [
    { number: 1, text: 'Micrometeorology of temperate and tropical forest.' },
  ]),
];

test('question générale sur les documents : reconnue, en français comme en anglais', () => {
  for (const q of [
    'bonjour, tu peux analyser les documents  du projet ?',
    'fais une synthèse des articles',
    'compare ces documents',
    'de quoi parlent les documents ?',
    'résume les revues',
    'quels sont les points communs de mes articles ?',
    'résume',
    'can you summarize all the papers?',
    'compare Rutter et Shuttleworth',
  ])
    assert.equal(isOverviewQuestion(q, docs), true, q);
});

test('question précise, ou sur un seul document : passages, pas de fiches', () => {
  for (const q of [
    'dans Rutter 1977, quelle formule pour l’interception ?',
    'résume le document de Shuttleworth',
    'quelle est la valeur de D’ ?',
    'tu es dans mon projet ?',
    'tu peux trouver et m’expliquer les formules utilisées',
  ])
    assert.equal(isOverviewQuestion(q, docs), false, q);
  // Un seul document : le texte entier ou ses passages suffisent.
  assert.equal(isOverviewQuestion('analyse les documents', docs.slice(0, 1)), false);
  // Tâche « Synthèse » choisie : toujours les fiches.
  assert.equal(isOverviewQuestion('aide-moi', docs, 'synthese'), true);
});

test('fiche : consigne sans invention, extraits du document avec leurs pages', () => {
  const { messages, pages } = ficheMessages(docs[1], 5000);
  assert.equal(messages[0].role, 'system');
  assert.match(messages[0].content, /n’invente rien/i);
  assert.match(messages[0].content, /« p\. N »/);
  assert.match(messages[1].content, /Rutter-PredictiveModelRainfall-1977\.pdf/);
  assert.match(messages[1].content, /D = D’exp\(bC\)/);
  assert.deepEqual(pages, [3]);
  assert.match(ficheMessages(docs[1], 5000, 'en').messages[0].content, /never invent/i);
});

test('contexte des fiches : tous les documents, fiche absente signalée, budget tenu', () => {
  const entries = [
    { doc: docs[0], fiche: 'Condenseurs plans de rosée ; angle optimal 30° (p. 1).' },
    { doc: docs[1], fiche: 'x '.repeat(3000) },
    { doc: docs[2], fiche: null, reason: 'Fiche non rédigée : modèle arrêté.' },
  ];
  const { text } = overviewContext({ name: 'etude_revues' }, entries, 4000);
  assert.match(text, /FICHES DE LECTURE/);
  assert.match(text, /rédigées par Localia/);
  assert.doesNotMatch(text, /fournies par l’utilisateur/);
  // Consigne de réponse après les fiches : chaque document, puis les liens entre eux.
  assert.match(text, /Liens entre les documents/);
  assert.ok(text.indexOf('COMMENT RÉPONDRE') > text.indexOf('Fiche non rédigée'));
  assert.match(text, /\(3\)/);
  for (const d of docs) assert.ok(text.includes(d.name), d.name);
  assert.match(text, /angle optimal 30°/);
  assert.match(text, /Fiche non rédigée : modèle arrêté\./);
  assert.match(text, /\[…\]/); // fiche trop longue raccourcie
  assert.ok(text.length < 4500, String(text.length));
});

test('passages : les documents sans extrait sont nommés au modèle', () => {
  const big = (name, word) =>
    doc(name, [
      { number: 1, text: `${word} `.repeat(800) },
      { number: 2, text: 'fin.' },
    ]);
  const many = [big('a.pdf', 'drainage'), big('b.pdf', 'rosée'), big('c.pdf', 'forêt')];
  const context = projectDocumentsContext({ name: 'p' }, many, 'drainage', 3000);
  assert.deepEqual(context.missing, ['b.pdf', 'c.pdf']);
  assert.match(context.text, /SANS aucun extrait pour cette question .*: b\.pdf, c\.pdf\./);
  // Tout tient : aucun document manquant, aucune mention.
  const all = projectDocumentsContext({ name: 'p' }, docs, 'drainage', 100000);
  assert.deepEqual(all.missing, []);
  assert.doesNotMatch(all.text, /SANS aucun extrait/);
});

test('projet : modèle des fiches gardé, vide sinon', () => {
  const { normalizeProjects } = require('../src/memory.js');
  const [a, b] = normalizeProjects([
    { id: 'p1', name: 'Revues', ficheModel: ' qwen3-8b-16k:latest ' },
    { id: 'p2', name: 'Autre' },
  ]);
  assert.equal(a.ficheModel, 'qwen3-8b-16k:latest');
  assert.equal(b.ficheModel, undefined);
  assert.throws(() => normalizeProjects([{ id: 'p3', name: 'X', ficheModel: 3 }]), /invalide/);
});

test('fiche : les numéros de ligne ne sont pas des pages, français seulement', () => {
  const { ficheMessages } = require('../src/project-synthesis.cjs');
  const doc = {
    id: 'd',
    name: 'a.pdf',
    type: 'pdf',
    pages: [{ number: 2, text: '297 the mean value being 4.5' }],
  };
  const fr = ficheMessages(doc, 4000, 'fr').messages[0].content;
  assert.match(fr, /numéros de ligne/);
  assert.match(fr, /uniquement en français/);
  assert.match(ficheMessages(doc, 4000, 'en').messages[0].content, /line numbers/);
});

test('passages : le document nommé reçoit toute la place, formules en premier', () => {
  const { projectDocumentsContext } = require('../src/project-docs.cjs');
  const fr = (n) => ({
    number: n,
    text: 'Les formules utilisées dans ce document de la bibliothèque. '.repeat(40),
  });
  const docs = [
    {
      id: 'a',
      name: 'Ressources documentaires BU_UCAD.pdf',
      type: 'pdf',
      pages: [1, 2, 3, 4, 5].map(fr),
    },
    {
      id: 'b',
      name: 'Rutter-PredictiveModelRainfall-1977.pdf',
      type: 'pdf',
      pages: [
        {
          number: 1,
          text: 'Abstract. A predictive model of rainfall interception in forests. '.repeat(20),
        },
        { number: 2, text: 'Results of the sensitivity analysis for stand height. '.repeat(25) },
        {
          number: 3,
          text: 'The drainage is D = Ds exp(b(C - S))   (2)\nwith E = Ep C/S   (3)\n'.repeat(8),
        },
      ],
    },
  ];
  const q =
    'tu peux me donner les formules utilisées dans le document : Rutter-PredictiveModelRainfall-1977.pdf';
  const ctx = projectDocumentsContext({ name: 'etude' }, docs, q, 1200);
  assert.deepEqual(
    ctx.used.map((u) => u.name),
    ['Rutter-PredictiveModelRainfall-1977.pdf'],
  );
  assert.deepEqual(ctx.used[0].places, [3]);
  assert.deepEqual(ctx.focus, ['Rutter-PredictiveModelRainfall-1977.pdf']);
  assert.deepEqual(ctx.missing, []);
  assert.match(ctx.text, /La question nomme « Rutter-PredictiveModelRainfall-1977\.pdf »/);
  // Sans document nommé : tous les documents restent candidats.
  const all = projectDocumentsContext({ name: 'etude' }, docs, 'quelles bibliothèques ?', 1200);
  assert.equal(all.focus, null);
});
