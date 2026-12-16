// Onglet « Projets » : mémoire par projet (notes écrites ou ajoutées par l'utilisateur).
let projects = [],
  projectsLoaded = false,
  openProjectId = null,
  editingNoteId = null,
  openDeliverableId = null;

const projectById = (id) => projects.find((p) => p.id === id) || null;
const noteSize = (p) => p.notes.reduce((n, x) => n + (x.title || '').length + x.text.length, 0);

async function loadProjects() {
  try {
    projects = await window.localia.loadProjects();
    projectsLoaded = true;
  } catch (error) {
    notice(error.message);
  }
  fillProjectSelect();
  renderProjects();
  return projectsLoaded;
}
async function persistProjects() {
  if (!projectsLoaded)
    throw new Error('Les projets n’ont pas pu être chargés : rien n’est enregistré.');
  projects = await window.localia.saveProjects(projects);
  fillProjectSelect();
  renderProjects();
  if (typeof renderChatPlan === 'function') renderChatPlan();
}

// Menu « Projet » des conversations.
function fillProjectSelect() {
  if (typeof renderSimpleProjects === 'function') renderSimpleProjects();
  const select = $('project');
  const previous = select.value;
  select.replaceChildren(new Option('Aucun', ''));
  for (const p of projects) select.add(new Option(p.name, p.id));
  select.value = projectById(previous) ? previous : '';
  if (typeof syncComposerProject === 'function') syncComposerProject();
}

function renderProjects() {
  const list = $('projects-list');
  list.replaceChildren();
  if (!projects.length) list.append(element('p', 'muted', 'Aucun projet pour le moment.'));
  // Carte par projet : nom, description, documents, notes, conversations, dernière activité.
  for (const p of projects) {
    const button = element('button', 'project-row' + (p.id === openProjectId ? ' selected' : ''));
    button.setAttribute('aria-pressed', String(p.id === openProjectId));
    const talks = conversations.filter((c) => c.projectId === p.id).length;
    const when = typeof lastActivity === 'function' ? shortDate(lastActivity(p)) : '';
    button.append(
      element('strong', 'project-name', p.name),
      element('span', 'project-description muted', p.objective || p.description || ''),
      element(
        'small',
        'project-meta',
        [
          (p.steps || []).length
            ? `${p.steps.filter((x) => x.done).length}/${p.steps.length} étape(s)`
            : '',
          `${(p.documents || []).length} document(s)`,
          `${p.notes.length} note(s)`,
          `${talks} conversation(s)`,
          when,
        ]
          .filter(Boolean)
          .join(' · '),
      ),
    );
    if (p.steps?.length) {
      const bar = document.createElement('progress');
      bar.max = p.steps.length;
      bar.value = p.steps.filter((x) => x.done).length;
      bar.setAttribute('aria-hidden', 'true');
      button.append(bar);
    }
    const due = dueText(p.dueDate);
    if (due) button.append(element('span', 'project-due ' + due.level, due.text));
    button.type = 'button';
    button.onclick = () => {
      openProjectId = p.id;
      openDeliverableId = null;
      deliverableEditing = false;
      $('doc-search-results').replaceChildren();
      editingNoteId = null;
      closeNextForm();
      renderProjects();
    };
    list.append(button);
  }
  const project = projectById(openProjectId);
  $('project-detail').hidden = !project;
  if (!project) return;
  $('project-heading').textContent = project.name;
  renderOverview(project);
  if (document.activeElement !== $('project-title')) $('project-title').value = project.name;
  if (document.activeElement !== $('project-description'))
    $('project-description').value = project.description || '';
  const size = noteSize(project);
  $('project-budget').textContent =
    `Mémoire : ${size.toLocaleString('fr-FR')} caractères.` +
    (size > MEMORY_BUDGET
      ? ` Au-delà de ${MEMORY_BUDGET.toLocaleString('fr-FR')}, seules les notes les plus proches de chaque question sont envoyées au modèle.`
      : ` Tout est envoyé au modèle (limite : ${MEMORY_BUDGET.toLocaleString('fr-FR')} caractères).`);
  renderProjectPlan(project);
  // Recherche dans les documents : seulement quand le projet en a.
  $('doc-search').hidden = !(project.documents || []).length;
  if (!semanticChecked && !$('doc-search').hidden) refreshSemanticState();
  if (!$('doc-search').hidden) refreshFiches(project);
  renderDeliverables(project);
  renderProjectDocuments(project);
  showReader();
  const notes = $('notes-list');
  notes.replaceChildren();
  if (!project.notes.length) notes.append(element('p', 'muted', 'Aucune note.'));
  for (const n of [...project.notes].reverse()) {
    const card = element('article', 'note-card');
    card.dataset.noteId = n.id;
    card.append(element('strong', '', n.title || 'Note'));
    const body = element('div', 'markdown');
    showMarkdown(body, n.text);
    card.append(body);
    card.append(
      element(
        'small',
        'muted',
        new Date(n.updatedAt || n.createdAt).toLocaleString('fr-FR') +
          (n.updatedAt ? ' (modifiée)' : ''),
      ),
    );
    if (n.source) card.append(provenanceLine(n.source));
    const row = element('div', 'input-row');
    const edit = element('button', '', 'Modifier');
    edit.type = 'button';
    edit.onclick = () => {
      editingNoteId = n.id;
      $('note-title').value = n.title || '';
      $('note-text').value = n.text;
      $('note-submit').textContent = 'Enregistrer la note';
      $('note-cancel').hidden = false;
      $('note-text').focus();
    };
    const remove = element('button', '', 'Supprimer');
    remove.type = 'button';
    remove.onclick = guard(async () => {
      if (!confirm('Supprimer définitivement cette note ?')) return;
      project.notes = project.notes.filter((x) => x !== n);
      await persistProjects();
    });
    row.append(edit, remove);
    card.append(row);
    notes.append(card);
  }
}

