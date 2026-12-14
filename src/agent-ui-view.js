// « Agir », étape 3 (expérimental) : pilotage d'une application, une étape à la fois.
// Boucle : lecture de la fenêtre + question au modèle (processus principal) → étape vérifiée,
// affichée → clic « Faire » → exécution → étape suivante. Échap ou « Arrêter » arrête tout.
let uiRun = null; // { session, model, steps: [{ text, state, sensitive }] }
const uiLang = () => (isEnglish() ? 'en' : 'fr');
const uiErrorText = (error) =>
  String(error?.message || error).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

async function renderAgentUi() {
  const status = await window.localia.agentUiStatus();
  $('agent-ui').hidden = !status.available;
  $('agent-ui-enabled').checked = status.enabled;
  $('agent-ui-access').hidden = !status.enabled || status.trusted;
  $('agent-ui-controls').hidden = !status.enabled || !status.trusted;
  if (status.enabled && status.trusted && !$('agent-ui-app').options.length) await fillUiApps();
}

async function fillUiApps() {
  const select = $('agent-ui-app');
  const previous = select.value || settings.agentUiApp;
  const apps = await window.localia.agentUiApps();
  select.replaceChildren(...apps.map((name) => new Option(name, name)));
  if (apps.includes(previous)) select.value = previous;
}

function renderUiSteps() {
  const steps = uiRun?.steps || [];
  $('agent-ui-steps').replaceChildren(
    ...steps.map((step) => {
      const li = document.createElement('li');
      li.className = `agent-step ${step.state}${step.sensitive ? ' sensible' : ''}`;
      const icon = document.createElement('i');
      icon.dataset.icon =
        { fait: 'check', echec: 'refresh', fin: 'check', question: 'question' }[step.state] ||
        'arrow';
      const text = document.createElement('span');
      text.className = 'agent-step-text';
      text.textContent = step.text;
      const state = document.createElement('span');
      state.className = 'agent-step-state';
      state.textContent = tr(
        {
          attente: step.sensitive ? 'Action sensible : vérifiez' : 'À valider',
          cours: 'En cours…',
          fait: 'Fait',
          echec: 'Échec',
          fin: 'Terminé',
          question: 'Question',
        }[step.state] || '',
      );
      li.append(icon, text, state);
      if (step.state === 'attente') {
        const run = document.createElement('button');
        run.type = 'button';
        run.className = 'primary';
        run.textContent = tr('Faire');
        run.onclick = guard(() => uiDoStep(step));
        li.append(run);
      }
      if (step.error) {
        const p = document.createElement('p');
        p.className = 'agent-step-error';
        p.textContent = step.error;
        li.append(p);
      }
      placeIcons(li);
      return li;
    }),
  );
  $('agent-ui-start').hidden = Boolean(uiRun);
  $('agent-ui-stop').hidden = !uiRun;
}

async function uiStop(message) {
  if (!uiRun) return;
  const run = uiRun;
  uiRun = null;
  window.localia.cancel('agentui').catch(() => {});
  await window.localia.agentUiStop();
  $('agent-ui-status').textContent = message ?? tr('Pilotage arrêté.');
  uiRun = null;
  renderUiSteps();
  // Les étapes faites restent affichées.
  $('agent-ui-steps').replaceChildren(
    ...run.steps
      .filter((s) => s.state !== 'attente')
      .map((s) => {
        const li = document.createElement('li');
        li.className = `agent-step ${s.state}`;
        li.textContent = s.text;
        return li;
      }),
  );
}

