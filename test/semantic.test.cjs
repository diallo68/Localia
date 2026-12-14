const { test } = require('node:test');
const assert = require('node:assert/strict');
const s = require('../src/semantic.cjs');
const { projectDocumentsContext } = require('../src/project-docs.cjs');

// Faux modèle : un axe par thème (le sens), sans aucun mot en commun avec la question.
const THEMES = [
  ['four', 'cuisson', 'pain', 'oven'],
  ['prêt', 'banque', 'emprunt', 'crédit', 'financ'],
  ['salarié', 'embauche', 'apprenti', 'personnel'],
];
const fakeEmbed = async (texts) =>
  texts.map((t) => {
    const low = t.toLowerCase();
    const v = THEMES.map((words) => words.filter((w) => low.includes(w)).length + 0.01);
    const norm = Math.hypot(...v);
    return v.map((x) => x / norm);
  });

const docs = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Bilan.docx',
    type: 'word',
    pages: [
      { number: 1, text: 'Le four à sole assure la cuisson du pain.' },
      { number: 2, text: 'Emprunt bancaire : crédit sur 7 ans auprès de la banque.' },
      { number: 3, text: 'Embauche d’un apprenti en septembre.' },
    ],
  },
];
const memoryStore = () => {
  const files = new Map();
  return {
    files,
    load: async (id) => files.get(id) || null,
    save: async (id, value) => files.set(id, value),
  };
};

test('similarité cosinus', () => {
  assert.equal(s.cosine([1, 0], [1, 0]), 1);
  assert.equal(s.cosine([1, 0], [0, 1]), 0);
  assert.equal(s.cosine([0, 0], [1, 0]), 0);
});

test('recherche par le sens : trouve le passage sans mot commun avec la question', async () => {
  const store = memoryStore();
  const semantic = await s.semanticScores({
    docs,
    question: 'Comment financer le projet ?', // aucun mot de la page 2
    embed: fakeEmbed,
    model: 'faux',
    ...store,
  });
  const results = s.searchPassages(docs, 'Comment financer le projet ?', semantic);
  assert.equal(results[0].page, 2);
  assert.equal(results[0].mode, 'sens');
  assert.match(results[0].excerpt, /Emprunt bancaire/);
  // Sans index par le sens : recherche par mots, rien de pertinent ici.
  const lexical = s.searchPassages(docs, 'cuisson', null);
  assert.equal(lexical[0].page, 1);
  assert.equal(lexical[0].mode, 'mots');
  assert.deepEqual(s.searchPassages(docs, 'zzzz introuvable', null), []);
});

test('index gardé : un document déjà indexé n’est pas recalculé, sauf changement de modèle', async () => {
  const store = memoryStore();
  let calls = 0;
  const counting = async (texts) => {
    calls += texts.length;
    return fakeEmbed(texts);
  };
  await s.semanticScores({ docs, question: 'banque', embed: counting, model: 'faux', ...store });
  assert.equal(calls, 4); // 3 passages + la question
  assert.equal(store.files.size, 1);
  await s.semanticScores({ docs, question: 'pain', embed: counting, model: 'faux', ...store });
  assert.equal(calls, 5); // la question seulement
  await s.semanticScores({ docs, question: 'pain', embed: counting, model: 'autre', ...store });
  assert.equal(calls, 9);
});

test('passages envoyés au modèle : le sens départage quand le texte ne tient pas', async () => {
  const big = [
    {
      ...docs[0],
      pages: docs[0].pages.map((p) => ({ ...p, text: p.text + ' ' + 'x'.repeat(1300) })),
    },
  ];
  const store = memoryStore();
  const question = 'Quel financement prévoir ?';
  const semantic = await s.semanticScores({
    docs: big,
    question,
    embed: fakeEmbed,
    model: 'faux',
    ...store,
  });
  const context = projectDocumentsContext({ name: 'P' }, big, question, 1500, 'fr', semantic);
  assert.equal(context.partial, true);
  assert.deepEqual(context.used, [{ name: 'Bilan.docx', places: [2] }]);
  assert.match(context.text, /Emprunt bancaire/);
});

test('modèles d’embeddings reconnus (écartés de la liste des modèles de conversation)', () => {
  assert.ok(s.isEmbeddingModel('embeddinggemma:latest'));
  assert.ok(s.isEmbeddingModel('nomic-embed-text'));
  assert.ok(s.isEmbeddingModel('bge-m3'));
  assert.ok(!s.isEmbeddingModel('gemma3:4b'));
  assert.ok(!s.isEmbeddingModel('qwen3:8b'));
});
