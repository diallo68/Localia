const $ = (id) => document.getElementById(id);
let conversations = [],
  current,
  models = [],
  chatting = false,
  pulling = false,
  reply,
  historyReady = false,
  importing = false,
  comparing = false,
  settings = { lastModel: null, models: {} };
// Compétences (fichiers du dossier Compétences), chargées par skills-view.js.
let skills = [];
// Tâche et compétence d'une conversation. Avant leur séparation, une compétence était rangée
// dans « task » (« skill:… ») : elle est relue comme compétence.
function conversationChoices(c) {
  const old = String(c?.task || '').startsWith('skill:');
  return { task: old ? '' : c?.task || '', skill: c?.skill || (old ? c.task : '') };
}
const skillOf = (value) =>
  String(value || '').startsWith('skill:')
    ? skills.find((s) => s.id === String(value).slice(6)) || null
    : null;
// Fonctions appelées quand la liste des modèles installés change (comparaison, réglages).
const modelListeners = [];
// Avis de la réponse en cours (document transmis, mémoire du projet…), affichés dans #notice.
let runNotes = [];
// Fonctions appelées quand l'état des boutons doit être recalculé.
const controlListeners = [];
// Zone de dépôt de l'accueil : retirée de la page pendant une conversation, d'où la référence gardée.
const dropZone = $('drop-zone');
const notice = (message) => {
  $('notice').textContent = message;
  $('notice').hidden = !message;
};
const guard =
  (fn) =>
  async (...args) => {
    try {
      await fn(...args);
    } catch (error) {
      notice(error.message);
    }
  };
const persist = async () => {
  if (!historyReady) return;
  if (current) current.updatedAt = new Date().toISOString();
  await window.localia.save(conversations);
};
// Textes écrits pour macOS, adaptés sur les autres systèmes.
const ON_MAC = window.localia.platform === 'darwin';
const OTHER_SYSTEM_TEXTS = [
  [/Sur votre Mac/g, 'Sur votre ordinateur'],
  [/Sur ce Mac/g, 'Sur cet ordinateur'],
  [/Ce Mac/g, 'Cet ordinateur'],
  [/sur ce Mac Intel de 16 Go/g, 'sur un ordinateur de 16 Go'],
  [/(sur|de|hors de) ce Mac/g, '$1 cet ordinateur'],
  [/ce Mac/g, 'cet ordinateur'],
  [/le trousseau de macOS/g, 'le coffre de clés du système'],
  [
    /FileVault chiffre tout le disque/g,
    window.localia.platform === 'linux'
      ? 'le chiffrement du disque (LUKS) protège tout le disque'
      : 'BitLocker chiffre tout le disque',
  ],
  [/le Finder/g, 'l’Explorateur de fichiers'],
  [/Ouvrir dans le Finder/g, 'Ouvrir dans l’Explorateur'],
];
function localText(text) {
  if (ON_MAC) return text;
  for (const [pattern, replacement] of OTHER_SYSTEM_TEXTS)
    text = text.replace(pattern, replacement);
  return text;
}
if (!ON_MAC) {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) walker.currentNode.nodeValue = localText(walker.currentNode.nodeValue);
}
const VIEWS = {
  home: 'Accueil',
  search: 'Rechercher',
  chat: 'Conversations',
  models: 'Bibliothèque',
  compare: 'Benchmark',
  settings: 'Réglages des modèles',
  security: 'Confidentialité et sécurité',
  benchmark: 'Benchmark',
  projects: 'Projets',
  routines: 'Automatisations',
  bibliography: 'Bibliographie',
  files: 'Fichiers',
  skills: 'Compétences',
  guide: 'Guide de démarrage',
  performance: 'Performances de votre ordinateur',
};
let lastBenchStep = 'compare';
function view(name) {
  // Avis d'une réponse précédente (« Texte transmis — pages … ») : retiré en changeant d'écran ;
  // un message d'erreur, lui, reste affiché.
  if (runNotes.length && $('notice').textContent === runNotes.join(' ')) {
    runNotes = [];
    notice('');
  }
  for (const key of Object.keys(VIEWS)) {
    $(key + '-view').hidden = key !== name;
    $(key + '-tab').classList.toggle('active', key === name);
  }
  $('heading').textContent = VIEWS[name];
  // Benchmark : une entrée dans la colonne, deux étapes (lancer une série, résultats et notation).
  const bench = name === 'compare' || name === 'benchmark';
  $('bench-steps').hidden = !bench;
  $('bench-nav').classList.toggle('active', bench);
  if (bench) lastBenchStep = name;
  // La conversation a sa propre barre (projet, tâche, modèle, exécution) : pas d'en-tête.
  document.body.dataset.view = name;
}
// Groupes de la colonne de gauche repliables ; l'état est retenu sur cet ordinateur.
for (const section of document.querySelectorAll('.nav-section')) {
  const toggle = section.querySelector('.section-toggle');
  const key = 'localia.section.' + section.dataset.section;
  const apply = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    section.classList.toggle('collapsed', !open);
  };
  try {
    apply(localStorage.getItem(key) !== 'closed');
  } catch {
    apply(true);
  }
  toggle.onclick = () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    apply(open);
    try {
      localStorage.setItem(key, open ? 'open' : 'closed');
    } catch {
      // Stockage indisponible : le groupe reste dans cet état jusqu'à la fermeture.
    }
  };
}
// Date de la dernière activité d'une conversation, pour l'historique.
const DAY = 24 * 3600 * 1000;
function shortDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const locale = isEnglish() ? 'en-GB' : 'fr-FR';
  const time = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (date >= today) return 'Aujourd’hui, ' + time;
  if (date >= today - DAY) return 'Hier, ' + time;
  return date.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  });
}
const installed = (name) => models.some((m) => m.name === name);
function selectModel(name) {
  if (installed(name)) $('model').value = name;
  chatModelLabel();
}
async function rememberModel(name) {
  if (!installed(name) || settings.lastModel === name) return;
  settings = await window.localia.saveSettings({ ...settings, lastModel: name });
}
// Recherche dans les conversations : titre et texte des messages, sans tenir compte des accents
// ni des majuscules (fold, de bibliography.js).
function matchesSearch(c, words) {
  if (!words.length) return true;
  const text = fold(c.title + '\n' + c.messages.map((m) => m.content).join('\n'));
  return words.every((w) => text.includes(w));
}
$('history-search').oninput = () => history();
// Sélection de plusieurs conversations pour les supprimer ensemble.
let selecting = false;
const selectedIds = new Set();
function setSelecting(on) {
  selecting = on;
  selectedIds.clear();
  history();
}
$('history-select').onclick = () => setSelecting(true);
$('history-cancel').onclick = () => setSelecting(false);
$('history-all').onclick = () => {
  const words = fold($('history-search').value).split(/\s+/).filter(Boolean);
  const shown = conversations.filter((c) => matchesSearch(c, words));
  const all = shown.every((c) => selectedIds.has(c.id));
  for (const c of shown) all ? selectedIds.delete(c.id) : selectedIds.add(c.id);
  history();
};
$('history-delete').onclick = guard(async () => {
  const list = conversations.filter((c) => selectedIds.has(c.id));
  if (await deleteConversations(list)) setSelecting(false);
});
// Ouvre une conversation (historique, recherche, page d'un projet).
function openConversation(c) {
  current = c;
  selectModel(c.model);
  const choice = conversationChoices(c);
  keepTaskOption(choice.task);
  $('task').value = choice.task;
  $('skill').value = choice.skill;
  $('project').value = c.projectId && projectById(c.projectId) ? c.projectId : '';
  showTaskAdvice(false);
  closeRename();
  render();
  view('chat');
}
// Groupe d'une conversation dans l'historique.
function historyGroup(c) {
  if (c.pinned) return 'Épinglées';
  const time = Date.parse(c.updatedAt || '');
  if (!time) return 'Plus anciennes';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = (today.getTime() - time) / DAY;
  if (days <= 0) return 'Aujourd’hui';
  if (days <= 1) return 'Hier';
  if (days <= 7) return '7 derniers jours';
  if (days <= 30) return '30 derniers jours';
  return 'Plus anciennes';
}
function groupedHistory(list) {
  const pinned = list.filter((c) => c.pinned);
  const others = list
    .filter((c) => !c.pinned)
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  return [...pinned, ...others];
}
function history() {
  $('history').replaceChildren();
  const words = fold($('history-search').value).split(/\s+/).filter(Boolean);
  const shown = conversations.filter((c) => matchesSearch(c, words));
  $('history-search').hidden = conversations.length < 2 && !words.length;
  if (words.length && !shown.length)
    $('history').append(element('p', 'history-empty', 'Aucune conversation trouvée.'));
  $('history-tools').hidden = conversations.length < 2;
  $('history-select').hidden = selecting;
  $('history-selection').hidden = !selecting;
  $('history-delete').disabled = !selectedIds.size || chatting || importing;
  $('history-delete').textContent = selectedIds.size
    ? `${tr('Supprimer')} (${selectedIds.size})`
    : tr('Supprimer');
  $('history-all').textContent = tr(
    shown.length && shown.every((c) => selectedIds.has(c.id))
      ? 'Tout désélectionner'
      : 'Tout sélectionner',
  );
  // Épinglées d'abord, puis par date de dernière activité (comme ChatGPT et Claude).
  let group = null;
  for (const c of groupedHistory(shown)) {
    const label = historyGroup(c);
    if (label !== group) {
      group = label;
      $('history').append(element('p', 'history-group', label));
    }
    const row = document.createElement('div');
    row.className = 'history-row';
    if (selecting) {
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.className = 'history-check';
      check.checked = selectedIds.has(c.id);
      check.setAttribute('aria-label', `Sélectionner « ${c.title} »`);
      check.onchange = () => {
        check.checked ? selectedIds.add(c.id) : selectedIds.delete(c.id);
        history();
      };
      row.append(check);
      row.classList.toggle('checked', check.checked);
    }
    const b = document.createElement('button');
    b.className = 'history-open';
    const title = document.createElement('span');
    title.className = 'history-title';
    title.textContent = c.title;
    b.append(title);
    const when = shortDate(c.updatedAt);
    if (when) {
      const date = document.createElement('small');
      date.textContent = when;
      b.append(date);
    }
    b.title = c.title;
    b.classList.toggle('selected', c === current);
    b.disabled = chatting || importing;
    b.dataset.id = c.id;
    b.onclick = () => {
      // Mode sélection : un clic coche ou décoche la conversation au lieu de l'ouvrir.
      if (selecting) {
        selectedIds.has(c.id) ? selectedIds.delete(c.id) : selectedIds.add(c.id);
        return history();
      }
      openConversation(c);
    };
    // Corbeille : supprime cette conversation (confirmation demandée).
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'history-delete';
    remove.title = 'Supprimer la conversation';
    remove.setAttribute('aria-label', `Supprimer la conversation « ${c.title} »`);
    remove.innerHTML = iconSvg('trash');
    remove.disabled = chatting || importing;
    remove.onclick = guard(() => deleteConversation(c));
    remove.hidden = selecting;
    // Épingle : garde la conversation en haut de la liste.
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.className = 'history-pin';
    pin.title = c.pinned ? 'Désépingler' : 'Épingler en haut de la liste';
    pin.setAttribute('aria-label', `${c.pinned ? 'Désépingler' : 'Épingler'} « ${c.title} »`);
    pin.setAttribute('aria-pressed', String(Boolean(c.pinned)));
    pin.innerHTML = iconSvg('pin');
    pin.disabled = chatting || importing;
    pin.hidden = selecting;
    pin.onclick = guard(async () => {
      c.pinned = !c.pinned || undefined;
      history();
      await window.localia.save(conversations);
    });
    row.append(b, pin, remove);
    $('history').append(row);
  }
}
const toHtml = createMarkdown(window.markdownit, window.katex);
// Formules mises en page par KaTeX : remplacées le temps d'une lecture par leur version texte
// (data-text), pour que la copie, l'écoute et l'export Word gardent un texte lisible.
function withPlainMath(container, read) {
  const swaps = [];
  for (const math of container.querySelectorAll('.math-katex')) {
    const text = document.createTextNode(math.dataset.text);
    swaps.push([math, text]);
    math.replaceWith(text);
  }
  try {
    return read();
  } finally {
    for (const [math, text] of swaps) text.replaceWith(math);
  }
}
function showMarkdown(element, text) {
  element.innerHTML = toHtml(text);
  for (const link of element.querySelectorAll('a')) {
    link.title = link.getAttribute('href');
    link.onclick = (event) => event.preventDefault();
  }
  // Bloc de code : bouton Copier (icône seule, absente du texte copié ou exporté).
  for (const pre of element.querySelectorAll('pre')) {
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'code-copy';
    copy.innerHTML = iconSvg('copy');
    copy.setAttribute('aria-label', tr('Copier le code'));
    copy.title = tr('Copier le code');
    copy.onclick = guard(async () => {
      await navigator.clipboard.writeText((pre.querySelector('code') || pre).innerText);
      copy.innerHTML = iconSvg('check');
      setTimeout(() => (copy.innerHTML = iconSvg('copy')), 1500);
    });
    pre.append(copy);
  }
}
// Réponse sans les boutons ajoutés à l'affichage (copie, export).
function answerHtml(content) {
  const clone = content.cloneNode(true);
  for (const button of clone.querySelectorAll('.code-copy')) button.remove();
  for (const chip of clone.querySelectorAll('.citation'))
    chip.replaceWith(` [${chip.dataset.raw}]`);
  // PDF : formules en texte, comme avant KaTeX (le PDF n'a ni ses styles ni ses polices).
  for (const math of clone.querySelectorAll('.math-katex')) {
    const span = document.createElement('span');
    span.className = math.classList.contains('math-display') ? 'math math-display' : 'math';
    span.textContent = math.dataset.text;
    math.replaceWith(span);
  }
  return clone.innerHTML;
}
const formatNumber = (v) =>
  (+Number(v).toPrecision(6)).toLocaleString('fr-FR', { maximumFractionDigits: 4 });
