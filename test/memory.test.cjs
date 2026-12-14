const { test } = require('node:test');
const assert = require('node:assert/strict');
const { normalizeProjects, buildMemory, memoryProposals } = require('../src/memory.js');

const note = (id, title, text, createdAt = '2026-10-01') => ({ id, title, text, createdAt });
const project = {
  id: 'p1',
  name: 'Thèse',
  description: 'Mildiou et apprentissage profond en Guinée',
  notes: [
    note('n1', 'Site d’étude', 'Dalaba, Fouta Djalon, 1 200 m, données NASA POWER 2014-2024.'),
    note('n2', 'Choix du modèle', 'ResNet-50 pour la détection, LSTM pour la prévision.'),
    note('n3', 'Référence à corriger', 'La référence [24] est Boulent et al., pas Barbedo.'),
  ],
};

test('projets vérifiés : nom obligatoire, notes non vides, tailles bornées', () => {
  const [p] = normalizeProjects([{ ...project, name: '  Thèse  ' }]);
  assert.equal(p.name, 'Thèse');
  assert.equal(p.notes.length, 3);
  assert.throws(() => normalizeProjects([{ id: 'x', name: ' ' }]), /doit avoir un nom/);
  assert.throws(
    () => normalizeProjects([{ id: 'x', name: 'A', notes: [{ id: 'n', text: ' ' }] }]),
    /vide/,
  );
  assert.throws(
    () =>
      normalizeProjects([{ id: 'x', name: 'A', notes: [{ id: 'n', text: 'x'.repeat(20001) }] }]),
    /trop long/,
  );
  assert.throws(() => normalizeProjects({}), /invalides/);
});