// --- Projet par objectif : échéance, étapes, décisions, chronologie ----------------------------
const DAY_MS = 86400000;
function dueText(date) {
  if (!date) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((new Date(date + 'T00:00:00') - today) / DAY_MS);
  const label = new Date(date + 'T00:00:00').toLocaleDateString(isEnglish() ? 'en-GB' : 'fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  if (days < 0) return { level: 'late', text: `Échéance dépassée (${label})` };
  if (days === 0) return { level: 'soon', text: 'Échéance aujourd’hui' };
  if (days <= 7) return { level: 'soon', text: `Échéance dans ${days} jour(s)` };
  return { level: '', text: `Échéance : ${label}` };
}
// Évènements du projet, du plus récent au plus ancien.
function projectTimeline(project) {
  const events = [
    { at: project.createdAt, icon: 'folder', text: 'Projet créé' },
    ...(project.documents || []).map((d) => ({
      at: d.addedAt,
      icon: 'file',
      text: `Document ajouté : ${d.name}`,
    })),
    ...project.notes.map((n) => ({
      at: n.createdAt,
      icon: 'pencil',
      text: `Note : ${n.title || 'Note'}`,
    })),
    ...(project.decisions || []).map((d) => ({
      at: d.createdAt,
      icon: 'check',
      text: `Décision : ${d.text}`,
    })),
    ...(project.steps || [])
      .filter((st) => st.done && st.doneAt)
      .map((st) => ({ at: st.doneAt, icon: 'check', text: `Étape terminée : ${st.text}` })),
    ...(project.deliverables || []).flatMap((l) =>
      l.versions.map((v, i) => ({
        at: v.createdAt,
        icon: 'file',
        text: `Livrable : ${l.title} (version ${i + 1})`,
      })),
    ),
    ...conversations
      .filter((c) => c.projectId === project.id && c.messages.length)
      .map((c) => ({ at: c.updatedAt, icon: 'message', text: `Conversation : ${c.title}` })),
  ];
  return events
    .filter((e) => e.at)
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .slice(0, 30);
}
function renderProjectPlan(project) {
  const steps = project.steps || (project.steps = []);
  const decisions = project.decisions || (project.decisions = []);
  if (document.activeElement !== $('project-objective'))
    $('project-objective').value = project.objective || '';
  if (document.activeElement !== $('project-due')) $('project-due').value = project.dueDate || '';
  const due = dueText(project.dueDate);
  $('project-due-label').textContent = due ? due.text : '';
  $('project-due-label').className = 'plan-due ' + (due?.level || '');
  const done = steps.filter((st) => st.done).length;
  $('project-progress').hidden = !steps.length;
  $('project-progress').max = steps.length || 1;
  $('project-progress').value = done;
  $('project-progress-label').textContent = steps.length
    ? `${done} sur ${steps.length} · ${Math.round((done / steps.length) * 100)} %`
    : '';
  const list = $('project-steps');
  list.replaceChildren();
  if (!steps.length)
    list.append(element('li', 'plan-empty muted', 'Découpez l’objectif en étapes à cocher.'));
  for (const st of steps) {
    const li = element('li', 'plan-step' + (st.done ? ' done' : ''));
    const label = element('label', 'check');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = st.done;
    box.onchange = guard(async () => {
      st.done = box.checked;
      st.doneAt = box.checked ? new Date().toISOString() : undefined;
      await persistProjects();
    });
    label.append(box, document.createTextNode(' ' + st.text));
    const remove = element('button', 'plan-remove icon-only');
    remove.type = 'button';
    remove.append(iconNode('trash'));
    remove.setAttribute('aria-label', `Retirer l’étape « ${st.text} »`);
    remove.onclick = guard(async () => {
      project.steps = steps.filter((x) => x !== st);
      await persistProjects();
    });
    li.append(label, remove);
    list.append(li);
  }
  const decided = $('project-decisions');
  decided.replaceChildren();
  if (!decisions.length)
    decided.append(
      element('li', 'plan-empty muted', 'Gardez ici les choix faits : le modèle les respectera.'),
    );
  for (const d of [...decisions].reverse()) {
    const li = element('li', 'plan-decision');
    const body = element('div', '');
    body.append(element('span', '', d.text), element('small', 'muted', shortDate(d.createdAt)));
    const remove = element('button', 'plan-remove icon-only');
    remove.type = 'button';
    remove.append(iconNode('trash'));
    remove.setAttribute('aria-label', 'Retirer la décision');
    remove.onclick = guard(async () => {
      if (!confirm('Retirer cette décision ?')) return;
      project.decisions = decisions.filter((x) => x !== d);
      await persistProjects();
    });
    li.append(body, remove);
    decided.append(li);
  }
  const timeline = $('project-timeline');
  timeline.replaceChildren();
  for (const e of projectTimeline(project)) {
    const li = element('li', '');
    li.append(
      iconNode(e.icon),
      element('span', '', e.text),
      element('small', 'muted', shortDate(e.at)),
    );
    timeline.append(li);
  }
}
// Objectif et échéance enregistrés dès qu'on quitte le champ.
for (const id of ['project-objective', 'project-due'])
  $(id).onchange = guard(async () => {
    const project = projectById(openProjectId);
    if (!project) return;
    project.objective = $('project-objective').value.trim();
    project.dueDate = $('project-due').value;
    await persistProjects();
  });
$('step-form').onsubmit = guard(async (event) => {
  event.preventDefault();
  const project = projectById(openProjectId);
  const text = $('step-text').value.trim();
  if (!project || !text) return;
  (project.steps ||= []).push({ id: crypto.randomUUID(), text, done: false });
  $('step-text').value = '';
  await persistProjects();
  $('step-text').focus();
});
$('decision-form').onsubmit = guard(async (event) => {
  event.preventDefault();
  const project = projectById(openProjectId);
  const text = $('decision-text').value.trim();
  if (!project || !text) return;
  (project.decisions ||= []).push({
    id: crypto.randomUUID(),
    text,
    createdAt: new Date().toISOString(),
  });
  $('decision-text').value = '';
  await persistProjects();
});
// L'IA propose les étapes : conversation du projet, liste à ajouter depuis la réponse.
$('project-plan-steps').onclick = () => {
  const project = projectById(openProjectId);
  if (!project) return;
  const goal = $('project-objective').value.trim() || project.objective || project.name;
  $('project-ask').click();
  $('prompt').value =
    `Propose les étapes pour atteindre cet objectif : « ${goal} »` +
    (project.dueDate ? `, avant le ${project.dueDate}` : '') +
    '. Réponds par une liste numérotée de 4 à 8 étapes courtes et concrètes, une par ligne, sans sous-étapes.';
  $('composer').requestSubmit();
};
// Éléments de la liste d'une réponse (premier niveau), ajoutés comme étapes du projet.
async function addStepsFromAnswer(node) {
  const project = projectById(current?.projectId || $('project').value);
  if (!project) {
    notice('Cette conversation n’est reliée à aucun projet.');
    return;
  }
  const items = [...node.querySelectorAll('.markdown li')]
    .filter((li) => !li.parentElement.closest('li'))
    .map((li) => li.textContent.replace(/\s+/g, ' ').trim().slice(0, 300))
    .filter(Boolean)
    .slice(0, 20);
  if (!items.length) {
    notice('Aucune liste dans cette réponse : rien à ajouter.');
    return;
  }
  project.steps ||= [];
  const known = new Set(project.steps.map((st) => st.text.toLowerCase()));
  const fresh = items.filter((t) => !known.has(t.toLowerCase()));
  for (const text of fresh) project.steps.push({ id: crypto.randomUUID(), text, done: false });
  await persistProjects();
  notice(`${fresh.length} étape(s) ajoutée(s) au projet « ${project.name} ».`);
}

// --- Livrables : textes du projet, versions gardées et comparées -------------------------------
const deliverableById = (project, id) =>
  (project?.deliverables || []).find((l) => l.id === id) || null;
const versionLabel = (l, i) =>
  `Version ${i + 1} · ${shortDate(l.versions[i].createdAt)}` +
  (l.versions[i].origin === 'answer' ? ' · IA' : '');
let deliverableEditing = false;

function renderDeliverables(project) {
  const deliverables = project.deliverables || (project.deliverables = []);
  const list = $('deliverables-list');
  list.replaceChildren();
  if (!deliverables.length)
    list.append(
      element(
        'p',
        'plan-empty muted',
        'Rapport, courrier, synthèse… Enregistrez une réponse comme livrable : chaque modification devient une version que vous pouvez comparer.',
      ),
    );
  for (const l of deliverables) {
    const card = element(
      'button',
      'deliverable-card' + (l.id === openDeliverableId ? ' selected' : ''),
    );
    card.type = 'button';
    card.setAttribute('aria-pressed', String(l.id === openDeliverableId));
    const last = l.versions.at(-1);
    card.append(
      iconNode('file'),
      element('strong', '', l.title),
      element('small', 'muted', `${l.versions.length} version(s) · ${shortDate(last.createdAt)}`),
    );
    card.onclick = () => {
      openDeliverableId = l.id === openDeliverableId ? null : l.id;
      deliverableEditing = false;
      $('deliverable-version').dataset.id = '';
      renderDeliverables(project);
    };
    list.append(card);
  }
  const l = deliverableById(project, openDeliverableId);
  $('deliverable-detail').hidden = !l;
  if (!l) return;
  if (document.activeElement !== $('deliverable-title')) $('deliverable-title').value = l.title;
  // Version affichée (la dernière par défaut) et version de comparaison (aucune par défaut).
  const versionSelect = $('deliverable-version');
  const fresh = versionSelect.dataset.id !== l.id;
  const shown = fresh
    ? l.versions.length - 1
    : Math.min(Number(versionSelect.value), l.versions.length - 1);
  versionSelect.replaceChildren(...l.versions.map((_, i) => new Option(versionLabel(l, i), i)));
  versionSelect.value = String(shown);
  versionSelect.dataset.id = l.id;
  const compareSelect = $('deliverable-compare');
  const against = fresh ? '' : compareSelect.value;
  compareSelect.replaceChildren(new Option('—', ''));
  l.versions.forEach((_, i) => i !== shown && compareSelect.add(new Option(versionLabel(l, i), i)));
  compareSelect.value = against !== String(shown) && l.versions[against] ? against : '';
  const text = l.versions[shown].text;
  const view = $('deliverable-view');
  const changes = $('deliverable-changes');
  if (compareSelect.value !== '') {
    const before = l.versions[Number(compareSelect.value)].text;
    const parts = diffWords(before, text);
    const { added, removed } = diffStats(parts);
    changes.textContent =
      added || removed
        ? `Par rapport à la version ${Number(compareSelect.value) + 1} : ${added} mot(s) ajouté(s), ${removed} retiré(s).`
        : 'Les deux versions sont identiques.';
    view.className = 'deliverable-view diff';
    view.replaceChildren(
      ...parts.map((p) =>
        p.type === 'same'
          ? document.createTextNode(p.text)
          : element(p.type === 'add' ? 'ins' : 'del', '', p.text),
      ),
    );
  } else {
    changes.textContent = '';
    view.className = 'markdown deliverable-view';
    showMarkdown(view, text);
  }
  view.hidden = deliverableEditing;
  $('deliverable-editor').hidden = !deliverableEditing;
  $('deliverable-save').hidden = !deliverableEditing;
  $('deliverable-cancel').hidden = !deliverableEditing;
  $('deliverable-edit').hidden = deliverableEditing;
  $('deliverable-restore').hidden = deliverableEditing || shown === l.versions.length - 1;
  $('deliverable-compare').disabled = deliverableEditing;
}
// Réponse enregistrée comme nouveau livrable, ou comme nouvelle version d'un livrable.
async function saveDeliverable(projectId, deliverableId, text, model, question) {
  const project = projectById(projectId);
  if (!project) throw new Error('Projet introuvable : il a peut-être été supprimé.');
  let deliverable = deliverableId && deliverableById(project, deliverableId);
  if (deliverableId && !deliverable) throw new Error('Livrable introuvable : il a été supprimé.');
  const version = {
    id: crypto.randomUUID(),
    text,
    createdAt: new Date().toISOString(),
    origin: 'answer',
    model: model || undefined,
  };
  if (deliverable) deliverable.versions.push(version);
  else {
    const title = (question || current?.title || 'Livrable')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    deliverable = { id: crypto.randomUUID(), title, versions: [version] };
    (project.deliverables ||= []).push(deliverable);
  }
  await persistProjects();
  notice(
    `« ${deliverable.title} » : version ${deliverable.versions.length} enregistrée dans le projet « ${project.name} ».`,
  );
}
const openDeliverable = () => {
  const project = projectById(openProjectId);
  return [project, deliverableById(project, openDeliverableId)];
};
$('deliverable-new').onclick = guard(async () => {
  const project = projectById(openProjectId);
  if (!project) return;
  const deliverable = {
    id: crypto.randomUUID(),
    title: `Livrable ${(project.deliverables || []).length + 1}`,
    versions: [
      { id: crypto.randomUUID(), text: '', createdAt: new Date().toISOString(), origin: 'edit' },
    ],
  };
  (project.deliverables ||= []).push(deliverable);
  openDeliverableId = deliverable.id;
  deliverableEditing = true;
  $('deliverable-editor').value = '';
  $('deliverable-version').dataset.id = '';
  await persistProjects();
  $('deliverable-title').select();
});
$('deliverable-title').onchange = guard(async () => {
  const [, l] = openDeliverable();
  if (!l) return;
  l.title = $('deliverable-title').value.trim() || l.title;
  await persistProjects();
});
for (const id of ['deliverable-version', 'deliverable-compare'])
  $(id).onchange = () => renderDeliverables(projectById(openProjectId));
$('deliverable-edit').onclick = () => {
  const [project, l] = openDeliverable();
  if (!l) return;
  $('deliverable-editor').value = l.versions[Number($('deliverable-version').value)].text;
  $('deliverable-compare').value = '';
  deliverableEditing = true;
  renderDeliverables(project);
  $('deliverable-editor').focus();
};
$('deliverable-cancel').onclick = () => {
  deliverableEditing = false;
  renderDeliverables(projectById(openProjectId));
};
$('deliverable-save').onclick = guard(async () => {
  const [project, l] = openDeliverable();
  if (!l) return;
  const text = $('deliverable-editor').value;
  const last = l.versions.at(-1);
  // Premier texte d'un livrable vide : il remplace la version vide au lieu d'en ajouter une.
  if (!last.text && l.versions.length === 1)
    Object.assign(last, { text, createdAt: new Date().toISOString() });
  else if (text !== last.text)
    l.versions.push({
      id: crypto.randomUUID(),
      text,
      createdAt: new Date().toISOString(),
      origin: 'edit',
    });
  deliverableEditing = false;
  $('deliverable-version').dataset.id = '';
  await persistProjects();
  notice(`« ${l.title} » : version ${l.versions.length} enregistrée.`);
  renderProjects();
});
$('deliverable-restore').onclick = guard(async () => {
  const [, l] = openDeliverable();
  if (!l) return;
  const index = Number($('deliverable-version').value);
  l.versions.push({
    id: crypto.randomUUID(),
    text: l.versions[index].text,
    createdAt: new Date().toISOString(),
    origin: 'edit',
  });
  $('deliverable-version').dataset.id = '';
  await persistProjects();
  notice(
    `« ${l.title} » : la version ${index + 1} redevient la version en cours (version ${l.versions.length}).`,
  );
});
// L'IA retravaille la version affichée, dans une conversation du projet.
$('deliverable-improve').onclick = () => {
  const [, l] = openDeliverable();
  if (!l) return;
  const text = l.versions[Number($('deliverable-version').value)].text;
  $('project-ask').click();
  $('prompt').value =
    `Améliore ce livrable « ${l.title} » : clarté, structure, exactitude, sans rien inventer. ` +
    `Donne le texte complet de la nouvelle version.\n\n---\n${text}`;
  $('prompt').focus();
};
// Export du livrable affiché, avec les mêmes formats que les réponses.
function deliverableContent() {
  const [, l] = openDeliverable();
  const box = document.createElement('div');
  showMarkdown(box, l.versions[Number($('deliverable-version').value)].text);
  return [l, box];
}
$('deliverable-pdf').onclick = guard(async () => {
  const [l, box] = deliverableContent();
  const saved = await window.localia.exportPdf({
    title: l.title,
    question: '',
    html: answerHtml(box),
    model: '',
  });
  if (saved) notice(`${tr('Réponse enregistrée :')} ${saved}`);
});
$('deliverable-word').onclick = guard(async () => {
  const [l, box] = deliverableContent();
  const saved = await window.localia.exportDocx({
    title: l.title,
    question: '',
    blocks: answerBlocks(box),
    model: '',
  });
  if (saved) notice(`${tr('Réponse enregistrée :')} ${saved}`);
});
$('deliverable-delete').onclick = guard(async () => {
  const [project, l] = openDeliverable();
  if (
    !l ||
    !confirm(`Supprimer le livrable « ${l.title} » et ses ${l.versions.length} version(s) ?`)
  )
    return;
  project.deliverables = project.deliverables.filter((x) => x !== l);
  openDeliverableId = null;
  await persistProjects();
});

// --- Fiches de lecture (questions générales sur les documents, voir project-synthesis.cjs) -------
// Modèle qui les rédige : un modèle plus fort peut les écrire une fois, puis elles sont gardées ;
// « Refaire les fiches » les efface, elles sont rédigées de nouveau à la prochaine question générale.
let ficheModels = null;
async function refreshFiches(project) {
  const select = $('fiche-model');
  if (!ficheModels) {
    const list = await window.localia.models().catch(() => []);
    ficheModels = list.map((m) => m.name);
    for (const m of list)
      select.append(
        new Option(
          m.size ? `${m.name} (${(m.size / 1e9).toFixed(1).replace('.', ',')} Go)` : m.name,
          m.name,
        ),
      );
  }
  // Modèle choisi mais désinstallé depuis : gardé dans la liste, signalé.
  if (project.ficheModel && ![...select.options].some((o) => o.value === project.ficheModel))
    select.append(new Option(`${project.ficheModel} (non installé)`, project.ficheModel));
  select.value = project.ficheModel || '';
  const { documents, byModel } = await window.localia
    .projectFiches(project.id)
    .catch(() => ({ documents: 0, byModel: {} }));
  const kept = Object.entries(byModel);
  $('fiche-state').textContent = kept.length
    ? `Fiches gardées : ${kept.map(([m, n]) => `${n}/${documents} par ${m}`).join(', ')}.`
    : 'Aucune fiche encore : elles seront rédigées à la première question générale.';
  $('fiche-reset').hidden = !kept.length;
}
$('fiche-model').onchange = guard(async () => {
  const project = projectById(openProjectId);
  if (!project) return;
  project.ficheModel = $('fiche-model').value || undefined;
  await persistProjects();
  notice(
    project.ficheModel
      ? `Fiches de lecture rédigées par ${project.ficheModel} à la prochaine question générale (une fois par document, puis gardées). Attention : un modèle plus grand est bien plus lent. À l’essai, un modèle de 8 milliards a mis environ 20 minutes par document sur un Mac, contre 1 minute pour Dial-bowe. Sur un ordinateur portable modeste ou un téléphone, gardez le modèle de la conversation.`
      : 'Fiches de lecture rédigées par le modèle de la conversation.',
  );
});
$('fiche-reset').onclick = guard(async () => {
  const project = projectById(openProjectId);
  if (!project) return;
  await window.localia.resetProjectFiches(project.id);
  notice('Fiches effacées : elles seront rédigées de nouveau à la prochaine question générale.');
  await refreshFiches(project);
});

// --- Recherche dans les documents du projet : par le sens (modèle d'embeddings) ou par les mots --
let semanticModel = null;
let semanticChecked = false;
async function refreshSemanticState() {
  semanticModel = (await window.localia.semanticStatus().catch(() => ({ model: null }))).model;
  semanticChecked = true;
  $('semantic-state').textContent = semanticModel
    ? `Recherche par le sens active (${semanticModel}) : les passages proches par l’idée sont trouvés même sans les mêmes mots.`
    : 'Recherche par les mots seulement.';
  $('semantic-install').hidden = Boolean(semanticModel);
}
$('doc-search-form').onsubmit = guard(async (event) => {
  event.preventDefault();
  const query = $('doc-search-input').value.trim();
  const project = projectById(openProjectId);
  if (!project || !query) return;
  const list = $('doc-search-results');
  list.replaceChildren(element('li', 'muted', 'Recherche…'));
  const { results, warning } = await window.localia.semanticSearch(project.id, query);
  list.replaceChildren();
  if (warning) notice(`Recherche par le sens indisponible (${warning}) : recherche par les mots.`);
  if (!results.length) {
    list.append(element('li', 'muted', 'Aucun passage trouvé.'));
    return;
  }
  for (const r of results) {
    const li = element('li', 'doc-hit');
    const place = (PLACES[r.type] || 'section') + ' ' + r.page;
    li.append(
      element('strong', '', `${r.name} — ${tr(r.type === 'image' ? 'photo' : place)}`),
      element(
        'span',
        'doc-hit-mode ' + r.mode,
        tr(r.mode === 'sens' ? 'Par le sens' : 'Par les mots'),
      ),
      element('p', '', r.excerpt),
    );
    // Lecteur du document, ouvert à cette page, mots de la recherche surlignés.
    if (r.docId) {
      const read = element('button', 'link', 'Lire la page');
      read.type = 'button';
      read.onclick = guard(() =>
        openDocumentReader(
          project,
          r.docId,
          r.page,
          query.split(/\s+/).filter((w) => w.length >= 4),
        ),
      );
      li.append(read);
    }
    list.append(li);
  }
});
$('semantic-install').onclick = guard(async () => {
  $('semantic-install').disabled = true;
  $('semantic-progress').hidden = false;
  $('semantic-progress').removeAttribute('value');
  try {
    await window.localia.semanticInstall();
    notice(
      'Recherche par le sens installée : les documents seront indexés à la première recherche.',
    );
  } finally {
    $('semantic-install').disabled = false;
    $('semantic-progress').hidden = true;
    await refreshSemanticState();
  }
});
window.localia.onProgress(({ kind, data }) => {
  if (kind === 'semantic-install' && data.total)
    $('semantic-progress').value = Math.round((100 * (data.completed || 0)) / data.total);
  if (kind === 'semantic-progress')
    $('semantic-state').textContent =
      `Indexation par le sens : ${data.name} (${data.done}/${data.total} passages)…`;
});

function resetNoteForm() {
  editingNoteId = null;
  $('note-form').reset();
  $('note-submit').textContent = 'Ajouter la note';
  $('note-cancel').hidden = true;
}

$('projects-tab').onclick = () => {
  view('projects');
  renderProjects();
};
$('project-form').onsubmit = guard(async (event) => {
  event.preventDefault();
  const name = $('project-name').value.trim();
  if (!name) return;
  const project = {
    id: crypto.randomUUID(),
    name,
    description: '',
    createdAt: new Date().toISOString(),
    objective: '',
    dueDate: '',
    steps: [],
    decisions: [],
    deliverables: [],
    notes: [],
    documents: [],
  };
  projects.push(project);
  openProjectId = project.id;
  $('project-form').reset();
  await persistProjects();
});
$('project-save').onclick = guard(async () => {
  const project = projectById(openProjectId);
  if (!project) return;
  project.name = $('project-title').value.trim() || project.name;
  project.description = $('project-description').value.trim();
  project.objective = $('project-objective').value.trim();
  project.dueDate = $('project-due').value;
  await persistProjects();
  notice('');
});
$('project-delete').onclick = guard(async () => {
  const project = projectById(openProjectId);
  $('project-menu').open = false;
  if (!project) return;
  if (
    !confirm(
      `Supprimer le projet « ${project.name} », ses ${project.notes.length} note(s) et ses ${project.documents.length} document(s) ? Les conversations sont conservées.`,
    )
  )
    return;
  for (const d of project.documents) await window.localia.deleteDocument(d.id).catch(() => {});
  projects = projects.filter((p) => p !== project);
  openProjectId = null;
  for (const c of conversations) if (c.projectId === project.id) delete c.projectId;
  await persist();
  await persistProjects();
});
$('note-cancel').onclick = resetNoteForm;
$('note-form').onsubmit = guard(async (event) => {
  event.preventDefault();
  const project = projectById(openProjectId);
  const text = $('note-text').value.trim();
  if (!project || !text) return;
  const title = $('note-title').value.trim();
  const existing = project.notes.find((n) => n.id === editingNoteId);
  if (existing) Object.assign(existing, { title, text, updatedAt: new Date().toISOString() });
  else
    project.notes.push({
      id: crypto.randomUUID(),
      title,
      text,
      createdAt: new Date().toISOString(),
    });
  resetNoteForm();
  await persistProjects();
});

// « ＋ Mémoire du projet » sous une réponse, ou proposition de Localia : le texte est relu, corrigé
// au besoin, puis enregistré comme note avec sa provenance ; rien n'est enregistré sans accord.
function memoryProject() {
  const project = projectById(current?.projectId || $('project').value);
  if (!project)
    notice(
      'Choisissez d’abord un projet pour cette conversation (menu « Projet »), ou créez-en un dans l’onglet Projets.',
    );
  return project;
}
function sourceOf(kind, question, message) {
  return {
    kind,
    conversationId: current?.id,
    conversationTitle: current?.title,
    question: question ? question.replace(/\s+/g, ' ').slice(0, 300) : undefined,
    model: message?.model || current?.model,
    at: new Date().toISOString(),
  };
}
async function saveMemoryNote(project, title, text, source) {
  project.notes.push({
    id: crypto.randomUUID(),
    title,
    text,
    createdAt: new Date().toISOString(),
    source,
  });
  await persistProjects();
  notice(`Note ajoutée à la mémoire du projet « ${project.name} ».`);
}
// Fenêtre de relecture : renvoie true si la note a été enregistrée.
function reviewMemory(project, title, text, source) {
  const dialog = $('memory-dialog');
  $('memory-dialog-title').textContent = `Ajouter à la mémoire du projet « ${project.name} »`;
  $('memory-provenance').textContent = provenanceText(source);
  $('memory-note-title').value = title;
  $('memory-note-text').value = text;
  dialog.returnValue = '';
  dialog.showModal();
  $('memory-note-text').focus();
  return new Promise((resolve) => {
    dialog.onclose = guard(async () => {
      const body = $('memory-note-text').value.trim();
      if (dialog.returnValue !== 'save' || !body) return resolve(false);
      await saveMemoryNote(project, $('memory-note-title').value.trim(), body, source);
      resolve(true);
    });
  });
}
async function addToMemory(text, question, message) {
  const project = memoryProject();
  if (!project) return;
  const title = question ? question.replace(/\s+/g, ' ').slice(0, 80) : 'Réponse enregistrée';
  await reviewMemory(project, title, text, sourceOf('reponse', question, message));
}
// Provenance affichée : conversation d'origine (ouvrable), question, modèle, date.
function provenanceText(source) {
  const parts = [
    { proposition: 'Proposée par Localia', routine: 'Synthèse d’une routine' }[source.kind] ||
      'Réponse enregistrée',
    source.conversationTitle ? `conversation « ${source.conversationTitle} »` : '',
    source.model ? `modèle ${source.model}` : '',
    source.at ? new Date(source.at).toLocaleString('fr-FR') : '',
  ];
  return 'Provenance : ' + parts.filter(Boolean).join(' · ');
}
function provenanceLine(source) {
  const line = element('small', 'note-source', provenanceText(source));
  const c = conversations.find((x) => x.id === source.conversationId);
  if (c) {
    const open = element('button', 'link-button', 'Ouvrir la conversation');
    open.type = 'button';
    open.onclick = () => openConversation(c);
    line.append(' ', open);
  }
  return line;
}

// Vue de synthèse du projet : prochaine étape, conversations liées, résultats conservés, documents.
function renderOverview(project) {
  const next = project.nextStep || '';
  $('project-next-text').textContent = next || tr('Aucune étape notée.');
  $('project-next-text').classList.toggle('muted', !next);
  $('project-next-edit').textContent = tr(next ? 'Modifier' : 'Noter la prochaine étape');
  const linked = conversations
    .filter((c) => c.projectId === project.id)
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  const list = (box, items, empty) => {
    box.replaceChildren();
    if (!items.length) box.append(element('p', 'muted', empty));
    for (const item of items) box.append(item);
  };
  const row = (title, detail, onclick) => {
    const b = element('button', 'overview-row');
    b.type = 'button';
    b.append(element('strong', '', title), element('small', 'muted', detail));
    b.onclick = onclick;
    return b;
  };
  const shownConversations = linked
    .slice(0, 4)
    .map((c) => row(c.title, shortDate(c.updatedAt), () => openConversation(c)));
  if (linked.length > 4) {
    const all = element('button', 'link-button', `Voir les ${linked.length} conversations`);
    all.type = 'button';
    all.onclick = () => {
      fillSearchProjects();
      $('search-project').value = project.id;
      $('search-kinds').querySelector('[data-kind=""]').click();
      openSearch('');
    };
    shownConversations.push(all);
  }
  list($('project-conversations'), shownConversations, 'Aucune conversation reliée à ce projet.');
  const kept = project.notes
    .filter((n) => n.source)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, 3)
    .map((n) =>
      row(n.title || 'Note', shortDate(n.createdAt), () => {
        const card = document.querySelector(`.note-card[data-note-id="${CSS.escape(n.id)}"]`);
        if (card) flash(card);
      }),
    );
  list($('project-kept'), kept, 'Les réponses ajoutées à la mémoire apparaîtront ici.');
  const docs = [...project.documents]
    .sort((a, b) => String(b.addedAt).localeCompare(String(a.addedAt)))
    .slice(0, 3)
    .map((d) =>
      row(
        d.name,
        shortDate(d.addedAt),
        guard(() => openDocumentReader(project, d.id, 1)),
      ),
    );
  list($('project-recent-docs'), docs, 'Aucun document pour l’instant.');
}
$('project-next-edit').onclick = () => {
  const project = projectById(openProjectId);
  $('project-next-input').value = project?.nextStep || '';
  $('project-next-form').hidden = false;
  $('project-next-edit').hidden = true;
  $('project-next-input').focus();
};
const closeNextForm = () => {
  $('project-next-form').hidden = true;
  $('project-next-edit').hidden = false;
};
$('project-next-cancel').onclick = closeNextForm;
$('project-next-form').onsubmit = guard(async (event) => {
  event.preventDefault();
  const project = projectById(openProjectId);
  if (!project) return;
  project.nextStep = $('project-next-input').value.trim() || undefined;
  closeNextForm();
  await persistProjects();
});
$('project-search').onclick = () => {
  fillSearchProjects();
  $('search-project').value = openProjectId;
  openSearch('');
};
$('project-settings-open').onclick = () => {
  $('project-menu').open = false;
  $('project-settings').open = true;
  $('project-settings').scrollIntoView({ block: 'nearest' });
  $('project-title').focus();
};

