// Onglet « Réglages des modèles ».
const OPTION_FIELDS = [
  'temperature',
  'num_ctx',
  'num_predict',
  'top_p',
  'top_k',
  'repeat_penalty',
  'seed',
  'num_thread',
];
let settingsRequest = 0;

// Valeurs du Modelfile (texte « parameters » renvoyé par Ollama).
function modelDefaults(text) {
  const values = {};
  for (const line of text.split('\n')) {
    const match = /^(\w+)\s+(.+)$/.exec(line.trim());
    if (match && OPTION_FIELDS.includes(match[1])) values[match[1]] = match[2];
  }
  return values;
}

function fillSettingsModels() {
  const select = $('settings-model');
  const previous = select.value;
  select.replaceChildren();
  if (!models.length) select.add(new Option('Aucun modèle installé', ''));
  for (const m of models) select.add(new Option(m.name, m.name));
  if (installed(previous)) select.value = previous;
  for (const element of $('settings-form').elements) element.disabled = !models.length;
}
modelListeners.push(() => {
  fillSettingsModels();
  if (!$('settings-view').hidden) showSettings();
});

function openSettings(name) {
  view('settings');
  if (installed(name)) $('settings-model').value = name;
  showSettings();
}

async function showSettings() {
  const name = $('settings-model').value;
  const form = $('settings-form');
  const saved = settings.models[name] || { options: {} };
  for (const field of OPTION_FIELDS) {
    form.elements[field].value = saved.options[field] ?? '';
    form.elements[field].placeholder = '';
  }
  form.elements.keepAlive.value = saved.keepAlive ?? '';
  form.elements.think.value = saved.think ?? '';
  form.elements.system.value = saved.system ?? '';
  form.elements.num_ctx.removeAttribute('max');
  $('settings-status').textContent = '';
  markPreset();
  $('think-field').hidden = true;
  $('model-facts').textContent = name ? 'Lecture des informations du modèle…' : '';
  if (!name) return;
  const request = ++settingsRequest;
  try {
    const info = await window.localia.modelInfo(name);
    if (request !== settingsRequest) return;
    const defaults = modelDefaults(info.parameters);
    for (const field of OPTION_FIELDS)
      if (defaults[field] !== undefined)
        form.elements[field].placeholder = 'Modèle : ' + defaults[field];
    if (!defaults.num_ctx) form.elements.num_ctx.placeholder = 'Localia : 4096';
    if (info.maxContext) form.elements.num_ctx.max = info.maxContext;
    $('think-field').hidden = !info.capabilities.includes('thinking');
    $('model-facts').textContent = [
      info.family && 'Famille ' + info.family,
      info.parameterSize && info.parameterSize + ' paramètres',
      info.quantization && 'quantification ' + info.quantization,
      info.maxContext && 'contexte maximal ' + info.maxContext.toLocaleString('fr-FR') + ' tokens',
      info.capabilities.length && 'capacités : ' + info.capabilities.join(', '),
    ]
      .filter(Boolean)
      .join(' · ');
  } catch (error) {
    if (request === settingsRequest) $('model-facts').textContent = error.message;
  }
}

async function saveModelSettings(name, value) {
  const next = { ...settings, models: { ...settings.models } };
  if (value) next.models[name] = value;
  else delete next.models[name];
  settings = await window.localia.saveSettings(next);
}

// Styles de réponse (comme les préréglages de LM Studio) : remplissent température, Top P et
// Top K ; les autres champs restent tels quels. Enregistrés avec le bouton Enregistrer.
const PRESETS = {
  precis: { temperature: '0.2', top_p: '0.9', top_k: '20' },
  equilibre: { temperature: '0.6', top_p: '0.95', top_k: '40' },
  creatif: { temperature: '0.9', top_p: '0.98', top_k: '80' },
};
function markPreset() {
  const form = $('settings-form');
  for (const button of document.querySelectorAll('[data-preset]')) {
    const preset = PRESETS[button.dataset.preset];
    const on = Object.entries(preset).every(
      ([field, value]) => form.elements[field].value === value,
    );
    button.setAttribute('aria-pressed', String(on));
  }
}
for (const button of document.querySelectorAll('[data-preset]'))
  button.onclick = () => {
    const form = $('settings-form');
    for (const [field, value] of Object.entries(PRESETS[button.dataset.preset]))
      form.elements[field].value = value;
    markPreset();
    $('settings-status').textContent = tr(
      'Style choisi : cliquez sur Enregistrer pour l’appliquer.',
    );
  };