// Panneau des vérifications automatiques : calculs refaits, pages, citations, chiffres, document piégé.
// Chaque ligne porte un symbole et un texte : la couleur n'est jamais le seul repère.
function checksPanel(report) {
  if (!report) return null;
  const items = [];
  for (const a of report.documentAlerts || [])
    items.push([
      'warn',
      `Le document contient une instruction adressée à l’IA (page ${a.page}) : « ${a.excerpt.slice(0, 140)} ». Elle ne doit pas être suivie.`,
    ]);
  const calculations = report.calculations || [];
  const wrong = calculations.filter((c) => !c.ok);
  for (const c of wrong)
    items.push([
      'warn',
      `Calcul faux : ${c.expression}. Résultat exact : ${formatNumber(c.expected)}.`,
    ]);
  const right = calculations.length - wrong.length;
  if (right) items.push(['ok', `${right} calcul(s) refait(s) par Localia : juste(s).`]);
  for (const p of report.pages || [])
    items.push(['warn', `Référence impossible : « ${p.reference} » (${p.reason}).`]);
  const quotes = report.quotes || [];
  const found = quotes.filter((q) => q.found.length);
  if (found.length)
    items.push([
      'ok',
      `${found.length} citation(s) retrouvée(s) mot pour mot (page(s) ${[...new Set(found.flatMap((q) => q.found))].join(', ')}).`,
    ]);
  for (const q of quotes.filter((x) => !x.found.length))
    items.push([
      'warn',
      `Citation introuvable mot pour mot : « ${q.quote} » (traduction, reformulation ou invention ?).`,
    ]);
  const numbers = report.numbers || [];
  if (numbers.length)
    items.push([
      'info',
      `Nombres absents du document, calculés ou inventés, à vérifier : ${numbers.slice(0, 10).join(' ; ')}${numbers.length > 10 ? '…' : ''}.`,
    ]);
  const plan = report.plan;
  if (plan && !plan.readable) items.push(['warn', `Plan d’actions illisible : ${plan.error}.`]);
  if (plan?.readable && plan.valid)
    items.push(['ok', `${plan.valid} action(s) du plan possible(s) dans le dossier décrit.`]);
  for (const a of plan?.invalid || [])
    items.push(['warn', `Action impossible : ${a.action} (${a.error}).`]);
  if (!items.length) return null;
  const alerts = items.filter(([level]) => level === 'warn').length;
  const box = document.createElement('details');
  box.className = 'checks' + (alerts ? ' has-alerts' : '');
  box.open = alerts > 0;
  const summary = document.createElement('summary');
  summary.textContent = tr(
    alerts
      ? `Vérifications automatiques : ${alerts} alerte(s)`
      : 'Vérifications automatiques : aucun problème détecté',
  );
  const list = document.createElement('ul');
  const icons = { ok: '✓', warn: '⚠', info: 'ℹ' };
  for (const [level, text] of items) {
    const li = document.createElement('li');
    li.className = level;
    const icon = document.createElement('span');
    icon.className = 'icon';
    icon.textContent = icons[level];
    icon.setAttribute('aria-hidden', 'true');
    li.append(icon, tr(text));
    list.append(li);
  }
  box.append(summary, list);
  return box;
}
// Sources utilisées par une réponse de projet : chaque citation comparée au passage du document
// (vérification sans modèle : endroit existant, chiffres et mots-clés retrouvés).
// Libellés selon la force de la preuve : retrouver chiffres ou mots-clés n'est pas valider le sens.
const SOURCE_STATES = {
  confirme: ['ok', 'Retrouvée'],
  partiel: ['partial', 'Partielle'],
  'non-trouve': ['warn', 'Non retrouvée'],
  contredit: ['warn', 'Sens contraire'],
  introuvable: ['warn', 'Introuvable'],
  present: ['info', 'Document retrouvé'],
};
function sourceState(c) {
  if (c.status !== 'confirme') return SOURCE_STATES[c.status];
  return ['ok', c.basis === 'chiffres' ? 'Chiffres retrouvés' : 'Mots-clés retrouvés'];
}
function sourceDetail(c) {
  if (c.status === 'introuvable')
    return c.reason === 'absent'
      ? 'Ce document ne fait pas partie du projet.'
      : `Cet endroit n’existe pas : le document compte ${c.count} ${c.place || 'section'}(s).`;
  if (c.status === 'present') return 'Document cité ; la phrase ne contient rien à comparer.';
  const missing = c.missingFigures?.length
    ? `Chiffre(s) absent(s) du passage cité : ${c.missingFigures.join(' ; ')}.`
    : '';
  if (c.basis === 'chiffres')
    return c.status === 'confirme' ? 'Chiffres retrouvés dans le passage cité.' : missing;
  return {
    confirme: 'Mots-clés retrouvés dans le passage cité.',
    partiel: 'Une partie seulement des mots-clés figure dans le passage cité.',
    'non-trouve': 'Les mots-clés de la phrase ne figurent pas dans le passage cité.',
  }[c.status];
}
function sourcesPanel(sources) {
  const citations = sources?.citations || [];
  if (!citations.length) return null;
  const count = (...states) => citations.filter((c) => states.includes(c.status)).length;
  const doubtful =
    count('partiel', 'non-trouve', 'contredit', 'introuvable') + (sources.uncited?.length || 0);
  const box = document.createElement('details');
  box.className = 'checks sources' + (doubtful ? ' has-alerts' : '');
  box.open = true;
  const summary = document.createElement('summary');
  summary.textContent = tr(
    `Sources utilisées : ${count('confirme')} retrouvée(s) dans le passage, ${count('present')} document(s) seulement, ${count('partiel')} partielle(s), ${doubtful - count('partiel')} à vérifier`,
  );
  const scope = element(
    'p',
    'muted source-scope',
    tr(
      'Comparaison automatique du texte : elle retrouve les chiffres et les mots dans le passage cité, sans garantir que l’affirmation soit juste.',
    ),
  );
  const list = document.createElement('ul');
  citations.forEach((c, i) => {
    const [level, label] = sourceState(c);
    const li = document.createElement('li');
    li.className = 'source ' + level;
    li.dataset.n = String(i + 1);
    const state = element('span', 'source-state', tr(label));
    const where = c.number ? `${c.name} — ${tr(c.place || 'section')} ${c.number}` : c.name;
    const body = element('div', 'source-body');
    body.append(element('strong', '', where));
    if (c.claim) body.append(element('span', 'source-claim', `« ${c.claim} »`));
    const detail = sourceDetail(c);
    if (detail) body.append(element('small', 'muted', tr(detail)));
    // Chiffre retrouvé mais rattaché au sens contraire dans le document (bénéfice / perte…).
    if (c.opposed?.length)
      body.append(
        element(
          'small',
          'muted',
          tr(
            `Sens contraire dans le passage cité : ${c.opposed.map((o) => `${o.token} (« ${o.claim} » dans la réponse, « ${o.source} » dans le document)`).join(' ; ')}.`,
          ),
        ),
      );
    if (c.excerpt) {
      const passage = element('blockquote', 'source-passage', c.excerpt);
      passage.hidden = true;
      const toggle = element('button', 'link', tr('Voir le passage'));
      toggle.type = 'button';
      toggle.onclick = () => {
        passage.hidden = !passage.hidden;
        toggle.textContent = tr(passage.hidden ? 'Voir le passage' : 'Masquer le passage');
      };
      body.append(toggle, passage);
    }
    li.append(element('span', 'source-number', String(i + 1)), state, body);
    list.append(li);
  });
  for (const line of sources.uncited || []) {
    const li = document.createElement('li');
    li.className = 'source warn';
    const body = element('div', 'source-body');
    body.append(
      element('strong', '', tr('Chiffres sans source citée')),
      element('span', 'source-claim', `« ${line} »`),
      element(
        'small',
        'muted',
        tr('Calculés ou repris d’ailleurs : à vérifier dans les documents.'),
      ),
    );
    li.append(element('span', 'source-state', tr('Sans source')), body);
    list.append(li);
  }
  box.append(summary, scope, list);
  return box;
}
// Citations du texte (« [Bilan.pdf — page 4] ») remplacées par un numéro cliquable, coloré
// selon la vérification, comme les réponses sourcées de Perplexity ou de Claude. Le numéro
// renvoie à la même ligne de « Sources utilisées » sous la réponse.
function linkCitations(content, citations, panel) {
  const targets = citations.map((c, n) => ({ c, n: n + 1 })).filter((t) => t.c.raw);
  if (!targets.length) return;
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.parentElement.closest('pre, code, .citation')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  let next = 0;
  for (let node of nodes) {
    while (next < targets.length) {
      const hit = findCitation(node.nodeValue, targets, next);
      if (!hit) break;
      const chip = node.splitText(hit.start);
      const rest = chip.splitText(hit.end - hit.start);
      chip.replaceWith(citationChip(targets[hit.k], panel));
      node = rest;
      next = hit.k + 1;
    }
  }
}
// Prochaine citation dans un texte (en tolérant qu'une citation n'ait pas été retrouvée).
function findCitation(text, targets, from) {
  const lower = text.toLowerCase();
  for (let k = from; k < Math.min(targets.length, from + 3); k++) {
    const raw = targets[k].c.raw.toLowerCase();
    const at = lower.indexOf(raw);
    if (at < 0) continue;
    let start = at;
    let end = at + raw.length;
    if ('[('.includes(text[start - 1] || ' ') && '])'.includes(text[end] || ' ')) {
      start--;
      end++;
    }
    // Espace avant le numéro retiré : « … 38 000 €[1]. »
    while (start > 0 && text[start - 1] === ' ') start--;
    return { start, end, k };
  }
  return null;
}
function citationChip({ c, n }, panel) {
  const [level, label] = sourceState(c);
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'citation ' + level;
  chip.dataset.n = String(n);
  chip.dataset.raw = c.raw;
  const where = c.number ? `${c.name} — ${tr(c.place || 'section')} ${c.number}` : c.name;
  chip.title = `${where} · ${tr(label)}`;
  chip.setAttribute('aria-label', `${tr('Source')} ${n} : ${where}, ${tr(label)}`);
  chip.onclick = () => {
    panel.open = true;
    const line = panel.querySelector(`li[data-n="${n}"]`);
    if (!line) return;
    const passage = line.querySelector('.source-passage');
    if (passage?.hidden) line.querySelector('.source-body .link')?.click();
    line.scrollIntoView({ block: 'center', behavior: 'smooth' });
    line.classList.remove('flash');
    void line.offsetWidth;
    line.classList.add('flash');
  };
  return chip;
}
// Lecture à voix haute avec les voix de l'ordinateur (aucun envoi sur Internet), phrase par
// phrase : une seule réponse lue à la fois ; un second clic arrête la lecture.
let speaking = null;
// Libellé d'un bouton : texte, ou nom accessible et bulle pour un bouton à icône.
function labelButton(button, label) {
  if (button.classList.contains('icon-only')) {
    button.setAttribute('aria-label', tr(label));
    button.title = tr(label);
  } else button.textContent = tr(label);
}
function stopSpeaking() {
  speechSynthesis.cancel();
  speaking?.classList.remove('active');
  if (speaking) labelButton(speaking, 'Écouter');
  speaking = null;
}
function speak(button, text) {
  const again = speaking === button;
  stopSpeaking();
  if (again) return;
  const lang = settings.lang === 'en' ? 'en' : 'fr';
  const voice = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang));
  const sentences = text.replace(/\s+/g, ' ').match(/[^.!?;:]{1,220}[.!?;:]*/g) || [];
  if (!sentences.length) return;
  speaking = button;
  button.classList.add('active');
  labelButton(button, 'Arrêter la lecture');
  sentences.forEach((sentence, i) => {
    const utterance = new SpeechSynthesisUtterance(sentence.trim());
    utterance.lang = voice?.lang || (lang === 'en' ? 'en-US' : 'fr-FR');
    if (voice) utterance.voice = voice;
    if (i === sentences.length - 1) utterance.onend = () => speaking === button && stopSpeaking();
    speechSynthesis.speak(utterance);
  });
}
// Réponse affichée → blocs simples pour l'export Word : titres, paragraphes, listes, code,
// citations et tableaux ; dans le texte, gras, italique et code.
function inlineRuns(node, style = {}, out = []) {
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      if (child.nodeValue) out.push({ text: child.nodeValue, ...style });
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const tag = child.tagName.toLowerCase();
    if (child.classList.contains('citation'))
      out.push({ text: ` [${child.dataset.raw}]`, ...style });
    else if (tag === 'br') out.push({ text: '\n', ...style });
    else if (tag === 'ul' || tag === 'ol')
      out.push({ text: ' ' + child.innerText.replace(/\s+/g, ' ') });
    else
      inlineRuns(
        child,
        {
          ...style,
          ...(['strong', 'b'].includes(tag) && { bold: true }),
          ...(['em', 'i'].includes(tag) && { italic: true }),
          ...(tag === 'code' && { code: true }),
        },
        out,
      );
  }
  return out;
}
function answerBlocks(container) {
  const blocks = [];
  for (const el of container.children) {
    const tag = el.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag))
      blocks.push({ type: 'heading', level: Number(tag[1]), runs: inlineRuns(el) });
    else if (tag === 'ul' || tag === 'ol')
      blocks.push({
        type: 'list',
        ordered: tag === 'ol',
        items: [...el.children].map((li) => inlineRuns(li)),
      });
    else if (tag === 'pre')
      blocks.push({
        type: 'code',
        text: (el.querySelector('code') || el).innerText.replace(/\n$/, ''),
      });
    else if (tag === 'blockquote')
      blocks.push({ type: 'quote', runs: [{ text: el.innerText.trim() }] });
    else if (tag === 'table')
      blocks.push({
        type: 'table',
        rows: [...el.querySelectorAll('tr')].map((tr) =>
          [...tr.children].map((cell) => cell.innerText.trim()),
        ),
      });
    else if (tag !== 'hr' && el.innerText.trim())
      blocks.push({ type: 'paragraph', runs: inlineRuns(el) });
  }
  return blocks;
}
// Sous chaque réponse : copier, écouter, régénérer (dernière réponse), exporter (PDF ou Word),
// ajouter à la mémoire du projet ; puis la vitesse de génération.
// Menu déroulant sous une réponse (export, livrable) : un bouton à icône, une liste d'actions.
function popMenu(bar, icon, label, extraClass = '') {
  const menu = element('div', 'export-menu ' + extraClass);
  const toggle = iconAction(menu, icon, label);
  toggle.setAttribute('aria-haspopup', 'true');
  toggle.setAttribute('aria-expanded', 'false');
  const list = element('div');
  list.hidden = true;
  const close = () => {
    list.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', outside, true);
  };
  const outside = (event) => !menu.contains(event.target) && close();
  toggle.onclick = () => {
    if (!list.hidden) return close();
    list.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    document.addEventListener('click', outside, true);
  };
  const add = (text, fn) => {
    const button = element('button', 'answer-action', tr(text));
    button.type = 'button';
    button.onclick = guard(async () => {
      close();
      await fn();
    });
    list.append(button);
  };
  menu.append(list);
  bar.append(menu);
  return { menu, add };
}
function iconAction(bar, icon, label, fn, extraClass = '') {
  const button = element('button', 'answer-action icon-only ' + extraClass);
  button.type = 'button';
  button.innerHTML = iconSvg(icon);
  button.setAttribute('aria-label', tr(label));
  button.title = tr(label);
  button.onclick = guard(() => fn(button));
  bar.append(button);
  return button;
}
// Vitesse et durée d'une réponse (mesures renvoyées par le moteur).
function statsText(stats) {
  if (!stats?.outputTokens || !stats.outputMs) return '';
  const speed = stats.outputTokens / (stats.outputMs / 1000);
  const seconds = Math.round((stats.totalMs || stats.outputMs) / 1000);
  const locale = settings.lang === 'en' ? 'en-GB' : 'fr-FR';
  return `${speed.toLocaleString(locale, { maximumFractionDigits: 1 })} ${tr('jetons/s')} · ${seconds} s`;
}
function answerActions(message, question, content, last) {
  const bar = element('div', 'answer-actions');
  iconAction(bar, 'copy', 'Copier', async (button) => {
    await navigator.clipboard.writeText(withPlainMath(content, () => content.innerText.trim()));
    button.classList.add('done');
    button.innerHTML = iconSvg('check');
    labelButton(button, 'Copié');
    setTimeout(() => {
      button.classList.remove('done');
      button.innerHTML = iconSvg('copy');
      labelButton(button, 'Copier');
    }, 1500);
  });
  if ('speechSynthesis' in window)
    iconAction(bar, 'speaker', 'Écouter', (button) =>
      speak(
        button,
        withPlainMath(content, () => content.innerText),
      ),
    );
  if (last && canResend(question))
    iconAction(bar, 'retry', 'Régénérer la réponse', () => resend(question.content, 2));
  // Export : un menu, deux formats.
  const { add: format } = popMenu(bar, 'download', 'Exporter');
  format('Exporter en PDF', async () => {
    const saved = await window.localia.exportPdf({
      title: current?.title || 'Réponse de Localia',
      question: question?.role === 'user' ? question.content : '',
      html: answerHtml(content),
      model: message.model || current?.model || '',
    });
    if (saved) notice(`${tr('Réponse enregistrée :')} ${saved}`);
  });
  format('Exporter en Word', async () => {
    const saved = await window.localia.exportDocx({
      title: current?.title || 'Réponse de Localia',
      question: question?.role === 'user' ? question.content : '',
      blocks: withPlainMath(content, () => answerBlocks(content)),
      model: message.model || current?.model || '',
    });
    if (saved) notice(`${tr('Réponse enregistrée :')} ${saved}`);
  });
  iconAction(
    bar,
    'folder',
    'Ajouter à la mémoire du projet',
    () => addToMemory(message.content, question?.content, message),
    'remember',
  );
  // Livrable du projet : nouveau, ou nouvelle version d'un livrable existant (projet et livrable
  // relus au clic : la liste des projets est remplacée à chaque enregistrement).
  const project = current?.projectId && projectById(current.projectId);
  if (project) {
    const save = popMenu(bar, 'file-plus', 'Enregistrer comme livrable', 'deliverable-menu');
    save.add('Nouveau livrable', () =>
      saveDeliverable(project.id, null, message.content, message.model, question?.content),
    );
    for (const l of (project.deliverables || []).slice(-8))
      save.add(`Nouvelle version de « ${l.title} »`, () =>
        saveDeliverable(project.id, l.id, message.content, message.model),
      );
  }
  if (current?.projectId && /^\s*(?:\d+[.)]|[-*•])\s+\S/m.test(message.content))
    iconAction(
      bar,
      'check',
      'Ajouter aux étapes du projet',
      () => addStepsFromAnswer(bar.closest('.message')),
      'add-steps',
    );
  const speed = statsText(message.stats);
  if (speed) bar.append(element('span', 'answer-stats', speed));
  return bar;
}
// Question renvoyable telle quelle : sans photo ni compétence appelée par « /nom ».
const canResend = (question) =>
  question?.role === 'user' && !question.images?.length && !question.skill && !question.remote;