// Documents du projet : liste, ajout (bouton ou dépôt de plusieurs fichiers), retrait.
const DOC_TYPES = {
  pdf: ['PDF', 'file'],
  word: ['Word', 'file'],
  excel: ['Excel', 'grid'],
  powerpoint: ['PowerPoint', 'chart'],
  table: ['Tableau', 'grid'],
  text: ['Texte', 'pencil'],
  image: ['Photo', 'camera'],
};
const PLACES = { pdf: 'page', powerpoint: 'diapositive' };
function documentDetail(d) {
  const [label] = DOC_TYPES[d.type] || ['Document'];
  const place = PLACES[d.type] || 'section';
  const parts = [label];
  if (d.type !== 'image' && d.sections)
    parts.push(`${d.sections} ${place}${d.sections > 1 ? 's' : ''}`);
  if (d.characters) parts.push(`${d.characters.toLocaleString('fr-FR')} caractères`);
  if (d.summary) parts.push(d.summary);
  if (d.type === 'image') parts.push('texte lu par reconnaissance de caractères');
  else if (d.ocr)
    parts.push(
      `${d.ocr} page${d.ocr > 1 ? 's' : ''} scannée${d.ocr > 1 ? 's' : ''} lue${d.ocr > 1 ? 's' : ''} par reconnaissance de caractères`,
    );
  return parts.join(' · ');
}
function renderProjectDocuments(project) {
  const list = $('project-docs');
  list.replaceChildren();
  if (!project.documents.length)
    list.append(element('p', 'muted', 'Aucun document pour l’instant.'));
  for (const d of [...project.documents].reverse()) {
    const row = element('article', 'project-doc');
    const icon = element('span', 'project-doc-icon');
    icon.innerHTML = `<i data-icon="${(DOC_TYPES[d.type] || [, 'file'])[1]}"></i>`;
    const text = element('span', 'project-doc-text');
    text.append(element('strong', '', d.name), element('small', 'muted', documentDetail(d)));
    if (d.alerts)
      text.append(
        element(
          'small',
          'project-doc-alert',
          'Contient des phrases adressées à une IA : relisez ce document, il pourrait chercher à détourner les réponses.',
        ),
      );
    const remove = element('button', 'link-button', 'Retirer');
    remove.type = 'button';
    remove.setAttribute('aria-label', `Retirer ${d.name} du projet`);
    remove.onclick = guard(async () => {
      if (!confirm(`Retirer « ${d.name} » du projet ? Le fichier d’origine n’est pas touché.`))
        return;
      project.documents = project.documents.filter((x) => x !== d);
      await persistProjects();
      await window.localia.deleteDocument(d.id).catch(() => {});
    });
    const read = element('button', 'link-button', 'Lire');
    read.type = 'button';
    read.setAttribute('aria-label', `Lire ${d.name}`);
    read.onclick = guard(() => openDocumentReader(project, d.id, 1));
    row.dataset.docId = d.id;
    row.append(icon, text, element('small', 'muted', shortDate(d.addedAt)), read, remove);
    list.append(row);
  }
  placeIcons(list);
}