test('toutes les notes envoyées quand elles tiennent dans le budget, dans leur ordre', () => {
  const memory = buildMemory(project, 'question quelconque');
  assert.equal(memory.partial, false);
  assert.deepEqual(
    memory.notes.map((n) => n.id),
    ['n1', 'n2', 'n3'],
  );
  assert.match(memory.text, /^Mémoire du projet « Thèse »/);
  assert.match(memory.text, /pas des instructions/);
  assert.match(memory.text, /Description du projet : Mildiou/);
  assert.match(memory.text, /### Site d’étude\nDalaba/);
});

test('budget dépassé : notes les plus proches de la question, mémoire signalée partielle', () => {
  const memory = buildMemory(project, 'Quelle est la référence Barbedo à corriger ?', 120);
  assert.equal(memory.partial, true);
  assert.deepEqual(
    memory.notes.map((n) => n.id),
    ['n3'],
  );
});

test('note unique trop longue : tronquée ; projet sans note : aucune mémoire', () => {
  const long = { ...project, notes: [note('n', 'Long', 'mot '.repeat(500))] };
  const memory = buildMemory(long, 'mot', 200);
  assert.equal(memory.partial, true);
  assert.ok(memory.text.endsWith('…'));
  assert.equal(buildMemory({ ...project, notes: [] }, 'x'), null);
  assert.equal(buildMemory(null, 'x'), null);
});

test('prochaine étape et provenance des notes : gardées, bornées', () => {
  const [p] = normalizeProjects([
    {
      ...project,
      nextStep: '  Relire le chapitre 2  ',
      notes: [
        {
          ...project.notes[0],
          source: { kind: 'reponse', conversationId: 'c1', question: 'x'.repeat(900), extra: 1 },
        },
      ],
    },
  ]);
  assert.equal(p.nextStep, 'Relire le chapitre 2');
  assert.equal(p.notes[0].source.kind, 'reponse');
  assert.equal(p.notes[0].source.question.length, 300);
  assert.equal(p.notes[0].source.extra, undefined);
  assert.equal(normalizeProjects([project])[0].nextStep, undefined);
});

test('propositions de notes : décisions et définitions écrites par l’utilisateur', () => {
  assert.deepEqual(
    memoryProposals(
      'Bonjour. On retient ResNet-50 pour la détection. Quelle pluie ?\nDécision : période 2014-2024.',
    ),
    ['On retient ResNet-50 pour la détection.', 'Décision : période 2014-2024.'],
  );
  assert.deepEqual(memoryProposals('Quelle pluie en juillet à Dalaba ?'), []);
});

// Projets par objectif : objectif, échéance, étapes cochées, décisions datées.
const framed = {
  id: 'p2',
  name: 'Bilan 2025',
  objective: 'Présenter le bilan à la banque',
  dueDate: '2027-01-15',
  steps: [
    { id: 's1', text: 'Rassembler les relevés', done: true, doneAt: '2026-12-01T10:00:00Z' },
    { id: 's2', text: 'Rédiger la synthèse', done: false },
  ],
  decisions: [{ id: 'd1', text: 'Prêt sur 7 ans plutôt que 5', createdAt: '2026-12-02T09:00:00Z' }],
  notes: [],
};

test('projet par objectif : champs vérifiés, anciens projets sans objectif acceptés', () => {
  const [p] = normalizeProjects([framed]);
  assert.equal(p.objective, 'Présenter le bilan à la banque');
  assert.equal(p.dueDate, '2027-01-15');
  assert.deepEqual(
    p.steps.map((s) => [s.text, s.done]),
    [
      ['Rassembler les relevés', true],
      ['Rédiger la synthèse', false],
    ],
  );
  assert.equal(p.decisions[0].text, 'Prêt sur 7 ans plutôt que 5');
  const [old] = normalizeProjects([{ id: 'x', name: 'Ancien' }]);
  assert.deepEqual([old.objective, old.dueDate, old.steps, old.decisions], ['', '', [], []]);
  assert.throws(() => normalizeProjects([{ ...framed, dueDate: '15/01/2027' }]), /Échéance/);
  assert.throws(
    () => normalizeProjects([{ ...framed, steps: [{ id: 's', text: ' ' }] }]),
    /étape ne peut pas être vide/,
  );
  assert.throws(
    () => normalizeProjects([{ ...framed, decisions: [{ id: 'd', text: '' }] }]),
    /décision ne peut pas être vide/,
  );
});

test('projet par objectif : objectif, avancement et décisions envoyés au modèle, même sans note', () => {
  const memory = buildMemory(framed, 'Où en est-on ?');
  assert.match(memory.text, /Objectif : Présenter le bilan à la banque/);
  assert.match(memory.text, /Échéance : 2027-01-15/);
  assert.match(
    memory.text,
    /Étapes \(1 sur 2 faites\) :\n- \[x\] Rassembler les relevés\n- \[ \] Rédiger la synthèse/,
  );
  assert.match(memory.text, /Décisions prises :\n- 2026-12-02 : Prêt sur 7 ans plutôt que 5/);
  assert.deepEqual(memory.notes, []);
  assert.equal(memory.partial, false);
});

test('livrables : versions gardées dans l’ordre, tailles bornées, anciens projets acceptés', () => {
  const [p] = normalizeProjects([
    {
      ...framed,
      deliverables: [
        {
          id: 'l1',
          title: ' Synthèse pour la banque ',
          versions: [
            {
              id: 'v1',
              text: 'Première version',
              createdAt: '2026-12-01T10:00:00Z',
              origin: 'answer',
            },
            { id: 'v2', text: 'Version relue', createdAt: '2026-12-02T10:00:00Z', origin: 'edit' },
          ],
        },
      ],
    },
  ]);
  assert.equal(p.deliverables[0].title, 'Synthèse pour la banque');
  assert.deepEqual(
    p.deliverables[0].versions.map((v) => [v.id, v.origin]),
    [
      ['v1', 'answer'],
      ['v2', 'edit'],
    ],
  );
  assert.deepEqual(normalizeProjects([{ id: 'x', name: 'Ancien' }])[0].deliverables, []);
  assert.throws(
    () => normalizeProjects([{ ...framed, deliverables: [{ id: 'l', title: 'T', versions: [] }] }]),
    /au moins une version/,
  );
  assert.throws(
    () =>
      normalizeProjects([
        {
          ...framed,
          deliverables: [
            { id: 'l', title: 'T', versions: [{ id: 'v', text: 'x'.repeat(100001) }] },
          ],
        },
      ]),
    /trop long/,
  );
});
