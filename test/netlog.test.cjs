const { test } = require('node:test');
const assert = require('node:assert/strict');
const { classify, createNetLog, installFetchJournal } = require('../src/netlog.cjs');

test('destinations classées : ordinateur ou Internet, raison et contenu envoyé', () => {
  assert.deepEqual(classify('http://127.0.0.1:11434/api/chat', { method: 'POST' }), {
    host: '127.0.0.1:11434',
    local: true,
    purpose: 'ollama',
    sent: 'conversation',
  });
  assert.equal(classify('http://localhost:23119/connector/ping').purpose, 'zotero');
  assert.deepEqual(classify('https://api.openalex.org/works?search=mildiou+guinée'), {
    host: 'api.openalex.org',
    local: false,
    purpose: 'bibliographie',
    sent: 'recherche',
  });
  assert.equal(
    classify('https://api.github.com/repos/x/y/releases/latest').purpose,
    'mises-a-jour',
  );
  assert.equal(classify('https://huggingface.co/api/models/a/b').purpose, 'telechargement');
  assert.equal(classify('https://cdn-lfs.hf.co/x').purpose, 'telechargement');
  assert.deepEqual(classify('https://www.example.org/article'), {
    host: 'www.example.org',
    local: false,
    purpose: 'page-web',
    sent: 'adresse',
  });
});

test('journal : échanges locaux comptés par jour, connexions Internet gardées une par une', () => {
  let t = Date.parse('2026-12-10T09:00:00Z');
  const log = createNetLog({ now: () => t });
  log.record('http://127.0.0.1:11434/api/tags');
  log.record('http://127.0.0.1:11434/api/chat', { method: 'POST' });
  log.record('https://api.crossref.org/works?query=x');
  // Téléchargement d'un modèle par Ollama : Ollama contacte son catalogue en ligne.
  log.record('http://127.0.0.1:11434/api/pull', { method: 'POST', body: '{"model":"gemma3:4b"}' });
  t += 86400000;
  log.record('http://127.0.0.1:11434/api/chat', { method: 'POST' });
  const snap = log.snapshot(30);
  assert.deepEqual(snap.local, { '2026-12-10': 3, '2026-12-11': 1 });
  assert.deepEqual(snap.conversations, { '2026-12-10': 1, '2026-12-11': 1 });
  assert.deepEqual(
    snap.internet.map((e) => [e.host, e.purpose, e.sent]),
    [
      ['registry.ollama.ai', 'telechargement', 'nom-du-modele'],
      ['api.crossref.org', 'bibliographie', 'recherche'],
    ],
  );
  assert.equal(snap.internet[0].detail, 'gemma3:4b');
  // Jamais l'adresse complète : le texte d'une recherche reste hors du journal.
  assert.doesNotMatch(JSON.stringify(log.toJSON()), /query=/);
  // Rechargé depuis le fichier, puis effacé.
  const again = createNetLog({ now: () => t });
  again.load(log.toJSON());
  assert.equal(again.snapshot(30).internet.length, 2);
  again.clear();
  assert.deepEqual(again.snapshot(30).internet, []);
  // Au-delà de la période demandée : écarté.
  t += 40 * 86400000;
  assert.deepEqual(log.snapshot(30).local, {});
});

test('fetch surveillé, même remplacé ensuite (tests, outils)', async () => {
  const log = createNetLog({ now: () => Date.parse('2026-12-10T09:00:00Z') });
  const target = { fetch: async () => 'premier' };
  installFetchJournal(target, log);
  assert.equal(await target.fetch('https://api.github.com/repos/a/b/releases/latest'), 'premier');
  target.fetch = async () => 'second';
  assert.equal(await target.fetch('http://127.0.0.1:11434/api/tags'), 'second');
  const snap = log.snapshot(30);
  assert.equal(snap.internet.length, 1);
  assert.deepEqual(snap.local, { '2026-12-10': 1 });
  // Remplaçant qui appelle l'ancien fetch : pas de boucle.
  const previous = target.fetch;
  target.fetch = async (url, options) =>
    String(url).endsWith('/x') ? 'nouveau' : previous(url, options);
  assert.equal(await target.fetch('http://127.0.0.1:11434/x'), 'nouveau');
  assert.equal(await target.fetch('http://127.0.0.1:11434/api/tags'), 'second');
});

test('échanges sans réseau (moteur intégré) comptés comme échanges avec le modèle', () => {
  const log = createNetLog({ now: () => Date.parse('2026-12-10T09:00:00Z') });
  log.countConversation();
  log.block('https://fonts.example.com/a.woff');
  const snap = log.snapshot(30);
  assert.deepEqual(snap.conversations, { '2026-12-10': 1 });
  assert.deepEqual(
    snap.internet.map((e) => [e.host, e.purpose]),
    [['fonts.example.com', 'bloquee']],
  );
});

test('Foundry Local : la conversation sur un port local est comptée', () => {
  const info = classify('http://127.0.0.1:5273/v1/chat/completions', { method: 'POST' });
  assert.equal(info.local, true);
  assert.equal(info.sent, 'conversation');
  assert.equal(classify('http://127.0.0.1:5273/v1/models').sent, 'rien');
});