let addingDocuments = false;
async function addProjectDocuments(run) {
  const project = projectById(openProjectId);
  if (!project || addingDocuments) return;
  const room = 100 - project.documents.length;
  if (room <= 0) throw new Error('Un projet garde 100 documents au plus.');
  addingDocuments = true;
  $('project-add-docs').disabled = true;
  const status = $('project-docs-status');
  try {
    const result = await run();
    if (!result) return;
    const added = result.added.slice(0, room);
    project.documents.push(...added);
    await persistProjects();
    if (added.length) await queueDocumentRoutines(project.id, added);
    const failed = result.errors.map((e) => `${e.name} : ${e.error}`);
    status.textContent =
      `${added.length} document${added.length > 1 ? 's' : ''} ajouté${added.length > 1 ? 's' : ''}.` +
      (failed.length ? ` Non ajouté${failed.length > 1 ? 's' : ''} : ${failed.join(' ; ')}` : '');
    status.classList.toggle('warn', failed.length > 0);
  } finally {
    addingDocuments = false;
    $('project-add-docs').disabled = false;
  }
}
$('project-add-docs').onclick = guard(() =>
  addProjectDocuments(() => window.localia.projectDocumentsAdd()),
);
window.localia.onProgress(({ kind, data }) => {
  if (kind === 'project-document' && addingDocuments)
    $('project-docs-status').textContent =
      `Lecture de ${data.name} (${data.index + 1} sur ${data.total})…`;
  if (kind === 'ocr' && addingDocuments && data.pageCount)
    $('project-docs-status').textContent =
      `Reconnaissance de caractères : page ${data.page} sur ${data.pageCount}…`;
  if (kind === 'ocr' && addingDocuments && data.photo)
    $('project-docs-status').textContent = `Reconnaissance de caractères : ${data.photo}…`;
});
const drop = $('project-drop');
drop.addEventListener('dragover', (event) => {
  if (!event.dataTransfer?.types.includes('Files')) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
  drop.classList.add('dragging');
});
drop.addEventListener('dragleave', () => drop.classList.remove('dragging'));
drop.addEventListener(
  'drop',
  guard(async (event) => {
    event.preventDefault();
    event.stopPropagation();
    drop.classList.remove('dragging');
    const files = [...(event.dataTransfer?.files || [])].slice(0, 50);
    if (!files.length) return;
    const big = files.find((f) => f.size > 50 * 1024 * 1024);
    if (big) throw new Error(`${big.name} : fichier limité à 50 Mo.`);
    const items = [];
    for (const f of files)
      items.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
    await addProjectDocuments(() => window.localia.projectDocumentsDrop(items));
  }),
);

