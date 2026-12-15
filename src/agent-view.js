// Fenêtre « Agir » : demande écrite ou dictée → plan d'actions du modèle (catalogue fermé de
// agent-actions.js) → actions sans effet durable faites tout de suite, les autres après un clic.
// Ouverte par le bouton « Agir », la palette ou le raccourci global (⌥ Espace).
const AGENT_EXAMPLES = [
  'Rappelle-moi d’appeler la banque demain à 9 h',
  'Ajoute une réunion d’équipe jeudi à 14 h',
  'Prépare un mail pour reporter le rendez-vous de vendredi',
  'Retrouve mes factures de novembre',
];
let agentPlan = null; // { request, model, steps: [{ action, risk, state, error, files }] }
let agentPlanning = false;
let agentSystem = 'darwin'; // système de « Agir » (darwin, win32, linux)

function fillAgentModels() {
  const select = $('agent-model');
  const previous = select.value;
  // Modèles d'embeddings (recherche par le sens) : ils ne savent pas répondre.
  const usable = models.filter(
    (m) => !/embed|(^|[/:-])bge-|minilm|(^|[/:-])e5-|gte-|paraphrase-/i.test(m.name),
  );
  select.replaceChildren(...usable.map((m) => new Option(m.name, m.name)));
  if (usable.some((m) => m.name === previous)) select.value = previous;
  else if (installed(settings.agentModel)) select.value = settings.agentModel;
  else if (installed(settings.lastModel)) select.value = settings.lastModel;
}
modelListeners.push(fillAgentModels);

async function openAgent(request = '') {
  const dialog = $('agent-dialog');
  fillAgentModels();
  const [shortcut, platform] = await Promise.all([
    window.localia.agentShortcut(),
    window.localia.agentPlatform(),
  ]);
  agentSystem = platform;
  const mac = platform === 'darwin';
  $('agent-shortcut-hint').hidden = !shortcut;
  if (shortcut)
    $('agent-shortcut-hint').textContent = shortcut
      .replace('Control', mac ? '⌃' : 'Ctrl')
      .replace('Alt', mac ? '⌥' : 'Alt')
      .replace('Shift', mac ? '⇧' : isEnglish() ? 'Shift' : 'Maj')
      .replace('Space', isEnglish() ? 'Space' : 'Espace')
      .replaceAll('+', mac ? ' ' : ' + ');
  // macOS : Raccourcis de l'app Raccourcis ; Windows, Linux : actions personnalisées (scripts).
  $('agent-shortcuts').hidden = !['darwin', 'win32', 'linux'].includes(platform);
  $('agent-shortcuts-intro-mac').hidden = !mac;
  $('agent-shortcuts-intro-other').hidden = mac;
  $('agent-scripts-tools').hidden = mac;
  if (!(await window.localia.agentAvailable()))
    $('agent-status').textContent = tr(
      'Les actions sur l’ordinateur ne sont pas disponibles sur ce système.',
    );
  if (request) $('agent-request').value = request;
  if (!dialog.open) dialog.showModal();
  $('agent-request').focus();
  renderAgentJournal();
  renderAgentShortcuts();
}

// Raccourcis macOS : liste de l'app Raccourcis, cases cochées = proposés au modèle.
async function renderAgentShortcuts() {
  const { list, error } = await window.localia.agentShortcuts();
  const allowed = list.filter((s) => s.allowed).length;
  const mac = agentSystem === 'darwin';
  $('agent-shortcuts').querySelector('summary').textContent = `${tr(
    mac ? 'Raccourcis macOS' : 'Actions personnalisées',
  )} (${isEnglish() ? `${allowed} allowed` : `${allowed} autorisé${allowed > 1 ? 's' : ''}`})`;
  const items = list.map((shortcut) => {
    const li = document.createElement('li');
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = shortcut.allowed;
    box.dataset.id = shortcut.id;
    box.onchange = guard(async () => {
      const ids = [...$('agent-shortcuts-list').querySelectorAll('input:checked')].map(
        (b) => b.dataset.id,
      );
      settings = await window.localia.saveSettings({ ...settings, agentShortcuts: ids });
      renderAgentShortcuts();
    });
    label.append(box, ` ${shortcut.name}`);
    li.append(label);
    // Windows, Linux : retirer la copie du script.
    if (!mac) {
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'ghost';
      remove.textContent = tr('Retirer');
      remove.onclick = guard(async () => {
        settings = await window.localia.agentScriptRemove(shortcut.id);
        renderAgentShortcuts();
      });
      li.append(remove);
    }
    return li;
  });
  if (!list.length) {
    const li = document.createElement('li');
    li.className = 'muted';
    li.textContent =
      error ||
      tr(
        mac
          ? 'Aucun raccourci dans l’app Raccourcis. Créez-en un, puis rouvrez cette fenêtre.'
          : 'Aucune action personnalisée : ajoutez un script.',
      );
    items.push(li);
  }
  $('agent-shortcuts-list').replaceChildren(...items);
}

