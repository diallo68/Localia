// Palette de commandes (⌘K ou Ctrl+K) et raccourcis clavier, comme dans ChatGPT, Claude ou
// Linear : une seule zone de recherche pour retrouver une conversation (titre ou contenu), un
// projet, une page ou une action. Rien n'est envoyé ailleurs : la recherche se fait ici.
const MOD = ON_MAC ? '⌘' : 'Ctrl+';
let paletteItems = [];
let paletteIndex = 0;
let paletteReturn = null;

// Actions et pages proposées, dans l'ordre d'affichage quand la recherche est vide.
function paletteActions() {
  const page = (label, icon, id, extra = '') => ({
    group: 'Aller à',
    label,
    icon,
    hint: extra,
    run: () => $(id).click(),
    hidden: () => $(id).hidden,
  });
  return [
    {
      group: 'Actions',
      label: 'Nouvelle conversation',
      icon: 'plus',
      hint: MOD + 'N',
      run: () => $('new').click(),
    },
    {
      group: 'Actions',
      label: 'Joindre un document à une nouvelle conversation',
      icon: 'paperclip',
      run: () => {
        $('new').click();
        $('attach').click();
      },
    },
    {
      group: 'Actions',
      label: 'Nouveau projet',
      icon: 'folder',
      run: () => {
        $('projects-tab').click();
        $('project-name')?.focus();
      },
    },
    {
      group: 'Actions',
      label: 'Changer de modèle',
      icon: 'cube',
      run: () =>
        typeof openModelPicker === 'function' ? openModelPicker() : $('models-tab').click(),
    },
    {
      group: 'Actions',
      label: 'Changer de métier',
      icon: 'grid',
      run: () => $('metier-switch').click(),
    },
    {
      group: 'Actions',
      label: settings.mode === 'avance' ? 'Passer en mode simple' : 'Passer en mode avancé',
      icon: 'settings',
      run: () => $('mode-switch').click(),
    },
    {
      group: 'Actions',
      label: settings.lang === 'en' ? 'Interface en français' : 'Interface en anglais',
      icon: 'message',
      run: () =>
        document.querySelector(`[data-lang="${settings.lang === 'en' ? 'fr' : 'en'}"]`)?.click(),
    },
    {
      group: 'Actions',
      label: 'Agir sur l’ordinateur (rappel, agenda, mail, fichiers)',
      icon: 'bolt',
      hint: '⌥ Espace',
      run: () => openAgent(),
    },
    {
      group: 'Actions',
      label: 'Contraste élevé (activer ou désactiver)',
      icon: 'bulb',
      run: () => $('contrast-toggle').click(),
    },
    page('Accueil', 'home', 'home-tab', MOD + '1'),
    page('Conversations', 'message', 'chat-tab', MOD + '2'),
    page('Projets', 'folder', 'projects-tab', MOD + '3'),
    page('Rechercher dans tout le contenu', 'search', 'search-tab', MOD + '⇧F'),
    page('Automatisations', 'routine', 'routines-tab'),
    page('Bibliographie', 'book', 'bibliography-tab'),
    page('Compétences', 'bulb', 'skills-tab'),
    page('Fichiers', 'file', 'files-tab'),
    page('Bibliothèque de modèles', 'cube', 'models-tab'),
    page('Réglages des modèles', 'settings', 'settings-tab', MOD + ','),
    page('Benchmark', 'chart', 'bench-nav'),
    page('Votre ordinateur', 'monitor', 'performance-tab'),
    page('Confidentialité et sécurité', 'shield', 'security-tab'),
    page('Guide de démarrage', 'help', 'guide-tab'),
  ];
}

function paletteResults(query) {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const matches = (text) => words.every((w) => fold(text).includes(w));
  const visible = (item) => !item.hidden?.();
  const actions = paletteActions()
    .filter(visible)
    .filter((a) => !words.length || matches(tr(a.label)) || matches(a.label));
  // Conversations : titre d'abord, puis contenu ; épinglées et récentes en tête.
  const sorted =
    typeof groupedHistory === 'function' ? groupedHistory(conversations) : conversations;
  const byTitle = sorted.filter((c) => words.length && matches(c.title));
  const byContent = sorted.filter(
    (c) => words.length && !byTitle.includes(c) && matchesSearch(c, words),
  );
  const recent = words.length ? [] : sorted.slice(0, 5);
  const conversationItems = [...byTitle, ...byContent, ...recent].slice(0, 8).map((c) => ({
    group: words.length ? 'Conversations' : 'Conversations récentes',
    label: c.title,
    icon: c.pinned ? 'pin' : 'message',
    hint: byContent.includes(c) ? tr('dans le texte') : shortDate(c.updatedAt),
    raw: true,
    run: () => document.querySelector(`#history button[data-id="${CSS.escape(c.id)}"]`)?.click(),
  }));
  const projectItems = projects
    .filter((p) => (words.length ? matches(p.name) : false))
    .slice(0, 5)
    .map((p) => ({
      group: 'Projets',
      label: p.name,
      icon: 'folder',
      raw: true,
      run: () => {
        openProjectId = p.id;
        $('projects-tab').click();
      },
    }));
  // Recherche dans tout le contenu (conversations, notes, texte des documents) avec ces mots.
  const everywhere = words.length
    ? [
        {
          group: 'Rechercher partout',
          label: `${tr('Rechercher')} « ${query.trim()} » ${tr('dans les conversations, notes et documents')}`,
          icon: 'search',
          raw: true,
          run: () => openSearch(query.trim()),
        },
      ]
    : [];
  // Recherche vide : actions et récentes d'abord ; sinon, contenu d'abord.
  return words.length
    ? [...conversationItems, ...projectItems, ...actions, ...everywhere]
    : [
        ...actions.filter((a) => a.group === 'Actions'),
        ...conversationItems,
        ...actions.filter((a) => a.group !== 'Actions'),
      ];
}