// Lecteur d'un document du projet : une page (section, diapositive) à la fois, mots recherchés
// surlignés ; ouvert depuis la liste des documents ou un résultat de la recherche.
let reader = null;
async function openDocumentReader(project, docId, number, words = []) {
  const page = await window.localia.documentPage(project.id, docId, number);
  reader = { projectId: project.id, docId, words, ...page };
  showReader();
  $('project-reader').scrollIntoView({ block: 'nearest' });
  $('reader-text').focus({ preventScroll: true });
}
function showReader() {
  const box = $('project-reader');
  box.hidden = !reader || reader.projectId !== openProjectId;
  if (box.hidden) return;
  const place = PLACES[reader.type] || 'section';
  $('reader-title').textContent =
    `${reader.name} — ${tr(place)} ${reader.number} ${tr('sur')} ${reader.count}`;
  markWords($('reader-text'), reader.text, reader.words);
  $('reader-prev').disabled = reader.number <= 1;
  $('reader-next').disabled = reader.number >= reader.count;
  $('reader-text').querySelector('mark')?.scrollIntoView({ block: 'center' });
}
const turnPage = (step) =>
  guard(async () => {
    const project = projectById(reader?.projectId);
    if (project)
      await openDocumentReader(project, reader.docId, reader.number + step, reader.words);
  });
$('reader-prev').onclick = turnPage(-1);
$('reader-next').onclick = turnPage(1);
$('reader-close').onclick = () => {
  reader = null;
  showReader();
};