$('agent-script-add').onclick = guard(async () => {
  const added = await window.localia.agentScriptAdd();
  if (!added) return;
  // Un script ajouté est coché d'office : l'utilisateur vient de le choisir.
  settings = await window.localia.saveSettings({
    ...settings,
    agentShortcuts: [...new Set([...(settings.agentShortcuts || []), added.id])],
  });
  renderAgentShortcuts();
});
$('agent-scripts-open').onclick = guard(() => window.localia.agentScriptsOpen());

$('agent-examples').replaceChildren(
  ...AGENT_EXAMPLES.map((text) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chip';
    chip.textContent = tr(text);
    chip.onclick = () => {
      $('agent-request').value = chip.textContent;
      $('agent-request').focus();
    };
    return chip;
  }),
);

function setAgentPlanning(value) {
  agentPlanning = value;
  $('agent-propose').disabled = value;
  $('agent-stop').hidden = !value;
}

// Une étape du plan : phrase, état, bouton « Faire » pour les actions qui demandent un accord,
// fichiers trouvés pour une recherche.
function agentStepNode(step) {
  const li = document.createElement('li');
  li.className = `agent-step ${step.state}`;
  li.dataset.type = step.action.type;
  const icon = document.createElement('i');
  icon.dataset.icon = AGENT_ACTIONS[step.action.type].icon;
  const text = document.createElement('span');
  text.className = 'agent-step-text';
  text.textContent = describeAgentAction(step.action, isEnglish() ? 'en' : 'fr', agentSystem);
  const state = document.createElement('span');
  state.className = 'agent-step-state';
  state.textContent = tr(
    {
      attente: 'À valider',
      cours: 'En cours…',
      fait: 'Fait',
      echec: 'Échec',
      ignore: 'Ignoré',
    }[step.state],
  );
  li.append(icon, text, state);
  if (step.state === 'attente') {
    const run = document.createElement('button');
    run.type = 'button';
    run.className = 'primary';
    run.textContent = tr('Faire');
    run.onclick = guard(() => runAgentStep(step));
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.textContent = tr('Ignorer');
    skip.onclick = () => {
      step.state = 'ignore';
      renderAgentPlan();
    };
    li.append(run, skip);
  }
  // Détails de l'action (texte d'une note, d'un courriel) à relire avant de valider.
  const body = step.action.body || step.action.notes;
  if (body) {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = tr('Relire le texte');
    const pre = document.createElement('pre');
    pre.textContent = body;
    details.append(summary, pre);
    li.append(details);
  }
  if (step.error) {
    const error = document.createElement('p');
    error.className = 'agent-step-error';
    error.textContent = step.error;
    li.append(error);
  }
  // Texte renvoyé par un raccourci.
  if (step.output) {
    const pre = document.createElement('pre');
    pre.className = 'agent-output';
    pre.textContent = step.output;
    li.append(pre);
  }
  if (step.files) {
    const list = document.createElement('ul');
    list.className = 'agent-files';
    if (!step.files.length) {
      const none = document.createElement('li');
      none.className = 'muted';
      none.textContent = tr('Aucun fichier trouvé.');
      list.append(none);
    }
    for (const file of step.files) {
      const item = document.createElement('li');
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'link';
      open.textContent = file.name;
      open.title = file.path;
      open.onclick = guard(() => window.localia.agentOpenFile(file.path));
      const where = document.createElement('span');
      where.className = 'muted';
      where.textContent = file.folder;
      item.append(open, where);
      list.append(item);
    }
    li.append(list);
  }
  placeIcons(li);
  return li;
}

function renderAgentPlan() {
  const box = $('agent-plan');
  box.hidden = !agentPlan;
  if (!agentPlan) return;
  $('agent-summary').textContent = agentPlan.summary;
  $('agent-steps').replaceChildren(...agentPlan.steps.map(agentStepNode));
  $('agent-refused').hidden = !agentPlan.refused.length;
  $('agent-refused').replaceChildren(
    ...agentPlan.refused.map((text) => {
      const li = document.createElement('li');
      li.textContent = `${tr('Refusé par Localia')} : ${text}`;
      return li;
    }),
  );
  $('agent-run-all').hidden = agentPlan.steps.filter((s) => s.state === 'attente').length < 2;
}

