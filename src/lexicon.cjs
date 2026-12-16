// Lexique scientifique anglais → français (voir data/LEXIQUE-SOURCES.txt) : quand des extraits en
// anglais sont envoyés au modèle pour une réponse en français, la traduction des termes techniques
// qu'ils contiennent est ajoutée. Mesure sur Dial-bowe (journal du modèle, 16 déc. 2026) : termes
// traduits à contresens de 15 % à 5 %, sans casser les termes déjà justes.
// Tout est local : un fichier de 2,7 Mo lu à la première utilisation, recherche exacte.
const fs = require('node:fs');
const path = require('node:path');

let table = null;
function load(file = path.join(__dirname, 'data', 'lexique-en-fr.json')) {
  if (!table) {
    try {
      table = new Map(Object.entries(JSON.parse(fs.readFileSync(file, 'utf8'))));
    } catch {
      table = new Map(); // lexique absent ou illisible : on continue sans
    }
  }
  return table;
}

// Texte en anglais : assez de mots-outils anglais.
const ENGLISH = new Set(
  'the of and to in is are was were with for that this from by as be on which these been have has'.split(
    ' ',
  ),
);
function isEnglish(words) {
  if (words.length < 20) return false;
  let n = 0;
  for (const w of words) if (ENGLISH.has(w)) n++;
  return n / words.length >= 0.08;
}

function forms(key) {
  const out = [key];
  if (key.endsWith('ies')) out.push(key.slice(0, -3) + 'y');
  else if (key.endsWith('s') && !key.endsWith('ss')) out.push(key.slice(0, -1));
  return out;
}

// Termes du lexique présents dans le texte : expressions les plus longues d'abord (4 mots au plus),
// sans chevauchement ; classés par longueur puis par nombre d'occurrences.
function lexiconEntries(text, { max = 20, lexicon = load() } = {}) {
  const original = String(text || '').match(/[A-Za-z][A-Za-z'-]*/g);
  if (!original) return [];
  const words = original.map((w) => w.toLowerCase());
  if (!lexicon.size || !isEnglish(words)) return [];
  const used = new Uint8Array(words.length);
  const found = new Map();
  for (let n = 4; n >= 1; n--)
    for (let i = 0; i + n <= words.length; i++) {
      if (used.subarray(i, i + n).some(Boolean)) continue;
      // Mot seul avec une majuscule : souvent un nom propre (« Rutter » n'est pas un « routier »).
      if (n === 1 && /^[A-Z]/.test(original[i])) continue;
      const slice = words.slice(i, i + n);
      let hit = null;
      const joined = slice.join(' ');
      const keys = [...forms(joined), ...forms(slice.join('-'))];
      if (joined.includes('-')) keys.push(...forms(joined.replace(/-/g, ' ')));
      for (const key of keys)
        if (lexicon.has(key)) {
          hit = key;
          break;
        }
      if (!hit) continue;
      used.fill(1, i, i + n);
      const entry = found.get(hit) || {
        en: slice.join(' '),
        fr: lexicon.get(hit)[0],
        n: 0,
        size: n,
      };
      entry.n++;
      found.set(hit, entry);
    }
  return [...found.values()]
    .sort((a, b) => b.size - a.size || b.n - a.n)
    .slice(0, max)
    .map(({ en, fr }) => ({ en, fr }));
}

// Bloc à ajouter au contexte (réponse en français seulement), ou '' s'il n'y a rien.
function lexiconBlock(text, lang = 'fr', options = {}) {
  if (lang === 'en') return '';
  const entries = lexiconEntries(text, options);
  if (!entries.length) return '';
  return (
    '\n\nLexique de Localia (traduction française des termes techniques de ces extraits en anglais ; utilise ces termes) :\n' +
    entries.map((e) => `- ${e.en} : ${e.fr}`).join('\n')
  );
}

module.exports = { lexiconEntries, lexiconBlock, isEnglish, load };
