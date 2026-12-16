const {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  dialog,
  shell,
  safeStorage,
  powerSaveBlocker,
  Notification,
  utilityProcess,
  session,
  systemPreferences,
  globalShortcut,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { spawn, execFile } = require('node:child_process');
const os = require('node:os');
const { createHash } = require('node:crypto');
const net = require('node:net');
const { pathToFileURL, fileURLToPath } = require('node:url');
// Journal réseau (« preuve locale ») : posé avant tout appel réseau.
const netlogModule = require('./netlog.cjs');
let netlogReady = false;
let netlogTimer = null;
const netlog = netlogModule.createNetLog({
  onChange: () => {
    // Enregistré au plus toutes les 10 secondes, une fois le fichier relu.
    if (!netlogReady || netlogTimer) return;
    netlogTimer = setTimeout(() => {
      netlogTimer = null;
      writeJson('reseau.json', netlog.toJSON(), 'Journal réseau trop volumineux.').catch(() => {});
    }, 10000);
  },
});
netlogModule.installFetchJournal(globalThis, netlog);
const { modelName, request, readStream, isEmbeddingModel } = require('./ollama.cjs');
const { createAgent } = require('./agent.cjs');
const { agentInstruction } = require('./agent-actions.js');
const agentUi = require('./agent-ui.js');
const {
  importPdf,
  importWord,
  loadDocument,
  deleteDocument,
  pruneDocuments,
} = require('./documents.cjs');
const {
  checkKind,
  taskKey,
  validateMessages,
  documentMessages,
  IMAGE_NOTE,
  withSystem,
  contextSize,
  exceedsContext,
  chatBody,
  streamStats,
  documentBudget,
} = require('./chat.cjs');
const projectDocs = require('./project-docs.cjs');
const projectSynthesis = require('./project-synthesis.cjs');
const { normalizeSettings } = require('./settings.cjs');
const { verifyAnswer } = require('./verify.js');
const semantic = require('./semantic.cjs');
const { metierById } = require('./metiers.js');
const { createAnonymizer, anonymizedSummary } = require('./anonymize.js');
// Étiquettes d'une conversation renvoyées par la page : vérifiées avant d'être reprises.
function anonymap(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries = Object.entries(raw).filter(
    ([label, value]) =>
      /^\[[A-ZÉ ]{2,30} \d{1,4}\]$/.test(label) &&
      typeof value === 'string' &&
      value.length > 0 &&
      value.length <= 500,
  );
  return Object.fromEntries(entries.slice(0, 2000));
}
const { taskById } = require('./tasks.js');
const { normalizeProjects, buildMemory } = require('./memory.js');
const search = require('./search.js');
const routinesModule = require('./routines.js');
const backup = require('./backup.cjs');
const bibliography = require('./bibliography.js');
const { formatListing, checkPlanAnswer } = require('./actions.js');
const files = require('./files.cjs');
const storage = require('./storage.cjs');
const platform = require('./platform.cjs');
const watchLogic = require('./watch.js');
const tables = require('./tables.js');
const skillsLogic = require('./skills.js');
const web = require('./web.cjs');
const office = require('./office.cjs');
const { answerDocx } = require('./docx-writer.cjs');
const remote = require('./remote.cjs');
const localEngine = require('./local-engine.cjs');
const foundry = require('./foundry.cjs');
const appleFm = require('./apple-fm.cjs');
const { CATALOG, catalogEntry, downloadUrl } = require('./catalog.js');
const { downloadFile } = require('./download.cjs');
const updates = require('./updates.cjs');
const { createDictation, fake: fakeDictation } = require('./dictation.cjs');
const QRCode = require('qrcode');
const { detectInjection } = require('./verify.js');
const dns = require('node:dns');
const documentsPath = () => path.join(app.getPath('userData'), 'documents');
if (process.env.LOCALIA_TEST_DATA) app.setPath('userData', process.env.LOCALIA_TEST_DATA);
let window, service;
const tasks = new Map();
const page = pathToFileURL(path.join(__dirname, 'index.html')).href;
const send = (message) => {
  if (window && !window.isDestroyed()) window.webContents.send('progress', message);
};
function handle(name, fn) {
  ipcMain.handle(name, async (event, ...args) => {
    if (event.senderFrame !== window?.webContents.mainFrame || event.senderFrame.url !== page)
      throw new Error('Accès refusé.');
    try {
      return { ok: true, data: await fn(...args) };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
}
handle('memory', () => platform.memoryUse());
handle('open-questions', async () => {
  const result = await dialog.showOpenDialog(window, {
    title: 'Importer des questions',
    properties: ['openFile'],
    filters: [{ name: 'Texte', extensions: ['txt', 'md'] }],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const file = result.filePaths[0];
  if ((await fs.stat(file)).size > 1_000_000)
    throw new Error('Fichier de questions limité à 1 Mo.');
  const text = await fs.readFile(file, 'utf8');
  // Questions avec leur propre document (« Document : nom.pdf ») : le PDF est cherché à côté du
  // fichier de questions ou dans son sous-dossier « documents », et importé comme un PDF joint.
  const names = [
    ...new Set(
      [...text.matchAll(/^[ \t]*document[ \t]*:[ \t]*(\S+\.pdf)[ \t]*$/gim)].map((m) => m[1]),
    ),
  ];
  if (names.length > 50) throw new Error('50 documents au plus par série.');
  const documents = {};
  for (const name of names) {
    if (path.basename(name) !== name || !/\.pdf$/i.test(name))
      throw new Error(`Document « ${name} » : indiquez seulement le nom d’un fichier PDF.`);
    const dir = path.dirname(file);
    const candidates = [path.join(dir, name), path.join(dir, 'documents', name)];
    let found = null;
    for (const candidate of candidates)
      if ((await fs.stat(candidate).catch(() => null))?.isFile()) {
        found = candidate;
        break;
      }
    if (!found)
      throw new Error(
        `Document « ${name} » introuvable : placez-le à côté du fichier de questions ou dans son dossier « documents ».`,
      );
    documents[name] = await importPdf(found, documentsPath(), documentCodec);
  }
  return { name: path.basename(file), text, documents };
});
const EXPORTS = {
  csv: 'CSV',
  json: 'JSON',
  md: 'Markdown',
  svg: 'Image SVG',
};
handle('export-file', async (name, extension, content) => {
  if (!Object.hasOwn(EXPORTS, extension)) throw new Error('Format d’export inconnu.');
  if (typeof content !== 'string' || content.length > 50_000_000)
    throw new Error('Export trop volumineux.');
  const safeName = String(name || 'resultats')
    .replace(/[^\w.-]+/g, '_')
    .slice(0, 80);
  const result = await dialog.showSaveDialog(window, {
    title: 'Exporter',
    defaultPath: path.join(app.getPath('documents'), safeName + '.' + extension),
    filters: [{ name: EXPORTS[extension], extensions: [extension] }],
  });
  if (result.canceled || !result.filePath) return null;
  // BOM UTF-8 pour le CSV : Excel affiche correctement les accents.
  await fs.writeFile(result.filePath, (extension === 'csv' ? '\ufeff' : '') + content);
  return path.basename(result.filePath);
});
// Réponse exportée en PDF : page HTML (déjà nettoyée par le rendu Markdown) imprimée dans une
// fenêtre cachée, sans JavaScript et sans réseau (une image distante ne serait pas chargée).
const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
handle('export-pdf', async (payload) => {
  const { title, question, html, model } = payload || {};
  if (typeof html !== 'string' || html.length > 5_000_000) throw new Error('Réponse invalide.');
  const name = String(title || 'reponse').slice(0, 80);
  const result = await dialog.showSaveDialog(window, {
    title: 'Exporter la réponse en PDF',
    defaultPath: path.join(
      app.getPath('documents'),
      name.replace(/[^\p{L}\p{N} ._-]+/gu, '_').trim() + '.pdf',
    ),
    filters: [{ name: 'Document PDF', extensions: ['pdf'] }],
  });
  if (result.canceled || !result.filePath) return null;
  const date = new Date().toLocaleDateString('fr-FR', { dateStyle: 'long' });
  const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtml(name)}</title><style>
body{font:11pt/1.55 -apple-system,"Segoe UI",Helvetica,Arial,sans-serif;color:#111;margin:0}
header{border-bottom:1px solid #ccc;margin-bottom:18px;padding-bottom:8px;font-size:9pt;color:#555}
h1{font-size:15pt;margin:0 0 4px;color:#111}.question{background:#f3f4f6;border-radius:6px;padding:10px 12px;margin-bottom:16px;white-space:pre-wrap}
pre{background:#f6f6f6;padding:8px;border-radius:4px;white-space:pre-wrap;font-size:9pt}code{font-size:9.5pt}
table{border-collapse:collapse}td,th{border:1px solid #bbb;padding:3px 7px}img{max-width:100%}
footer{margin-top:24px;border-top:1px solid #ccc;padding-top:6px;font-size:8.5pt;color:#666}
</style></head><body><header><h1>${escapeHtml(name)}</h1>Localia · ${escapeHtml(date)}</header>${
    question
      ? `<div class="question"><strong>Question :</strong> ${escapeHtml(question)}</div>`
      : ''
  }<main>${html}</main><footer>Réponse écrite sur cet ordinateur par ${escapeHtml(
    model || 'un modèle local',
  )}, sans Internet. Une IA peut se tromper : vérifiez les points importants.</footer></body></html>`;
  const temp = path.join(os.tmpdir(), `localia-export-${crypto.randomUUID()}.html`);
  const printSession = session.fromPartition('localia-export-pdf');
  printSession.webRequest.onBeforeRequest((details, callback) =>
    callback({ cancel: !details.url.startsWith('file:') }),
  );
  const printer = new BrowserWindow({
    show: false,
    webPreferences: { javascript: false, sandbox: true, session: printSession },
  });
  try {
    await fs.writeFile(temp, page, { mode: 0o600 });
    await printer.loadFile(temp);
    const pdf = await printer.webContents.printToPDF({ pageSize: 'A4', printBackground: true });
    await fs.writeFile(result.filePath, pdf);
  } finally {
    printer.destroy();
    await fs.rm(temp, { force: true });
  }
  return path.basename(result.filePath);
});
// Réponse exportée en Word : blocs préparés par la page, document écrit par docx-writer.cjs.
handle('export-docx', async (payload) => {
  const { title, question, blocks, model } = payload || {};
  const name = String(title || 'reponse').slice(0, 80);
  const result = await dialog.showSaveDialog(window, {
    title: 'Exporter la réponse en Word',
    defaultPath: path.join(
      app.getPath('documents'),
      name.replace(/[^\p{L}\p{N} ._-]+/gu, '_').trim() + '.docx',
    ),
    filters: [{ name: 'Document Word', extensions: ['docx'] }],
  });
  if (result.canceled || !result.filePath) return null;
  const date = new Date().toLocaleDateString('fr-FR', { dateStyle: 'long' });
  await fs.writeFile(
    result.filePath,
    answerDocx({
      title: name,
      date,
      question: String(question || '').slice(0, 20000),
      blocks,
      model,
    }),
  );
  return path.basename(result.filePath);
});
handle('open-grades', async () => {
  const result = await dialog.showOpenDialog(window, {
    title: 'Importer des notes',
    properties: ['openFile'],
    filters: [{ name: 'CSV', extensions: ['csv'] }],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const file = result.filePaths[0];
  if ((await fs.stat(file)).size > 10_000_000) throw new Error('Fichier de notes limité à 10 Mo.');
  return { name: path.basename(file), text: await fs.readFile(file, 'utf8') };
});
const runCommand = (command, args) =>
  new Promise((resolve) =>
    execFile(command, args, { timeout: 3000 }, (error, stdout) =>
      resolve(error ? null : String(stdout).trim()),
    ),
  );
// Conditions de l'expérience, enregistrées avec chaque série de comparaison.
handle('environment', async (names) => {
  if (!Array.isArray(names) || names.length > 50) throw new Error('Liste de modèles invalide.');
  const [version, tags, system] = await Promise.all([
    request('/api/version')
      .then((r) => r.json())
      .catch(() => ({})),
    request('/api/tags')
      .then((r) => r.json())
      .catch(() => ({ models: [] })),
    platform.systemInfo(),
  ]);
  const models = {};
  for (const name of names.map(modelName)) {
    const m = (tags.models || []).find((x) => x.name === name);
    if (foundry.isFoundry(name)) {
      models[name] = { engine: 'Foundry Local', id: foundry.foundryId(name) };
      continue;
    }
    if (appleFm.isApple(name)) {
      models[name] = { engine: 'Apple Intelligence (Foundation Models)' };
      continue;
    }
    if (localEngine.isLocal(name)) {
      const entry = (await readRegistry()).find((x) => x.name === name);
      models[name] = entry
        ? {
            engine: 'integre (llama.cpp)',
            digest: entry.digest,
            size: entry.size,
            family: entry.architecture,
            parameterSize: entry.sizeLabel,
            quantization: null,
            source: entry.source,
            origin: entry.origin,
          }
        : null;
      continue;
    }
    models[name] = m
      ? {
          digest: m.digest,
          size: m.size,
          family: m.details?.family ?? null,
          parameterSize: m.details?.parameter_size ?? null,
          quantization: m.details?.quantization_level ?? null,
          modifiedAt: m.modified_at ?? null,
        }
      : null;
  }
  return {
    capturedAt: new Date().toISOString(),
    localia: app.getVersion(),
    ollama: version.version ?? null,
    machine: {
      cpu: os.cpus()[0]?.model ?? null,
      physicalCores: system.physicalCores,
      logicalCores: os.cpus().length,
      memoryGB: Math.round(os.totalmem() / 2 ** 30),
      arch: process.arch,
      platform: process.platform,
      os: system.os,
      // Champ historique (séries enregistrées avant la prise en charge de Windows).
      ...(system.macos ? { macos: system.macos } : {}),
    },
    models,
  };
});
handle('attach-pdf', async () => {
  const result = await dialog.showOpenDialog(window, {
    title: 'Joindre un document PDF',
    properties: ['openFile'],
    filters: [{ name: 'Document PDF', extensions: ['pdf'] }],
  });
  if (result.canceled || !result.filePaths.length) return null;
  return importPdf(result.filePaths[0], documentsPath(), documentCodec);
});
// Fichier texte joint à une conversation (consignes, code, tableau de données) : enregistré comme
// un document (chiffré si le chiffrement est actif) ; un tableau est résumé en portrait.
// Un seul bouton « Ajouter » : un PDF devient le document de la conversation (lu page par page),
// tout autre fichier accepté devient un fichier joint (texte, code, portrait d'un tableau).
// Formats acceptés : PDF et Word deviennent le document de la conversation (lu section par
// section) ; Excel, données et textes deviennent des fichiers joints.
const ATTACH_EXTENSIONS = [
  'pdf',
  'docx',
  'xlsx',
  ...tables.TEXT_EXTENSIONS,
  ...tables.TABLE_EXTENSIONS,
];
async function importAttachment(file) {
  const extension = path.extname(file).slice(1).toLowerCase();
  if (extension === 'doc' || extension === 'xls')
    throw new Error(
      `Ancien format ${extension === 'doc' ? 'Word (.doc)' : 'Excel (.xls)'} : ouvrez le fichier et enregistrez-le en .${extension}x, puis ajoutez-le à nouveau.`,
    );
  if (extension === 'pdf')
    return {
      kind: 'pdf',
      doc: await importPdf(file, documentsPath(), documentCodec, (data) =>
        send({ kind: 'ocr', data }),
      ),
    };
  if (extension === 'docx')
    return { kind: 'pdf', doc: await importWord(file, documentsPath(), documentCodec) };
  return { kind: 'file', file: await saveTextAttachment(file) };
}
handle('attach', async () => {
  const result = await dialog.showOpenDialog(window, {
    title: 'Ajouter à la conversation',
    properties: ['openFile'],
    filters: [
      {
        name: 'PDF, Word, Excel, consignes, code et données',
        extensions: ATTACH_EXTENSIONS,
      },
    ],
  });
  if (result.canceled || !result.filePaths.length) return null;
  return importAttachment(result.filePaths[0]);
});
// Fichier déposé dans la fenêtre : la page transmet son nom et son contenu (jamais un chemin, que
// l'on ne pourrait pas vérifier) ; mêmes formats et mêmes limites que le choix par la boîte de dialogue.
handle('attach-data', async (name, bytes) => {
  const base = path.basename(String(name || '')).slice(0, 200);
  const extension = path.extname(base).slice(1).toLowerCase();
  if (!base || ![...ATTACH_EXTENSIONS, 'doc', 'xls'].includes(extension))
    throw new Error(
      'Format non pris en charge : PDF, Word, Excel, consignes, code ou données (.csv, .json…).',
    );
  if (!(bytes instanceof Uint8Array)) throw new Error('Fichier illisible.');
  if (bytes.length > (extension === 'pdf' ? 25 : 50) * 1024 * 1024)
    throw new Error(
      extension === 'pdf' ? 'Choisissez un PDF de moins de 25 Mo.' : 'Fichier limité à 50 Mo.',
    );
  const dir = await fs.mkdtemp(path.join(app.getPath('temp'), 'localia-depot-'));
  const file = path.join(dir, base);
  try {
    await fs.writeFile(file, bytes, { mode: 0o600 });
    return await importAttachment(file);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
// Photo jointe (bouton, dépôt ou collage) : la page l'a déjà réduite ; on vérifie le format réel
// (signature du fichier) avant de la garder, chiffrée si le chiffrement est actif.
const IMAGE_TYPES = [
  ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/png', (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  [
    'image/webp',
    (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP',
  ],
  ['image/gif', (b) => b.subarray(0, 4).toString() === 'GIF8'],
];
handle('attach-image', async (name, bytes) => {
  if (!(bytes instanceof Uint8Array) || !bytes.length) throw new Error('Photo illisible.');
  if (bytes.length > 8 * 1024 * 1024) throw new Error('Photo limitée à 8 Mo.');
  const buffer = Buffer.from(bytes);
  const type = IMAGE_TYPES.find(([, test]) => test(buffer));
  if (!type) throw new Error('Format de photo non pris en charge : JPEG, PNG, WebP ou GIF.');
  const doc = {
    id: crypto.randomUUID(),
    name: path.basename(String(name || 'photo')).slice(0, 200),
    image: true,
    mime: type[0],
    data: buffer.toString('base64'),
  };
  await fs.mkdir(documentsPath(), { recursive: true });
  await fs.writeFile(
    path.join(documentsPath(), doc.id + '.json'),
    documentCodec.encode(JSON.stringify(doc)),
    { mode: 0o600 },
  );
  return { id: doc.id, name: doc.name, size: buffer.length };
});
async function saveTextAttachment(file) {
  if ((await fs.stat(file)).size > 50_000_000) throw new Error('Fichier limité à 50 Mo.');
  const name = path.basename(file);
  const buffer = await fs.readFile(file);
  const prepared = /\.xlsx$/i.test(name)
    ? tables.prepareWorkbook(name, office.xlsxSheets(buffer))
    : tables.prepareAttachment(name, buffer);
  const doc = { id: crypto.randomUUID(), name, file: true, ...prepared };
  await fs.mkdir(documentsPath(), { recursive: true });
  await fs.writeFile(
    path.join(documentsPath(), doc.id + '.json'),
    documentCodec.encode(JSON.stringify(doc)),
    { mode: 0o600 },
  );
  return {
    id: doc.id,
    name,
    kind: doc.kind,
    summary: doc.summary,
    preview: doc.kind === 'table' ? doc.content : null,
  };
}
// Documents d'un projet : plusieurs fichiers à la fois (boîte de dialogue ou dépôt dans la page).
// Chaque fichier est lu à part : une erreur sur l'un n'empêche pas les autres.
async function importProjectFiles(files) {
  const added = [];
  const errors = [];
  for (const [index, { file, name }] of files.entries()) {
    send({ kind: 'project-document', data: { name, index, total: files.length } });
    try {
      added.push(
        await projectDocs.importProjectDocument(file, {
          directory: documentsPath(),
          codec: documentCodec,
          onProgress: (data) => send({ kind: 'ocr', data }),
        }),
      );
    } catch (error) {
      errors.push({ name, error: error.message });
    }
  }
  return { added, errors };
}
handle('project-documents-add', async () => {
  const result = await dialog.showOpenDialog(window, {
    title: 'Ajouter des documents au projet',
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: 'PDF, Word, Excel, PowerPoint, CSV, textes et photos',
        extensions: projectDocs.PROJECT_EXTENSIONS,
      },
    ],
  });
  if (result.canceled || !result.filePaths.length) return null;
  return importProjectFiles(
    result.filePaths.slice(0, 50).map((file) => ({ file, name: path.basename(file) })),
  );
});
// Fichiers déposés : la page transmet noms et contenus (jamais un chemin).
handle('project-documents-drop', async (items) => {
  if (!Array.isArray(items) || !items.length || items.length > 50)
    throw new Error('Déposez entre 1 et 50 fichiers à la fois.');
  const dir = await fs.mkdtemp(path.join(app.getPath('temp'), 'localia-projet-'));
  try {
    const files = [];
    for (const [i, item] of items.entries()) {
      const name = path.basename(String(item?.name || '')).slice(0, 200);
      if (!name || !(item.bytes instanceof Uint8Array)) throw new Error('Fichier illisible.');
      if (item.bytes.length > 50 * 1024 * 1024)
        throw new Error(`${name} : fichier limité à 50 Mo.`);
      const sub = path.join(dir, String(i));
      await fs.mkdir(sub);
      const file = path.join(sub, name);
      await fs.writeFile(file, item.bytes, { mode: 0o600 });
      files.push({ file, name });
    }
    return await importProjectFiles(files);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
// --- Accès depuis les autres appareils -----------------------------------------------------------
const remotePort = () => Number(process.env.LOCALIA_REMOTE_PORT) || remote.DEFAULT_PORT;
let remoteServer = null;
let remoteError = null;
let remoteState = null; // { token, devices }
const remoteStreams = new Map(); // requestId → fonction d'envoi au téléphone
const remotePending = new Map(); // requestId → fin de la réponse
const remoteHosts = () => [
  '127.0.0.1',
  'localhost',
  ...remote.addresses(os.networkInterfaces()).map((a) => a.address),
];
async function loadRemoteState() {
  remoteState = await readJson('distance.json', null, 'Accès à distance illisible.');
  if (!remoteState?.token) {
    remoteState = { token: remote.newToken(), devices: [] };
    await writeJson('distance.json', remoteState, 'Accès à distance trop volumineux.');
  }
  return remoteState;
}
let devicesSavedAt = 0;
function rememberDevice(client) {
  const devices = remoteState.devices || [];
  const known = devices.find((d) => d.ip === client.ip && d.userAgent === client.userAgent);
  if (known) known.lastSeen = new Date().toISOString();
  else
    devices.unshift({
      ip: client.ip,
      userAgent: client.userAgent,
      lastSeen: new Date().toISOString(),
    });
  remoteState.devices = devices.slice(0, 20);
  if (Date.now() - devicesSavedAt > 60000) {
    devicesSavedAt = Date.now();
    writeJson('distance.json', remoteState, 'Accès à distance trop volumineux.').catch(() => {});
  }
}
async function remoteApi(route, method, body, res, client) {
  rememberDevice(client);
  if (route === 'etat' && method === 'GET') {
    const tags = await request('/api/tags', null, AbortSignal.timeout(3000))
      .then((r) => r.json())
      .catch(() => null);
    const settings = await readSettings();
    return client.json(200, {
      ollama: Boolean(tags) || (await readRegistry()).length > 0,
      models: (tags?.models || [])
        .filter(
          (m) =>
            !m.remote_host &&
            !/cloud/i.test(m.name) &&
            !isEmbeddingModel(m) &&
            !semantic.isEmbeddingModel(m.name),
        )
        .map((m) => m.name),
      lastModel: settings.lastModel,
      occupe: tasks.has(taskKey('chat')),
    });
  }
  if (route === 'conversations' && method === 'GET') {
    const list = await readJson('conversations.json', [], 'Historique illisible.');
    return client.json(
      200,
      list.slice(0, 50).map((c) => ({
        id: c.id,
        title: c.title,
        messages: c.messages.length,
        document: c.document?.name || null,
      })),
    );
  }
  const one = /^conversations\/([\w-]{1,80})$/.exec(route);
  if (one && method === 'GET') {
    const c = (await readJson('conversations.json', [], 'Historique illisible.')).find(
      (x) => x.id === one[1],
    );
    if (!c) return client.json(404, { erreur: 'Conversation introuvable.' });
    return client.json(200, {
      id: c.id,
      title: c.title,
      document: c.document?.name || null,
      messages: c.messages.map((m) => ({
        role: m.role,
        content: m.content,
        skill: m.skill || null,
      })),
    });
  }
  if (route === 'question' && method === 'POST') {
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text || text.length > 20000)
      return client.json(400, { erreur: 'Question vide ou trop longue.' });
    if (!window || window.isDestroyed())
      return client.json(503, { erreur: 'Localia n’est pas ouverte sur le Mac.' });
    const requestId = crypto.randomUUID();
    const emit = client.stream();
    remoteStreams.set(requestId, emit);
    const done = new Promise((resolve) => {
      remotePending.set(requestId, resolve);
      setTimeout(
        () => resolve({ ok: false, error: 'Pas de réponse de Localia à temps.' }),
        30 * 60000,
      );
    });
    res.on('close', () => remoteStreams.delete(requestId));
    emit('debut', {});
    send({
      kind: 'remote',
      data: {
        requestId,
        text,
        conversationId: typeof body.conversationId === 'string' ? body.conversationId : null,
        model: typeof body.model === 'string' ? body.model : null,
      },
    });
    const result = await done;
    remotePending.delete(requestId);
    remoteStreams.delete(requestId);
    emit('fin', result);
    return res.end();
  }
  return client.json(404, { erreur: 'Introuvable.' });
}
async function startRemote() {
  if (remoteServer) return;
  await loadRemoteState();
  remoteError = null;
  const server = remote.createServer({
    token: () => remoteState.token,
    allowedHosts: remoteHosts,
    api: remoteApi,
  });
  await new Promise((resolve) => {
    server.once('error', (error) => {
      remoteError =
        error.code === 'EADDRINUSE'
          ? `Le port ${remotePort()} est déjà utilisé par un autre programme.`
          : error.message;
      resolve();
    });
    server.listen(remotePort(), '0.0.0.0', () => {
      remoteServer = server;
      resolve();
    });
  });
}
async function stopRemote() {
  const server = remoteServer;
  remoteServer = null;
  for (const resolve of remotePending.values())
    resolve({ ok: false, error: 'Accès à distance coupé sur le Mac.' });
  if (server)
    await new Promise((resolve) => server.close(resolve) || server.closeAllConnections?.());
}
async function remoteStatus() {
  const enabled = (await readSettings()).remote.enabled;
  const port = remoteServer?.address()?.port ?? remotePort();
  const list = [];
  if (remoteServer && remoteState)
    for (const a of remote.addresses(os.networkInterfaces())) {
      const url = `http://${a.address}:${port}/#cle=${remoteState.token}`;
      const svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
      list.push({
        ...a,
        url: `http://${a.address}:${port}/`,
        qr: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'),
      });
    }
  return {
    enabled,
    running: Boolean(remoteServer),
    port,
    error: remoteError,
    addresses: list,
    devices: (remoteState?.devices || []).slice(0, 10),
  };
}
handle('remote-status', remoteStatus);
handle('remote-enable', async (on) => {
  const settings = await readSettings();
  await writeJson(
    'settings.json',
    { ...settings, remote: { enabled: on === true } },
    'Réglages trop volumineux.',
  );
  if (on === true) await startRemote();
  else await stopRemote();
  return remoteStatus();
});
// Nouvelle clé : tous les appareils doivent scanner le nouveau QR code.
handle('remote-reset', async () => {
  remoteState = { token: remote.newToken(), devices: [] };
  await writeJson('distance.json', remoteState, 'Accès à distance trop volumineux.');
  return remoteStatus();
});
handle('remote-done', (requestId, info) => {
  const resolve = remotePending.get(requestId);
  if (resolve)
    resolve({
      ok: info?.ok === true,
      error: typeof info?.error === 'string' ? info.error : null,
      conversationId: typeof info?.conversationId === 'string' ? info.conversationId : null,
      text: typeof info?.text === 'string' ? info.text : null,
    });
});

// --- Lire une page web ----------------------------------------------------------------------------
// Sur demande explicite (adresse donnée par l'utilisateur). Chaque adresse, redirections comprises,
// est vérifiée : jamais d'adresse privée ou locale (Ollama, routeur, autres machines du réseau).
const lookupAll = (host) =>
  (process.env.LOCALIA_TEST_DATA && global.localiaLookup
    ? global.localiaLookup(host)
    : dns.promises.lookup(host, { all: true })
  ).then((list) => list.map((a) => a.address));
async function publicUrl(value) {
  const url = web.checkUrl(value);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = net.isIP(host) ? [host] : await lookupAll(host).catch(() => []);
  if (!addresses.length) throw new Error(`Site introuvable : ${url.hostname}.`);
  if (addresses.some(web.isPrivateAddress))
    throw new Error('Adresse du réseau local ou réservée : refusée.');
  return url;
}
handle('web-fetch', async (value) => {
  let url = await publicUrl(value);
  let response;
  for (let hop = 0; ; hop++) {
    try {
      response = await fetch(url, {
        redirect: 'manual',
        headers: {
          'User-Agent': `Localia/${app.getVersion()} (lecture de page)`,
          Accept: 'text/html, text/plain, application/pdf;q=0.9',
        },
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw new Error(
        `${url.hostname} ne répond pas : vérifiez l’adresse et la connexion Internet.`,
      );
    }
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      if (hop >= web.MAX_REDIRECTS) throw new Error('Trop de redirections.');
      url = await publicUrl(new URL(location, url).href);
      continue;
    }
    break;
  }
  if (!response.ok) throw new Error(`${url.hostname} : erreur ${response.status}.`);
  // Taille limitée, lue par morceaux : une page énorme est interrompue.
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > web.MAX_BYTES) throw new Error('Page trop volumineuse (5 Mo au plus).');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (type.includes('application/pdf') || bytes.subarray(0, 5).toString() === '%PDF-') {
    const temp = path.join(os.tmpdir(), `localia-web-${crypto.randomUUID()}.pdf`);
    await fs.writeFile(temp, bytes, { mode: 0o600 });
    try {
      const doc = await importPdf(temp, documentsPath(), documentCodec);
      return {
        kind: 'pdf',
        doc: { ...doc, name: path.basename(url.pathname) || doc.name, source: url.href },
      };
    } finally {
      await fs.rm(temp, { force: true });
    }
  }
  if (!/text\/(html|plain)|application\/xhtml/.test(type))
    throw new Error(
      `Type de contenu non pris en charge (${type || 'inconnu'}) : seulement des pages web, du texte ou des PDF.`,
    );
  return {
    kind: type.includes('text/plain') ? 'text' : 'html',
    url: url.href,
    html: web.decodeHtml(bytes, type),
  };
});
// Texte extrait de la page (dans l'interface, sans rien exécuter) enregistré comme un document.
handle('web-save', async (payload) => {
  const url = web.checkUrl(payload?.url).href;
  const title = typeof payload.title === 'string' ? payload.title.trim().slice(0, 200) : '';
  if (typeof payload.text !== 'string' || payload.text.length > 1_000_000)
    throw new Error('Texte de page invalide.');
  const pages = web.splitSections(payload.text);
  const characters = pages.reduce((n, p) => n + p.text.length, 0);
  if (characters < 200)
    throw new Error(
      'Presque aucun texte lisible sur cette page (contenu chargé par JavaScript, ou page de connexion). Essayez la version PDF ou une autre adresse.',
    );
  const doc = {
    id: crypto.randomUUID(),
    name: title || new URL(url).hostname,
    source: url,
    web: true,
    fetchedAt: new Date().toISOString(),
    pageCount: pages.length,
    emptyPages: [],
    pages,
  };
  await fs.mkdir(documentsPath(), { recursive: true });
  await fs.writeFile(
    path.join(documentsPath(), doc.id + '.json'),
    documentCodec.encode(JSON.stringify(doc)),
    { mode: 0o600 },
  );
  const { pages: _, ...summary } = doc;
  return { ...summary, characters, alerts: detectInjection(pages) };
});
handle('open-source', async (value) => {
  const url = web.checkUrl(value);
  await shell.openExternal(url.href);
});
handle('delete-document', (id) => deleteDocument(documentsPath(), id));

// --- Preuve locale : journal réseau, emplacement et taille des données ---------------------------
async function folderSize(dir) {
  let total = 0;
  for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) total += await folderSize(full);
    else if (entry.isFile()) total += (await fs.stat(full).catch(() => ({ size: 0 }))).size;
  }
  return total;
}
handle('privacy-proof', async () => {
  const dir = app.getPath('userData');
  const settings = await readSettings();
  return {
    ...netlog.snapshot(30),
    dataDir: dir,
    dataBytes: await folderSize(dir),
    encryption: encryptionEnabled,
    online: Boolean(settings.online?.bibliography),
    updates: settings.updates !== 'off',
    remote: Boolean(settings.remote?.enabled),
    devices: (remoteState?.devices || []).length,
  };
});
handle('privacy-proof-clear', async () => {
  netlog.clear();
  await writeJson('reseau.json', netlog.toJSON(), 'Journal réseau trop volumineux.');
});
handle('open-data-folder', async () => {
  const error = await shell.openPath(app.getPath('userData'));
  if (error) throw new Error(error);
});

// --- Recherche par le sens (semantic.cjs) -------------------------------------------------------
// Modèle d'embeddings installé dans Ollama (embeddinggemma de préférence), sinon null.
async function embeddingModel() {
  const tags = await request('/api/tags', null, AbortSignal.timeout(3000))
    .then((r) => r.json())
    .catch(() => null);
  if (!tags) return null;
  const names = (tags.models || [])
    .filter((m) => isEmbeddingModel(m) || semantic.isEmbeddingModel(m.name))
    .map((m) => m.name);
  return names.find((n) => n.startsWith(semantic.EMBED_MODEL)) || names[0] || null;
}
const ollamaEmbed = (model) => async (texts) => {
  const response = await request(
    '/api/embed',
    { model, input: texts, truncate: true, keep_alive: '2m' },
    AbortSignal.timeout(600000),
  );
  const data = await response.json();
  if (!Array.isArray(data.embeddings) || data.embeddings.length !== texts.length)
    throw new Error('Réponse du modèle de recherche invalide.');
  return data.embeddings;
};
// Index chiffré comme les documents (même clé), un fichier par document.
const indexPath = (id) => path.join(documentsPath(), 'sens', id + '.json');
const indexStore = {
  load: async (id) => JSON.parse(documentCodec.decode(await fs.readFile(indexPath(id)))),
  save: async (id, value) => {
    await fs.mkdir(path.dirname(indexPath(id)), { recursive: true });
    await fs.writeFile(indexPath(id), documentCodec.encode(JSON.stringify(value)), {
      mode: 0o600,
    });
  },
};
// Échange avec le modèle, quel que soit son moteur (flux au format d'Ollama) ; renvoie le nom du
// moteur hors Ollama (apple, foundry, integre), sinon null.
async function runModel({ model, body, signal, onData }) {
  if (appleFm.isApple(model)) {
    await appleFm.chat({ body, signal, onData });
    return 'apple';
  }
  if (foundry.isFoundry(model)) {
    await foundry.chat({ base: await foundryBase(), model, body, signal, onData });
    return 'foundry';
  }
  if (localEngine.isLocal(model)) {
    // Moteur intégré : même format de flux qu'Ollama.
    const entry = await localEntry(model);
    await engine().chat({ file: entry.file, body, signal, onData });
    return 'integre';
  }
  const response = await request('/api/chat', body, signal);
  await readStream(response.body, onData);
  return null;
}
// Fiches de lecture des documents de projet (project-synthesis.cjs), chiffrées comme les documents :
// un fichier par document, une fiche par modèle.
const fichePath = (id) => path.join(documentsPath(), 'fiches', id + '.json');
const ficheStore = {
  load: async (id) => JSON.parse(documentCodec.decode(await fs.readFile(fichePath(id)))),
  save: async (id, value) => {
    await fs.mkdir(path.dirname(fichePath(id)), { recursive: true });
    await fs.writeFile(fichePath(id), documentCodec.encode(JSON.stringify(value)), {
      mode: 0o600,
    });
  },
};
// Fiche de chaque document : reprise si ce modèle l'a déjà rédigée, sinon rédigée maintenant
// (sans réflexion, 700 jetons au plus), document après document, progression envoyée.
async function projectFiches(docs, model, { numCtx, modelSettings, info, signal, lang }) {
  const entries = [];
  for (const [i, doc] of docs.entries()) {
    const stored = await ficheStore.load(doc.id).catch(() => ({}));
    if (stored[model]?.text) {
      entries.push({ doc, fiche: stored[model].text, reused: true });
      continue;
    }
    send({ kind: 'project-fiche', data: { name: doc.name, index: i + 1, total: docs.length } });
    const { messages } = projectSynthesis.ficheMessages(doc, documentBudget(numCtx, 700), lang);
    const body = chatBody({
      model,
      messages,
      numCtx,
      modelSettings: { ...modelSettings, options: { ...modelSettings.options, num_predict: 700 } },
      info,
      keepAlive: '5m',
    });
    if (info?.capabilities?.includes('thinking')) body.think = false;
    let text = '';
    try {
      await runModel({
        model,
        body,
        signal,
        onData: (data) => {
          text += data.message?.content || '';
        },
      });
    } catch (error) {
      if (signal.aborted) throw error;
      entries.push({ doc, fiche: null, reason: `Fiche non rédigée : ${error.message}` });
      continue;
    }
    if (signal.aborted) throw new Error('annulée');
    text = text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    if (text) {
      await ficheStore.save(doc.id, { ...stored, [model]: { text, at: new Date().toISOString() } });
      entries.push({ doc, fiche: text, reused: false });
    } else
      entries.push({
        doc,
        fiche: null,
        reason: 'Fiche vide : ce document n’a pas pu être résumé.',
      });
  }
  return entries;
}
// Fiches gardées pour les documents d'un projet (nombre par modèle), et remise à zéro : elles
// seront rédigées de nouveau à la prochaine question générale.
handle('project-fiches', async (projectId) => {
  const project = await projectFor(projectId);
  const byModel = {};
  for (const d of project.documents) {
    const stored = await ficheStore.load(d.id).catch(() => ({}));
    for (const m of Object.keys(stored)) byModel[m] = (byModel[m] || 0) + 1;
  }
  return { documents: project.documents.length, byModel };
});
handle('project-fiches-reset', async (projectId) => {
  const project = await projectFor(projectId);
  for (const d of project.documents) await fs.rm(fichePath(d.id), { force: true });
  return true;
});
async function projectSemanticScores(docs, question, model) {
  return semantic.semanticScores({
    docs,
    question,
    embed: ollamaEmbed(model),
    model,
    ...indexStore,
    onProgress: (p) => send({ kind: 'semantic-progress', data: p }),
  });
}
const projectFor = async (projectId) => {
  const projects = normalizeProjects(await readJson('projects.json', [], 'Projets illisibles.'));
  const project = projects.find((p) => p.id === projectId);
  if (!project) throw new Error('Projet introuvable : il a peut-être été supprimé.');
  return project;
};
handle('semantic-status', async () => ({ model: await embeddingModel() }));
// Recherche dans les documents du projet : par le sens si le modèle est là, sinon par les mots.
handle('semantic-search', async (projectId, query) => {
  if (typeof query !== 'string' || !query.trim() || query.length > 500)
    throw new Error('Recherche invalide.');
  const project = await projectFor(projectId);
  const docs = (await loadProjectDocuments(project)).filter((d) => d.pages.length);
  const model = await embeddingModel();
  let scores = null;
  let warning = null;
  if (model && docs.length)
    scores = await projectSemanticScores(docs, query, model).catch((error) => {
      warning = error.message;
      return null;
    });
  return { results: semantic.searchPassages(docs, query, scores), model, warning };
});
// Installation du modèle de recherche (Ollama), progression envoyée à l'interface.
let semanticPull = null;
handle('semantic-install', async () => {
  if (semanticPull) return semanticPull;
  semanticPull = (async () => {
    const response = await request(
      '/api/pull',
      { model: semantic.EMBED_MODEL, stream: true },
      AbortSignal.timeout(3600000),
    );
    await readStream(response.body, (data) => send({ kind: 'semantic-install', data }));
    return { model: await embeddingModel() };
  })().finally(() => {
    semanticPull = null;
  });
  return semanticPull;
});
// Texte des documents d'un projet (document illisible ou supprimé : sans pages).
async function loadProjectDocuments(project) {
  const loaded = [];
  for (const d of project.documents)
    loaded.push({
      ...(await loadDocument(documentsPath(), d.id, documentCodec).catch(() => ({ pages: [] }))),
      id: d.id,
      name: d.name,
      type: d.type,
    });
  return loaded;
}
// Recherche commune : pages des documents des projets contenant tous les mots de la recherche
// (filtre : '' = tous les projets, sinon l'identifiant d'un projet).
handle('search-documents', async (query, filter) => {
  const words = search.searchWords(typeof query === 'string' ? query.slice(0, 500) : '');
  if (!words.length) return [];
  const projects = normalizeProjects(await readJson('projects.json', [], 'Projets illisibles.'));
  const docs = [];
  for (const project of projects) {
    if (filter && project.id !== filter) continue;
    for (const d of await loadProjectDocuments(project))
      docs.push({ ...d, projectId: project.id, projectName: project.name });
  }
  return search.searchPages(docs, words);
});
// Une page (section, diapositive) d'un document de projet, pour la lire dans son contexte.
handle('document-page', async (projectId, docId, number) => {
  const projects = normalizeProjects(await readJson('projects.json', [], 'Projets illisibles.'));
  const project = projects.find((p) => p.id === projectId);
  const card = project?.documents.find((d) => d.id === docId);
  if (!card) throw new Error('Ce document ne fait plus partie du projet.');
  const doc = await loadDocument(documentsPath(), docId, documentCodec);
  const page = doc.pages.find((p) => p.number === number) || doc.pages[0];
  if (!page) throw new Error('Ce document ne contient pas de texte.');
  return {
    name: card.name,
    type: card.type,
    number: page.number,
    count: doc.pages.length,
    text: page.text,
  };
});
// Vérifications automatiques d'une réponse (calculs ; avec document : pages, citations, chiffres ;
// avec projet : chaque source citée comparée au passage du document).
handle('verify-answer', async (payload) => {
  const answer = payload?.answer;
  const question = typeof payload?.question === 'string' ? payload.question.slice(0, 100000) : '';
  if (typeof answer !== 'string' || answer.length > 200000) throw new Error('Réponse invalide.');
  const doc = payload.documentId
    ? await loadDocument(documentsPath(), payload.documentId, documentCodec)
    : null;
  let projectDocs = null;
  if (typeof payload.projectId === 'string') {
    const projects = normalizeProjects(await readJson('projects.json', [], 'Projets illisibles.'));
    const project = projects.find((p) => p.id === payload.projectId);
    if (project?.documents.length)
      projectDocs = (await loadProjectDocuments(project)).filter((d) => d.pages.length);
  }
  const report = verifyAnswer({ answer, question, doc, projectDocs });
  // Question décrivant un dossier (Benchmark « Actions sur fichiers ») : plan vérifié.
  const plan = checkPlanAnswer(answer, question);
  if (plan) report.plan = plan;
  return report;
});
handle('prune-documents', (keepIds) => pruneDocuments(documentsPath(), keepIds));
// Modèles d'Ollama et du moteur intégré, dans une seule liste ; Ollama arrêté n'empêche pas
// d'utiliser les modèles du moteur intégré.
handle('models', async () => {
  let ollama = null;
  let ollamaError = null;
  try {
    // Modèles d'embeddings (recherche par le sens) : pas des modèles de conversation.
    ollama = (await (await request('/api/tags')).json()).models.filter(
      (m) =>
        !m.remote_host &&
        !/cloud/i.test(m.name) &&
        !isEmbeddingModel(m) &&
        !semantic.isEmbeddingModel(m.name),
    );
  } catch (error) {
    ollamaError = error;
  }
  const local = (await readRegistry()).map((m) => ({
    name: m.name,
    size: m.size,
    engine: 'integre',
    details: { family: m.architecture, parameter_size: m.sizeLabel },
  }));
  // Foundry Local : seulement s'il tourne déjà (démarré par le bouton « Foundry Local »).
  const base = await foundry.endpoint().catch(() => null);
  const fromFoundry = base ? await foundry.listModels(base).catch(() => []) : [];
  // Modèle d'Apple : seulement s'il est disponible sur ce Mac (macOS 26, Apple Intelligence).
  const apple = (await appleState()).available
    ? [{ name: appleFm.MODEL, size: 0, engine: 'apple', details: { family: 'apple' } }]
    : [];
  if (!ollama && !local.length && !fromFoundry.length && !apple.length) throw ollamaError;
  return [
    ...(ollama || []).map((m) => ({ ...m, engine: 'ollama' })),
    ...local,
    ...fromFoundry,
    ...apple,
  ];
});

// --- Moteur intégré (llama.cpp) ------------------------------------------------------------------
const readRegistry = async () =>
  localEngine.normalizeRegistry(
    await readJson('modeles-integres.json', [], 'Liste des modèles du moteur intégré illisible.'),
  );
let engineInstance = null;
// Réglage de la carte graphique, lu au démarrage et mis à jour à chaque enregistrement des réglages.
let gpuMode = 'auto';
const engine = () =>
  (engineInstance ||= localEngine.createEngine({
    utilityProcess,
    workerPath: path.join(__dirname, 'llama-worker.mjs'),
    env: () => ({ ...process.env, LOCALIA_GPU: gpuMode }),
  }));
// Le moteur lit le réglage à son démarrage : il est arrêté, et redémarre à la demande suivante.
function setGpuMode(mode) {
  if (mode === gpuMode) return;
  gpuMode = mode;
  engineInstance?.stop();
  engineInstance = null;
}
handle('engine-gpu', async () => ({ ...(await engine().gpuInfo()), mode: gpuMode }));
// Version des règles de détection de la réflexion (llama-worker.mjs, canThink) : à augmenter
// quand elles changent, pour que les modèles déjà enregistrés soient relus.
const THINKING_CHECK = 2;
async function localEntry(name) {
  const entry = (await readRegistry()).find((m) => m.name === name);
  if (!entry) throw new Error(`Modèle du moteur intégré introuvable : ${name}.`);
  if (!(await fs.stat(entry.file).catch(() => null)))
    throw new Error(
      `Le fichier du modèle ${name} a disparu (supprimé dans Ollama ?). Retirez-le de la liste.`,
    );
  return entry;
}
// Réglages enregistrés par Ollama (num_ctx, température…) écrits comme dans un Modelfile.
const modelfileText = (parameters) =>
  Object.entries(parameters || {})
    .flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => `${k} ${x}`) : [`${k} ${v}`]))
    .join('\n');
handle('local-models', readRegistry);
// Erreurs du processus du moteur lui-même (arrêté, pas démarré) : sans rapport avec le modèle.
const ENGINE_DOWN = /moteur intégré (s’est arrêté|ne démarre pas)/;
// Modèle déjà téléchargé par Ollama, utilisé tel quel par le moteur intégré (aucune copie).
handle('local-import', async (name) => {
  const origin = modelName(name);
  const { file, digest, size, parameters } = await localEngine.ollamaModelFile(origin);
  let info;
  try {
    info = await engine().check(file);
  } catch (error) {
    // Moteur arrêté ou pas démarré : le modèle n'y est pour rien, le dire tel quel.
    if (ENGINE_DOWN.test(error.message)) throw error;
    throw new Error(
      `Ce modèle n’est pas lisible par le moteur intégré : Ollama l’a converti dans son propre format (${error.message.slice(0, 120)}). Il faudra le télécharger depuis Hugging Face.`,
    );
  }
  const entry = {
    name: localEngine.PREFIX + origin,
    file,
    source: 'ollama',
    origin,
    size,
    digest,
    architecture: info.architecture,
    sizeLabel: info.sizeLabel,
    contextLength: info.contextLength,
    thinking: Boolean(info.thinking),
    thinkingCheck: THINKING_CHECK,
    parameters,
    addedAt: new Date().toISOString(),
  };
  const registry = (await readRegistry()).filter((m) => m.name !== entry.name);
  await writeJson('modeles-integres.json', [...registry, entry], 'Liste trop volumineuse.');
  return entry;
});
handle('local-remove', async (name) => {
  const registry = await readRegistry();
  const entry = registry.find((m) => m.name === name);
  await writeJson(
    'modeles-integres.json',
    registry.filter((m) => m.name !== name),
    'Liste trop volumineuse.',
  );
  // Fichier téléchargé par Localia : supprimé (ceux d'Ollama restent à Ollama).
  if (entry?.source === 'huggingface' && path.dirname(entry.file) === modelsDir()) {
    engineInstance?.unload();
    await fs.rm(entry.file, { force: true });
  }
});

// --- Téléchargement des modèles depuis Hugging Face ------------------------------------------------
const modelsDir = () => dataPath('modeles');
// --- Dictée vocale (Whisper sur l'ordinateur) ---------------------------------------------------
let dictationInstance = null;
const dictation = () =>
  (dictationInstance ??= createDictation({
    dir: dataPath('dictee'),
    ...(process.env.LOCALIA_FAKE_WHISPER === '1' ? fakeDictation : { downloadFile }),
  }));
handle('dictation-status', () => dictation().status());
handle('dictation-download', () =>
  dictation().download((p) => send({ kind: 'dictation', data: p })),
);
handle('dictation-cancel', () => dictation().cancel());
handle('dictation-transcribe', (pcm, lang) => dictation().transcribe(pcm, lang));
// Micro : sur macOS, l'autorisation du système est demandée au premier usage.
handle('microphone-access', async () => {
  if (process.platform !== 'darwin') return true;
  if (systemPreferences.getMediaAccessStatus('microphone') === 'granted') return true;
  return systemPreferences.askForMediaAccess('microphone');
});
// --- Mises à jour de Localia ---------------------------------------------------------------------
let updaterInstance = null;
const updater = () =>
  (updaterInstance ??=
    process.env.LOCALIA_FAKE_UPDATE === '1'
      ? updates.fakeUpdater({ send })
      : updates.createUpdater({
          currentVersion: app.getVersion(),
          platform: process.platform,
          arch: process.arch,
          // Version signée par package:diffusion (Developer ID) : installation automatique sur Mac.
          signed: require('../package.json').signedRelease === true,
          packaged: app.isPackaged,
          downloadsDir: app.getPath('downloads'),
          send,
          downloadFile,
          openPath: (file) => shell.openPath(file),
        }));
handle('update-status', () => ({
  version: app.getVersion(),
  mode: updater().mode,
  // Délai de la recherche au démarrage (réduit par les tests).
  delay: Number(process.env.LOCALIA_UPDATE_DELAY) || 8000,
}));
handle('update-check', () => updater().check());
handle('update-download', () => updater().download());
handle('update-install', () => updater().install());
// Notes de version : page GitHub de Localia seulement, ouverte dans le navigateur.
handle('update-notes', async (url) => {
  const parsed = new URL(String(url));
  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== 'github.com' ||
    !parsed.pathname.startsWith(`/${updates.REPO}/releases`)
  )
    throw new Error('Adresse non autorisée.');
  await shell.openExternal(parsed.href);
});
let currentDownload = null; // { id, controller }
const partialSize = (file) =>
  fs.stat(file + '.part').then(
    (s) => s.size,
    () => 0,
  );
handle('catalog-status', async () => {
  const registry = await readRegistry();
  const disk = await fs.statfs(app.getPath('userData')).catch(() => null);
  const partial = {};
  for (const m of CATALOG) partial[m.id] = await partialSize(path.join(modelsDir(), m.file));
  return {
    catalog: CATALOG,
    installed: registry.map((m) => m.name),
    partial,
    downloading: currentDownload?.id ?? null,
    memoryGB: Math.round(os.totalmem() / 2 ** 30),
    freeDiskGB: disk ? Math.round((disk.bavail * disk.bsize) / 1e9) : null,
    platform: process.platform,
    arch: process.arch,
  };
});
// Fichier GGUF d'un dépôt Hugging Face (adresse collée par l'utilisateur) : taille et empreinte
// lues par l'API ; dépôts à accès restreint refusés (compte et licence nécessaires).
async function resolveHuggingFace(address) {
  let url;
  try {
    url = new URL(String(address).trim());
  } catch {
    throw new Error('Adresse invalide : collez l’adresse d’un fichier .gguf sur huggingface.co.');
  }
  const m = /^\/([\w.-]+)\/([\w.-]+)\/(?:blob|resolve)\/([\w.-]+)\/(.+\.gguf)$/i.exec(url.pathname);
  if (url.hostname !== 'huggingface.co' || !m)
    throw new Error(
      'Adresse attendue : https://huggingface.co/<auteur>/<dépôt>/blob/main/<fichier>.gguf',
    );
  const [, owner, repo, revision, file] = m;
  const api = (route) =>
    fetch(`https://huggingface.co/api/models/${owner}/${repo}${route}`, {
      signal: AbortSignal.timeout(20000),
    }).then((r) =>
      r.ok ? r.json() : Promise.reject(new Error(`Hugging Face : erreur ${r.status}.`)),
    );
  const info = await api('');
  if (info.gated)
    throw new Error(
      'Ce dépôt est à accès restreint (compte et acceptation de licence) : choisissez une autre version.',
    );
  // Révision figée : une branche (« main ») est remplacée par son commit actuel, pour que le
  // fichier téléchargé soit celui dont l'empreinte vient d'être lue.
  const commit = (await api(`/revision/${encodeURIComponent(revision)}`)).sha;
  if (!/^[0-9a-f]{40}$/.test(commit || '')) throw new Error('Révision introuvable dans ce dépôt.');
  const folder = path.posix.dirname(file);
  const tree = await api(`/tree/${commit}${folder === '.' ? '' : '/' + folder}`);
  const entry = tree.find((x) => x.path === file);
  if (!entry?.lfs?.oid) throw new Error('Fichier introuvable dans ce dépôt.');
  const license = (info.tags || []).find((t) => t.startsWith('license:'))?.slice(8) || 'inconnue';
  const id = path.posix
    .basename(file, '.gguf')
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .slice(0, 80);
  return {
    id,
    label: path.posix.basename(file),
    repo: `${owner}/${repo}`,
    file: path.posix.basename(file),
    revision: commit,
    url: `https://huggingface.co/${owner}/${repo}/resolve/${commit}/${file}`,
    size: entry.lfs.size,
    sha256: entry.lfs.oid,
    license,
  };
}
// Empreinte SHA-256 d'un fichier, lue par morceaux (fichiers de plusieurs Go).
async function fileSha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of require('node:fs').createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function installModel(model) {
  if (currentDownload) throw new Error('Un téléchargement est déjà en cours.');
  await fs.mkdir(modelsDir(), { recursive: true });
  // Même fichier déjà téléchargé par Ollama (même empreinte, recalculée) : rien à télécharger.
  // Tests automatiques seulement : fichier Ollama simulé (creux), empreinte non recalculée.
  send({ kind: 'download', data: { id: model.id, phase: 'vérification' } });
  const trustBlob = process.env.LOCALIA_TEST_DATA && process.env.LOCALIA_TEST_TRUST_OLLAMA;
  const shared = await localEngine.ollamaBlobWithSha(
    model.sha256,
    model.size,
    undefined,
    trustBlob ? null : fileSha256,
  );
  if (shared) return registerModel(model, shared, 'ollama');
  const dest = path.join(modelsDir(), model.file);
  // Fichier déjà là (téléchargement précédent, copie) : enregistré s'il a la bonne empreinte.
  if ((await fs.stat(dest).catch(() => null))?.size === model.size) {
    send({ kind: 'download', data: { id: model.id, phase: 'vérification' } });
    if ((await fileSha256(dest)) === model.sha256) return registerModel(model, dest, 'huggingface');
  }
  const remaining = model.size - (await partialSize(dest));
  const disk = await fs.statfs(modelsDir()).catch(() => null);
  if (disk && disk.bavail * disk.bsize < remaining + 2e9)
    throw new Error(
      `Place insuffisante : il faut ${Math.ceil((remaining + 2e9) / 1e9)} Go libres sur le disque.`,
    );
  const controller = new AbortController();
  currentDownload = { id: model.id, controller };
  try {
    await downloadFile({
      url: model.url || downloadUrl(model),
      dest,
      size: model.size,
      sha256: model.sha256,
      signal: controller.signal,
      onProgress: (p) => send({ kind: 'download', data: { id: model.id, ...p } }),
    });
  } catch (error) {
    if (controller.signal.aborted) return { cancelled: true };
    throw error;
  } finally {
    currentDownload = null;
  }
  return registerModel(model, dest, 'huggingface');
}
async function registerModel(model, dest, source) {
  send({ kind: 'download', data: { id: model.id, phase: 'essai du modèle' } });
  let info;
  try {
    info = await engine().check(dest);
  } catch (error) {
    if (ENGINE_DOWN.test(error.message)) throw error;
    throw new Error(
      `Fichier téléchargé et vérifié, mais le moteur intégré ne sait pas encore le faire tourner (${error.message.slice(0, 100)}). Une mise à jour de Localia sera nécessaire.`,
    );
  }
  const entry = {
    name: localEngine.PREFIX + model.id,
    file: dest,
    source,
    origin: `${model.repo}/${model.file}`,
    size: model.size,
    digest: `sha256:${model.sha256}`,
    architecture: info.architecture,
    sizeLabel: info.sizeLabel,
    contextLength: info.contextLength,
    thinking: Boolean(info.thinking),
    thinkingCheck: THINKING_CHECK,
    license: model.license,
    addedAt: new Date().toISOString(),
  };
  const registry = (await readRegistry()).filter((m) => m.name !== entry.name);
  await writeJson('modeles-integres.json', [...registry, entry], 'Liste trop volumineuse.');
  return entry;
}
handle('catalog-download', async (id) => {
  const model = catalogEntry(id);
  if (!model) throw new Error('Modèle inconnu du catalogue.');
  return installModel(model);
});
handle('hf-download', async (address) => installModel(await resolveHuggingFace(address)));
handle('download-cancel', () => currentDownload?.controller.abort());
// Modèle sur une clé USB (ou tout fichier GGUF) : installé sans Internet. Copie avec calcul de
// l'empreinte au fil de l'eau ; un fichier du catalogue est reconnu par son empreinte (licence et
// nom du catalogue), un autre est enregistré comme « fichier local » après un essai du moteur.
async function copyWithHash(source, dest, id, signal) {
  const { createReadStream, createWriteStream } = require('node:fs');
  const total = (await fs.stat(source)).size;
  const hash = createHash('sha256');
  let received = 0;
  let last = 0;
  const part = dest + '.copie';
  try {
    await require('node:stream/promises').pipeline(
      createReadStream(source),
      async function* (chunks) {
        for await (const chunk of chunks) {
          hash.update(chunk);
          received += chunk.length;
          if (received - last > 50e6 || received === total) {
            last = received;
            send({ kind: 'download', data: { id, phase: 'copie', received, total } });
          }
          yield chunk;
        }
      },
      createWriteStream(part, { mode: 0o600 }),
      { signal },
    );
    await fs.rename(part, dest);
  } catch (error) {
    await fs.rm(part, { force: true });
    throw error;
  }
  return hash.digest('hex');
}
handle('model-from-file', async () => {
  if (currentDownload) throw new Error('Un téléchargement ou une copie est déjà en cours.');
  const result = await dialog.showOpenDialog(window, {
    title: 'Installer un modèle depuis un fichier',
    properties: ['openFile'],
    filters: [{ name: 'Modèle GGUF', extensions: ['gguf'] }],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const source = result.filePaths[0];
  const file = path.basename(source);
  if (/-\d{5}-of-\d{5}\.gguf$/i.test(file))
    throw new Error(
      'Modèle en plusieurs morceaux : non pris en charge, choisissez un fichier unique.',
    );
  const fd = await fs.open(source, 'r');
  const magic = Buffer.alloc(4);
  await fd.read(magic, 0, 4, 0);
  await fd.close();
  if (magic.toString('latin1') !== 'GGUF') throw new Error('Ce fichier n’est pas un modèle GGUF.');
  const size = (await fs.stat(source)).size;
  await fs.mkdir(modelsDir(), { recursive: true });
  const disk = await fs.statfs(modelsDir()).catch(() => null);
  if (disk && disk.bavail * disk.bsize < size + 2e9)
    throw new Error(
      `Place insuffisante : il faut ${Math.ceil((size + 2e9) / 1e9)} Go libres sur le disque.`,
    );
  const dest = path.join(modelsDir(), file);
  const id = file
    .replace(/\.gguf$/i, '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9._-]+/g, '-')
    .slice(0, 80);
  const controller = new AbortController();
  currentDownload = { id, controller };
  let sha256;
  try {
    // Même fichier déjà copié (même taille et même empreinte) : pas de seconde copie.
    const existing = (await fs.stat(dest).catch(() => null))?.size === size;
    sha256 = existing ? await fileSha256(dest) : null;
    if (!existing || sha256 !== (await fileSha256(source)))
      sha256 = await copyWithHash(source, dest, id, controller.signal);
  } catch (error) {
    if (controller.signal.aborted) return { cancelled: true, copy: true };
    throw error;
  } finally {
    currentDownload = null;
  }
  const known = CATALOG.find((m) => m.sha256 === sha256);
  if (known) {
    // Nom du fichier du catalogue : le moteur et la Bibliothèque le retrouvent comme téléchargé.
    const named = path.join(modelsDir(), known.file);
    if (named !== dest) await fs.rename(dest, named);
    return registerModel(known, named, 'fichier');
  }
  return registerModel(
    {
      id,
      label: file,
      repo: 'fichier local',
      file,
      size,
      sha256,
      license: 'inconnue (fichier local)',
    },
    dest,
    'fichier',
  );
});
// Copie d'un modèle du moteur intégré vers une clé USB, avec son empreinte, pour l'installer sur
// un autre ordinateur sans Internet.
handle('model-to-file', async (name) => {
  if (currentDownload) throw new Error('Un téléchargement ou une copie est déjà en cours.');
  const model = (await readRegistry()).find((m) => m.name === name);
  if (!model) throw new Error('Modèle introuvable.');
  const result = await dialog.showOpenDialog(window, {
    title: 'Choisir la clé USB ou le dossier de destination',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const dest = path.join(result.filePaths[0], path.basename(model.file));
  const disk = await fs.statfs(result.filePaths[0]).catch(() => null);
  if (disk && disk.bavail * disk.bsize < model.size)
    throw new Error(
      `Place insuffisante sur la destination : il faut ${Math.ceil(model.size / 1e9)} Go.`,
    );
  const controller = new AbortController();
  currentDownload = { id: name, controller };
  try {
    const sha256 = await copyWithHash(model.file, dest, name, controller.signal);
    if (model.digest && model.digest !== `sha256:${sha256}`)
      throw new Error('La copie ne correspond pas au modèle : recommencez.');
    await fs.writeFile(dest + '.sha256', `${sha256}  ${path.basename(dest)}\n`);
  } catch (error) {
    if (controller.signal.aborted) return { cancelled: true, copy: true };
    throw error;
  } finally {
    currentDownload = null;
  }
  return { file: dest };
});
// Guide de démarrage : Ollama installé et actif, modèles, mémoire et place libre sur le disque.
handle('setup-status', async () => {
  const [version, tags, disk] = await Promise.all([
    request('/api/version', null, AbortSignal.timeout(3000))
      .then((r) => r.json())
      .catch(() => null),
    request('/api/tags', null, AbortSignal.timeout(3000))
      .then((r) => r.json())
      .catch(() => null),
    fs.statfs(os.homedir()).catch(() => null),
  ]);
  return {
    ollamaPath: platform.ollamaPath(),
    foundry: Boolean(process.env.LOCALIA_FOUNDRY_URL || foundry.foundryPath()),
    apple: await appleState(),
    running: Boolean(version || tags),
    version: version?.version ?? null,
    models: tags?.models?.length ?? 0,
    memoryGB: Math.round(os.totalmem() / 2 ** 30),
    freeDiskGB: disk ? Math.round((disk.bavail * disk.bsize) / 1e9) : null,
    platform: process.platform,
  };
});
// Onglet Performances : matériel, Ollama, modèles installés et chargés, vitesses déjà mesurées.
handle('pc-scan', async () => {
  const [system, gpus, disk, tags, loaded, measured] = await Promise.all([
    platform.systemInfo(),
    platform.graphicsCards(),
    fs.statfs(os.homedir()).catch(() => null),
    request('/api/tags', null, AbortSignal.timeout(3000))
      .then((r) => r.json())
      .catch(() => null),
    request('/api/ps', null, AbortSignal.timeout(3000))
      .then((r) => r.json())
      .catch(() => null),
    readJson('performance.json', {}, 'Mesures illisibles.').catch(() => ({})),
  ]);
  return {
    platform: process.platform,
    arch: process.arch,
    os: system.os,
    cpu: os.cpus()[0]?.model?.trim() ?? null,
    physicalCores: system.physicalCores,
    logicalCores: os.cpus().length,
    memoryGB: Math.round(os.totalmem() / 2 ** 30),
    freeMemoryGB: Math.round((os.freemem() / 2 ** 30) * 10) / 10,
    gpus,
    freeDiskGB: disk ? Math.round((disk.bavail * disk.bsize) / 1e9) : null,
    ollama: Boolean(tags),
    models: [
      ...(tags?.models || [])
        .filter(
          (m) =>
            !m.remote_host &&
            !/cloud/i.test(m.name) &&
            !isEmbeddingModel(m) &&
            !semantic.isEmbeddingModel(m.name),
        )
        .map((m) => ({
          name: m.name,
          size: m.size,
          parameters: m.details?.parameter_size ?? null,
        })),
      ...(await readRegistry()).map((m) => ({
        name: m.name,
        size: m.size,
        parameters: m.sizeLabel,
      })),
    ],
    loaded: (loaded?.models || []).map((m) => ({ name: m.name, size: m.size, vram: m.size_vram })),
    measured,
  };
});
// Mesure rapide de la vitesse d'un modèle : une courte réponse, puis le modèle est déchargé.
// Même verrou que les conversations et les comparaisons : jamais pendant une série du Benchmark.
handle('pc-measure', async (name) => {
  const model = modelName(name);
  const key = taskKey('chat');
  if (tasks.has(key))
    throw new Error('Une conversation ou une comparaison est en cours : réessayez après.');
  const controller = new AbortController();
  tasks.set(key, controller);
  try {
    const prompt = 'Explique en cinq phrases simples à quoi sert la météo pour un agriculteur.';
    let data = null;
    if (appleFm.isApple(model)) {
      await appleFm.chat({
        body: {
          messages: [{ role: 'user', content: prompt }],
          options: { temperature: 0, num_predict: 120 },
        },
        signal: controller.signal,
        onData: (d) => {
          if (d.done) data = d;
        },
      });
    } else if (foundry.isFoundry(model)) {
      await foundry.chat({
        base: await foundryBase(),
        model,
        body: {
          messages: [{ role: 'user', content: prompt }],
          options: { temperature: 0, seed: 42, num_predict: 120 },
          keep_alive: 0,
        },
        signal: controller.signal,
        onData: (d) => {
          if (d.done) data = d;
        },
      });
    } else if (localEngine.isLocal(model)) {
      const entry = await localEntry(model);
      await engine().chat({
        file: entry.file,
        body: {
          messages: [{ role: 'user', content: prompt }],
          options: { temperature: 0, seed: 42, num_predict: 120 },
          keep_alive: 0,
        },
        signal: controller.signal,
        onData: (d) => {
          if (d.done) data = d;
        },
      });
    }
    const response = data
      ? null
      : await request(
          '/api/generate',
          {
            model,
            prompt: 'Explique en cinq phrases simples à quoi sert la météo pour un agriculteur.',
            stream: false,
            keep_alive: 0,
            options: { temperature: 0, seed: 42, num_predict: 120 },
          },
          controller.signal,
        );
    data ||= await response.json();
    const result = {
      tokensPerSecond:
        data.eval_count && data.eval_duration ? data.eval_count / (data.eval_duration / 1e9) : null,
      promptPerSecond:
        data.prompt_eval_count && data.prompt_eval_duration
          ? data.prompt_eval_count / (data.prompt_eval_duration / 1e9)
          : null,
      loadSeconds: data.load_duration ? data.load_duration / 1e9 : null,
      tokens: data.eval_count ?? null,
      measuredAt: new Date().toISOString(),
    };
    const measured = await readJson('performance.json', {}, 'Mesures illisibles.').catch(
      () => ({}),
    );
    measured[model] = result;
    await writeJson('performance.json', measured, 'Mesures trop volumineuses.');
    return result;
  } finally {
    tasks.delete(key);
  }
});
// Seule adresse ouverte dans le navigateur par le guide.
handle('open-ollama-download', () => shell.openExternal('https://ollama.com/download'));
// Foundry Local : adresse du service, qui est démarré s'il est installé mais arrêté.
async function foundryBase() {
  const base = await foundry.endpoint({ start: true });
  if (!base)
    throw new Error(
      'Foundry Local est introuvable ou arrêté. Installez-le (Windows : winget install Microsoft.FoundryLocal ; Mac Apple Silicon : brew install microsoft/foundrylocal/foundrylocal), puis téléchargez un modèle avec « foundry model download phi-4-mini ».',
    );
  return base;
}
// Disponibilité du modèle d'Apple, gardée une minute (l'aide est relancée à chaque question).
let appleCache = null;
async function appleState() {
  if (appleCache && Date.now() - appleCache.at < 60000) return appleCache.state;
  const state = await appleFm.status();
  appleCache = { at: Date.now(), state };
  return state;
}
handle('apple-status', () => appleState());
handle('foundry-start', async () => {
  await foundryBase();
});
handle('start-service', async () => {
  try {
    await request('/api/tags');
    return;
  } catch {}
  if (!service) {
    const executable = platform.ollamaPath();
    if (!executable)
      throw new Error(
        `Ollama est introuvable. Installez-le depuis ollama.com (emplacements cherchés : ${platform.ollamaCandidates().join(', ')}).`,
      );
    service = spawn(executable, ['serve'], {
      stdio: 'ignore',
      env: { ...process.env, OLLAMA_HOST: '127.0.0.1:11434', OLLAMA_NO_CLOUD: '1' },
    });
    service.on('error', () => {
      service = null;
    });
    service.on('exit', () => {
      service = null;
    });
  }
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 500));
    try {
      await request('/api/tags', null, AbortSignal.timeout(500));
      return;
    } catch {}
  }
  throw new Error(
    'Impossible de démarrer Ollama. Vérifiez son installation (ollama.com) ou ouvrez l’application Ollama.',
  );
});
handle('run', async (kind, payload) => {
  checkKind(kind);
  const key = taskKey(kind);
  if (tasks.has(key)) throw new Error('Une opération est déjà en cours.');
  const model = modelName(payload?.model);
  const chatLike = kind !== 'pull';
  // Onglet Fichiers : la question est construite ici, avec le contenu réel du dossier autorisé.
  if (kind === 'files') payload = await filesPayload(payload);
  if (kind === 'agent') payload = await agentPayload(payload);
  if (kind === 'agentui') payload = await agentUiPayload(payload);
  if (kind === 'routine') payload = await routinePayload(payload);
  // Étapes réelles du traitement, affichées pendant l'attente : lecture des documents,
  // chargement du modèle, génération.
  const step = (name) => chatLike && send({ kind: 'step', data: { task: kind, step: name } });
  if (payload?.projectId || payload?.documentId) step('lecture');
  if (chatLike) validateMessages(payload.messages);
  const controller = new AbortController();
  tasks.set(key, controller);
  let responseText = '';
  let thinking = '';
  let final = null;
  let used = null;
  let sent = null;
  let anon = null; // anonymisation de cette demande (métiers à données sensibles)
  try {
    let body = { model, stream: true };
    if (chatLike) {
      const info = await showModel(model);
      const modelSettings = (await readSettings()).models[model] || {};
      // Compétence choisie (menu Compétence ou « /appel ») : sa consigne, ses fichiers, et la tâche de base.
      const skill =
        typeof payload.skill === 'string' && payload.skill
          ? await skillContext(payload.skill)
          : null;
      if (skill) send({ kind: 'skill', data: { name: skill.skill.name, call: skill.skill.call } });
      // Consigne de la tâche choisie (menu Tâche), sinon la tâche de base de la compétence.
      const taskId = payload.task || skill?.skill.task;
      const task = taskId ? taskById(taskId) : null;
      if (taskId && !task) throw new Error('Type de tâche inconnu.');
      // Mémoire du projet de la conversation : notes de l'utilisateur, choisies selon la question.
      let memory = null;
      let project = null;
      if (payload.projectId) {
        const projects = normalizeProjects(
          await readJson('projects.json', [], 'Projets illisibles.'),
        );
        project = projects.find((p) => p.id === payload.projectId);
        if (!project) throw new Error('Projet introuvable : il a peut-être été supprimé.');
        memory = buildMemory(project, payload.messages.at(-1)?.content || '');
        if (memory)
          send({
            kind: 'memory',
            data: {
              project: project.name,
              notes: memory.notes,
              partial: memory.partial,
              frame: memory.frame,
            },
          });
      }
      // Fichiers joints (consignes, code, portrait des tableaux), au plus 5.
      const fileIds = Array.isArray(payload.fileIds) ? payload.fileIds.slice(0, 5) : [];
      const files = [...(skill?.files || [])];
      for (const id of fileIds) {
        const doc = await loadDocument(documentsPath(), id, documentCodec);
        if (!doc.file) throw new Error('Fichier joint invalide.');
        files.push(doc);
      }
      if (files.length) send({ kind: 'files-context', data: { names: files.map((f) => f.name) } });
      // Métier choisi (conversations seulement : les séries du Benchmark restent sans consigne).
      const appSettings = await readSettings();
      const metier = kind === 'chat' ? metierById(appSettings.metier) : null;
      // Projets de Localia : le modèle sait qu'ils existent et comment l'utilisateur les lui donne.
      let localiaProjects = null;
      if (kind === 'chat' && project)
        localiaProjects = `Cette conversation est reliée au projet « ${project.name} » de Localia (l’application qui te fait tourner sur l’ordinateur de l’utilisateur) : ce que contient le projet (description, notes, passages de documents) t’est fourni plus bas. ${project.documents.length || project.notes.length ? '' : 'Ce projet ne contient encore ni document ni note : dis-le si la question porte sur son contenu, et indique qu’on ajoute des documents dans la page du projet.'}`;
      else if (kind === 'chat') {
        const known = normalizeProjects(
          await readJson('projects.json', [], 'Projets illisibles.').catch(() => []),
        );
        if (known.length)
          localiaProjects =
            `L’utilisateur travaille dans Localia, une application qui te fait tourner sur son ordinateur. Ses projets dans Localia : ${known
              .slice(0, 30)
              .map(
                (p) =>
                  `« ${p.name} » (${p.documents.length} document${p.documents.length > 1 ? 's' : ''}, ${p.notes.length} note${p.notes.length > 1 ? 's' : ''})`,
              )
              .join(', ')}. ` +
            'Cette conversation n’est reliée à aucun projet : tu n’as pas leur contenu. Si l’utilisateur parle d’un de ces projets ou de ses documents, ne dis pas que tu ne peux jamais y accéder : explique-lui de choisir le projet dans le menu « Projet » de la zone de saisie (ou le bouton « Poser une question sur ce projet » dans la page du projet), puis de reposer sa question.';
      }
      const baseSystem = [
        // Interface en anglais : réponses en anglais, sauf si l'utilisateur écrit autrement.
        kind === 'chat' && appSettings.lang === 'en'
          ? 'Answer in English, unless the user writes in another language.'
          : null,
        // « Agir » : catalogue des actions et date du moment seulement (agent-actions.js).
        kind === 'agent'
          ? agentInstruction(new Date(), appSettings.lang, payload.shortcuts, agentPlatform())
          : null,
        kind === 'agentui' ? agentUi.agentUiInstruction(appSettings.lang, agentPlatform()) : null,
        kind === 'agent' || kind === 'agentui' ? null : metier?.instruction,
        kind === 'agent' || kind === 'agentui' ? null : localiaProjects,
        modelSettings.system,
        task?.instruction,
        skill?.instruction,
        memory?.text,
        tables.attachmentsBlock(files),
      ]
        .filter(Boolean)
        .join('\n\n');
      const withDocument = Boolean(payload.documentId);
      const withProjectDocuments = Boolean(project?.documents.length);
      const numCtx = contextSize(
        modelSettings,
        info,
        withDocument ||
          withProjectDocuments ||
          kind === 'files' ||
          kind === 'routine' ||
          files.length > 0,
      );
      // Documents du projet : passages les plus proches de la question (moins de place si la
      // conversation a aussi son propre document).
      let system = baseSystem;
      if (withProjectDocuments) {
        const loaded = await loadProjectDocuments(project);
        const budget = withDocument
          ? 6000
          : Math.max(
              4000,
              Math.min(
                40000,
                documentBudget(numCtx, modelSettings.options?.num_predict) - system.length,
              ),
            );
        const readable = loaded.filter((d) => d.pages.length);
        const question = payload.messages.at(-1)?.content || '';
        // Question générale sur les documents (analyse, synthèse, comparaison) : une fiche de lecture
        // par document, toutes transmises, au lieu de passages qui n'en couvrent que quelques-uns.
        const overview =
          kind === 'chat' &&
          !metier?.anonymize &&
          projectSynthesis.isOverviewQuestion(question, readable, task?.id);
        if (overview) {
          // Modèle des fiches choisi dans la page du projet (plus fort, rédigées une fois et
          // gardées), sinon celui de la conversation ; s'il n'est plus installé, celui-ci.
          let ficheModel = project.ficheModel || model;
          let ficheInfo = info;
          if (ficheModel !== model)
            ficheInfo = await showModel(ficheModel).catch(() => {
              ficheModel = model;
              return info;
            });
          const ficheSettings =
            ficheModel === model ? modelSettings : appSettings.models[ficheModel] || {};
          const entries = await projectFiches(readable, ficheModel, {
            numCtx: ficheModel === model ? numCtx : contextSize(ficheSettings, ficheInfo, true),
            modelSettings: ficheSettings,
            info: ficheInfo,
            signal: controller.signal,
            lang: appSettings.lang,
          });
          // Modèle des fiches déchargé (Ollama) : la mémoire revient au modèle qui répond.
          if (ficheModel !== model && entries.some((e) => e.reused === false))
            await request('/api/generate', { model: ficheModel, keep_alive: 0 }).catch(() => null);
          const context = projectSynthesis.overviewContext(
            project,
            entries,
            budget,
            appSettings.lang,
          );
          system = [system, context.text].filter(Boolean).join('\n\n');
          send({
            kind: 'project-synthesis',
            data: {
              project: project.name,
              ficheModel: ficheModel === model ? null : ficheModel,
              requested:
                project.ficheModel && project.ficheModel !== ficheModel ? project.ficheModel : null,
              documents: entries.map((e) => ({
                name: e.doc.name,
                ready: Boolean(e.fiche),
                reused: Boolean(e.reused),
              })),
              unreadable: loaded.length - readable.length,
            },
          });
        }
        // Texte trop long pour tout envoyer : passages choisis aussi par le sens, si le modèle de
        // recherche est installé (sinon, ou en cas d'erreur, par les mots seulement).
        const size = overview
          ? 0
          : semantic.documentChunks(readable).reduce((n, c) => n + c.text.length + 60, 0);
        let scores = null;
        const embedder = size > budget ? await embeddingModel() : null;
        if (embedder)
          scores = await projectSemanticScores(readable, question, embedder).catch(() => null);
        const context = overview
          ? null
          : projectDocs.projectDocumentsContext(
              project,
              readable,
              question,
              budget,
              appSettings.lang,
              scores,
            );
        if (context) {
          system = [system, context.text].filter(Boolean).join('\n\n');
          send({
            kind: 'project-documents',
            data: {
              project: project.name,
              used: context.used,
              partial: context.partial,
              missing: context.missing,
              focus: context.focus,
              lexicon: context.lexicon,
              insufficient: context.insufficient,
              semantic: Boolean(scores),
            },
          });
        }
      }
      let messages = payload.messages;
      if (withDocument) {
        const doc = await loadDocument(documentsPath(), payload.documentId, documentCodec);
        const context = documentMessages(doc, messages, system, {
          numCtx,
          lang: appSettings.lang,
          numPredict: modelSettings.options?.num_predict,
          // Demande de résumé : résumé, introduction et conclusions du document en priorité.
          summary:
            task?.id === 'synthese' ||
            /\b(r[ée]sum|synth[eè]s)/i.test(String(messages.at(-1)?.content || '')),
        });
        messages = context.messages;
        // Messages exacts envoyés (consigne, extraits, question) : conservés pour la reproductibilité.
        sent = { pages: context.pages, partial: context.partial, messages };
        send({ kind: 'document', data: { partial: context.partial, pages: context.pages } });
      } else {
        messages = withSystem(messages, system);
        if (kind === 'chat' && exceedsContext(payload.messages, numCtx))
          send({ kind: 'context', data: {} });
      }
      // Photos : envoyées en base64 à un modèle qui les lit. Sinon (moteur intégré, Foundry,
      // Apple, modèle sans vision), leur texte est lu sur cet ordinateur par reconnaissance de
      // caractères et ajouté au message ; une photo sans texte est refusée.
      const canSee =
        !appleFm.isApple(model) &&
        !foundry.isFoundry(model) &&
        !localEngine.isLocal(model) &&
        Boolean(info.capabilities?.includes('vision'));
      if (messages.some((m) => m.images?.length) && !canSee) {
        const read = [];
        messages = await Promise.all(
          messages.map(async (m) => {
            if (!m.images?.length) return m;
            let content = m.content;
            for (const id of m.images) {
              const doc = await loadDocument(documentsPath(), id, documentCodec);
              if (!doc.image) throw new Error('Photo jointe invalide.');
              // Texte déjà lu gardé avec la photo : pas de nouvelle lecture aux questions suivantes.
              if (typeof doc.ocrText !== 'string') {
                send({ kind: 'ocr', data: { photo: doc.name } });
                doc.ocrText = (await projectDocs.readImage(Buffer.from(doc.data, 'base64'))).text;
                await fs.writeFile(
                  path.join(documentsPath(), id + '.json'),
                  documentCodec.encode(JSON.stringify(doc)),
                  { mode: 0o600 },
                );
              }
              if (!doc.ocrText)
                throw new Error(
                  `Le modèle ${model.replace(/^integre\//, '')} ne lit pas les photos, et aucun texte n’a été trouvé sur « ${doc.name} ». Choisissez un modèle qui lit les images (par exemple gemma3:12b dans Ollama), ou retirez la photo.`,
                );
              read.push(doc.name);
              content += `\n\n[Texte lu sur la photo « ${doc.name} » par reconnaissance de caractères — la mise en page et les images ne sont pas transmises]\n${doc.ocrText}`;
            }
            return { ...m, content, images: undefined };
          }),
        );
        send({ kind: 'photo-text', data: { names: [...new Set(read)] } });
      }
      if (messages.some((m) => m.images?.length)) {
        messages = await Promise.all(
          messages.map(async (m) => {
            if (!m.images?.length) return m;
            const images = [];
            for (const id of m.images) {
              const doc = await loadDocument(documentsPath(), id, documentCodec);
              if (!doc.image) throw new Error('Photo jointe invalide.');
              images.push(doc.data);
            }
            return { ...m, images };
          }),
        );
        if (messages[0]?.role === 'system')
          messages[0] = { ...messages[0], content: messages[0].content + '\n\n' + IMAGE_NOTE };
        else messages.unshift({ role: 'system', content: IMAGE_NOTE });
      }
      // Métier à données sensibles : noms, numéros, adresses… remplacés par des étiquettes avant
      // l'envoi ; les étiquettes de la conversation sont reprises, la réponse est remise en clair.
      if (metier?.anonymize) {
        anon = createAnonymizer(anonymap(payload.anonymap), appSettings.maskWords);
        messages = messages.map((m) => ({ ...m, content: anon.mask(m.content) }));
        const summary = anonymizedSummary(anon.counts);
        send({ kind: 'anonymized', data: { summary } });
      }
      // Comparaison : le modèle est déchargé après sa dernière question pour libérer la mémoire.
      body = chatBody({
        model,
        messages,
        numCtx,
        modelSettings,
        info,
        keepAlive: kind === 'compare' && payload.keepLoaded !== true ? 0 : undefined,
      });
      used = { ...body.options, system: Boolean(modelSettings.system) };
      if (task) used.task = task.id;
      if (memory) used.memoryNotes = memory.notes.length;
      if (files.length) used.files = files.map((f) => f.name);
      if (skill) used.skill = skill.skill.call;
      if (body.think !== undefined) used.think = body.think;
    }
    // Question venue d'un autre appareil : le texte lui est aussi envoyé au fil de l'écriture.
    const remoteEmit = payload?.remoteId ? remoteStreams.get(payload.remoteId) : null;
    let generating = false;
    const onData = (data) => {
      if (!generating && (data.message?.content || data.message?.thinking)) {
        generating = true;
        step('generation');
      }
      if (remoteEmit && data.message?.content) remoteEmit('texte', { delta: data.message.content });
      if (chatLike) {
        responseText += data.message?.content || '';
        thinking += data.message?.thinking || '';
        if (data.done) final = data;
      }
      send({ kind, data });
    };
    // Moteurs sans réseau (Apple, intégré) : l'échange est compté dans la preuve locale.
    if (chatLike && (appleFm.isApple(model) || localEngine.isLocal(model)))
      netlog.countConversation();
    step('chargement');
    if (chatLike) {
      const engineName = await runModel({ model, body, signal: controller.signal, onData });
      if (engineName) {
        used.engine = engineName;
        if (controller.signal.aborted) throw new Error('annulée');
      }
    } else {
      const response = await request('/api/pull', body, controller.signal);
      await readStream(response.body, onData);
    }
    if (chatLike && !sent) sent = { messages: body.messages };
    return {
      cancelled: false,
      text: anon ? anon.unmask(responseText) : responseText,
      thinking: anon ? anon.unmask(thinking) : thinking,
      anonymap: anon?.map,
      stats: streamStats(final),
      used,
      sent,
    };
  } catch (error) {
    if (controller.signal.aborted)
      return {
        cancelled: true,
        text: anon ? anon.unmask(responseText) : responseText,
        thinking,
        used,
        sent,
        anonymap: anon?.map,
      };
    throw error;
  } finally {
    tasks.delete(key);
  }
});
handle('cancel', (kind) => tasks.get(taskKey(kind))?.abort());
// Fiche du modèle demandée avant chaque réponse. Ollama peut être lent à répondre pendant qu'un
// gros modèle travaille : délai long et un second essai.
async function showModel(model) {
  // Modèle d'Apple : fenêtre de 4 096 jetons (documentation d'Apple), texte seulement.
  if (appleFm.isApple(model))
    return {
      details: { family: 'apple', parameter_size: '3B' },
      capabilities: ['completion'],
      model_info: { 'apple.context_length': 4096 },
      parameters: '',
    };
  // Foundry Local : pas de fiche détaillée ; le modèle répond en texte.
  if (foundry.isFoundry(model))
    return {
      details: { family: 'onnx' },
      capabilities: ['completion'],
      model_info: {},
      parameters: '',
    };
  // Moteur intégré : fiche équivalente à celle d'Ollama, d'après le registre.
  if (localEngine.isLocal(model)) {
    const m = await localEntry(model);
    // Réflexion détectée avec des règles plus anciennes (ou jamais) : relue dans le fichier.
    if (m.thinkingCheck !== THINKING_CHECK) {
      const found = await engine()
        .capabilities(m.file)
        .catch(() => null);
      if (found) {
        m.thinking = Boolean(found.thinking);
        const registry = (await readRegistry()).map((r) =>
          r.name === m.name ? { ...r, thinking: m.thinking, thinkingCheck: THINKING_CHECK } : r,
        );
        await writeJson('modeles-integres.json', registry, 'Liste trop volumineuse.');
      }
    }
    return {
      details: { family: m.architecture, parameter_size: m.sizeLabel, quantization_level: null },
      capabilities: m.thinking ? ['completion', 'thinking'] : ['completion'],
      model_info: m.contextLength ? { [`${m.architecture}.context_length`]: m.contextLength } : {},
      parameters: modelfileText(m.parameters),
    };
  }
  let response;
  try {
    response = await request('/api/show', { model }, AbortSignal.timeout(60000));
  } catch {
    response = await request('/api/show', { model }, AbortSignal.timeout(60000));
  }
  const info = await response.json();
  if (info.remote_host || info.remote_model)
    throw new Error('Les modèles distants ne sont pas autorisés.');
  return info;
}
handle('model-info', async (name) => {
  const info = await showModel(modelName(name));
  const contextKey = Object.keys(info.model_info || {}).find((k) => k.endsWith('.context_length'));
  return {
    family: info.details?.family || null,
    parameterSize: info.details?.parameter_size || null,
    quantization: info.details?.quantization_level || null,
    capabilities: Array.isArray(info.capabilities) ? info.capabilities : [],
    maxContext: contextKey ? info.model_info[contextKey] : null,
    parameters: typeof info.parameters === 'string' ? info.parameters : '',
  };
});

// Fichiers JSON du dossier de données : écriture atomique, une file d'attente par fichier.
const dataPath = (name) => path.join(app.getPath('userData'), name);
const writeQueues = new Map();
async function readJson(name, fallback, unreadable) {
  let buffer;
  try {
    buffer = await fs.readFile(dataPath(name));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw new Error(unreadable);
  }
  const text = storage.decrypt(buffer, dataKey); // message explicite si la clé manque
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(unreadable);
  }
}
// Contenu à écrire, calculé au moment de l'écriture : suit l'état du chiffrement à cet instant.
function encodeData(text) {
  if (!encryptionEnabled) return text;
  if (!dataKey)
    throw new Error(
      'Données chiffrées verrouillées : rien n’est enregistré tant que la clé n’est pas retrouvée.',
    );
  return storage.encrypt(text, dataKey);
}
const documentCodec = {
  encode: encodeData,
  decode: (buffer) => storage.decrypt(buffer, dataKey),
};
function queueWrite(name, produce) {
  const queue = (writeQueues.get(name) || Promise.resolve())
    .catch(() => {})
    .then(async () => {
      const text = await produce();
      if (text == null) return; // rien à écrire (fichier absent)
      const data = encodeData(text);
      await fs.mkdir(app.getPath('userData'), { recursive: true });
      await fs.writeFile(dataPath(name) + '.tmp', data, { mode: 0o600 });
      await fs.rename(dataPath(name) + '.tmp', dataPath(name));
    });
  writeQueues.set(name, queue);
  return queue;
}
// Tests automatiques : attendre la fin des écritures en cours avant de relire les fichiers.
if (process.env.LOCALIA_TEST_DATA)
  global.localiaWritesSettled = () =>
    Promise.all([...writeQueues.values()].map((q) => q.catch(() => {})));
function writeJson(name, value, tooLarge) {
  const data = JSON.stringify(value);
  if (data.length > 20_000_000) throw new Error(tooLarge);
  return queueWrite(name, () => data);
}

// --- Chiffrement des données -----------------------------------------------------------------
// La clé de données (aléatoire) est enregistrée dans « cle.bin », elle-même chiffrée par le
// coffre de clés du système (safeStorage : trousseau de macOS, protection des données de Windows).
// Chiffrement actif = ce fichier existe.
const DATA_FILES = [
  'conversations.json',
  'comparisons.json',
  'projects.json',
  'settings.json',
  'folders.json',
  'actions-journal.json',
  'watch.json',
  'routines.json',
  'performance.json',
  'distance.json',
  'modeles-integres.json',
  'reseau.json',
  'agent-journal.json',
];
const keyPath = () => dataPath('cle.bin');
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
let dataKey = null;
let encryptionEnabled = false;
let keyError = null;
// Tests automatiques seulement : trousseau simulé, pour ne jamais toucher au vrai trousseau.
const testKeychain = process.env.LOCALIA_TEST_DATA ? process.env.LOCALIA_TEST_KEYCHAIN : null;
const keychain = testKeychain
  ? {
      available: () => true,
      encrypt: (text) => Buffer.from('SIMULE:' + text),
      decrypt: (buffer) => {
        if (testKeychain === 'refuse') throw new Error('refusé');
        return buffer.toString().slice('SIMULE:'.length);
      },
    }
  : {
      // Linux sans trousseau (GNOME Keyring, KWallet) : Electron « chiffre » avec une clé fixe
      // connue (« basic_text ») ; Localia refuse plutôt que de donner une fausse sécurité.
      available: () =>
        safeStorage.isEncryptionAvailable() &&
        !(
          process.platform === 'linux' && safeStorage.getSelectedStorageBackend?.() === 'basic_text'
        ),
      encrypt: (text) => safeStorage.encryptString(text),
      decrypt: (buffer) => safeStorage.decryptString(buffer),
    };
async function loadKey() {
  let sealed;
  try {
    sealed = await fs.readFile(keyPath());
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  encryptionEnabled = true;
  try {
    dataKey = Buffer.from(keychain.decrypt(sealed), 'base64');
    if (dataKey.length !== 32) throw new Error('clé invalide');
  } catch {
    dataKey = null;
    keyError = `${capitalize(platform.names.keystore)} n’a pas rendu la clé de chiffrement (accès refusé ou réinitialisé). Importez la clé de secours.`;
  }
}
async function saveKey(key) {
  if (!keychain.available())
    throw new Error(`${capitalize(platform.names.keystore)} est indisponible.`);
  const sealed = keychain.encrypt(key.toString('base64'));
  await fs.mkdir(app.getPath('userData'), { recursive: true });
  await fs.writeFile(keyPath() + '.tmp', sealed, { mode: 0o600 });
  await fs.rename(keyPath() + '.tmp', keyPath());
}
async function documentFiles() {
  try {
    return (await fs.readdir(documentsPath()))
      .filter((f) => f.endsWith('.json'))
      .map((f) => path.join(documentsPath(), f));
  } catch {
    return [];
  }
}
// Copies faites avant une restauration (dossiers « avant-restauration-… ») : chiffrées ou
// déchiffrées avec le reste, pour ne jamais rester en clair ni devenir illisibles.
async function snapshotFiles() {
  const files = [];
  const entries = await fs
    .readdir(app.getPath('userData'), { withFileTypes: true })
    .catch(() => []);
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('avant-restauration-')) continue;
    const dir = dataPath(entry.name);
    for (const name of await fs.readdir(dir).catch(() => []))
      if (name.endsWith('.json')) files.push(path.join(dir, name));
    for (const name of await fs.readdir(path.join(dir, 'documents')).catch(() => []))
      if (name.endsWith('.json')) files.push(path.join(dir, 'documents', name));
  }
  return files;
}
// Tous les fichiers de données réécrits selon l'état actuel (chiffrés ou en clair).
async function rewriteAll() {
  for (const name of DATA_FILES)
    await queueWrite(name, async () => {
      try {
        return storage.decrypt(await fs.readFile(dataPath(name)), dataKey);
      } catch (error) {
        if (error.code === 'ENOENT') return null;
        throw error;
      }
    });
  for (const file of [...(await documentFiles()), ...(await snapshotFiles())]) {
    const text = storage.decrypt(await fs.readFile(file), dataKey);
    await fs.writeFile(file + '.tmp', encodeData(text), { mode: 0o600 });
    await fs.rename(file + '.tmp', file);
  }
}
async function encryptionStatus() {
  const all = [
    ...(await Promise.all(DATA_FILES.map((n) => fs.readFile(dataPath(n)).catch(() => null)))),
    ...(await Promise.all(
      [...(await documentFiles()), ...(await snapshotFiles())].map((f) =>
        fs.readFile(f).catch(() => null),
      ),
    )),
  ].filter(Boolean);
  const fileVault = await platform.diskEncryption();
  return {
    enabled: encryptionEnabled,
    unlocked: Boolean(dataKey),
    error: encryptionEnabled && !dataKey ? keyError : null,
    keychain: keychain.available(),
    files: all.length,
    encryptedFiles: all.filter(storage.isEncrypted).length,
    fileVault,
  };
}
handle('encryption-status', async () => ({
  ...(await encryptionStatus()),
  keystore: platform.names.keystore,
}));
handle('encryption-enable', async () => {
  if (encryptionEnabled) return encryptionStatus();
  const key = storage.newKey();
  await saveKey(key);
  dataKey = key;
  encryptionEnabled = true;
  await rewriteAll();
  return encryptionStatus();
});
handle('encryption-disable', async () => {
  if (!encryptionEnabled) return encryptionStatus();
  if (!dataKey) throw new Error('Clé indisponible : importez d’abord la clé de secours.');
  encryptionEnabled = false;
  try {
    await rewriteAll();
  } catch (error) {
    encryptionEnabled = true;
    throw new Error(`Déchiffrement interrompu (${error.message}) : le chiffrement reste actif.`);
  }
  await fs.rm(keyPath(), { force: true });
  dataKey = null;
  return encryptionStatus();
});
handle('encryption-export-key', async () => {
  if (!dataKey) throw new Error('Aucune clé à exporter : le chiffrement n’est pas actif.');
  const result = await dialog.showSaveDialog(window, {
    title: 'Enregistrer la clé de secours',
    defaultPath: path.join(app.getPath('documents'), 'localia-cle-de-secours.txt'),
    filters: [{ name: 'Texte', extensions: ['txt'] }],
  });
  if (result.canceled || !result.filePath) return null;
  await fs.writeFile(
    result.filePath,
    [
      'Clé de secours de Localia',
      '',
      'Elle déchiffre toutes vos données Localia : conversations, comparaisons, projets, textes des PDF.',
      'Gardez-la hors de cet ordinateur (clé USB, gestionnaire de mots de passe) et ne la partagez pas.',
      `Pour l’utiliser : Réglages des modèles → Données sur ${process.platform === 'darwin' ? 'ce Mac' : 'cet ordinateur'} → Importer la clé de secours.`,
      '',
      storage.recoveryText(dataKey),
      '',
    ].join('\n'),
    { mode: 0o600 },
  );
  return path.basename(result.filePath);
});
handle('encryption-import-key', async () => {
  if (!encryptionEnabled) throw new Error('Le chiffrement n’est pas actif.');
  const result = await dialog.showOpenDialog(window, {
    title: 'Importer la clé de secours',
    properties: ['openFile'],
    filters: [{ name: 'Texte', extensions: ['txt'] }],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const file = result.filePaths[0];
  if ((await fs.stat(file)).size > 100_000) throw new Error('Fichier trop volumineux.');
  const key = storage.parseRecovery(await fs.readFile(file, 'utf8'));
  // La clé doit ouvrir les fichiers chiffrés existants.
  for (const name of DATA_FILES) {
    const buffer = await fs.readFile(dataPath(name)).catch(() => null);
    if (buffer && storage.isEncrypted(buffer)) {
      storage.decrypt(buffer, key);
      break;
    }
  }
  await saveKey(key);
  dataKey = key;
  keyError = null;
  // Interface rechargée par le processus principal (la navigation de la page reste bloquée) :
  // conversations, comparaisons et projets sont relus avec la clé retrouvée.
  setTimeout(() => window?.webContents.reload(), 100);
  return encryptionStatus();
});

// --- Sauvegarde et restauration ---------------------------------------------------------------
// Toutes les données (fichiers JSON et textes des documents), déchiffrées puis rechiffrées par une
// phrase de passe dans un seul fichier. La clé de cet ordinateur (cle.bin) n'y est pas : la
// sauvegarde ne dépend que de la phrase de passe.
const DOCUMENT_FILE = /^[0-9a-f-]{36}\.json$/;
const settleWrites = () => Promise.all([...writeQueues.values()].map((q) => q.catch(() => {})));
// Tests automatiques seulement : fichier de sauvegarde fixé, sans fenêtre d'enregistrement.
const testBackup = process.env.LOCALIA_TEST_DATA ? process.env.LOCALIA_TEST_BACKUP : null;
async function collectData() {
  await settleWrites();
  const files = {};
  for (const name of DATA_FILES) {
    const buffer = await fs.readFile(dataPath(name)).catch(() => null);
    if (buffer) files[name] = storage.decrypt(buffer, dataKey);
  }
  const documents = {};
  for (const file of await documentFiles())
    if (DOCUMENT_FILE.test(path.basename(file)))
      documents[path.basename(file, '.json')] = storage.decrypt(await fs.readFile(file), dataKey);
  return { files, documents };
}
const backupSummary = (data) => ({
  createdAt: data.createdAt,
  version: data.version,
  files: Object.keys(data.files).length,
  documents: Object.keys(data.documents).length,
});
async function readBackupFile(passphrase, title) {
  const result = await dialog.showOpenDialog(window, {
    title,
    properties: ['openFile'],
    filters: [{ name: 'Sauvegarde Localia', extensions: ['localia'] }],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const file = result.filePaths[0];
  if ((await fs.stat(file)).size > 2_000_000_000) throw new Error('Fichier trop volumineux.');
  return backup.unpackBackup(await fs.readFile(file), passphrase);
}
handle('backup-create', async (passphrase) => {
  if (encryptionEnabled && !dataKey)
    throw new Error('Clé de chiffrement indisponible : importez d’abord la clé de secours.');
  const day = new Date().toISOString().slice(0, 10);
  const target =
    testBackup ||
    (
      await dialog.showSaveDialog(window, {
        title: 'Enregistrer la sauvegarde',
        defaultPath: path.join(app.getPath('documents'), `localia-sauvegarde-${day}.localia`),
        filters: [{ name: 'Sauvegarde Localia', extensions: ['localia'] }],
      })
    ).filePath;
  if (!target) return null;
  const data = await collectData();
  const packed = backup.packBackup({ ...data, version: app.getVersion() }, passphrase);
  await fs.writeFile(target + '.tmp', packed, { mode: 0o600 });
  await fs.rename(target + '.tmp', target);
  // Relecture immédiate : la sauvegarde écrite doit s'ouvrir avec la phrase de passe.
  const check = backup.unpackBackup(await fs.readFile(target), passphrase);
  return { name: path.basename(target), size: packed.length, ...backupSummary(check) };
});
handle('backup-verify', async (passphrase) => {
  const data = testBackup
    ? backup.unpackBackup(await fs.readFile(testBackup), passphrase)
    : await readBackupFile(passphrase, 'Vérifier une sauvegarde');
  return data && backupSummary(data);
});
handle('backup-restore', async (passphrase) => {
  // Chiffrement actif sans clé : impossible de rechiffrer les données restaurées.
  if (encryptionEnabled && !dataKey)
    throw new Error('Clé de chiffrement indisponible : importez d’abord la clé de secours.');
  const data = testBackup
    ? backup.unpackBackup(await fs.readFile(testBackup), passphrase)
    : await readBackupFile(passphrase, 'Restaurer une sauvegarde');
  if (!data) return null;
  // Contenu vérifié avant toute écriture : noms connus, JSON lisible.
  for (const [name, text] of Object.entries(data.files)) {
    if (!DATA_FILES.includes(name))
      throw new Error(`Fichier inattendu dans la sauvegarde : ${name}.`);
    JSON.parse(text);
  }
  for (const [id, text] of Object.entries(data.documents)) {
    if (!DOCUMENT_FILE.test(id + '.json')) throw new Error('Document invalide dans la sauvegarde.');
    JSON.parse(text);
  }
  // Données actuelles copiées telles quelles (chiffrées si elles l'étaient) avant remplacement.
  await settleWrites();
  const keep = dataPath(`avant-restauration-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  await fs.mkdir(path.join(keep, 'documents'), { recursive: true, mode: 0o700 });
  // Copie complète obligatoire : un fichier absent est sauté, toute autre erreur arrête la
  // restauration avant le moindre remplacement.
  try {
    for (const name of DATA_FILES)
      await fs.copyFile(dataPath(name), path.join(keep, name)).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
    for (const file of await documentFiles())
      await fs.copyFile(file, path.join(keep, 'documents', path.basename(file)));
  } catch (error) {
    await fs.rm(keep, { recursive: true, force: true }).catch(() => {});
    throw new Error(
      `Copie des données actuelles impossible (${error.message}) : rien n’a été restauré.`,
    );
  }
  // Remplacement : fichiers absents de la sauvegarde retirés, documents remplacés.
  for (const name of DATA_FILES) {
    if (Object.hasOwn(data.files, name)) await queueWrite(name, () => data.files[name]);
    else await fs.rm(dataPath(name), { force: true });
  }
  for (const file of await documentFiles()) await fs.rm(file, { force: true });
  await fs.mkdir(documentsPath(), { recursive: true });
  for (const [id, text] of Object.entries(data.documents))
    await fs.writeFile(path.join(documentsPath(), id + '.json'), encodeData(text), { mode: 0o600 });
  await settleWrites();
  // État gardé en mémoire aligné sur les données restaurées : accès à distance (clé et
  // activation lues dans distance.json et settings.json), carte graphique.
  const restored = await readSettings();
  await stopRemote();
  remoteState = null;
  if (restored.remote.enabled) await startRemote();
  setGpuMode(restored.gpu || 'auto');
  setTimeout(() => window?.webContents.reload(), 300);
  return { ...backupSummary(data), kept: path.basename(keep) };
});

handle('load', () =>
  readJson('conversations.json', [], 'Historique illisible. Le fichier existant a été conservé.'),
);
handle('save', (conversations) => {
  if (!Array.isArray(conversations)) throw new Error('Historique invalide.');
  return writeJson('conversations.json', conversations, 'Historique trop volumineux.');
});
async function readSettings() {
  try {
    return normalizeSettings(await readJson('settings.json', {}, 'Réglages illisibles.'));
  } catch {
    return normalizeSettings({});
  }
}
handle('load-settings', readSettings);
handle('save-settings', async (settings) => {
  const normalized = normalizeSettings(settings);
  await writeJson('settings.json', normalized, 'Réglages trop volumineux.');
  setGpuMode(normalized.gpu || 'auto');
  return normalized;
});
handle('load-comparisons', () =>
  readJson('comparisons.json', [], 'Comparaisons illisibles. Le fichier existant a été conservé.'),
);
handle('save-comparisons', (comparisons) => {
  if (!Array.isArray(comparisons)) throw new Error('Comparaisons invalides.');
  return writeJson('comparisons.json', comparisons, 'Comparaisons trop volumineuses.');
});
// Routines et historique de leurs exécutions (une exécution restée en cours est reprise).
handle('load-routines', async () =>
  routinesModule.resumeInterrupted(
    routinesModule.normalizeRoutines(
      await readJson(
        'routines.json',
        {},
        'Routines illisibles. Le fichier existant a été conservé.',
      ),
    ),
  ),
);
handle('save-routines', async (data) => {
  const clean = routinesModule.normalizeRoutines(data);
  await writeJson('routines.json', clean, 'Historique des routines trop volumineux.');
  return clean;
});
// Routine « synthèse d'un document ajouté » : la question est construite ici, avec le texte du
// document (extraits si le document est long).
async function routinePayload(payload) {
  const projects = normalizeProjects(await readJson('projects.json', [], 'Projets illisibles.'));
  const project = projects.find((p) => p.id === payload?.projectId);
  const card = project?.documents.find((d) => d.id === payload?.docId);
  if (!card) throw new Error('Ce document ne fait plus partie du projet.');
  send({ kind: 'step', data: { task: 'routine', step: 'lecture' } });
  const doc = await loadDocument(documentsPath(), card.id, documentCodec);
  if (!doc.pages?.length) throw new Error('Ce document ne contient pas de texte.');
  const lang = (await readSettings()).lang === 'en' ? 'en' : 'fr';
  const context = projectDocs.projectDocumentsContext(
    project,
    [{ ...doc, id: card.id, name: card.name, type: card.type }],
    'résumé synthèse conclusion résultats chiffres summary results conclusion',
    12000,
    lang,
  );
  return {
    model: payload.model,
    messages: [
      {
        role: 'user',
        content: routinesModule.routinePrompt(card.name, lang) + '\n\n' + context.text,
      },
    ],
  };
}
handle('load-projects', async () =>
  normalizeProjects(
    await readJson('projects.json', [], 'Projets illisibles. Le fichier existant a été conservé.'),
  ),
);
handle('save-projects', async (projects) => {
  const normalized = normalizeProjects(projects);
  await writeJson('projects.json', normalized, 'Projets trop volumineux.');
  return normalized;
});
// --- Actions sur les fichiers -------------------------------------------------------------------
// Les dossiers autorisés ne s'ajoutent que par la fenêtre de choix du système (geste de
// l'utilisateur) : ni l'interface ni un modèle ne peuvent en ajouter un autrement.
const MAX_FOLDERS = 20;
const MAX_BATCHES = 100;
async function readFolders() {
  const folders = await readJson('folders.json', [], 'Liste des dossiers autorisés illisible.');
  if (!Array.isArray(folders)) throw new Error('Liste des dossiers autorisés illisible.');
  return folders.filter((f) => typeof f?.id === 'string' && typeof f.path === 'string');
}
async function folderById(id) {
  const folder = (await readFolders()).find((f) => f.id === id);
  if (!folder) throw new Error('Dossier non autorisé.');
  return folder;
}
const readJournal = () => readJson('actions-journal.json', [], 'Journal des actions illisible.');
handle('files-folders', readFolders);
handle('files-add-folder', async () => {
  const result = await dialog.showOpenDialog(window, {
    title: 'Autoriser Localia à organiser ce dossier',
    buttonLabel: 'Autoriser',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const root = await fs.realpath(result.filePaths[0]);
  const reason = files.forbiddenRoot(root, app.getPath('userData'));
  if (reason)
    throw new Error(
      `Ce dossier ne peut pas être autorisé (${reason}). Choisissez un sous-dossier.`,
    );
  const folders = await readFolders();
  const existing = folders.find((f) => f.path === root);
  if (existing) return existing;
  if (folders.length >= MAX_FOLDERS) throw new Error(`${MAX_FOLDERS} dossiers autorisés au plus.`);
  const folder = {
    id: crypto.randomUUID(),
    path: root,
    name: path.basename(root),
    addedAt: new Date().toISOString(),
  };
  await writeJson('folders.json', [...folders, folder], 'Liste trop longue.');
  return folder;
});
handle('files-remove-folder', async (id) => {
  await writeJson(
    'folders.json',
    (await readFolders()).filter((f) => f.id !== id),
    'Liste trop longue.',
  );
});
handle('files-list', async (id) => files.listFolder((await folderById(id)).path));
handle('files-reveal', async (id) => {
  const error = await shell.openPath((await folderById(id)).path);
  if (error) throw new Error(error);
});
async function filesPayload(payload) {
  const folder = await folderById(payload?.folderId);
  const instruction = typeof payload.instruction === 'string' ? payload.instruction.trim() : '';
  if (!instruction || instruction.length > 4000)
    throw new Error('Décrivez ce que vous voulez faire (4 000 caractères au plus).');
  const { entries, truncated } = await files.listFolder(folder.path);
  const listing = entries.length ? formatListing(entries) : '(dossier vide)';
  return {
    model: payload.model,
    task: 'fichiers',
    messages: [
      {
        role: 'user',
        content: `Contenu du dossier « ${folder.name} » (noms, types et tailles ; chemins à partir de l’intérieur du dossier) :\n${listing}${truncated ? '\n(dossier très grand : contenu incomplet)' : ''}\n\nDemande : ${instruction}`,
      },
    ],
  };
}
// « Localia agit » : la demande devient un plan d'actions (kind « agent » de « run »), puis
// chaque action acceptée est exécutée ici et notée dans le journal des actions.
const execFileAsync = require('node:util').promisify(require('node:child_process').execFile);
// Tests : global.agentRun remplace l'exécution réelle (aucune application n'est pilotée).
const agentRun = (cmd, args, options = {}) =>
  process.env.LOCALIA_TEST_DATA && global.agentRun
    ? global.agentRun(cmd, args, options)
    : execFileAsync(cmd, args, { timeout: 30000, maxBuffer: 1024 * 1024, ...options });
// Système de « Agir ». Tests automatiques (commandes simulées) : macOS par défaut, ou le système
// choisi par global.agentPlatform, quel que soit le système qui lance les tests.
const agentPlatform = () =>
  process.env.LOCALIA_TEST_DATA && global.agentRun
    ? global.agentPlatform || 'darwin'
    : process.platform;
const agent = createAgent({
  run: agentRun,
  openPath: (file) =>
    process.env.LOCALIA_TEST_DATA && global.agentRun
      ? global.agentRun('openPath', [file]).then(() => '')
      : shell.openPath(file),
  openExternal: (url) =>
    process.env.LOCALIA_TEST_DATA && global.agentRun
      ? global.agentRun('openExternal', [url])
      : shell.openExternal(url),
  home: os.homedir(),
  // Tests automatiques (commandes simulées) : comportement macOS sur tous les systèmes.
  platform: () => agentPlatform(),
  // Actions personnalisées (Windows, Linux) : copies des scripts ajoutés par l'utilisateur.
  scriptsDir: path.join(app.getPath('userData'), 'actions-perso'),
  exists: (file) =>
    process.env.LOCALIA_TEST_DATA && global.agentRun
      ? Promise.resolve(true)
      : fs.stat(file).then(
          () => true,
          () => false,
        ),
});
async function agentPayload(payload) {
  const request = typeof payload?.request === 'string' ? payload.request.trim() : '';
  if (!request || request.length > 4000)
    throw new Error('Dites ce que Localia doit faire (4 000 caractères au plus).');
  // Noms des raccourcis cochés, présentés au modèle.
  const shortcuts = (await allowedShortcuts()).map((s) => s.name);
  return { model: payload.model, messages: [{ role: 'user', content: request }], shortcuts };
}
// Raccourcis cochés par l'utilisateur et toujours présents dans l'app Raccourcis.
async function allowedShortcuts() {
  const ids = (await readSettings()).agentShortcuts || [];
  if (!ids.length) return [];
  const list = await agent.listShortcuts().catch(() => []);
  return list.filter((s) => ids.includes(s.id));
}
handle('agent-shortcuts', async () => {
  const ids = (await readSettings()).agentShortcuts || [];
  let list = [];
  let error = null;
  try {
    list = await agent.listShortcuts();
  } catch (e) {
    error =
      agentPlatform() === 'darwin'
        ? 'Liste des Raccourcis illisible : l’app Raccourcis est-elle installée ?'
        : 'Liste des actions personnalisées illisible.';
  }
  return {
    list: list.map(({ file, ...s }) => ({ ...s, allowed: ids.includes(s.id) })),
    error,
  };
});
// Actions personnalisées (Windows, Linux) : ajout d'un script choisi par l'utilisateur, retrait
// de la copie de Localia, ouverture du dossier.
handle('agent-script-add', async () => {
  const platform = agentPlatform();
  const extension = { win32: 'ps1', linux: 'sh' }[platform];
  if (!extension) throw new Error('Actions personnalisées : Windows et Linux seulement.');
  const picked =
    process.env.LOCALIA_TEST_DATA && global.agentScriptPick
      ? { canceled: false, filePaths: [global.agentScriptPick] }
      : await dialog.showOpenDialog(window, {
          title: 'Ajouter une action personnalisée',
          properties: ['openFile'],
          filters: [{ name: `Script (.${extension})`, extensions: [extension] }],
        });
  if (picked.canceled || !picked.filePaths[0]) return null;
  const script = await agent.addScript(picked.filePaths[0]);
  return { id: script.id, name: script.name };
});
handle('agent-script-remove', async (id) => {
  const script = (await agent.listShortcuts()).find((s) => s.id === id);
  if (!script) return readSettings();
  await fs.rm(script.file, { force: true });
  // Réglages renvoyés à l'interface, sans l'action retirée.
  const current = await readSettings();
  const next = normalizeSettings({
    ...current,
    agentShortcuts: (current.agentShortcuts || []).filter((x) => x !== id),
  });
  await writeJson('settings.json', next, 'Réglages trop volumineux.');
  return next;
});
handle('agent-scripts-open', async () => {
  const dir = path.join(app.getPath('userData'), 'actions-perso');
  await fs.mkdir(dir, { recursive: true });
  const error = await shell.openPath(dir);
  if (error) throw new Error(error);
});
// Étape 3 (expérimental) : pilotage d'une application, une étape validée à la fois. La session
// (lecture de la fenêtre, étape proposée) reste ici : l'interface ne peut faire exécuter que
// l'étape que Localia a lue et vérifiée.
let uiSession = null; // { id, app, goal, read, history, pending, model }
const uiTrusted = () =>
  process.env.LOCALIA_TEST_DATA && global.agentRun
    ? true
    : process.platform === 'darwin'
      ? systemPreferences.isTrustedAccessibilityClient(false)
      : // Windows (UI Automation) et Linux (AT-SPI) ne demandent pas d'autorisation.
        ['win32', 'linux'].includes(process.platform);
async function uiEnabled() {
  if (!(await readSettings()).agentUi)
    throw new Error('Pilotage des applications désactivé : activez-le dans la fenêtre Agir.');
}
handle('agent-ui-status', async () => ({
  enabled: Boolean((await readSettings()).agentUi),
  trusted: uiTrusted(),
  // Pilotage : macOS, Windows et Linux.
  available: ['darwin', 'win32', 'linux'].includes(agentPlatform()),
}));
// Fenêtre système d'autorisation (Accessibilité), après l'explication donnée par Localia.
handle('agent-ui-request-access', () =>
  process.platform === 'darwin' ? systemPreferences.isTrustedAccessibilityClient(true) : false,
);
handle('agent-ui-apps', async () => {
  await uiEnabled();
  return agent.uiApps();
});
handle('agent-ui-start', async (payload) => {
  await uiEnabled();
  if (!uiTrusted()) throw new Error('Autorisez d’abord Localia dans Accessibilité.');
  const app = String(payload?.app || '').slice(0, 120);
  const goal = String(payload?.goal || '')
    .trim()
    .slice(0, 2000);
  if (!app || !goal) throw new Error('Choisissez une application et décrivez l’objectif.');
  if (agentUi.uiBlocked(app)) throw new Error(`Localia ne pilote pas « ${app} ».`);
  uiSession = { id: crypto.randomUUID(), app, goal, read: null, history: [], pending: null };
  return { id: uiSession.id };
});
handle('agent-ui-stop', () => {
  uiSession = null;
});
const currentUiSession = (id) => {
  if (!uiSession || uiSession.id !== id) throw new Error('Pilotage arrêté.');
  return uiSession;
};
// Avant chaque question au modèle : nouvelle lecture de la fenêtre.
async function agentUiPayload(payload) {
  await uiEnabled();
  const session = currentUiSession(payload?.session);
  if (session.history.length >= agentUi.UI_MAX_STEPS)
    throw new Error(`Pilotage arrêté après ${agentUi.UI_MAX_STEPS} étapes.`);
  session.pending = null;
  session.read = await agent.uiRead(session.app);
  session.model = payload.model;
  return {
    model: payload.model,
    messages: [
      {
        role: 'user',
        content: agentUi.agentUiPrompt({
          goal: session.goal,
          app: session.app,
          read: session.read,
          history: session.history,
        }),
      },
    ],
  };
}
// Réponse du modèle → étape vérifiée sur la lecture de la fenêtre, gardée en attente.
handle('agent-ui-step', (payload) => {
  const session = currentUiSession(payload?.session);
  const parsed = agentUi.parseUiStep(payload?.text, session.read || { elements: [] });
  if (parsed.error) return { error: parsed.error, elements: session.read?.elements.length || 0 };
  session.pending = parsed.step;
  const { target, ...step } = parsed.step;
  return {
    step: {
      ...step,
      target: target && {
        role: target.role,
        name: target.name,
        desc: target.desc,
        value: target.value,
      },
    },
    elements: session.read?.elements.length || 0,
  };
});
// Exécute l'étape en attente, et seulement elle.
handle('agent-ui-act', async (payload) => {
  await uiEnabled();
  const session = currentUiSession(payload?.session);
  const step = session.pending;
  if (!step || !['click', 'type', 'press'].includes(step.action))
    throw new Error('Aucune étape à faire.');
  session.pending = null;
  const text = agentUi.describeUiStep(step);
  let error = null;
  try {
    await agent.uiAct(session.app, step);
    session.history.push(text);
  } catch (e) {
    error = e.message;
  }
  const entry = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    request: session.goal.slice(0, 500),
    model: session.model ? modelName(session.model) : null,
    action: { type: 'ui', app: session.app },
    text: `${session.app} : ${text}`,
    ok: !error,
    error,
  };
  await writeJson(
    'agent-journal.json',
    [entry, ...(await readAgentJournal())].slice(0, MAX_AGENT_JOURNAL),
    'Journal des actions trop volumineux.',
  );
  if (error) throw new Error(error);
  return { done: session.history.length };
});
const MAX_AGENT_JOURNAL = 200;
const readAgentJournal = () =>
  readJson('agent-journal.json', [], 'Journal des actions illisible.').catch(() => []);
handle('agent-available', () => agent.available);
handle('agent-platform', () => agentPlatform());
handle('agent-execute', async (payload) => {
  const started = new Date().toISOString();
  let result;
  let error = null;
  try {
    result = await agent.execute(payload?.action, { allowed: await allowedShortcuts() });
  } catch (e) {
    error = e.message;
  }
  // Journal : l'action, son résultat, la demande d'origine ; jamais le contenu des fichiers trouvés.
  const entry = {
    id: crypto.randomUUID(),
    at: started,
    request: String(payload?.request || '').slice(0, 500),
    model: payload?.model ? modelName(payload.model) : null,
    action: payload?.action,
    ok: !error,
    error,
    found: result?.files ? result.files.length : undefined,
  };
  await writeJson(
    'agent-journal.json',
    [entry, ...(await readAgentJournal())].slice(0, MAX_AGENT_JOURNAL),
    'Journal des actions trop volumineux.',
  );
  if (error) throw new Error(error);
  return result;
});
handle('agent-open-file', (file) => agent.openFile(file));
handle('agent-journal', () => readAgentJournal());
handle('agent-journal-clear', () =>
  writeJson('agent-journal.json', [], 'Journal des actions trop volumineux.'),
);

handle('files-apply', async (payload) => {
  const folder = await folderById(payload?.folderId);
  if (!Array.isArray(payload.actions) || !payload.actions.length || payload.actions.length > 200)
    throw new Error('Aucune action à appliquer.');
  const results = await files.applyActions(folder.path, payload.actions, {
    trash: shell.trashItem,
  });
  const batch = {
    id: crypto.randomUUID(),
    folderId: folder.id,
    folder: folder.name,
    at: new Date().toISOString(),
    instruction: String(payload.instruction || '').slice(0, 4000),
    model: payload.model ? modelName(payload.model) : null,
    proposed: Number(payload.proposed) || payload.actions.length,
    results,
  };
  await writeJson(
    'actions-journal.json',
    [batch, ...(await readJournal())].slice(0, MAX_BATCHES),
    'Journal trop volumineux.',
  );
  return batch;
});
handle('files-journal', readJournal);
handle('files-undo', async (batchId) => {
  const journal = await readJournal();
  const batch = journal.find((b) => b.id === batchId);
  if (!batch) throw new Error('Opération introuvable dans le journal.');
  const folder = await folderById(batch.folderId);
  await files.undoActions(folder.path, batch.results, { trash: shell.trashItem });
  batch.undoneAt = new Date().toISOString();
  await writeJson('actions-journal.json', journal, 'Journal trop volumineux.');
  return batch;
});
// --- Compétences ---------------------------------------------------------------------------------
// Un fichier Markdown par compétence, dans un dossier visible de l'utilisateur (modifiable, partageable).
const skillsDir = () =>
  process.env.LOCALIA_TEST_DATA
    ? dataPath('Compétences')
    : path.join(app.getPath('documents'), 'Localia', 'Compétences');
const STARTER_SKILLS = path.join(__dirname, 'skills');
// Compétences de départ copiées une seule fois : une compétence supprimée n'est pas recréée, une
// compétence modifiée n'est jamais écrasée.
async function installStarterSkills() {
  const dir = skillsDir();
  await fs.mkdir(dir, { recursive: true });
  const record = path.join(dir, '.installees.json');
  const installed = new Set(await fs.readFile(record, 'utf8').then(JSON.parse, () => []));
  for (const name of await fs.readdir(STARTER_SKILLS)) {
    if (installed.has(name)) continue;
    const target = path.join(dir, name);
    const exists = await fs.stat(target).then(
      () => true,
      () => false,
    );
    if (!exists) await fs.writeFile(target, await fs.readFile(path.join(STARTER_SKILLS, name)));
    installed.add(name);
  }
  await fs.writeFile(record, JSON.stringify([...installed].sort(), null, 1));
}
let skillsReady = null;
async function loadSkills() {
  skillsReady ||= installStarterSkills().catch(() => {});
  await skillsReady;
  const dir = skillsDir();
  const names = (await fs.readdir(dir).catch(() => []))
    .filter((n) => n.endsWith('.md') && !n.startsWith('.'))
    .slice(0, 300);
  const entries = [];
  for (const name of names) {
    const file = path.join(dir, name);
    if ((await fs.stat(file)).size > 60_000) continue;
    entries.push({ name, text: await fs.readFile(file, 'utf8') });
  }
  const catalog = skillsLogic.buildCatalog(entries);
  // Copie d'une compétence de départ faite avant l'ajout des exemples : exemple d'origine repris.
  if (catalog.skills.some((s) => !s.example)) {
    const starters = [];
    for (const name of await fs.readdir(STARTER_SKILLS).catch(() => []))
      if (name.endsWith('.md'))
        starters.push({ name, text: await fs.readFile(path.join(STARTER_SKILLS, name), 'utf8') });
    const examples = new Map(
      skillsLogic.buildCatalog(starters).skills.map((s) => [s.call, s.example]),
    );
    for (const s of catalog.skills) s.example ||= examples.get(s.call) || '';
  }
  return { dir, ...catalog };
}
// Fichier du dossier des compétences seulement (ni sous-dossier, ni chemin qui en sort).
function skillFile(name) {
  const dir = skillsDir();
  const file = path.join(dir, String(name));
  if (path.dirname(file) !== dir || path.basename(file).startsWith('.'))
    throw new Error('Fichier de compétence invalide.');
  return file;
}
handle('skills-list', loadSkills);
handle('skills-open-dir', async () => {
  await fs.mkdir(skillsDir(), { recursive: true });
  const error = await shell.openPath(skillsDir());
  if (error) throw new Error(error);
});
handle('skills-open', async (id) => {
  const skill = (await loadSkills()).skills.find((s) => s.id === id);
  if (!skill) throw new Error('Compétence introuvable.');
  const error = await shell.openPath(skillFile(skill.file));
  if (error) throw new Error(error);
});
// Nouvelle compétence : modèle prêt à remplir, ouvert dans l'éditeur de texte du système.
handle('skills-new', async () => {
  const dir = skillsDir();
  await fs.mkdir(dir, { recursive: true });
  const exists = (name) =>
    fs.stat(path.join(dir, name)).then(
      () => true,
      () => false,
    );
  let n = 1;
  let name = 'ma-competence.md';
  while (await exists(name)) name = `ma-competence-${++n}.md`;
  await fs.writeFile(
    path.join(dir, name),
    [
      '---',
      `nom: Ma compétence ${n}`,
      `appel: /${name.replace(/\.md$/, '')}`,
      'description: Ce que fait cette compétence, en une phrase.',
      'famille: Mes compétences',
      'tache: redaction',
      '---',
      '',
      'Décrivez ici, pour le modèle, ce qu’il doit faire, dans quel ordre, ce qu’il doit rendre et ce qu’il ne doit pas faire.',
      '',
    ].join('\n'),
  );
  const error = await shell.openPath(path.join(dir, name));
  if (error) throw new Error(error);
  return name;
});
// Consigne et fichiers d'une compétence, pour la conversation.
async function skillContext(id) {
  const { skills } = await loadSkills();
  const skill = skills.find((s) => s.id === id);
  if (!skill)
    throw new Error(
      `Compétence introuvable (/${id}) : elle a peut-être été supprimée ou renommée.`,
    );
  const files = [];
  for (const name of skill.files.slice(0, 5)) {
    const buffer = await fs.readFile(skillFile(name)).catch(() => null);
    if (!buffer) throw new Error(`Fichier de la compétence introuvable : ${name}.`);
    files.push({ name, ...tables.prepareAttachment(name, buffer) });
  }
  return { skill, instruction: skillsLogic.skillInstruction(skill, skills), files };
}

// --- Zotero (API locale, lecture seule) ---------------------------------------------------------
// Zotero tourne sur ce Mac : rien ne sort de l'ordinateur, la recherche en ligne n'est pas requise.
const ZOTERO_API = 'http://127.0.0.1:23119/api/users/0';
const ZOTERO_KEY = /^[A-Z0-9]{8}$/;
async function zoteroJson(route) {
  let response;
  try {
    response = await fetch(ZOTERO_API + route, {
      headers: { 'Zotero-API-Version': '3' },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error('Zotero n’est pas ouvert : lancez Zotero, puis réessayez.');
  }
  if (response.status === 403)
    throw new Error(
      'Zotero refuse l’accès. Dans Zotero : Réglages → Avancé → cochez « Autoriser les autres applications de cet ordinateur à communiquer avec Zotero ».',
    );
  if (!response.ok) throw new Error(`Zotero : erreur ${response.status}.`);
  return { data: await response.json(), total: Number(response.headers.get('Total-Results')) };
}
// Toute la bibliothèque (éléments principaux), gardée 30 secondes pour les vérifications en série.
let zoteroCache = null;
async function zoteroLibrary() {
  if (zoteroCache && Date.now() - zoteroCache.at < 30000) return zoteroCache.items;
  const items = [];
  for (let start = 0; start < 10000; start += 100) {
    const { data, total } = await zoteroJson(`/items/top?limit=100&start=${start}`);
    items.push(...data);
    if (!data.length || items.length >= total) break;
  }
  zoteroCache = { at: Date.now(), items };
  return items;
}
const withRecord = (item) => !['attachment', 'note', 'annotation'].includes(item.data?.itemType);
handle('zotero-status', async () => {
  const items = await zoteroLibrary();
  return { total: items.length, withRecord: items.filter(withRecord).length };
});
handle('zotero-search', async (query) => {
  if (typeof query !== 'string' || !query.trim() || query.length > 300)
    throw new Error('Recherche vide ou trop longue (300 caractères au plus).');
  const { data } = await zoteroJson(
    `/items/top?limit=30&qmode=titleCreatorYear&q=${encodeURIComponent(query.trim())}`,
  );
  return data.map(bibliography.fromZotero);
});
// Références comparées aux notices de la bibliothèque (les PDF sans notice sont ignorés).
handle('zotero-verify', async (references) => {
  if (!Array.isArray(references) || !references.length || references.length > 300)
    throw new Error('Entre 1 et 300 références à comparer.');
  zoteroCache = null;
  const works = (await zoteroLibrary()).filter(withRecord).map(bibliography.fromZotero);
  return references.map((reference) => {
    if (typeof reference !== 'string' || reference.length > 2000)
      throw new Error('Référence invalide.');
    return { reference, ...bibliography.bestMatch(reference, works) };
  });
});
handle('zotero-open', async (key) => {
  if (!ZOTERO_KEY.test(key)) throw new Error('Élément Zotero invalide.');
  await shell.openExternal(`zotero://select/library/items/${key}`);
});
// PDF d'un élément Zotero importé comme document de conversation (texte extrait sur ce Mac).
handle('zotero-pdf', async (key) => {
  if (!ZOTERO_KEY.test(key)) throw new Error('Élément Zotero invalide.');
  // Un PDF sans notice est lui-même l'élément principal : pas d'enfants.
  const children = await zoteroJson(`/items/${key}/children`).then(
    (r) => r.data,
    () => [],
  );
  const { data: parent } = await zoteroJson(`/items/${key}`);
  const pdfs = [parent, ...children].filter(
    (c) =>
      c.data?.contentType === 'application/pdf' &&
      String(c.links?.enclosure?.href || '').startsWith('file:'),
  );
  if (!pdfs.length) throw new Error('Cet élément Zotero n’a pas de PDF enregistré sur ce Mac.');
  const file = fileURLToPath(pdfs[0].links.enclosure.href);
  // Fichier de la bibliothèque Zotero uniquement (dossier « storage ») et au format PDF.
  if (!/[\\/]storage[\\/][A-Z0-9]{8}[\\/][^\\/]+\.pdf$/i.test(file))
    throw new Error('Fichier Zotero inattendu : il n’est pas importé.');
  const doc = await importPdf(file, documentsPath(), documentCodec);
  return { ...doc, title: parent.data?.title || doc.name };
});
// Zotero en écriture, sur clic explicite seulement : une notice ajoutée à « Ma bibliothèque ».
async function addToZotero(work, tags) {
  let response;
  try {
    response = await fetch('http://127.0.0.1:23119/connector/saveItems', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionID: crypto.randomUUID(),
        items: [bibliography.toZoteroItem(work, tags)],
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new Error('Zotero n’est pas ouvert : lancez Zotero, puis réessayez.');
  }
  if (response.status !== 201)
    throw new Error(`Zotero n’a pas enregistré la notice (${response.status}).`);
  zoteroCache = null;
}

// --- Veille bibliographique (OpenAlex) -----------------------------------------------------------
// Sujets interrogés selon leur fréquence pendant que Localia est ouverte, seulement si la recherche
// en ligne est autorisée. Seul le texte du sujet est envoyé à OpenAlex.
const readWatch = async () =>
  watchLogic.normalizeWatch(await readJson('watch.json', {}, 'Veille bibliographique illisible.'));
let watchQueue = Promise.resolve();
// Lecture, modification et écriture de la veille, une opération à la fois.
function updateWatch(change) {
  const next = watchQueue.then(async () => {
    const watch = await readWatch();
    const result = await change(watch);
    await writeJson('watch.json', watch, 'Veille trop volumineuse.');
    return result;
  });
  watchQueue = next.catch(() => {});
  return next;
}
async function searchTopic(topic) {
  const url = new URL('https://api.openalex.org/works');
  url.searchParams.set('search', topic.query);
  url.searchParams.set('filter', `from_publication_date:${watchLogic.sinceDate(topic)}`);
  // Tri par pertinence parmi les articles récents (le tri par date ramène des articles hors sujet).
  url.searchParams.set('per-page', '25');
  url.searchParams.set(
    'select',
    'id,display_name,publication_year,doi,authorships,primary_location,cited_by_count',
  );
  return ((await onlineJson(url)).results || []).map(bibliography.fromOpenAlex);
}
async function runTopics(select) {
  const watch = await readWatch();
  const topics = select(watch);
  let added = 0;
  for (const { id } of topics) {
    let works = null;
    let error = null;
    const topic = watch.topics.find((t) => t.id === id);
    try {
      works = await searchTopic(topic);
    } catch (e) {
      error = e.message;
    }
    added += await updateWatch((w) => {
      const t = w.topics.find((x) => x.id === id);
      if (!t) return 0;
      if (error) {
        t.lastError = error;
        return 0;
      }
      return watchLogic.mergeResults(w, t, works).length;
    });
  }
  if (added) {
    send({ kind: 'watch', data: { added } });
    if (Notification.isSupported()) {
      const note = new Notification({
        title: 'Veille bibliographique',
        body: `${added} nouvel(s) article(s) dans vos sujets suivis.`,
      });
      note.on('click', () => {
        window?.show();
        send({ kind: 'watch-open', data: {} });
      });
      note.show();
    }
  }
  return added;
}
let watchRunning = false;
async function runDueWatch() {
  if (watchRunning || !(await readSettings()).online.bibliography) return;
  watchRunning = true;
  try {
    await runTopics((watch) => watchLogic.dueTopics(watch));
  } catch {
    // Veille illisible ou chiffrement verrouillé : réessayée au prochain passage.
  } finally {
    watchRunning = false;
  }
}
handle('watch-load', readWatch);
handle('watch-add', (query, frequency) =>
  updateWatch((w) => watchLogic.addTopic(w, query, frequency)),
);
handle('watch-remove', (id) =>
  updateWatch((w) => {
    w.topics = w.topics.filter((t) => t.id !== id);
    w.items = w.items.filter((i) => i.topicId !== id);
  }),
);
handle('watch-run', async (id) => {
  if (!(await readSettings()).online.bibliography)
    throw new Error(
      'La recherche en ligne est désactivée. Activez-la dans l’onglet Bibliographie.',
    );
  return runTopics((watch) => watch.topics.filter((t) => t.id === id));
});
handle('watch-mark', (itemId, status) => {
  if (!watchLogic.ITEM_STATUSES.includes(status)) throw new Error('État inconnu.');
  return updateWatch((w) => {
    const item = w.items.find((i) => i.id === itemId);
    if (item) item.status = status;
  });
});
handle('watch-zotero', async (itemId) => {
  const watch = await readWatch();
  const item = watch.items.find((i) => i.id === itemId);
  if (!item) throw new Error('Article introuvable dans la veille.');
  await addToZotero(item.work, ['Veille Localia']);
  await updateWatch((w) => {
    const found = w.items.find((i) => i.id === itemId);
    if (found) found.status = 'zotero';
  });
});

// Mac maintenu éveillé pendant une série du Benchmark, ou en attendant son heure de départ.
let awakeId = null;
handle('keep-awake', (on) => {
  if (on && awakeId === null) awakeId = powerSaveBlocker.start('prevent-app-suspension');
  if (!on && awakeId !== null) {
    powerSaveBlocker.stop(awakeId);
    awakeId = null;
  }
  return awakeId !== null;
});

// --- Bibliographie -----------------------------------------------------------------------------
// Hors ligne : citations « Auteur [n] » d'un PDF importé comparées à sa liste de références.
handle('biblio-check-document', async (documentId) => {
  const doc = await loadDocument(documentsPath(), documentId, documentCodec);
  const { references } = bibliography.parseReferences(doc.pages);
  const { citations } = bibliography.checkCitations(doc.pages);
  return { name: doc.name, references, citations };
});
// En ligne (désactivé par défaut) : seules ces adresses sont autorisées, seul le texte de la recherche
// ou de la référence est envoyé.
const ONLINE_HOSTS = new Set(['api.openalex.org', 'api.crossref.org']);
async function onlineJson(url) {
  if (!(await readSettings()).online.bibliography)
    throw new Error(
      'La recherche en ligne est désactivée. Activez-la dans l’onglet Bibliographie.',
    );
  const target = new URL(url);
  if (target.protocol !== 'https:' || !ONLINE_HOSTS.has(target.hostname))
    throw new Error('Adresse non autorisée.');
  // Trop de requêtes (429) : nouvel essai après l'attente demandée par le service (au plus 3 fois).
  for (let attempt = 0; ; attempt++) {
    let response;
    try {
      response = await fetch(target, {
        headers: { 'User-Agent': `Localia/${app.getVersion()} (bibliographie)` },
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw new Error(`${target.hostname} ne répond pas : vérifiez la connexion Internet.`);
    }
    if (response.status === 429 && attempt < 3) {
      const wait = Math.min(Number(response.headers.get('retry-after')) || 2 ** (attempt + 1), 30);
      await new Promise((resolve) => setTimeout(resolve, wait * 1000));
      continue;
    }
    if (!response.ok)
      throw new Error(
        response.status === 429
          ? `${target.hostname} limite le nombre de requêtes : réessayez dans quelques minutes.`
          : `${target.hostname} : erreur ${response.status}.`,
      );
    return response.json();
  }
}
handle('biblio-search', async (query) => {
  if (typeof query !== 'string' || !query.trim() || query.length > 300)
    throw new Error('Recherche vide ou trop longue (300 caractères au plus).');
  const url = new URL('https://api.openalex.org/works');
  url.searchParams.set('search', query.trim());
  url.searchParams.set('per-page', '25');
  url.searchParams.set(
    'select',
    'id,type,display_name,publication_year,doi,authorships,primary_location,cited_by_count',
  );
  const data = await onlineJson(url);
  return bibliography.uniqueWorks((data.results || []).map(bibliography.fromOpenAlex)).slice(0, 15);
});
// Notice d'une recherche ajoutée à Zotero, sur clic : champs vérifiés avant l'envoi.
handle('zotero-add-work', async (work) => {
  const text = (v, max) => typeof v === 'string' && v.length <= max;
  if (
    !work ||
    !text(work.title, 1000) ||
    !work.title.trim() ||
    !Array.isArray(work.authors) ||
    work.authors.length > 200 ||
    !work.authors.every((a) => text(a, 300)) ||
    !(work.year == null || Number.isInteger(work.year)) ||
    !(work.venue == null || text(work.venue, 500)) ||
    !(work.doi == null || (text(work.doi, 300) && /^10\.\d{4,9}\/\S+$/.test(work.doi))) ||
    !(work.type == null || text(work.type, 50))
  )
    throw new Error('Notice invalide.');
  await addToZotero(work, ['Recherche Localia']);
});
handle('biblio-verify', async (references) => {
  if (!Array.isArray(references) || !references.length || references.length > 100)
    throw new Error('Entre 1 et 100 références à vérifier.');
  const results = [];
  for (const reference of references) {
    if (typeof reference !== 'string' || reference.length > 2000)
      throw new Error('Référence invalide.');
    const url = new URL('https://api.crossref.org/works');
    url.searchParams.set('query.bibliographic', reference);
    url.searchParams.set('rows', '3');
    url.searchParams.set('select', 'DOI,title,author,issued,container-title');
    // Une référence en échec n'interrompt pas les autres ; une désactivation, si.
    try {
      const data = await onlineJson(url);
      const match = bibliography.bestMatch(
        reference,
        (data.message?.items || []).map(bibliography.fromCrossref),
      );
      results.push({ reference, ...match });
    } catch (error) {
      if (!(await readSettings()).online.bibliography) throw error;
      results.push({ reference, verdict: 'erreur', error: error.message, work: null });
    }
    // Rythme modéré : Crossref limite les requêtes rapprochées.
    await new Promise((resolve) => setTimeout(resolve, 250));
    send({ kind: 'biblio', data: { done: results.length, total: references.length } });
  }
  return results;
});

function createWindow() {
  window = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 740,
    minHeight: 560,
    title: 'Localia',
    backgroundColor: '#f7f8fa',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.on('closed', () => {
    for (const task of tasks.values()) task.abort();
  });
  window.loadFile(path.join(__dirname, 'index.html'));
}
app.whenReady().then(async () => {
  // Réglage de la carte graphique, avant le premier démarrage du moteur intégré.
  gpuMode = (await readSettings()).gpu || 'auto';
  netlog.load(await readJson('reseau.json', {}, 'Journal réseau illisible.').catch(() => ({})));
  netlogReady = true;
  // La fenêtre ne contacte aucun serveur (connect-src 'none') ; toute autre demande vers Internet
  // (image, police, extension…) est bloquée, et notée dans le journal.
  session.defaultSession.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*'] },
    (details, callback) => {
      const host = new URL(details.url).hostname;
      const local = ['127.0.0.1', 'localhost', '[::1]'].includes(host);
      if (!local) netlog.block(details.url);
      callback({ cancel: !local });
    },
  );
  // Micro et caméra : seulement le son (dictée), et seulement pour la page de Localia.
  session.defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    if (permission !== 'media') return callback(true);
    callback(
      details.requestingUrl === page &&
        (details.mediaTypes || []).length > 0 &&
        details.mediaTypes.every((type) => type === 'audio'),
    );
  });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { label: 'Localia', submenu: [{ role: 'about' }, { role: 'quit' }] },
      {
        label: 'Édition',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
        ],
      },
      { label: 'Fenêtre', submenu: [{ role: 'minimize' }, { role: 'zoom' }] },
    ]),
  );
  // Clé de chiffrement lue avant la fenêtre : les données ne sont jamais lues sans elle.
  await loadKey().catch((error) => {
    encryptionEnabled = true;
    keyError = `Clé de chiffrement illisible (${error.message}).`;
  });
  createWindow();
  registerAgentShortcut();
  skillsReady = installStarterSkills().catch(() => {});
  // Accès à distance : relancé au démarrage s'il était activé.
  readSettings()
    .then((s) => s.remote.enabled && startRemote())
    .catch(() => {});
  // Veille : premier passage peu après l'ouverture, puis toutes les 30 minutes.
  setTimeout(runDueWatch, 20000);
  setInterval(runDueWatch, 30 * 60000);
  app.on('activate', () => {
    if (!BrowserWindow.getAllWindows().length) createWindow();
  });
});
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => globalShortcut.unregisterAll());

// Raccourci global « Agir » : Localia passe au premier plan et ouvre la fenêtre « Agir ».
// macOS : ⌥ Espace (sinon ⌥ ⇧ Espace). Windows et Linux : Ctrl Alt Espace (Alt Espace y ouvre le
// menu de la fenêtre), sinon Ctrl Maj Espace. Sous Linux Wayland, le système peut le refuser :
// le bouton « Agir » reste disponible. Pas de raccourci pendant les tests automatiques.
let agentShortcut = null;
function registerAgentShortcut() {
  if (process.env.LOCALIA_TEST_DATA) return;
  const candidates =
    process.platform === 'darwin'
      ? ['Alt+Space', 'Alt+Shift+Space']
      : ['Control+Alt+Space', 'Control+Shift+Space'];
  for (const accelerator of candidates) {
    try {
      if (
        globalShortcut.register(accelerator, () => {
          if (!window || window.isDestroyed()) createWindow();
          if (window.isMinimized()) window.restore();
          window.show();
          app.focus({ steal: true });
          send({ kind: 'agent-open' });
        })
      ) {
        agentShortcut = accelerator;
        return;
      }
    } catch {}
  }
}
handle('agent-shortcut', () => agentShortcut);
app.on('before-quit', () => {
  remoteServer?.close();
  engineInstance?.stop();
  for (const task of tasks.values()) task.abort();
  service?.kill();
});