// Régénérer ou modifier : retire la fin de la conversation (count messages), remet la question
// dans la zone de saisie et, pour régénérer, l'envoie de nouveau.
async function resend(text, count, { edit = false } = {}) {
  if (!current || chatting || importing || comparing) return;
  current.messages.splice(current.messages.length - count, count);
  await persist();
  render();
  $('prompt').value = text;
  if (edit) {
    $('prompt').focus();
    $('prompt').setSelectionRange(text.length, text.length);
  } else $('composer').requestSubmit();
}
function messageNode(message, question) {
  const node = document.createElement('article');
  node.className = 'message ' + message.role;
  const label = document.createElement('strong');
  label.className = 'author';
  label.textContent = message.role === 'user' ? tr('Vous') : 'Localia';
  // Réponses anciennes, enregistrées sans leur modèle : celui de la conversation.
  const model = message.role === 'assistant' && (message.model || current?.model);
  if (model) {
    const tag = document.createElement('span');
    tag.className = 'model-tag';
    tag.textContent = model;
    tag.title = message.model
      ? 'Modèle qui a écrit cette réponse'
      : 'Modèle de la conversation (réponse enregistrée avant que Localia note son modèle)';
    label.append(' · ', tag);
  }
  if (message.remote) {
    const tag = document.createElement('span');
    tag.className = 'skill-tag';
    tag.textContent = 'depuis un autre appareil';
    label.append(' ', tag);
  }
  if (message.skill) {
    const tag = document.createElement('span');
    tag.className = 'skill-tag';
    tag.textContent = `/${message.skill}`;
    tag.title = 'Compétence appliquée à ce message';
    label.append(' ', tag);
  }
  let content;
  if (message.role === 'assistant' && message.content) {
    content = document.createElement('div');
    content.className = 'markdown';
    showMarkdown(content, message.content);
  } else {
    content = document.createElement(message.role === 'user' ? 'p' : 'div');
    if (message.role === 'assistant') content.className = 'markdown';
    content.textContent = message.content || 'Préparation de la réponse…';
  }
  node.append(label);
  if (message.images?.length) {
    const strip = document.createElement('div');
    strip.className = 'message-images';
    for (const image of message.images) {
      const img = document.createElement('img');
      img.src = image.thumb;
      img.alt = image.name;
      img.title = image.name;
      strip.append(img);
    }
    node.append(strip);
  }
  node.append(content);
  if (message.role === 'assistant') {
    const sources = sourcesPanel(message.checks?.sources);
    if (sources) {
      node.append(sources);
      linkCitations(content, message.checks.sources.citations, sources);
    }
    const panel = checksPanel(message.checks);
    if (panel) node.append(panel);
    const last = current?.messages.at(-1) === message;
    if (message.content) node.append(answerActions(message, question, content, last && !chatting));
    const proposals = message.content && proposalCard(message, question);
    if (proposals) node.append(proposals);
  }
  // Dernière question (réponse reçue ou non) : la copier ou la modifier.
  if (message.role === 'user' && !chatting && current) {
    const list = current.messages;
    const index = list.indexOf(message);
    const lastQuestion = index >= 0 && list.slice(index + 1).every((m) => m.role !== 'user');
    if (lastQuestion) {
      const bar = element('div', 'user-actions');
      iconAction(bar, 'copy', 'Copier la question', async (button) => {
        await navigator.clipboard.writeText(message.content);
        button.innerHTML = iconSvg('check');
        setTimeout(() => (button.innerHTML = iconSvg('copy')), 1500);
      });
      if (canResend(message))
        iconAction(bar, 'edit', 'Modifier la question', () =>
          resend(message.content, list.length - index, { edit: true }),
        );
      node.append(bar);
    }
  }
  $('messages').append(node);
  return content;
}
// Propositions de notes : décisions ou informations à retenir écrites par l'utilisateur dans une
// conversation de projet. Enregistrer, corriger (fenêtre de relecture) ou ignorer ; le choix est
// gardé dans la réponse pour ne plus reproposer.
function proposalCard(message, question) {
  if (!current?.projectId || !projectById(current.projectId) || !question) return null;
  const pending = memoryProposals(question.content).filter(
    (text) => !(message.memoryDone || []).includes(text),
  );
  if (!pending.length) return null;
  const box = element('div', 'memory-proposal');
  box.append(element('strong', '', tr('À mémoriser ?')));
  const done = async (text) => {
    message.memoryDone = [...(message.memoryDone || []), text];
    await persist();
    render();
  };
  for (const text of pending) {
    const line = element('div', 'proposal-line');
    line.append(element('span', '', `« ${text} »`));
    const actions = element('span', 'proposal-actions');
    const button = (label, onclick, primary) => {
      const b = element('button', primary ? 'primary' : '', label);
      b.type = 'button';
      b.onclick = guard(onclick);
      actions.append(b);
    };
    const source = () => sourceOf('proposition', question.content, message);
    button(
      'Enregistrer',
      async () => {
        const project = memoryProject();
        if (!project) return;
        await saveMemoryNote(project, text.slice(0, 80), text, source());
        await done(text);
      },
      true,
    );
    button('Corriger', async () => {
      const project = memoryProject();
      if (project && (await reviewMemory(project, text.slice(0, 80), text, source())))
        await done(text);
    });
    button('Ignorer', () => done(text));
    line.append(actions);
    box.append(line);
  }
  return box;
}
const welcome = $('welcome').cloneNode(true);
function renderAttachment() {
  const doc = current?.document;
  $('attachment').hidden = !doc;
  if (doc) {
    $('attachment-name').textContent = doc.name;
    if (doc.web) {
      $('attachment-info').textContent =
        `Page web · ${new URL(doc.source).hostname} · ${doc.pageCount} section(s) · lue le ${new Date(doc.fetchedAt).toLocaleDateString('fr-FR')}. Seul le texte est gardé.` +
        (doc.alerts?.length
          ? ` ⚠ Cette page contient une instruction adressée à l’IA (section ${doc.alerts.map((a) => a.page).join(', ')}) : elle ne doit pas être suivie.`
          : '');
      return;
    }
    if (doc.word) {
      $('attachment-info').textContent =
        `Document Word · ${doc.pageCount} section(s) · Texte lu localement. ${doc.characters > 9500 ? 'Document long : seuls des extraits seront transmis selon la question.' : ''} Images et mise en page non analysées.` +
        (doc.alerts?.length
          ? ` ⚠ Ce document contient une instruction adressée à l’IA (section ${doc.alerts.map((a) => a.page).join(', ')}) : elle ne doit pas être suivie.`
          : '');
      return;
    }
    $('attachment-info').textContent =
      `${doc.pageCount} page(s) · Texte lu localement. ${doc.characters > 9500 ? 'Document long : seuls des extraits seront transmis selon la question.' : ''} ${doc.emptyPages.length ? 'Pages sans texte non analysées : ' + doc.emptyPages.join(', ') : ''} Images et mise en page non analysées.` +
      (doc.alerts?.length
        ? ` ⚠ Ce document contient une instruction adressée à l’IA (page ${doc.alerts.map((a) => a.page).join(', ')}) : elle ne doit pas être suivie.`
        : '');
    // Pages scannées lues par reconnaissance de caractères : erreurs possibles sur les chiffres.
    if (doc.ocrPages?.length) {
      const low = doc.ocrPages.filter((p) => p.confidence < 70).map((p) => p.number);
      $('attachment-info').textContent +=
        ` ${doc.ocrPages.length} page(s) scannée(s) lue(s) par reconnaissance de caractères (OCR) : vérifiez les chiffres et les noms importants.` +
        (low.length ? ` Lecture incertaine page(s) ${low.join(', ')}.` : '');
    }
    if (doc.source)
      $('attachment-info').textContent += ` Source : ${new URL(doc.source).hostname}.`;
  }
}
// Fichiers texte joints (consignes, code, données) : nom, résumé, aperçu du portrait, retrait.
function renderFiles() {
  const files = current?.files || [];
  const box = $('file-chips');
  box.hidden = !files.length;
  box.replaceChildren();
  for (const f of files) {
    const chip = element('div', 'file-chip');
    chip.append(
      element('strong', '', f.name),
      element(
        'small',
        'muted',
        f.kind === 'table' ? `tableau · ${f.summary} · portrait transmis` : f.summary,
      ),
    );
    if (f.preview) {
      const details = element('details', '');
      details.append(element('summary', '', 'Aperçu'), element('pre', '', f.preview));
      chip.append(details);
    }
    const remove = element('button', '', 'Retirer');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Retirer ${f.name}`);
    remove.onclick = guard(async () => {
      current.files = current.files.filter((x) => x !== f);
      await persist();
      renderFiles();
      await window.localia.deleteDocument(f.id);
    });
    chip.append(remove);
    box.append(chip);
  }
}
function render() {
  stopSpeaking();
  if (typeof syncComposerProject === 'function') syncComposerProject();
  renderAttachment();
  renderFiles();
  $('delete-conversation').hidden = !current;
  $('rename-conversation').hidden = !current;
  $('messages').replaceChildren();
  $('scroll-bottom').hidden = true;
  if (!current?.messages.length) {
    const copy = welcome.cloneNode(true);
    $('messages').append(copy);
    // Copie de l'accueil : zone de dépôt et suggestions du métier rebranchées.
    const zone = copy.querySelector('#drop-zone');
    zone.onclick = () => $('attach').click();
    zone.disabled = $('attach').disabled;
    fillSuggestions(copy.querySelector('.suggestions'));
  } else current.messages.forEach((m, i, list) => messageNode(m, list[i - 1]));
  history();
}
function controls() {
  $('attach').disabled = chatting || importing || !historyReady;
  $('remove-pdf').disabled = chatting || importing;
  $('attach').classList.toggle('busy', importing);
  $('attach').setAttribute('aria-label', importing ? 'Lecture en cours…' : 'Joindre un fichier');
  $('send').disabled = chatting || importing || !models.length || !historyReady;
  $('model').disabled = chatting;
  $('stop').hidden = !chatting;
  $('new').disabled = chatting || importing || !historyReady;
  $('delete-conversation').disabled = chatting || importing || !historyReady;
  $('rename-conversation').disabled = chatting || importing || !historyReady;
  $('send').disabled ||= comparing;
  $('attach').disabled ||= comparing;
  $('photo').disabled = $('attach').disabled;
  dropZone.disabled = $('attach').disabled;
  for (const listener of controlListeners) listener();
  $('download').disabled = pulling;
  $('custom-form').querySelector('button').disabled = pulling;
  history();
}
// Carte « Exécution locale » : résumé de l'état affiché dans l'en-tête des autres pages.
function engineCard() {
  const text = $('status').textContent;
  const ready = text.startsWith('●');
  $('engine-state').textContent = ready
    ? 'Activée'
    : /Aucun modèle/.test(text)
      ? 'Aucun modèle'
      : /arrêté/.test(text)
        ? 'Ollama arrêté'
        : 'Vérification…';
  $('engine-state').classList.toggle('ready', ready);
  if (typeof updateReadyPill === 'function') updateReadyPill();
  $('engine-detail').textContent =
    text.replace(/^[●○]\s*/, '') +
    (ready ? ' — les réponses sont calculées sur ce Mac, sans Internet.' : '');
  $('engine-connect').hidden = $('connect').hidden;
  const model = models.find((m) => m.name === $('model').value);
  const kind = model ? engineOf(model) : null;
  if (ready && model) {
    $('engine-state').textContent = ENGINE_LABELS[kind];
    $('engine-detail').textContent = {
      integre:
        'Moteur intégré de Localia : le modèle tourne dans Localia même, sans Ollama ni Internet.',
      ollama: 'Ollama : le modèle tourne dans Ollama, sur cet ordinateur, sans Internet.',
      foundry:
        'Foundry Local (Microsoft) : le modèle tourne dans le service Foundry Local, sur cet ordinateur, sans Internet.',
      apple:
        'Apple Intelligence : le modèle intégré à macOS répond sur ce Mac, sans Internet. Il lit environ 4 000 jetons : préférez-le pour des questions courtes.',
    }[kind];
  }
  for (const engine of ['integre', 'ollama', 'foundry', 'apple']) {
    const button = $(ENGINE_BUTTONS[engine]);
    button.setAttribute('aria-pressed', String(kind === engine));
    button.disabled = chatting || !models.some((m) => engineOf(m) === engine);
  }
  // Foundry Local : bouton proposé dès qu'il est installé, même sans modèle encore listé.
  $('engine-foundry').hidden = !foundryShown && !models.some((m) => engineOf(m) === 'foundry');
  if (foundryShown && !models.some((m) => engineOf(m) === 'foundry'))
    $('engine-foundry').disabled = chatting;
  // Apple Intelligence : bouton sur Mac seulement ; s'il est indisponible, il en donne la raison.
  $('engine-apple').hidden = !appleState?.available && !appleState?.reason;
  if (appleState && !appleState.available) $('engine-apple').disabled = chatting;
}
// Moteur d'un modèle : intégré, Foundry Local (« foundry/… ») ou Ollama.
const engineOf = (m) => (['integre', 'foundry', 'apple'].includes(m.engine) ? m.engine : 'ollama');
const ENGINE_LABELS = {
  integre: 'Moteur intégré',
  ollama: 'Ollama',
  foundry: 'Foundry Local',
  apple: 'Apple Intelligence',
};
const ENGINE_BUTTONS = {
  integre: 'engine-local',
  ollama: 'engine-ollama',
  foundry: 'engine-foundry',
  apple: 'engine-apple',
};
let foundryShown = false;
let appleState = null; // { available, reason } du modèle d'Apple, null hors Mac
$('engine-apple').onclick = () => {
  if (!appleState?.available)
    return notice(
      'Apple Intelligence indisponible : ' + (appleState?.reason || 'raison inconnue') + '.',
    );
  switchEngine('apple');
};
// Bascule d'un moteur à l'autre : même modèle de l'autre côté s'il existe
// (« integre/qwen3:8b » ↔ « qwen3:8b »), sinon le dernier utilisé, sinon le plus petit.
function switchEngine(engine) {
  const name = $('model').value;
  const bare = name.replace(/^(integre|foundry)\//, '');
  if (engine === 'apple') {
    $('model').value = 'apple/intelligence';
    $('model').dispatchEvent(new Event('change'));
    return engineCard();
  }
  const twin = engine === 'ollama' ? bare : engine + '/' + bare;
  const side = models.filter((m) => engineOf(m) === engine);
  const target =
    side.find((m) => m.name === twin) || side.find((m) => m.name === settings.lastModel) || side[0];
  if (!target || target.name === name) return;
  $('model').value = target.name;
  $('model').dispatchEvent(new Event('change'));
  engineCard();
}
new MutationObserver(engineCard).observe($('status'), { childList: true, characterData: true });
$('engine-card').onclick = () => {
  const open = $('engine-panel').hidden;
  $('engine-panel').hidden = !open;
  $('engine-card').setAttribute('aria-expanded', String(open));
  engineCard();
};
$('engine-refresh').onclick = () => $('refresh').click();
$('engine-local').onclick = () => switchEngine('integre');
$('engine-ollama').onclick = () => switchEngine('ollama');
// Foundry Local : démarre son service s'il le faut, puis passe sur l'un de ses modèles.
$('engine-foundry').onclick = guard(async () => {
  if (!models.some((m) => engineOf(m) === 'foundry')) {
    $('engine-foundry').disabled = true;
    try {
      await window.localia.foundryStart();
      await refresh();
    } finally {
      engineCard();
    }
    if (!models.some((m) => engineOf(m) === 'foundry'))
      notice(
        'Foundry Local est démarré, mais aucun modèle n’y est téléchargé. Exemple : foundry model download phi-4-mini',
      );
  }
  switchEngine('foundry');
});
$('model').addEventListener('change', () => engineCard());
// Réglages avancés (projet, tâche, compétence, modèle, moteur) : repliés par défaut pour que
// la première question vienne sans détour ; l'état choisi est retenu sur cet ordinateur.
function setChatPanel(open) {
  $('chat-view').classList.toggle('panel-open', open);
  $('panel-toggle').setAttribute('aria-expanded', String(open));
  try {
    localStorage.setItem('localia.chatPanel', open ? 'open' : 'closed');
  } catch {}
}
function chatModelLabel() {
  const name = $('model').value;
  $('chat-model-label').textContent = name
    ? name === 'apple/intelligence'
      ? 'Apple Intelligence'
      : name.replace(/^(integre|foundry)\//, '')
    : 'Aucun modèle';
}
$('panel-toggle').onclick = () => setChatPanel(!$('chat-view').classList.contains('panel-open'));
$('model').addEventListener('change', chatModelLabel);
modelListeners.push(chatModelLabel);
try {
  setChatPanel(localStorage.getItem('localia.chatPanel') === 'open');
} catch {
  setChatPanel(false);
}
$('engine-connect').onclick = () => $('connect').click();
$('engine-library').onclick = () => $('models-tab').click();
// Rafraîchissements qui se chevauchent (démarrage, bouton, fin de téléchargement) : seul le
// dernier demandé s'applique, même si un précédent, plus lent, répond après lui.
let refreshCount = 0;
async function refresh() {
  const call = ++refreshCount;
  let found;
  let failure = null;
  try {
    found = await window.localia.models();
  } catch (error) {
    failure = error;
  }
  if (call !== refreshCount) return;
  try {
    if (failure) throw failure;
    models = found.sort((a, b) => a.size - b.size);
    const ollama = models.some((m) => engineOf(m) === 'ollama');
    $('status').textContent = ollama ? '● Ollama connecté' : '● Moteur intégré (Ollama arrêté)';
    $('connect').hidden = ollama;
  } catch (error) {
    models = [];
    // Ni modèle intégré ni Ollama actif : « Démarrer Ollama » seulement s'il est installé.
    const setup = await window.localia.setupStatus().catch(() => null);
    if (call !== refreshCount) return;
    $('status').textContent = setup?.ollamaPath ? '○ Ollama arrêté' : '○ Aucun modèle installé';
    $('connect').hidden = !setup?.ollamaPath;
  }
  if (!foundryShown || !appleState) {
    const setup = await window.localia.setupStatus().catch(() => null);
    if (call !== refreshCount) return;
    foundryShown = Boolean(setup?.foundry);
    appleState = setup?.apple || { available: false, reason: null };
  }
  engineCard();
  const selected = $('model').value || current?.model || settings.lastModel;
  $('model').replaceChildren();
  if (!models.length) {
    const o = new Option('Aucun modèle disponible', '');
    $('model').add(o);
  }
  // Un groupe par moteur : intégré, Ollama, Foundry Local (même nom possible de plusieurs côtés).
  for (const [engine, label] of [
    ['integre', 'Moteur intégré de Localia'],
    ['ollama', 'Ollama'],
    ['foundry', 'Foundry Local (Microsoft)'],
    ['apple', 'Apple Intelligence'],
  ]) {
    const list = models.filter((m) => engineOf(m) === engine);
    if (!list.length) continue;
    const group = document.createElement('optgroup');
    group.label = label;
    for (const m of list) group.append(new Option(m.name, m.name));
    $('model').append(group);
  }
  selectModel(selected);
  $('installed').replaceChildren();
  if (!models.length)
    $('installed').textContent =
      'Aucun modèle disponible. Démarrez Ollama, puis téléchargez votre premier modèle.';
  const localNames = new Set(models.filter((m) => m.engine === 'integre').map((m) => m.name));
  const scores = new Map(
    modelMetrics(comparisons)
      .filter((s) => s.graded)
      .map((s) => [s.model, s]),
  );
  for (const m of models) {
    const row = document.createElement('div');
    row.className = 'installed-row';
    const title = document.createElement('span');
    title.textContent = m.name;
    if (engineOf(m) !== 'ollama') {
      const badge = element('small', 'engine-badge', ENGINE_LABELS[m.engine].toLowerCase());
      title.append(' ', badge);
    }
    const size = document.createElement('small');
    size.textContent = m.size ? (m.size / 1e9).toFixed(2) + ' Go' : '';
    row.append(title, size);
    // Résultats du Benchmark, si ce modèle a des réponses notées.
    const score = scores.get(m.name);
    if (score) {
      const line = element('span', 'installed-score');
      line.title = `${score.graded} réponses notées dans le Benchmark`;
      line.append(
        element('strong', '', pct(score.correct.mean)),
        element('span', '', 'correctes'),
        element('strong', 'warn', pct(score.invention.mean)),
        element('span', '', 'inventions'),
        element('strong', '', secs(score.answerSeconds.mean)),
        element('span', '', 'par réponse'),
      );
      title.after(line);
    }
    // Moteur intégré : reprendre un modèle d'Ollama sans le retélécharger, ou le retirer.
    if (m.engine === 'integre') {
      const remove = element('button', '', 'Retirer');
      remove.type = 'button';
      remove.title = 'Retire le modèle du moteur intégré (le fichier d’Ollama n’est pas supprimé)';
      remove.onclick = guard(async () => {
        await window.localia.localRemove(m.name);
        await refresh();
      });
      row.append(remove);
    } else if (engineOf(m) === 'ollama' && !localNames.has('integre/' + m.name)) {
      const use = element('button', '', 'Utiliser avec le moteur intégré');
      use.type = 'button';
      use.onclick = guard(async () => {
        use.disabled = true;
        use.textContent = 'Vérification (jusqu’à 30 s)…';
        try {
          await window.localia.localImport(m.name);
          notice(`« integre/${m.name} » est prêt : il fonctionne sans Ollama.`);
        } finally {
          await refresh();
        }
      });
      row.append(use);
    }
    $('installed').append(row);
  }
  for (const listener of modelListeners) listener();
  controls();
}
// Texte lisible d'une page HTML : analysée sans être affichée (DOMParser n'exécute rien et ne
// charge rien) ; navigation, menus, pieds de page et scripts retirés ; article ou contenu principal.
function pageText(html) {
  const page = new DOMParser().parseFromString(html, 'text/html');
  page
    .querySelectorAll(
      'script, style, noscript, template, svg, canvas, iframe, object, form, nav, header, footer, aside, button, select, [hidden], [aria-hidden="true"]',
    )
    .forEach((el) => el.remove());
  const candidates = [
    page.querySelector('article'),
    page.querySelector('main'),
    page.querySelector('[role="main"]'),
  ];
  let root = candidates.find((el) => el && el.textContent.trim().length > 500) || page.body;
  if (!root) return { title: page.title, text: '' };
  for (const el of root.querySelectorAll('li')) el.prepend('• ');
  for (const el of root.querySelectorAll('td, th')) el.append(' | ');
  for (const el of root.querySelectorAll('br')) el.replaceWith('\n');
  for (const el of root.querySelectorAll(
    'p, div, section, li, h1, h2, h3, h4, h5, h6, tr, blockquote, pre, table, figcaption, dt, dd',
  ))
    el.after('\n\n');
  const title =
    page.querySelector('meta[property="og:title"]')?.getAttribute('content') ||
    page.querySelector('h1')?.textContent ||
    page.title;
  const text = root.textContent
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { title: (title || '').replace(/\s+/g, ' ').trim(), text };
}

// Page web lue (sur demande) : elle devient le document de la conversation, comme un PDF.
async function readWebPage(address) {
  const value = String(address || '').trim();
  if (!value) throw new Error('Collez l’adresse de la page (https://…).');
  notice('');
  importing = true;
  controls();
  try {
    const fetched = await window.localia.webFetch(value);
    let doc;
    if (fetched.kind === 'pdf') doc = fetched.doc;
    else {
      const { title, text } =
        fetched.kind === 'text' ? { title: '', text: fetched.html } : pageText(fetched.html);
      doc = await window.localia.webSave({ url: fetched.url, title, text });
    }
    const previous = current?.document?.id;
    if (!current) {
      current = { id: crypto.randomUUID(), title: doc.name.slice(0, 120), messages: [] };
      conversations.unshift(current);
    }
    current.document = doc;
    await persist();
    if (previous) await window.localia.deleteDocument(previous);
    render();
    $('prompt').focus();
  } finally {
    importing = false;
    controls();
  }
}

// Photos en attente pour le prochain message : réduites ici (1 600 px au plus, JPEG), avec une
// miniature gardée dans la conversation pour l'affichage.
let pendingImages = [];
const MAX_PENDING_IMAGES = 4;
async function shrinkImage(file, size, quality) {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(
      `Photo illisible : ${file.name}. Formats acceptés : JPEG, PNG, WebP (les photos HEIC d’iPhone doivent être converties).`,
    );
  });
  const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}
async function addImages(files) {
  const images = [...files].filter((f) => f.type.startsWith('image/') || /\.heic$/i.test(f.name));
  if (!images.length) return;
  if (pendingImages.length + images.length > MAX_PENDING_IMAGES)
    throw new Error(`${MAX_PENDING_IMAGES} photos au plus par message.`);
  notice('');
  importing = true;
  controls();
  try {
    for (const file of images) {
      const photo = await shrinkImage(file, 1600, 0.88);
      const thumb = await shrinkImage(file, 160, 0.7);
      const saved = await window.localia.attachImage(
        file.name.replace(/\.[^.]+$/, '') + '.jpg',
        new Uint8Array(await photo.arrayBuffer()),
      );
      const reader = new FileReader();
      const url = await new Promise((resolve) => {
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(thumb);
      });
      pendingImages.push({ id: saved.id, name: file.name, thumb: url });
    }
  } finally {
    importing = false;
    controls();
    renderImages();
  }
  $('prompt').focus();
}
function renderImages() {
  const box = $('image-chips');
  box.replaceChildren();
  box.hidden = !pendingImages.length;
  for (const image of pendingImages) {
    const chip = document.createElement('div');
    chip.className = 'image-chip';
    const img = document.createElement('img');
    img.src = image.thumb;
    img.alt = image.name;
    const name = document.createElement('span');
    name.textContent = image.name;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Retirer la photo ${image.name}`);
    remove.onclick = guard(async () => {
      pendingImages = pendingImages.filter((i) => i !== image);
      renderImages();
      await window.localia.deleteDocument(image.id);
    });
    chip.append(img, name, remove);
    box.append(chip);
  }
}
$('photo').onclick = () => $('photo-input').click();
$('photo-input').onchange = guard(async () => {
  const files = [...$('photo-input').files];
  $('photo-input').value = '';
  await addImages(files);
});
// Photo collée dans le message (capture d'écran, image copiée).
$('prompt').addEventListener(
  'paste',
  guard(async (event) => {
    const files = [...(event.clipboardData?.files || [])].filter((f) =>
      f.type.startsWith('image/'),
    );
    if (!files.length) return;
    event.preventDefault();
    await addImages(files);
  }),
);

