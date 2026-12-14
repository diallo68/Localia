// Panneau de la conversation, en trois onglets : Réglages (projet, tâche, modèle, moteur),
// Sources (document joint et toutes les sources citées dans la conversation, avec leur état) et
// Projet (objectif, échéance et étapes à cocher du projet choisi).
const CHAT_TABS = ['settings', 'sources', 'project'];
let chatTab = 'settings';

function showChatTab(name) {
  chatTab = CHAT_TABS.includes(name) ? name : 'settings';
  for (const tab of CHAT_TABS) {
    $(`chat-tab-${tab}`).setAttribute('aria-selected', String(tab === chatTab));
    $(`chat-tab-${tab}`).tabIndex = tab === chatTab ? 0 : -1;
    $(`chat-pane-${tab}`).hidden = tab !== chatTab;
  }
  if (chatTab === 'sources') renderChatSources();
  if (chatTab === 'project') renderChatPlan();
}
for (const tab of CHAT_TABS) $(`chat-tab-${tab}`).onclick = () => showChatTab(tab);
// Flèches gauche et droite entre les onglets, comme dans une barre d'onglets classique.
$('chat-tab-settings').parentElement.addEventListener('keydown', (event) => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const next = CHAT_TABS[(CHAT_TABS.indexOf(chatTab) + step + 3) % 3];
  showChatTab(next);
  $(`chat-tab-${next}`).focus();
});

function chatPaneEmpty(pane, title, text) {
  const box = element('div', 'chat-pane-empty');
  box.append(element('strong', '', title), element('p', 'muted', text));
  pane.append(box);
}

// Sources : relevées dans les réponses affichées, numérotées par réponse.
function renderChatSources() {
  const pane = $('chat-pane-sources');
  const lines = [...$('messages').querySelectorAll('.sources li.source[data-n]')];
  $('chat-sources-count').textContent = lines.length ? String(lines.length) : '';
  if (chatTab !== 'sources') return;
  pane.replaceChildren();
  if (!$('attachment').hidden) {
    const doc = element('div', 'chat-pane-doc');
    doc.append(
      element('span', 'chat-pane-label', 'Document joint'),
      element('strong', '', $('attachment-name').textContent),
      element('small', 'muted', $('attachment-info').textContent),
    );
    pane.append(doc);
  }
  if (!lines.length) {
    chatPaneEmpty(
      pane,
      'Aucune source citée pour l’instant.',
      'Joignez un document ou choisissez un projet avec des documents : les passages cités dans les réponses s’affichent ici, avec leur vérification.',
    );
    return;
  }
  const ok = lines.filter(
    (li) => li.classList.contains('ok') || li.classList.contains('info'),
  ).length;
  pane.append(
    element(
      'p',
      'chat-pane-label',
      `${lines.length} source(s) citée(s) · ${ok} confirmée(s), ${lines.length - ok} à vérifier`,
    ),
  );
  const list = element('ol', 'chat-source-list');
  for (const line of lines) {
    const item = element(
      'li',
      'chat-source ' + [...line.classList].filter((c) => c !== 'source' && c !== 'flash').join(' '),
    );
    const button = element('button', '');
    button.type = 'button';
    button.append(
      element('span', 'source-number', line.dataset.n),
      element(
        'span',
        'chat-source-where',
        line.querySelector('.source-body strong')?.textContent || '',
      ),
      element('small', 'muted', line.querySelector('.source-state')?.textContent || ''),
    );
    const claim = line.querySelector('.source-claim')?.textContent;
    if (claim) button.append(element('span', 'chat-source-claim', claim));
    // Clic : la source dans sa réponse, mise en évidence.
    button.onclick = () => {
      const panel = line.closest('details');
      if (panel) panel.open = true;
      line.scrollIntoView({ block: 'center', behavior: 'smooth' });
      line.classList.remove('flash');
      void line.offsetWidth;
      line.classList.add('flash');
    };
    item.append(button);
    list.append(item);
  }
  pane.append(list);
}
let chatSourcesTimer = null;
new MutationObserver(() => {
  clearTimeout(chatSourcesTimer);
  chatSourcesTimer = setTimeout(renderChatSources, 300);
}).observe($('messages'), { childList: true, subtree: true });
new MutationObserver(() => renderChatSources()).observe($('attachment'), {
  attributes: true,
  attributeFilter: ['hidden'],
});

// Projet : le cadre du projet choisi pour la conversation, étapes cochables sur place.
function renderChatPlan() {
  if (chatTab !== 'project') return;
  // Le cadre du projet (objectif, étapes, décision) ; ses documents, plus bas, sont affichés par
  // renderChatProject (accueil-view.js).
  const pane = $('chat-project-plan');
  pane.replaceChildren();
  const project = projectById($('project').value);
  if (!project) {
    chatPaneEmpty(
      pane,
      'Aucun projet pour cette conversation.',
      'Un projet garde l’objectif, les étapes, les décisions et les documents : Localia s’en sert pour chaque réponse.',
    );
    const pick = element('button', '', 'Choisir un projet');
    pick.type = 'button';
    pick.onclick = () => {
      showChatTab('settings');
      $('project').focus();
    };
    pane.append(pick);
    return;
  }
  pane.append(element('h3', 'chat-pane-title', project.name));
  if (project.objective) {
    const goal = element('div', 'chat-pane-doc');
    goal.append(
      element('span', 'chat-pane-label', 'Objectif'),
      element('p', '', project.objective),
    );
    pane.append(goal);
  }
  const due = dueText(project.dueDate);
  if (due) pane.append(element('p', 'plan-due ' + due.level, due.text));
  const steps = project.steps || [];
  const done = steps.filter((st) => st.done).length;
  if (steps.length) {
    pane.append(element('span', 'chat-pane-label', `Étapes : ${done}/${steps.length}`));
    const bar = element('div', 'chat-progress');
    const fill = element('span', '');
    fill.style.width = Math.round((done / steps.length) * 100) + '%';
    bar.append(fill);
    pane.append(bar);
    const list = element('ul', 'chat-steps');
    for (const st of steps) {
      const li = element('li', st.done ? 'done' : '');
      const label = element('label', 'check');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = st.done;
      box.onchange = guard(async () => {
        // Le projet est relu par son identifiant : la liste est remplacée à chaque sauvegarde.
        const step = projectById(project.id)?.steps?.find((x) => x.id === st.id);
        if (!step) return;
        step.done = box.checked;
        step.doneAt = box.checked ? new Date().toISOString() : undefined;
        await persistProjects();
      });
      label.append(box, document.createTextNode(' ' + st.text));
      li.append(label);
      list.append(li);
    }
    pane.append(list);
  } else
    pane.append(
      element('p', 'muted', 'Pas encore d’étapes : ajoutez-les depuis la page du projet.'),
    );
  const decisions = project.decisions || [];
  if (decisions.length) {
    pane.append(element('span', 'chat-pane-label', 'Dernière décision'));
    pane.append(element('p', 'chat-pane-decision', decisions.at(-1).text));
  }
}
$('project').addEventListener('change', renderChatPlan);