// Lecture de la fenêtre, question au modèle, étape vérifiée.
async function uiNext() {
  const run = uiRun;
  if (!run) return;
  $('agent-ui-status').textContent = tr('Lecture de la fenêtre et choix de l’étape suivante…');
  let result;
  try {
    result = await window.localia.run('agentui', { model: run.model, session: run.session });
  } catch (error) {
    if (uiRun === run) await uiStop(uiErrorText(error));
    return;
  }
  if (uiRun !== run) return;
  if (result.cancelled) return uiStop();
  const answer = await window.localia.agentUiStep({ session: run.session, text: result.text });
  if (uiRun !== run) return;
  if (answer.error) {
    run.steps.push({
      text: `${tr('Étape refusée par Localia')} : ${answer.error}`,
      state: 'echec',
    });
    renderUiSteps();
    return uiStop(
      tr(
        'Le modèle n’a pas proposé d’étape utilisable. Reformulez l’objectif ou essayez un autre modèle.',
      ),
    );
  }
  const step = answer.step;
  const text = describeUiStep(step, uiLang());
  if (step.action === 'done' || step.action === 'ask') {
    run.steps.push({ text, state: step.action === 'done' ? 'fin' : 'question' });
    renderUiSteps();
    return uiStop(
      step.action === 'done'
        ? tr('Objectif atteint, d’après le modèle : vérifiez dans l’application.')
        : tr('Le modèle a besoin de vous : précisez l’objectif, puis relancez.'),
    );
  }
  run.steps.push({ text, state: 'attente', sensitive: step.sensitive });
  $('agent-ui-status').textContent = tr(
    '{n} éléments lus dans la fenêtre. Validez l’étape, ou Échap pour arrêter.',
  ).replace('{n}', answer.elements);
  renderUiSteps();
}

async function uiDoStep(step) {
  const run = uiRun;
  if (!run || step.state !== 'attente') return;
  step.state = 'cours';
  renderUiSteps();
  try {
    await window.localia.agentUiAct({ session: run.session });
    step.state = 'fait';
  } catch (error) {
    step.state = 'echec';
    step.error = uiErrorText(error);
    renderUiSteps();
    renderAgentJournal();
    return uiStop(tr('Pilotage arrêté après une erreur.'));
  }
  renderUiSteps();
  renderAgentJournal();
  // Laisse l'application réagir avant la relecture.
  await new Promise((resolve) => setTimeout(resolve, 800));
  if (uiRun === run) await uiNext();
}

$('agent-ui-enabled').onchange = guard(async () => {
  settings = await window.localia.saveSettings({
    ...settings,
    agentUi: $('agent-ui-enabled').checked,
  });
  if (!settings.agentUi) await uiStop('');
  await renderAgentUi();
});
$('agent-ui-grant').onclick = guard(async () => {
  await window.localia.agentUiRequestAccess();
});
$('agent-ui-recheck').onclick = guard(async () => {
  await renderAgentUi();
  if (!$('agent-ui-access').hidden)
    $('agent-ui-status').textContent = tr(
      'Pas encore autorisé : activez Localia dans Réglages Système → Confidentialité et sécurité → Accessibilité.',
    );
});
$('agent-ui-refresh').onclick = guard(fillUiApps);
$('agent-ui-start').onclick = guard(async () => {
  const goal = $('agent-request').value.trim();
  const app = $('agent-ui-app').value;
  const model = $('agent-model').value;
  if (!goal) {
    $('agent-ui-status').textContent = tr('Écrivez d’abord l’objectif dans le champ du haut.');
    $('agent-request').focus();
    return;
  }
  if (!app || !model) throw new Error(tr('Choisissez une application et un modèle.'));
  const { id } = await window.localia.agentUiStart({ app, goal });
  if (settings.agentUiApp !== app)
    settings = await window.localia.saveSettings({ ...settings, agentUiApp: app });
  uiRun = { session: id, model, steps: [] };
  renderUiSteps();
  await uiNext();
});
$('agent-ui-stop').onclick = guard(() => uiStop());
// Échap : arrête d'abord le pilotage ; un second Échap ferme la fenêtre.
$('agent-dialog').addEventListener('cancel', (event) => {
  if (!uiRun) return;
  event.preventDefault();
  uiStop();
});
$('agent-ui').addEventListener('toggle', () => {
  if ($('agent-ui').open) renderAgentUi().catch(() => {});
});