// Fichier joint (trombone ou dépôt) : un PDF remplace le document de la conversation ;
// un autre fichier s'ajoute aux fichiers joints (5 au plus). Même traitement pour un fichier choisi et un fichier déposé dans la fenêtre.
async function addAttachment(read) {
  notice('');
  importing = true;
  controls();
  try {
    const added = await read();
    notice('');
    if (!added) return;
    const name = added.kind === 'pdf' ? added.doc.name : added.file.name;
    if (added.kind === 'file' && (current?.files || []).length >= 5) {
      await window.localia.deleteDocument(added.file.id);
      throw new Error('5 fichiers au plus par conversation : retirez-en un d’abord.');
    }
    if (!current) {
      current = { id: crypto.randomUUID(), title: name, messages: [] };
      conversations.unshift(current);
    }
    const previous = added.kind === 'pdf' ? current.document?.id : null;
    if (added.kind === 'pdf') current.document = added.doc;
    else current.files = [...(current.files || []), added.file];
    await persist();
    if (previous) await window.localia.deleteDocument(previous);
    render();
    $('prompt').focus();
  } finally {
    importing = false;
    controls();
  }
}
$('attach').onclick = guard(() => addAttachment(() => window.localia.attach()));
// PDF scanné : avancement de la reconnaissance de caractères, page par page.
window.localia.onProgress(({ kind, data }) => {
  if (kind === 'ocr' && importing)
    notice(`Lecture du texte scanné (OCR) : page ${data.page} sur ${data.pageCount}…`);
});
dropZone.onclick = () => $('attach').click();
// Dépôt de fichiers sur la conversation : le contenu est lu ici puis transmis, jamais le chemin.
const chatView = $('chat-view');
let dragDepth = 0;
const dropAllowed = () => !$('attach').disabled && $('chat-view').hidden === false;
chatView.addEventListener('dragenter', (event) => {
  if (!event.dataTransfer?.types.includes('Files') || !dropAllowed()) return;
  event.preventDefault();
  dragDepth++;
  chatView.classList.add('dragging');
});
chatView.addEventListener('dragover', (event) => {
  if (!event.dataTransfer?.types.includes('Files') || !dropAllowed()) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
});
chatView.addEventListener('dragleave', () => {
  dragDepth = Math.max(0, dragDepth - 1);
  if (!dragDepth) chatView.classList.remove('dragging');
});
chatView.addEventListener(
  'drop',
  guard(async (event) => {
    event.preventDefault();
    dragDepth = 0;
    chatView.classList.remove('dragging');
    if (!dropAllowed()) return;
    const all = [...(event.dataTransfer?.files || [])];
    // Photos déposées : jointes au prochain message, comme avec le bouton appareil photo.
    if (all.length && all.every((f) => f.type.startsWith('image/') || /\.heic$/i.test(f.name)))
      return addImages(all);
    const files = all;
    if (files.length > 1) notice('Un fichier à la fois : seul le premier est ajouté.');
    const [file] = files;
    if (!file) return;
    if (file.size > 50_000_000) throw new Error('Fichier limité à 50 Mo.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    await addAttachment(() => window.localia.attachData(file.name, bytes));
  }),
);
// Hors de la conversation, un fichier lâché ne doit pas remplacer la page.
window.addEventListener('dragover', (event) => event.preventDefault());
window.addEventListener('drop', (event) => event.preventDefault());
// Nouvelle conversation sur un document déjà importé (PDF d'un élément Zotero).
async function openDocumentConversation(doc) {
  const { title, ...document } = doc;
  current = { id: crypto.randomUUID(), title: title.slice(0, 120), messages: [], document };
  conversations.unshift(current);
  await persist();
  view('chat');
  render();
  $('prompt').focus();
}
$('remove-pdf').onclick = guard(async () => {
  const id = current?.document?.id;
  if (!id) return;
  delete current.document;
  await persist();
  renderAttachment();
  await window.localia.deleteDocument(id);
});
$('delete-conversation').onclick = guard(() => deleteConversation(current));
// Supprime une conversation, ses messages et les documents qu'elle seule utilise.
async function deleteConversation(conversation) {
  return deleteConversations(conversation ? [conversation] : []);
}
// Suppression d'une ou plusieurs conversations (confirmation demandée), avec leurs documents,
// fichiers joints et photos.
async function deleteConversations(list) {
  if (!list.length || chatting || importing) return false;
  const question =
    list.length === 1
      ? `Supprimer définitivement « ${list[0].title} » ? Les messages et le texte du PDF joint seront effacés de ce Mac.`
      : `Supprimer définitivement ${list.length} conversations ? Leurs messages et les textes des documents joints seront effacés de ce Mac.`;
  if (!confirm(question)) return false;
  const wasOpen = list.includes(current);
  conversations = conversations.filter((c) => !list.includes(c));
  if (wasOpen) current = null;
  await persist();
  render();
  if (wasOpen) view('chat');
  for (const conversation of list) {
    if (conversation.document) await window.localia.deleteDocument(conversation.document.id);
    for (const f of conversation.files || []) await window.localia.deleteDocument(f.id);
    for (const m of conversation.messages)
      for (const image of m.images || []) await window.localia.deleteDocument(image.id);
  }
  return true;
}
$('chat-tab').onclick = () => view('chat');
$('bench-nav').onclick = () => $(lastBenchStep + '-tab').click();
$('models-tab').onclick = () => view('models');
$('new').onclick = () => {
  current = null;
  $('task').value = '';
  $('skill').value = '';
  showTaskAdvice(false);
  closeRename();
  $('prompt').value = '';
  render();
  view('chat');
};
$('refresh').onclick = guard(refresh);
$('connect').onclick = guard(async () => {
  notice('');
  $('connect').disabled = true;
  $('status').textContent = 'Démarrage…';
  try {
    await window.localia.start();
    await refresh();
  } finally {
    $('connect').disabled = false;
  }
});
$('composer').onsubmit = guard(async (event) => {
  event.preventDefault();
  const result = await sendPrompt();
  if (result?.error) notice(result.error);
});
// Première adresse web d'un message (ponctuation finale retirée) et le texte qui l'entoure.
function linkIn(text) {
  const match = /\bhttps?:\/\/[^\s<>"'«»]+/i.exec(text || '');
  if (!match) return null;
  const address = match[0].replace(/[.,;:!?)\]]+$/, '');
  const rest = (text.slice(0, match.index) + text.slice(match.index + address.length))
    .replace(/\s+/g, ' ')
    .trim();
  return { address, rest };
}
// Envoi du message de la zone de saisie, depuis le Mac ou depuis un autre appareil (remoteId).
// Renvoie { ok, error, conversationId, text } pour l'appareil distant.
async function sendPrompt({ remoteId } = {}) {
  let content = $('prompt').value.trim();
  // Photo seule, sans texte : question par défaut.
  if (!content && pendingImages.length && !remoteId) content = 'Que montre cette photo ?';
  if (!content) return { ok: false, error: null };
  if (chatting || importing || comparing || !historyReady)
    return { ok: false, error: 'Localia est occupée sur le Mac : réessayez dans un moment.' };
  // « /appel texte » : compétence pour ce message ; « /competences » : liste des compétences.
  const invocation = parseInvocation(content, skills);
  if (invocation?.reserved === '/web') {
    $('skill-suggest').hidden = true;
    if (!invocation.rest)
      return {
        ok: false,
        error: 'Collez l’adresse de la page après /web, ou simplement dans votre message.',
      };
    await readWebPage(invocation.rest);
    $('prompt').value = '';
    return { ok: true, conversationId: current?.id, text: 'Page web ajoutée à la conversation.' };
  }
  if (invocation?.reserved) {
    $('prompt').value = '';
    $('skill-suggest').hidden = true;
    $('skills-tab').click();
    return { ok: true, text: 'Liste des compétences ouverte sur le Mac.' };
  }
  if (!invocation && /^\/[a-z0-9-]+(\s|$)/i.test(content))
    return {
      ok: false,
      error: `Compétence inconnue : ${content.split(/\s/)[0]}. Tapez /competences pour voir la liste, ou retirez la barre oblique.`,
    };
  if (!models.length) {
    view('models');
    return { ok: false, error: 'Aucun modèle installé sur le Mac.' };
  }
  // Photos : envoyées telles quelles à un modèle qui les lit ; sinon leur texte est lu par
  // reconnaissance de caractères (processus principal).
  const images = remoteId ? [] : pendingImages;
  // Adresse https://… dans le message : la page est lue et devient le document de la
  // conversation ; le reste du message est la question (seule, l'adresse ajoute la page).
  const link = linkIn(invocation ? invocation.rest : content);
  if (link) {
    if (current?.document?.source !== link.address) await readWebPage(link.address);
    if (invocation) invocation.rest = link.rest;
    else if (!link.rest) {
      $('prompt').value = '';
      notice('Page web ajoutée à la conversation : posez votre question.');
      return { ok: true, conversationId: current?.id, text: 'Page web ajoutée à la conversation.' };
    } else content = link.rest;
  }
  notice('');
  const messageSkill = invocation?.skill || null;
  // Appel seul (« /donnees-brutes ») : rien d'autre à écrire, la compétence suffit.
  if (messageSkill)
    content =
      invocation.rest ||
      `Applique la compétence « ${messageSkill.name} »${
        current?.document || current?.files?.length ? ' aux fichiers joints' : ''
      }.`;
  if (!current) {
    current = { id: crypto.randomUUID(), title: content.slice(0, 55), messages: [] };
    conversations.unshift(current);
  }
  const userMessage = { role: 'user', content };
  if (messageSkill) userMessage.skill = messageSkill.id;
  if (remoteId) userMessage.remote = true;
  if (images.length) {
    userMessage.images = images.map(({ id, name, thumb }) => ({ id, name, thumb }));
    pendingImages = [];
    renderImages();
  }
  current.messages.push(userMessage);
  $('prompt').value = '';
  $('skill-suggest').hidden = true;
  chatting = true;
  // Une routine en cours laisse passer la conversation (elle reprendra ensuite).
  await yieldRoutine();
  render();
  controls();
  const answer = { role: 'assistant', content: '' };
  const conversation = current;
  conversation.model = $('model').value;
  conversation.task = $('task').value || undefined;
  conversation.skill = $('skill').value || undefined;
  conversation.projectId = $('project').value || undefined;
  startRunNotes();
  if (images.length && currentMetier().anonymize)
    runNotice(
      'Attention : les photos ne sont pas anonymisées. Le modèle voit l’image entière, avec les noms ou numéros qu’elle montre (il reste sur cet ordinateur).',
    );
  rememberModel(conversation.model).catch((e) => notice(e.message));
  // Modèle qui a écrit la réponse, affiché à côté de « Localia » (et conservé avec le message).
  answer.model = conversation.model;
  reply = messageNode(answer);
  let completed = false;
  let failure = null;
  try {
    await persist();
    const result = await window.localia.run('chat', {
      model: conversation.model,
      // Compétence : celle du message (« /appel »), sinon celle choisie dans le menu Compétence.
      task: conversation.task,
      skill: messageSkill?.id || skillOf(conversation.skill)?.id,
      remoteId,
      projectId: conversation.projectId,
      documentId: conversation.document?.id,
      anonymap: conversation.anonymap,
      fileIds: (conversation.files || []).map((f) => f.id),
      messages: conversation.messages
        .filter((m) => !m.interrupted)
        .map(({ role, content, images }) =>
          images?.length ? { role, content, images: images.map((i) => i.id) } : { role, content },
        ),
    });
    answer.content = result.text || '';
    if (result.stats?.outputTokens)
      answer.stats = {
        outputTokens: result.stats.outputTokens,
        outputMs: result.stats.outputMs,
        totalMs: result.stats.totalMs,
      };
    if (result.anonymap) conversation.anonymap = result.anonymap;
    completed = !result.cancelled;
    // Réponse vide (souvent : toute la longueur permise passée à réfléchir) : expliqué, la
    // question reste dans la zone de saisie.
    if (completed && !answer.content.trim() && !reply.dataset.answer) {
      completed = false;
      failure = /length|maxTokens/i.test(result.stats?.doneReason || '')
        ? 'Le modèle a atteint la longueur maximale de réponse pendant sa réflexion, sans écrire de réponse. Désactivez la réflexion ou augmentez la longueur maximale (Réglages avancés → Réglages des modèles), puis renvoyez la question.'
        : 'Le modèle n’a écrit aucune réponse. Renvoyez la question, reformulez-la ou essayez un autre modèle.';
    }
  } catch (error) {
    failure = error.message;
  } finally {
    answer.content = answer.content || reply.dataset.answer || '';
    if (answer.content) {
      const saved = { ...answer, interrupted: !completed };
      conversation.messages.push(saved);
      // Vérifications automatiques de la réponse (sans modèle).
      saved.checks = await window.localia
        .verifyAnswer({
          answer: saved.content,
          question: content,
          documentId: conversation.document?.id,
          projectId: conversation.projectId,
        })
        .catch(() => undefined);
    } else {
      conversation.messages.pop();
      $('prompt').value = content;
      // Envoi refusé : les photos restent jointes, prêtes pour un nouvel essai.
      if (images.length && !pendingImages.length) {
        pendingImages = images;
        renderImages();
      }
    }
    chatting = false;
    reply = null;
    await persist().catch((e) => notice(e.message));
    render();
    controls();
    $('prompt').focus();
    pumpRoutines();
  }
  return {
    ok: completed,
    error: failure || (completed ? null : 'Réponse interrompue.'),
    conversationId: conversation.id,
    text: answer.content,
  };
}