function renderPalette() {
  const list = $('palette-list');
  list.replaceChildren();
  paletteItems = paletteResults($('palette-input').value);
  paletteIndex = Math.min(paletteIndex, Math.max(paletteItems.length - 1, 0));
  if (!paletteItems.length) {
    list.append(element('li', 'palette-empty', tr('Aucun résultat.')));
    $('palette-input').removeAttribute('aria-activedescendant');
    return;
  }
  let group = null;
  paletteItems.forEach((item, i) => {
    if (item.group !== group) {
      group = item.group;
      const head = element('li', 'palette-group', tr(group));
      head.setAttribute('role', 'presentation');
      list.append(head);
    }
    const row = element('li', 'palette-item');
    row.id = 'palette-item-' + i;
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', String(i === paletteIndex));
    const label = element('span', '', item.raw ? item.label : tr(item.label));
    row.append(iconNode(item.icon), label);
    if (item.hint) row.append(element('small', '', item.hint));
    row.onmousemove = () => {
      if (paletteIndex !== i) {
        paletteIndex = i;
        markPalette();
      }
    };
    row.onclick = () => runPalette(i);
    list.append(row);
  });
  markPalette();
}
function markPalette() {
  for (const row of $('palette-list').querySelectorAll('.palette-item'))
    row.setAttribute('aria-selected', String(row.id === 'palette-item-' + paletteIndex));
  const active = $('palette-item-' + paletteIndex);
  if (active) {
    $('palette-input').setAttribute('aria-activedescendant', active.id);
    active.scrollIntoView({ block: 'nearest' });
  }
}
function openPalette() {
  if (!$('metier-view').hidden) return;
  paletteReturn = document.activeElement;
  $('palette').hidden = false;
  $('palette-input').value = '';
  paletteIndex = 0;
  renderPalette();
  $('palette-input').focus();
}
function closePalette() {
  $('palette').hidden = true;
  paletteReturn?.focus?.();
  paletteReturn = null;
}
function runPalette(i) {
  const item = paletteItems[i];
  if (!item) return;
  paletteReturn = null;
  closePalette();
  guard(async () => item.run())();
}
$('palette-open').onclick = openPalette;
$('palette-input').oninput = () => {
  paletteIndex = 0;
  renderPalette();
};
$('palette-input').onkeydown = (event) => {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    paletteIndex = (paletteIndex + step + paletteItems.length) % Math.max(paletteItems.length, 1);
    markPalette();
  } else if (event.key === 'Enter') {
    event.preventDefault();
    runPalette(paletteIndex);
  }
};
$('palette').onclick = (event) => {
  if (event.target === $('palette')) closePalette();
};

// Raccourcis clavier de toute la fenêtre.
document.addEventListener('keydown', (event) => {
  const mod = ON_MAC ? event.metaKey : event.ctrlKey;
  if (event.key === 'Escape') {
    if (!$('palette').hidden) {
      event.preventDefault();
      return closePalette();
    }
    // Échap pendant une réponse : l'arrête (comme ChatGPT et Claude).
    if (chatting && !$('stop').hidden) {
      event.preventDefault();
      return $('stop').click();
    }
    return;
  }
  if (!mod || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key === 'k') {
    event.preventDefault();
    return $('palette').hidden ? openPalette() : closePalette();
  }
  if (!$('palette').hidden || !$('metier-view').hidden) return;
  if (key === 'n' && !event.shiftKey) {
    event.preventDefault();
    if (!$('new').disabled) {
      $('new').click();
      $('prompt').focus();
    }
  } else if (key === '.' && chatting) {
    event.preventDefault();
    $('stop').click();
  } else if (key === ',') {
    event.preventDefault();
    $('settings-tab').click();
  } else if (['1', '2', '3'].includes(key) && document.body.dataset.mode !== 'simple') {
    event.preventDefault();
    $(['home-tab', 'chat-tab', 'projects-tab'][Number(key) - 1]).click();
  }
});

// Bouton « aller en bas » : visible quand on remonte loin dans une conversation.
$('messages').addEventListener(
  'scroll',
  () => {
    const box = $('messages');
    $('scroll-bottom').hidden = box.scrollHeight - box.scrollTop - box.clientHeight < 240;
  },
  { passive: true },
);
$('scroll-bottom').onclick = () => {
  const box = $('messages');
  box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
};
