const { test } = require('node:test');
const assert = require('node:assert/strict');
const { diffWords, diffStats } = require('../src/diff.js');

const show = (parts) =>
  parts
    .map((p) => (p.type === 'same' ? p.text : p.type === 'add' ? `{+${p.text}+}` : `[-${p.text}-]`))
    .join('');

test('différences mot à mot : ajouts, retraits, texte commun regroupé', () => {
  const parts = diffWords('Le four coûte 38 000 €.', 'Le four à sole coûte 36 500 €.');
  assert.equal(show(parts), 'Le four{+ à sole+} coûte[- 38 000-]{+ 36 500+} €.');
  assert.deepEqual(diffStats(parts), { added: 4, removed: 2 });
});

test('ponctuation séparée des mots : seul l’ajout est signalé', () => {
  assert.equal(
    show(diffWords('En hausse de 6 %.', 'En hausse de 6 % grâce au dimanche.')),
    'En hausse de 6 %{+ grâce au dimanche+}.',
  );
});

test('textes identiques ou vides', () => {
  assert.equal(show(diffWords('a b', 'a b')), 'a b');
  assert.equal(show(diffWords('', 'Nouveau texte')), '{+Nouveau texte+}');
  assert.equal(show(diffWords('Ancien', '')), '[-Ancien-]');
  assert.deepEqual(diffStats(diffWords('a b', 'a b')), { added: 0, removed: 0 });
});

test('longs textes : comparaison par lignes, sans blocage', () => {
  const a = Array.from({ length: 3000 }, (_, i) => `ligne ${i} du rapport`).join('\n');
  const b = a.replace('ligne 1500 du rapport', 'ligne modifiée');
  const started = Date.now();
  const parts = diffWords(a, b);
  assert.ok(Date.now() - started < 2000);
  assert.equal(parts.filter((p) => p.type !== 'same').length, 2);
  assert.equal(parts.map((p) => (p.type === 'del' ? '' : p.text)).join(''), b);
});