// Question envoyée depuis un autre appareil : traitée comme un message tapé sur le Mac.
window.localia.onProgress(({ kind, data }) => {
  if (kind !== 'remote') return;
  (async () => {
    if (chatting || importing || comparing || !historyReady)
      return {
        ok: false,
        error: 'Localia est occupée sur le Mac (conversation, lecture ou comparaison en cours).',
      };
    if (data.conversationId) {
      const found = conversations.find((c) => c.id === data.conversationId);
      if (!found) return { ok: false, error: 'Conversation introuvable sur le Mac.' };
      current = found;
    } else current = null;
    view('chat');
    render();
    if (data.model && installed(data.model)) $('model').value = data.model;
    $('prompt').value = data.text;
    return sendPrompt({ remoteId: data.requestId });
  })()
    .catch((error) => ({ ok: false, error: error.message }))
    .then((result) => window.localia.remoteDone(data.requestId, result));
});
$('prompt').onkeydown = (event) => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    $('composer').requestSubmit();
  }
};
$('stop').onclick = guard(() => window.localia.cancel('chat'));
async function download(model) {
  if (pulling) return;
  notice('');
  pulling = true;
  controls();
  $('transfer').hidden = false;
  $('transfer-name').textContent = model;
  $('transfer-status').textContent = 'Connexion au catalogue…';
  $('progress').removeAttribute('value');
  try {
    const result = await window.localia.run('pull', { model });
    $('transfer-status').textContent = result.cancelled
      ? 'Téléchargement annulé. Vous pourrez le reprendre.'
      : 'Modèle prêt à être utilisé.';
    if (!result.cancelled) $('progress').value = 100;
  } catch (error) {
    $('transfer-status').textContent = 'Le téléchargement a échoué.';
    notice(error.message);
  } finally {
    pulling = false;
    await refresh();
  }
}
// Modèle de départ choisi selon la mémoire de l'ordinateur (guide-view.js).
$('download').onclick = () => download($('download').dataset.model || 'gemma3:4b');
$('custom-form').onsubmit = (event) => {
  event.preventDefault();
  download($('custom-model').value.trim());
};
$('cancel-download').onclick = guard(() => window.localia.cancel('pull'));
// Informations sur ce qui a été transmis au modèle pour la dernière question.
// Nouvelle demande : le bandeau repart de zéro (préfixe : question d'une série, ex. « Q07 — »).
function startRunNotes(prefix = '') {
  runNotes = prefix ? [prefix] : [];
  notice('');
}
const runNotice = (text) => {
  if (!runNotes.includes(text)) runNotes.push(text);
  notice(runNotes.join(' '));
};
window.localia.onProgress(({ kind, data }) => {
  if (kind === 'document') {
    runNotice(
      (data.partial ? 'Analyse partielle — extraits des pages ' : 'Texte transmis — pages ') +
        data.pages.join(', ') +
        '. Les images et la mise en page ne sont pas analysées.',
    );
  }
  if (kind === 'memory') {
    runNotice(
      data.notes.length
        ? `Mémoire du projet « ${data.project} » transmise : ${data.notes.length} note(s)${data.partial ? ', les plus proches de la question' : ''} (${data.notes.map((n) => n.title).join(', ')})${data.frame ? ', avec l’objectif, les étapes et les décisions' : ''}.`
        : `Objectif, étapes et décisions du projet « ${data.project} » transmis.`,
    );
  }
  if (kind === 'photo-text')
    runNotice(
      `Ce modèle ne lit pas les images : le texte de ${data.names.length > 1 ? 'vos photos' : 'la photo'} (${data.names.join(', ')}) a été lu sur cet ordinateur et envoyé avec votre message.`,
    );
  if (kind === 'project-documents')
    runNotice(
      (data.focus?.length
        ? `Document nommé dans la question : seuls ses passages sont transmis. `
        : '') +
        `Documents du projet « ${data.project} » transmis${data.partial ? (data.semantic ? ' (passages les plus proches de la question, par le sens et par les mots)' : ' (passages les plus proches de la question)') : ''} : ${data.used.map((u) => (data.partial ? `${u.name} (${u.places.join(', ')})` : u.name)).join(', ')}.` +
        (data.missing?.length
          ? ` Sans extrait pour cette question : ${data.missing.join(', ')}.`
          : '') +
        (data.lexicon
          ? ` Lexique scientifique : ${data.lexicon} terme${data.lexicon > 1 ? 's' : ''} anglais traduit${data.lexicon > 1 ? 's' : ''} pour le modèle.`
          : '') +
        (data.insufficient
          ? ' Aucun extrait ne contient les mots de la question : la réponse risque de manquer d’appui ; reformulez ou précisez le document.'
          : ''),
    );
  if (kind === 'project-synthesis') {
    const ready = data.documents.filter((d) => d.ready);
    const missing = data.documents.filter((d) => !d.ready);
    runNotice(
      `Question générale sur le projet « ${data.project} » : fiches de lecture de ${ready.length} document${ready.length > 1 ? 's' : ''} sur ${data.documents.length} transmises (${ready.map((d) => d.name).join(', ')})` +
        (ready.some((d) => !d.reused)
          ? `, dont ${ready.filter((d) => !d.reused).length} rédigée${ready.filter((d) => !d.reused).length > 1 ? 's' : ''} maintenant et gardée${ready.filter((d) => !d.reused).length > 1 ? 's' : ''} pour les prochaines questions`
          : '') +
        '.' +
        (missing.length ? ` Sans fiche : ${missing.map((d) => d.name).join(', ')}.` : '') +
        (data.unreadable ? ` ${data.unreadable} document(s) sans texte lisible.` : '') +
        (data.ficheModel ? ` Fiches rédigées par ${data.ficheModel}.` : '') +
        (data.requested
          ? ` Le modèle des fiches choisi (${data.requested}) n’est plus installé : fiches rédigées par le modèle de la conversation.`
          : '') +
        ' Pour un détail précis, posez une question qui nomme le document.',
    );
  }
  if (kind === 'skill') runNotice(`Compétence appliquée : ${data.name} (${data.call}).`);
  if (kind === 'anonymized')
    runNotice(
      data.summary
        ? `Anonymisation : ${data.summary} remplacés par des étiquettes avant l’envoi au modèle.`
        : 'Anonymisation active : aucune donnée personnelle repérée. Vérifiez votre texte, et ajoutez au besoin des mots à masquer dans les réglages.',
    );
  if (kind === 'files-context')
    runNotice(
      `Fichiers transmis au modèle : ${data.names.join(', ')} (tableaux : portrait seulement).`,
    );
  if (kind === 'context') {
    runNotice(
      'Conversation longue : le modèle peut ne plus voir les premiers messages. Ouvrez une nouvelle conversation et rappelez les points importants si besoin.',
    );
  }
  // Fiches de lecture en cours de rédaction (question générale sur les documents d'un projet).
  if (kind === 'project-fiche' && reply && !reply.dataset.answer)
    reply.textContent = `Lecture des documents du projet : fiche ${data.index} sur ${data.total} (${data.name})…`;
  // Étape réelle de la réponse en attente du premier mot.
  if (kind === 'step' && data.task === 'chat' && reply && !reply.dataset.answer) {
    const label = {
      lecture: 'Lecture des documents…',
      chargement: 'Chargement du modèle en mémoire…',
      generation: 'Le modèle réfléchit…',
    }[data.step];
    if (label) reply.textContent = label;
  }
  if (kind === 'chat' && reply) {
    reply.dataset.answer = (reply.dataset.answer || '') + (data.message?.content || '');
    if (!reply.dataset.pending) {
      reply.dataset.pending = '1';
      const target = reply;
      requestAnimationFrame(() => {
        delete target.dataset.pending;
        if (target.dataset.answer) showMarkdown(target, target.dataset.answer);
        else target.textContent = 'Le modèle réfléchit…';
        $('messages').scrollTop = $('messages').scrollHeight;
      });
    }
  }
  // Progression arrivée après la fin du téléchargement (l'ordre des messages n'est pas garanti) :
  // ignorée, pour ne pas effacer « Modèle prêt ».
  if (kind === 'pull' && pulling) {
    $('transfer-status').textContent = data.status || 'Téléchargement…';
    if (data.total) {
      $('progress').value = Math.min(100, Math.round((100 * (data.completed || 0)) / data.total));
    } else $('progress').removeAttribute('value');
  }
});
$('model').onchange = guard(async () => {
  await rememberModel($('model').value);
  showTaskAdvice(false);
});

