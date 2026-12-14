// Recherche par le sens dans les documents d'un projet, sur l'ordinateur : chaque passage est
// changé en vecteur par un petit modèle d'« embeddings » (Ollama), gardé dans un index par
// document ; la question est comparée aux passages par similarité cosinus, combinée aux mots.
// Sans ce modèle, la recherche par mots reste seule. Processus principal et tests.
const EMBED_MODEL = 'embeddinggemma';
const CHUNK = 1400;
const BATCH = 16;
// Consignes conseillées pour embeddinggemma (sans effet gênant pour les autres modèles).
const QUERY_PREFIX = 'task: search result | query: ';
const { scorePassages } = require('./retrieval.js');

const DOC_PREFIX = 'title: none | text: ';

const isEmbeddingModel = (name) =>
  /embed|(^|[/:-])bge-|minilm|(^|[/:-])e5-|gte-|paraphrase-/i.test(String(name));

// Passages de 1 400 caractères au plus, page par page, dans l'ordre des documents.
function documentChunks(docs, size = CHUNK) {
  const chunks = [];
  docs.forEach((doc, docIndex) => {
    const type = doc.type || (doc.word ? 'word' : 'pdf');
    for (const page of doc.pages || [])
      for (let offset = 0; offset < page.text.length; offset += size)
        chunks.push({
          doc,
          docIndex,
          type,
          page: page.number,
          offset,
          key: `${doc.id || docIndex}:${page.number}:${offset}`,
          text: page.text.slice(offset, offset + size),
        });
  });
  return chunks;
}

function cosine(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

// Index d'un document : vecteurs en Float32 (base64), recalculés si le modèle ou le découpage change.
const encodeVectors = (vectors) =>
  Buffer.from(Float32Array.from(vectors.flat()).buffer).toString('base64');
function decodeVectors(stored) {
  const bytes = Buffer.from(stored.data, 'base64');
  const all = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
  const vectors = [];
  for (let i = 0; i < stored.count; i++)
    vectors.push(all.subarray(i * stored.dims, (i + 1) * stored.dims));
  return vectors;
}
async function documentVectors({ doc, chunks, embed, model, load, save, onProgress }) {
  const stored = await load(doc.id).catch(() => null);
  if (stored && stored.model === model && stored.size === CHUNK && stored.count === chunks.length)
    return decodeVectors(stored);
  const vectors = [];
  for (let i = 0; i < chunks.length; i += BATCH) {
    const batch = await embed(chunks.slice(i, i + BATCH).map((c) => DOC_PREFIX + c.text));
    vectors.push(...batch);
    onProgress?.({ name: doc.name, done: vectors.length, total: chunks.length });
  }
  if (vectors.length)
    await save(doc.id, {
      model,
      size: CHUNK,
      count: vectors.length,
      dims: vectors[0].length,
      data: encodeVectors(vectors),
    });
  return vectors;
}

// Similarité de chaque passage avec la question : Map clé du passage → cosinus.
async function semanticScores({ docs, question, embed, model, load, save, onProgress }) {
  const chunks = documentChunks(docs);
  if (!chunks.length || !String(question).trim()) return null;
  const scores = new Map();
  const [asked] = await embed([QUERY_PREFIX + question]);
  for (const doc of docs) {
    const own = chunks.filter((c) => c.doc === doc);
    const vectors = await documentVectors({
      doc,
      chunks: own,
      embed,
      model,
      load,
      save,
      onProgress,
    });
    own.forEach((c, i) => scores.set(c.key, cosine(asked, vectors[i])));
  }
  return scores;
}

// Score combiné : 60 % le sens (ramené entre 0 et 1), 40 % les mots ; mots seuls sans index.
// Part « mots » : méthode de retrieval.js (« mots » par défaut, « bm25 », « hybride »).
function rankChunks(chunks, question, semantic, method = 'mots') {
  const lexical = scorePassages(
    chunks.map((c) => c.text),
    question,
    method,
  );
  const maxLex = Math.max(0, ...lexical);
  const sims = semantic ? chunks.map((c) => semantic.get(c.key) ?? 0) : null;
  const minSim = sims ? Math.min(...sims) : 0;
  const span = sims ? Math.max(...sims) - minSim : 0;
  return chunks.map((c, i) => {
    const lex = maxLex ? lexical[i] / maxLex : 0;
    const sem = sims ? (span ? (sims[i] - minSim) / span : 0) : null;
    return {
      ...c,
      lexical: lexical[i],
      similarity: sims ? sims[i] : null,
      score: sem === null ? lexical[i] : 0.6 * sem + 0.4 * lex,
    };
  });
}

// Passages les plus proches d'une recherche, pour la page du projet.
function searchPassages(docs, query, semantic, limit = 8) {
  const ranked = rankChunks(documentChunks(docs), query, semantic)
    .filter((c) => (semantic ? c.score > 0.35 || c.lexical > 0 : c.lexical > 0))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  return ranked.map((c) => ({
    docId: c.doc.id,
    name: c.doc.name,
    type: c.type,
    page: c.page,
    excerpt: c.text.replace(/\s+/g, ' ').trim().slice(0, 320),
    score: Math.round(c.score * 100) / 100,
    mode: semantic ? 'sens' : 'mots',
  }));
}

module.exports = {
  EMBED_MODEL,
  CHUNK,
  isEmbeddingModel,
  documentChunks,
  cosine,
  semanticScores,
  rankChunks,
  searchPassages,
};
