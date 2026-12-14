// Comparaison de deux versions d'un texte : mots ajoutés et retirés (plus longue sous-suite
// commune). Au-delà d'une certaine taille, comparaison par lignes pour rester rapide.
// Chargé par l'interface et les tests.
const DIFF_LIMIT = 4e6; // cases de la table au plus

function diffTokens(a, b) {
  // Début et fin communs retirés d'abord : la table ne porte que sur la partie modifiée.
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const x = a.slice(start, endA);
  const y = b.slice(start, endB);
  const parts = [];
  const push = (type, text) => {
    if (!text) return;
    const last = parts.at(-1);
    if (last && last.type === type) last.text += text;
    else parts.push({ type, text });
  };
  push('same', a.slice(0, start).join(''));
  if ((x.length + 1) * (y.length + 1) > DIFF_LIMIT) return null;
  const width = y.length + 1;
  const table = new Uint32Array((x.length + 1) * width);
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--)
      table[i * width + j] =
        x[i] === y[j]
          ? table[(i + 1) * width + j + 1] + 1
          : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      push('same', x[i]);
      i++;
      j++;
    } else if (
      i < x.length &&
      (j === y.length || table[(i + 1) * width + j] >= table[i * width + j + 1])
    ) {
      push('del', x[i++]);
    } else push('add', y[j++]);
  }
  push('same', a.slice(endA).join(''));
  return parts;
}

// Chaque mot (ou signe de ponctuation) avec l'espace qui le précède : le texte se reconstitue
// à l'identique, et « 6 %. » devenu « 6 % en hausse. » n'ajoute que « en hausse ».
const diffWordTokens = (text) =>
  String(text).match(/\s*[\p{L}\p{N}]+|\s*[^\s\p{L}\p{N}]|\s+$/gu) || [];
const diffLineTokens = (text) => String(text).match(/[^\n]*\n|[^\n]+$/g) || [];

function diffWords(before, after) {
  const parts =
    diffTokens(diffWordTokens(before), diffWordTokens(after)) ||
    diffTokens(diffLineTokens(before), diffLineTokens(after));
  if (parts) return diffTidy(parts);
  return diffTidy([
    { type: 'del', text: before },
    { type: 'add', text: after },
  ]);
}
// Morceaux vides retirés, morceaux voisins de même nature réunis.
function diffTidy(parts) {
  const out = [];
  for (const p of parts) {
    if (!p.text) continue;
    const prev = out.at(-1);
    if (prev && prev.type === p.type) prev.text += p.text;
    else out.push({ ...p });
  }
  return out;
}
const diffCount = (text) => (String(text).match(/\S+/g) || []).length;
function diffStats(parts) {
  let added = 0;
  let removed = 0;
  for (const p of parts)
    if (p.type === 'add') added += diffCount(p.text);
    else if (p.type === 'del') removed += diffCount(p.text);
  return { added, removed };
}

if (typeof module !== 'undefined') module.exports = { diffWords, diffStats };
