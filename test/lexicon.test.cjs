const test = require('node:test');
const assert = require('node:assert/strict');
const { lexiconEntries, lexiconBlock, isEnglish } = require('../src/lexicon.cjs');

const EN =
  'Throughfall and stem-flow were measured in each storm, and the boundary layer conductance of the forest stands increased with tree spacing. The leaf wetness was recorded by the sensors that are placed in the canopy.';

test('lexique : termes techniques d’un texte anglais, expressions d’abord, sans mots courants', () => {
  const found = Object.fromEntries(lexiconEntries(EN).map((e) => [e.en, e.fr]));
  assert.equal(found['boundary layer'], 'couche limite');
  assert.equal(found['stem-flow'], 'ruissellement le long des troncs');
  assert.match(found.storm, /^averse/);
  assert.equal(found['forest stands'], 'peuplement forestier');
  assert.equal(found['leaf wetness'], 'humectation foliaire');
  for (const common of ['the', 'and', 'were', 'each', 'tree', 'measured'])
    assert.equal(found[common], undefined);
  const keys = lexiconEntries(EN).map((e) => e.en);
  assert.ok(keys.indexOf('boundary layer') < keys.indexOf('canopy')); // expressions avant mots seuls
});

test('lexique : rien pour un texte français, une réponse en anglais ou un texte court', () => {
  const fr =
    'La couche limite et le couvert forestier ont été mesurés pendant chaque averse, avec les capteurs placés dans le peuplement et sur les troncs des arbres de la parcelle étudiée.';
  assert.equal(isEnglish(fr.toLowerCase().match(/[a-z]+/g)), false);
  assert.equal(lexiconBlock(fr), '');
  assert.equal(lexiconBlock(EN, 'en'), '');
  assert.equal(lexiconBlock('boundary layer'), '');
  assert.match(lexiconBlock(EN), /^\n\nLexique de Localia .*\n- boundary layer : couche limite/s);
});

test('lexique : passages du projet en anglais, lexique ajouté et budget respecté', () => {
  const { projectDocumentsContext } = require('../src/project-docs.cjs');
  const doc = {
    id: 'x',
    name: 'article.pdf',
    type: 'pdf',
    pages: [{ number: 1, text: (EN + ' ').repeat(6) }],
  };
  const ctx = projectDocumentsContext({ name: 'p' }, [doc], 'boundary layer', 4000);
  assert.match(ctx.text, /- boundary layer : couche limite/);
  assert.ok(ctx.lexicon >= 5);
  const en = projectDocumentsContext({ name: 'p' }, [doc], 'boundary layer', 4000, 'en');
  assert.doesNotMatch(en.text, /Lexique de Localia/);
  assert.equal(en.lexicon, 0);
});

test('lexique : fiche de lecture d’un article anglais', () => {
  const { ficheMessages } = require('../src/project-synthesis.cjs');
  const doc = { id: 'x', name: 'a.pdf', type: 'pdf', pages: [{ number: 1, text: EN }] };
  assert.match(
    ficheMessages(doc, 4000, 'fr').messages[1].content,
    /- boundary layer : couche limite/,
  );
  assert.doesNotMatch(ficheMessages(doc, 4000, 'en').messages[1].content, /Lexique de Localia/);
});

test('lexique : noms propres et expressions figurées écartés', () => {
  const text =
    'Rutter and Morton developed the model of rainfall interception, which was tested on rainy days in the forest canopy and in the evaporation of the water that is stored on the leaves of the trees.';
  const keys = lexiconEntries(text).map((e) => e.en);
  assert.ok(!keys.includes('rutter') && !keys.includes('Rutter'));
  assert.ok(!keys.includes('rainy days'));
  assert.ok(keys.includes('rainfall interception'));
});