$('settings-form').addEventListener('input', markPreset);

$('settings-tab').onclick = () => openSettings($('settings-model').value || $('model').value);

// « Confidentialité et sécurité » : stockage local, chiffrement, connexions autorisées.
$('security-tab').onclick = () => {
  view('security');
  showProof().catch((error) => notice(error.message));
  showPrivacy().catch((error) => notice(error.message));
  showRemote().catch((error) => notice(error.message));
};
// --- Preuve locale : ce qui est sorti de l'ordinateur, d'après le journal réseau ----------------
const PROOF_PURPOSES = {
  bibliographie: ['Recherche bibliographique en ligne', 'Le texte de la recherche'],
  'mises-a-jour': ['Vérification des mises à jour', 'Rien (liste publique des versions lue)'],
  telechargement: ['Téléchargement d’un modèle', 'Rien'],
  'page-web': ['Lecture d’une page web demandée', 'L’adresse de la page'],
  bloquee: ['Demande de la fenêtre bloquée', 'Rien (bloquée)'],
};
const bytesText = (n) => {
  const [go, mo, ko] = isEnglish() ? ['GB', 'MB', 'KB'] : ['Go', 'Mo', 'Ko'];
  return n >= 1e9
    ? `${(n / 1e9).toFixed(1)} ${go}`
    : n >= 1e6
      ? `${Math.round(n / 1e6)} ${mo}`
      : `${Math.max(1, Math.round(n / 1e3))} ${ko}`;
};
const proofTotal = (table) => Object.values(table).reduce((a, b) => a + b, 0);
async function showProof() {
  const proof = await window.localia.privacyProof();
  const internet = proof.internet;
  const sentContent = internet.filter((e) => ['recherche', 'adresse'].includes(e.sent)).length;
  $('proof-title').textContent = !internet.length
    ? 'Rien n’a quitté cet ordinateur.'
    : `${internet.length} connexion(s) à Internet, détaillées ci-dessous.`;
  $('proof-lead').textContent = !internet.length
    ? 'Aucune connexion à Internet en 30 jours : conversations, documents et projets sont restés ici.'
    : sentContent
      ? `Vos conversations et vos documents sont restés sur cet ordinateur. ${sentContent} connexion(s) ont transmis un texte que vous avez saisi : une recherche ou une adresse.`
      : 'Vos conversations et vos documents sont restés sur cet ordinateur : ces connexions n’ont transmis aucun de vos textes.';
  $('proof-local').textContent = proofTotal(proof.conversations).toLocaleString('fr-FR');
  $('proof-internet').textContent = String(internet.length);
  $('proof-size').textContent = bytesText(proof.dataBytes);
  renderProofChart(proof);
  const box = $('proof-connections');
  box.replaceChildren();
  if (!internet.length)
    box.append(element('p', 'muted', 'Aucune : rien n’a quitté cet ordinateur.'));
  else {
    const table = element('table', 'proof-table');
    const head = element('tr', '');
    for (const title of ['Date', 'Destination', 'Raison', 'Envoyé'])
      head.append(element('th', '', title));
    table.append(head);
    for (const e of internet.slice(0, 50)) {
      const [why, sent] = PROOF_PURPOSES[e.purpose] || ['Autre', '—'];
      const row = element('tr', e.purpose === 'bloquee' ? 'blocked' : '');
      row.append(
        element('td', '', shortDate(e.at)),
        element('td', '', e.host + (e.via === 'ollama' ? ' (par Ollama)' : '')),
        element('td', '', why + (e.detail ? ` : ${e.detail}` : '')),
        element('td', '', e.sent === 'nom-du-modele' ? 'Le nom du modèle' : sent),
      );
      table.append(row);
    }
    box.append(table);
    if (internet.length > 50)
      box.append(element('p', 'muted', `Et ${internet.length - 50} autre(s), plus ancienne(s).`));
  }
  const list = $('proof-guarantees');
  list.replaceChildren();
  const fact = (ok, title, detail) => {
    const item = element('li', ok ? 'ok' : 'warn');
    item.append(
      iconNode(ok ? 'check' : 'shield'),
      element('strong', '', title),
      element('span', 'muted', detail),
    );
    list.append(item);
  };
  fact(
    true,
    'Conversations traitées ici',
    'Les questions, documents et réponses ne vont qu’au modèle installé sur cet ordinateur.',
  );
  fact(
    true,
    'Fenêtre sans accès à Internet',
    'L’interface ne peut contacter aucun serveur : toute tentative est bloquée et apparaît ci-dessus.',
  );
  fact(
    proof.encryption,
    'Chiffrement des données',
    proof.encryption
      ? 'Activé : fichiers illisibles sans la clé de cet ordinateur.'
      : 'Désactivé : activez-le plus bas.',
  );
  fact(
    !proof.online,
    'Recherche bibliographique en ligne',
    proof.online
      ? 'Activée : le texte de vos recherches part vers Crossref et OpenAlex.'
      : 'Désactivée.',
  );
  fact(
    true,
    'Mises à jour',
    proof.updates
      ? 'Vérifiées au démarrage : seule la liste publique des versions est lue.'
      : 'Vérification désactivée.',
  );
  fact(
    !proof.remote,
    'Accès depuis vos autres appareils',
    proof.remote
      ? `Activé sur le réseau local (${proof.devices} appareil(s) connu(s)).`
      : 'Désactivé.',
  );
}
// Échanges locaux par jour (barres) et connexions à Internet (points), sur 14 jours.
function renderProofChart(proof) {
  const NS = 'http://www.w3.org/2000/svg';
  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    days.push(d.toISOString().slice(0, 10));
  }
  const net = {};
  for (const e of proof.internet) net[e.at.slice(0, 10)] = (net[e.at.slice(0, 10)] || 0) + 1;
  const max = Math.max(1, ...days.map((d) => proof.conversations[d] || 0));
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 560 110');
  svg.setAttribute('role', 'img');
  svg.setAttribute(
    'aria-label',
    tr('Échanges avec le modèle local et connexions à Internet, 14 derniers jours'),
  );
  days.forEach((day, i) => {
    const x = 8 + i * 39.5;
    const h = Math.round(((proof.conversations[day] || 0) / max) * 70);
    const bar = document.createElementNS(NS, 'rect');
    Object.entries({
      x,
      y: 80 - h,
      width: 26,
      height: Math.max(h, 2),
      rx: 4,
      class: 'proof-bar',
    }).forEach(([k, v]) => bar.setAttribute(k, v));
    const title = document.createElementNS(NS, 'title');
    title.textContent = `${day} : ${proof.conversations[day] || 0} échange(s) avec le modèle local, ${net[day] || 0} connexion(s) à Internet`;
    bar.append(title);
    svg.append(bar);
    if (net[day]) {
      const dot = document.createElementNS(NS, 'circle');
      Object.entries({ cx: x + 13, cy: 94, r: 5, class: 'proof-dot' }).forEach(([k, v]) =>
        dot.setAttribute(k, v),
      );
      svg.append(dot);
    }
    if (i % 2 === 0 || i === 13) {
      const label = document.createElementNS(NS, 'text');
      Object.entries({ x: x + 13, y: 108, class: 'proof-label' }).forEach(([k, v]) =>
        label.setAttribute(k, v),
      );
      label.textContent = day.slice(8) + '/' + day.slice(5, 7);
      svg.append(label);
    }
  });
  const legend = element('p', 'proof-legend muted');
  legend.append(
    element('span', 'proof-key local', 'Échanges sur cet ordinateur'),
    element('span', 'proof-key net', 'Connexions à Internet'),
  );
  $('proof-chart').replaceChildren(svg, legend);
}
$('proof-refresh').onclick = guard(showProof);
$('proof-open').onclick = guard(() => window.localia.openDataFolder());
$('proof-clear').onclick = guard(async () => {
  if (!confirm('Effacer le journal des connexions ? Les données de Localia ne sont pas touchées.'))
    return;
  await window.localia.privacyProofClear();
  await showProof();
});
const securityState = {};
function renderSecuritySummary() {
  const list = $('security-summary');
  list.replaceChildren();
  const line = (ok, title, detail) => {
    const item = element('li', ok ? 'ok' : 'warn');
    item.append(element('strong', '', title), element('span', 'muted', detail));
    list.append(item);
  };
  line(
    true,
    'Stockage local',
    'Tout est enregistré dans le dossier de Localia, sur cet ordinateur.',
  );
  const encryption = securityState.encryption;
  if (encryption)
    line(
      encryption.enabled,
      'Chiffrement',
      encryption.enabled ? 'Activé' : 'Désactivé : vos données sont enregistrées en clair.',
    );
  const remote = securityState.remote;
  const online = settings.online?.bibliography;
  line(
    !remote?.enabled && !online,
    'Connexions autorisées',
    [
      remote?.enabled ? 'Accès depuis vos autres appareils activé' : 'Aucun autre appareil',
      online ? 'recherche bibliographique en ligne activée' : 'aucune recherche en ligne',
    ].join(' · '),
  );
  placeIcons(list);
}
$('settings-model').onchange = showSettings;
$('settings-form').onsubmit = guard(async (event) => {
  event.preventDefault();
  const name = $('settings-model').value;
  if (!name) return;
  const form = $('settings-form');
  const options = {};
  for (const field of OPTION_FIELDS)
    if (form.elements[field].value !== '') options[field] = form.elements[field].value;
  await saveModelSettings(name, {
    options,
    keepAlive: form.elements.keepAlive.value,
    think: form.elements.think.value,
    system: form.elements.system.value,
  });
  notice('');
  $('settings-status').textContent = `Réglages enregistrés pour ${name}.`;
});
$('settings-reset').onclick = guard(async () => {
  const name = $('settings-model').value;
  if (!name) return;
  await saveModelSettings(name, null);
  await showSettings();
  $('settings-status').textContent = `${name} utilise de nouveau ses valeurs d’origine.`;
});

