// Journal réseau de Localia (« preuve locale ») : chaque appel à fetch du processus principal est
// noté (la fenêtre, elle, ne peut contacter aucun serveur : connect-src 'none'). Les échanges avec
// l'ordinateur (Ollama, Zotero, Foundry) sont comptés par jour ; chaque connexion à Internet est
// gardée avec sa raison et ce qui a été envoyé — jamais l'adresse complète ni le contenu.
const DAY = 86400000;
const MAX_EVENTS = 500;
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
const BIBLIOGRAPHY = new Set(['api.openalex.org', 'api.crossref.org']);

function classify(url, options = {}) {
  const u = new URL(String(url?.url || url));
  const host = u.host;
  if (LOCAL_HOSTS.has(u.hostname)) {
    const port = u.port;
    const purpose = port === '11434' ? 'ollama' : port === '23119' ? 'zotero' : 'local';
    // Conversation avec un modèle de l'ordinateur : Ollama (/api/…) ou Foundry Local (/v1/…).
    const chat =
      (purpose === 'ollama' && /^\/api\/(chat|generate|embed)$/.test(u.pathname)) ||
      (purpose === 'local' &&
        /^\/v1\/(chat\/completions|completions|embeddings)$/.test(u.pathname));
    return { host, local: true, purpose, sent: chat ? 'conversation' : 'rien' };
  }
  if (BIBLIOGRAPHY.has(u.hostname))
    return { host, local: false, purpose: 'bibliographie', sent: 'recherche' };
  if (u.hostname === 'api.github.com' || u.hostname === 'github.com')
    return { host, local: false, purpose: 'mises-a-jour', sent: 'rien' };
  if (/(^|\.)(huggingface\.co|hf\.co)$/.test(u.hostname))
    return { host, local: false, purpose: 'telechargement', sent: 'rien' };
  return { host, local: false, purpose: 'page-web', sent: 'adresse' };
}

const dayOf = (time) => new Date(time).toISOString().slice(0, 10);

function createNetLog({ now = Date.now, onChange = () => {} } = {}) {
  let local = {}; // jour → nombre d'échanges avec l'ordinateur
  let conversations = {}; // jour → échanges de conversation avec le modèle local
  let internet = []; // connexions à Internet, la plus récente d'abord
  const bump = (table, day) => (table[day] = (table[day] || 0) + 1);
  function record(url, options = {}) {
    let info;
    try {
      info = classify(url, options);
    } catch {
      return; // adresse illisible : fetch échouera de lui-même
    }
    const at = now();
    if (info.local) {
      bump(local, dayOf(at));
      if (info.sent === 'conversation') bump(conversations, dayOf(at));
      // Téléchargement d'un modèle : Ollama contacte son catalogue en ligne (seul le nom part).
      if (info.purpose === 'ollama' && /\/api\/pull$/.test(new URL(String(url)).pathname)) {
        let model = '';
        try {
          model = JSON.parse(options.body || '{}').model || '';
        } catch {}
        internet.unshift({
          at: new Date(at).toISOString(),
          host: 'registry.ollama.ai',
          purpose: 'telechargement',
          sent: 'nom-du-modele',
          detail: String(model).slice(0, 120),
          via: 'ollama',
        });
      }
    } else
      internet.unshift({
        at: new Date(at).toISOString(),
        host: info.host,
        purpose: info.purpose,
        sent: info.sent,
      });
    internet = internet.slice(0, MAX_EVENTS);
    onChange();
  }
  function snapshot(days = 30) {
    const since = dayOf(now() - (days - 1) * DAY);
    const recent = (table) =>
      Object.fromEntries(Object.entries(table).filter(([day]) => day >= since));
    return {
      days,
      local: recent(local),
      conversations: recent(conversations),
      internet: internet.filter((e) => e.at.slice(0, 10) >= since),
    };
  }
  // Échange avec un modèle qui tourne sans réseau (moteur intégré, Apple) : compté aussi.
  function countConversation() {
    const day = dayOf(now());
    bump(local, day);
    bump(conversations, day);
    onChange();
  }
  // Demande de la fenêtre vers Internet, bloquée (voir main.cjs).
  function block(url) {
    let host = '';
    try {
      host = new URL(String(url)).host;
    } catch {}
    internet.unshift({
      at: new Date(now()).toISOString(),
      host,
      purpose: 'bloquee',
      sent: 'rien',
    });
    internet = internet.slice(0, MAX_EVENTS);
    onChange();
  }
  const toJSON = () => ({ local, conversations, internet });
  function load(data) {
    if (!data || typeof data !== 'object') return;
    const counts = (t) =>
      Object.fromEntries(
        Object.entries(t && typeof t === 'object' ? t : {}).filter(
          ([day, n]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isInteger(n) && n >= 0,
        ),
      );
    // Ajouté à ce qui a déjà été noté depuis le démarrage (fichier lu après les premiers appels).
    for (const [day, n] of Object.entries(counts(data.local))) local[day] = (local[day] || 0) + n;
    for (const [day, n] of Object.entries(counts(data.conversations)))
      conversations[day] = (conversations[day] || 0) + n;
    internet = [
      ...internet,
      ...(Array.isArray(data.internet) ? data.internet : []).filter(
        (e) => e && typeof e.at === 'string' && typeof e.host === 'string',
      ),
    ]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, MAX_EVENTS);
  }
  function clear() {
    local = {};
    conversations = {};
    internet = [];
    onChange();
  }
  return { record, block, countConversation, snapshot, toJSON, load, clear };
}

// fetch remplacé par une version qui note chaque appel ; un fetch posé ensuite (tests, outils)
// est noté lui aussi. Chaque fetch a sa propre version notée : un remplaçant qui garde l'ancien
// fetch pour l'appeler l'atteint bien (pas de boucle).
function installFetchJournal(target, log) {
  const wrappers = new WeakMap();
  const wrap = (impl) => {
    if (typeof impl !== 'function') return impl;
    if (!wrappers.has(impl))
      wrappers.set(impl, (url, options) => {
        log.record(url, options);
        return impl(url, options);
      });
    return wrappers.get(impl);
  };
  let inner = target.fetch;
  Object.defineProperty(target, 'fetch', {
    configurable: true,
    get: () => wrap(inner),
    set: (value) => {
      inner = value;
    },
  });
}

module.exports = { classify, createNetLog, installFetchJournal };