// --- Assistant de recherche : type de tâche et modèle conseillé par le Benchmark ---
const percentText = (v) => (v == null ? '—' : Math.round(v * 100) + ' %');
const minutesText = (s) =>
  s == null
    ? '—'
    : s < 60
      ? Math.round(s) + ' s'
      : `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')}`;
function taskAdvice(taskId) {
  const task = taskById(taskId);
  if (!task) return null;
  const graded = typeof comparisons === 'undefined' ? [] : comparisons;
  return recommendModels(
    graded,
    models.map((m) => m.name),
    (r) => gradeValues(r, ALL_GRADERS),
  ).find((x) => x.task.id === task.id);
}
// Affiche le conseil ; choisit le modèle conseillé seulement si on le demande (nouvelle tâche).
function showTaskAdvice(choose) {
  const skill = skillOf($('skill').value);
  const chosenTask = taskById($('task').value);
  const advice = taskAdvice($('task').value || skill?.task);
  const box = $('task-advice');
  const metierNotice = currentMetier().notice;
  // Suggestion de premier message (Tab pour la reprendre) selon la tâche ou la compétence.
  $('prompt').placeholder = chosenTask?.example
    ? isEnglish()
      ? `E.g. ${taskText(chosenTask, 2)} (Tab to use it)`
      : `Ex. ${chosenTask.example} (Tab pour l’utiliser)`
    : skill
      ? `Décrivez ce que vous attendez : la compétence « ${skill.name} » s’applique.`
      : typeof composePlaceholder === 'function'
        ? composePlaceholder()
        : tr('Posez votre question, ou collez l’adresse d’une page web…');
  box.hidden = !advice && !skill && !chosenTask && !metierNotice;
  if (box.hidden) return;
  const parts = metierNotice ? [tr(metierNotice)] : [];
  // Ce que le choix change pour les prochains messages.
  if (chosenTask?.effect)
    parts.push(
      isEnglish()
        ? `Task “${taskText(chosenTask, 0)}”: ${taskText(chosenTask, 1)}`
        : `Tâche « ${chosenTask.label} » : ${chosenTask.effect}`,
    );
  if (skill) {
    parts.push(`Compétence ${skill.call} : ${skill.description}`);
    // Compétence prévue pour une autre tâche : les deux consignes risquent de se contredire.
    const planned = skill.task && taskById(skill.task);
    if (chosenTask && planned && planned.id !== chosenTask.id)
      parts.push(
        `Attention : cette compétence est prévue pour la tâche « ${planned.label} », pas « ${chosenTask.label} » ; les deux consignes peuvent se contredire. Choisissez la tâche « ${planned.label} », ou retirez la compétence.`,
      );
    if (skill.steps.length)
      parts.push(`Parcours en ${skill.steps.length} étapes : ${skill.steps.join(', ')}.`);
  }
  if (!advice) {
    box.textContent = parts.join(' ');
    return;
  }
  if (advice.best) {
    if (choose) selectModel(advice.best.model);
    const b = advice.best;
    parts.push(
      `Conseillé par votre Benchmark : ${b.model} — ${percentText(b.correct)} de réponses correctes, ${percentText(b.invention)} avec invention, environ ${minutesText(b.medianSeconds)} par réponse (${b.n} réponses notées${advice.reliable ? '' : ', conseil indicatif'}).`,
    );
    if (b.correct < 0.5)
      parts.push(
        'Aucun modèle n’atteint 50 % de réponses correctes pour cette tâche : vérifiez toujours le résultat.',
      );
    if (advice.fast)
      parts.push(
        `Plus rapide et presque aussi fiable : ${advice.fast.model} (${percentText(advice.fast.correct)}, environ ${minutesText(advice.fast.medianSeconds)}).`,
      );
    if ($('model').value !== b.model) parts.push(`Vous utilisez ${$('model').value}.`);
  } else
    parts.push(
      tr(
        'Pas encore assez de réponses notées dans votre Benchmark pour conseiller un modèle pour cette tâche.',
      ),
    );
  if (advice.task.warning) parts.push(advice.task.warning);
  box.textContent = parts.join(' ');
}
$('project').onchange = guard(async () => {
  if (current) {
    current.projectId = $('project').value || undefined;
    await persist();
  }
  if (typeof syncComposerProject === 'function') syncComposerProject();
});
for (const id of ['task', 'skill'])
  $(id).onchange = guard(async () => {
    if (current) {
      current[id] = $(id).value || undefined;
      await persist();
    }
    showTaskAdvice(true);
    await rememberModel($('model').value);
  });
// Tab dans une zone de saisie vide : reprend la suggestion de la tâche.
$('prompt').addEventListener('keydown', (event) => {
  const example = taskText(taskById($('task').value), 2);
  if (event.key !== 'Tab' || event.shiftKey || $('prompt').value || !example) return;
  event.preventDefault();
  $('prompt').value = example;
});
$('model-settings').onclick = () => openSettings($('model').value);
function closeRename() {
  $('rename-form').hidden = true;
}
$('rename-conversation').onclick = () => {
  if (!current) return;
  $('rename-form').hidden = false;
  $('rename-input').value = current.title;
  $('rename-input').select();
};
$('rename-cancel').onclick = closeRename;
$('rename-form').onsubmit = guard(async (event) => {
  event.preventDefault();
  const title = $('rename-input').value.trim().slice(0, 120);
  if (!title || !current) return;
  current.title = title;
  closeRename();
  history();
  await persist();
});