// « Données sur ce Mac » : chiffrement des fichiers de Localia.
async function showPrivacy(status) {
  status ||= await window.localia.encryptionStatus();
  const parts = [];
  if (status.error) parts.push(`⚠ ${status.error}`);
  else if (status.enabled)
    parts.push(
      `✓ Chiffrement actif : ${status.encryptedFiles} fichier(s) sur ${status.files} chiffré(s).`,
    );
  else parts.push(`Chiffrement désactivé : ${status.files} fichier(s) enregistré(s) en clair.`);
  if (status.fileVault === true) parts.push('FileVault est activé sur ce Mac.');
  // Hors macOS : état du chiffrement du disque inconnu (null), rien n'est affiché.
  if (status.fileVault === false)
    parts.push('FileVault est désactivé : le reste du disque n’est pas chiffré.');
  if (!status.keychain && !status.enabled)
    parts.push(`Chiffrement impossible : ${status.keystore} est indisponible.`);
  $('privacy-status').textContent = localText(parts.join(' '));
  const toggle = $('encryption-toggle');
  toggle.textContent = status.enabled ? 'Désactiver le chiffrement' : 'Chiffrer mes données';
  toggle.className = status.enabled ? '' : 'primary';
  toggle.disabled = (!status.enabled && !status.keychain) || (status.enabled && !status.unlocked);
  $('encryption-export').hidden = !status.unlocked;
  $('encryption-import').hidden = !status.enabled;
  securityState.encryption = status;
  renderSecuritySummary();
}
$('encryption-toggle').onclick = guard(async () => {
  const status = await window.localia.encryptionStatus();
  if (
    status.enabled &&
    !confirm(
      'Déchiffrer toutes les données de Localia ? Elles seront de nouveau lisibles en clair.',
    )
  )
    return;
  $('privacy-status').textContent = status.enabled ? 'Déchiffrement…' : 'Chiffrement…';
  const next = status.enabled
    ? await window.localia.encryptionDisable()
    : await window.localia.encryptionEnable();
  await showPrivacy(next);
  if (next.enabled)
    notice(
      localText(
        'Données chiffrées. Exportez maintenant la clé de secours (Confidentialité et sécurité → Données sur ce Mac) et gardez-la hors de ce Mac.',
      ),
    );
});
$('encryption-export').onclick = guard(async () => {
  const name = await window.localia.encryptionExportKey();
  if (name) notice(`Clé de secours enregistrée dans « ${name} ». Gardez-la hors de ce Mac.`);
});
$('encryption-import').onclick = guard(async () => {
  const status = await window.localia.encryptionImportKey();
  if (!status) return;
  await showPrivacy(status);
  notice('Clé de secours acceptée : rechargement de vos données…');
});