async function runAgentStep(step) {
  if (step.state === 'cours' || step.state === 'fait') return;
  step.state = 'cours';
  step.error = null;
  renderAgentPlan();
  try {
    const result = await window.localia.agentExecute({
      action: step.action,
      request: agentPlan.request,
      model: agentPlan.model,
    });
    step.state = 'fait';
    if (result?.files) step.files = result.files;
    if (result?.output) step.output = result.output + (result.truncated ? '\n…' : '');
    // Windows, Linux : où est le fichier créé, ce qu'il reste à faire (confirmer, envoyer).
    if (result?.note) step.output = result.note;
  } catch (error) {
    step.state = 'echec';
    step.error = String(error.message || error).replace(
      /^Error invoking remote method '[^']+': (Error: )?/,
      '',
    );
  }
  renderAgentPlan();
  renderAgentJournal();
}

$('agent-form').onsubmit = guard(async (event) => {
  event.preventDefault();
  const request = $('agent-request').value.trim();
  const model = $('agent-model').value;
  if (!request || agentPlanning) return;
  if (!model) throw new Error(tr('Aucun modèle installé.'));
  agentPlan = null;
  renderAgentPlan();
  setAgentPlanning(true);
  $('agent-status').textContent = tr('Le modèle prépare les actions…');
  let result;
  try {
    result = await window.localia.run('agent', { model, request });
  } catch (error) {
    $('agent-status').textContent = String(error.message || error).replace(
      /^Error invoking remote method '[^']+': (Error: )?/,
      '',
    );
    return;
  } finally {
    setAgentPlanning(false);
  }
  if (result.cancelled) {
    $('agent-status').textContent = tr('Arrêté.');
    return;
  }
  if (settings.agentModel !== model)
    settings = await window.localia.saveSettings({ ...settings, agentModel: model });
  const parsed = parseAgentPlan(result.text);
  if (!parsed) {
    $('agent-status').textContent = tr(
      'Le modèle n’a pas proposé d’actions lisibles. Reformulez la demande ou essayez un autre modèle.',
    );
    return;
  }
  agentPlan = {
    request,
    model,
    summary: parsed.summary,
    refused: parsed.refused,
    steps: parsed.actions.map((c) => ({
      action: c.action,
      risk: c.risk,
      state: c.risk === 'sur' ? 'cours' : 'attente',
    })),
  };
  $('agent-status').textContent = agentPlan.steps.length
    ? ''
    : tr(
        'Aucune action proposée : cette demande sort de ce que Localia sait faire sur l’ordinateur.',
      );
  renderAgentPlan();
  // Actions sans effet durable (ouvrir, chercher, volume) : faites tout de suite, dans l'ordre.
  for (const step of agentPlan.steps.filter((s) => s.risk === 'sur')) {
    step.state = 'attente';
    await runAgentStep(step);
  }
});

$('agent-run-all').onclick = guard(async () => {
  for (const step of agentPlan.steps.filter((s) => s.state === 'attente')) await runAgentStep(step);
});
$('agent-stop').onclick = guard(() => window.localia.cancel('agent'));
$('agent-close').onclick = () => $('agent-dialog').close();
$('agent-tab').onclick = guard(() => openAgent());
$('simple-agent').onclick = guard(() => openAgent());
$('agent-dictate').onclick = guard(dictateInto('agent-dictate', 'agent-request', 'agent-status'));
// ⌘ Entrée : préparer sans quitter le clavier.
$('agent-request').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
    event.preventDefault();
    $('agent-form').requestSubmit();
  }
});

async function renderAgentJournal() {
  const entries = await window.localia.agentJournal();
  $('agent-journal').querySelector('summary').textContent =
    `${tr('Journal des actions')} (${entries.length})`;
  $('agent-journal-clear').hidden = !entries.length;
  $('agent-journal-list').replaceChildren(
    ...entries.slice(0, 30).map((entry) => {
      const li = document.createElement('li');
      li.className = entry.ok ? 'ok' : 'echec';
      const when = document.createElement('time');
      when.dateTime = entry.at;
      when.textContent = new Date(entry.at).toLocaleString(isEnglish() ? 'en-GB' : 'fr-FR', {
        dateStyle: 'short',
        timeStyle: 'short',
      });
      const what = document.createElement('span');
      // Étape de pilotage (étape 3) : phrase enregistrée telle quelle.
      const action = entry.text ? null : checkAgentAction(entry.action || {}).action;
      what.textContent = `${entry.text || (action ? describeAgentAction(action, isEnglish() ? 'en' : 'fr') : '?')}${entry.ok ? '' : ` — ${entry.error}`}`;
      li.append(when, what);
      return li;
    }),
  );
}
$('agent-journal-clear').onclick = guard(async () => {
  await window.localia.agentJournalClear();
  renderAgentJournal();
});

// Raccourci global : le processus principal a ramené Localia au premier plan.
window.localia.onProgress(({ kind }) => {
  if (kind === 'agent-open') openAgent().catch(() => {});
});