// « Accès depuis vos autres appareils » : serveur, adresses et QR codes, appareils connectés.
async function showRemote(status) {
  status ||= await window.localia.remoteStatus();
  securityState.remote = status;
  renderSecuritySummary();
  $('remote-enabled').checked = status.enabled;
  $('remote-reset').hidden = !status.running;
  $('remote-status').textContent = status.error
    ? `⚠ ${status.error}`
    : !status.enabled
      ? 'Désactivé : aucun autre appareil ne peut se connecter.'
      : !status.running
        ? 'Démarrage…'
        : status.addresses.length
          ? `Actif sur le port ${status.port}. Scannez un QR code avec l’appareil à connecter.`
          : 'Actif, mais ce Mac n’est relié à aucun réseau local ni à Tailscale.';
  const box = $('remote-addresses');
  box.replaceChildren();
  for (const a of status.addresses) {
    const card = element('figure', 'remote-card');
    const img = document.createElement('img');
    img.src = a.qr;
    img.alt = `QR code de connexion (${a.kind === 'tailscale' ? 'Tailscale' : 'réseau local'})`;
    card.append(
      img,
      element(
        'figcaption',
        '',
        `${a.kind === 'tailscale' ? 'Tailscale (depuis l’extérieur)' : 'Réseau local (même Wi-Fi)'} · ${a.url}`,
      ),
    );
    box.append(card);
  }
  const devices = $('remote-devices');
  devices.replaceChildren();
  if (status.running && status.devices.length) {
    devices.append(element('strong', '', 'Appareils connectés récemment'));
    const list = element('ul', 'muted');
    for (const d of status.devices)
      list.append(
        element(
          'li',
          '',
          `${d.ip.replace(/^::ffff:/, '')} · ${deviceName(d.userAgent)} · ${new Date(d.lastSeen).toLocaleString('fr-FR')}`,
        ),
      );
    devices.append(list);
  }
}
const deviceName = (agent) =>
  /iphone/i.test(agent)
    ? 'iPhone'
    : /ipad/i.test(agent)
      ? 'iPad'
      : /android/i.test(agent)
        ? 'Android'
        : /windows/i.test(agent)
          ? 'Windows'
          : /mac os/i.test(agent)
            ? 'Mac'
            : /linux/i.test(agent)
              ? 'Linux'
              : 'navigateur';
$('remote-enabled').onchange = guard(async () => {
  $('remote-status').textContent = $('remote-enabled').checked ? 'Démarrage…' : 'Arrêt…';
  const status = await window.localia.remoteEnable($('remote-enabled').checked);
  // Réglages relus : l'option est enregistrée par le processus principal.
  settings = await window.localia.loadSettings();
  await showRemote(status);
});
$('remote-reset').onclick = guard(async () => {
  if (!confirm('Changer la clé ? Tous les appareils connectés devront scanner le nouveau QR code.'))
    return;
  await showRemote(await window.localia.remoteReset());
});

// Anonymisation : mots toujours masqués avant l'envoi au modèle.
function showMaskWords() {
  $('mask-words').value = (settings.maskWords || []).join('\n');
}
$('mask-save').onclick = guard(async () => {
  const maskWords = $('mask-words')
    .value.split('\n')
    .map((w) => w.trim())
    .filter(Boolean);
  settings = await window.localia.saveSettings({ ...settings, maskWords });
  showMaskWords();
  $('mask-status').textContent = `${settings.maskWords?.length || 0} mot(s) masqué(s).`;
});
$('settings-tab').addEventListener('click', showMaskWords);
