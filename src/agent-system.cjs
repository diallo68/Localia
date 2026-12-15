// « Agir » sous Windows et Linux : équivalents des actions macOS, sans AppleScript.
// - applications : liste du menu Démarrer (Get-StartApps) ou fichiers .desktop, lancées depuis
//   cette liste (jamais une commande écrite par le modèle) ;
// - fichiers : parcours limité du dossier de l'utilisateur ;
// - rappel, événement : fichier .ics ouvert dans l'agenda par défaut (l'utilisateur confirme) ;
// - note : fichier Markdown dans Documents/Localia/Notes ;
// - courriel : lien mailto:, la messagerie s'ouvre avec le message rempli, jamais envoyé ;
// - volume : script PowerShell fixe (valeur en variable d'environnement) ou wpctl/pactl/amixer.
const path = require('node:path');
const fsp = require('node:fs/promises');
const crypto = require('node:crypto');

const foldText = (text) =>
  String(text)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

// Application demandée parmi celles du système : nom exact, puis début, puis contenu du nom.
function matchApp(name, apps) {
  const wanted = foldText(name);
  if (!wanted) return null;
  const named = apps.filter((a) => a.names.length);
  return (
    named.find((a) => a.names.some((n) => foldText(n) === wanted)) ||
    named.find((a) => a.names.some((n) => foldText(n).startsWith(wanted))) ||
    (wanted.length >= 4
      ? named.find((a) => a.names.some((n) => foldText(n).includes(wanted)))
      : null) ||
    null
  );
}

// --- Windows : applications du menu Démarrer (y compris celles du Microsoft Store) ---
const WINDOWS_APPS_SCRIPT =
  '[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-StartApps | Select-Object Name, AppID | ConvertTo-Json -Compress';
function parseStartApps(stdout) {
  let data;
  try {
    data = JSON.parse(String(stdout || '').trim() || '[]');
  } catch {
    return [];
  }
  return (Array.isArray(data) ? data : [data])
    .filter((a) => a && typeof a.Name === 'string' && typeof a.AppID === 'string')
    .filter((a) => !/uninstall|désinstall/i.test(a.Name))
    .map((a) => ({ names: [a.Name], id: a.AppID }));
}

// --- Linux : fichiers .desktop ---
// Nom affiché (avec sa version française), masqué ou non, type « Application ».
function parseDesktopEntry(text) {
  const entry = { names: [], hidden: false, application: false };
  let inMain = false;
  for (const raw of String(text).split('\n')) {
    const line = raw.trim();
    if (line.startsWith('[')) {
      inMain = line === '[Desktop Entry]';
      continue;
    }
    if (!inMain) continue;
    const m = /^([A-Za-z]+)(?:\[([^\]]+)\])?\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    const [, key, locale, value] = m;
    if (key === 'Name' && (!locale || /^fr/.test(locale)) && value) entry.names.push(value);
    if (key === 'Type') entry.application = value === 'Application';
    if ((key === 'NoDisplay' || key === 'Hidden') && value === 'true') entry.hidden = true;
  }
  return entry;
}
function linuxAppDirs(home) {
  const dataDirs = (process.env.XDG_DATA_DIRS || '/usr/local/share:/usr/share')
    .split(':')
    .filter(Boolean);
  return [
    path.join(home, '.local', 'share', 'applications'),
    path.join(home, '.local', 'share', 'flatpak', 'exports', 'share', 'applications'),
    ...dataDirs.map((d) => path.join(d, 'applications')),
    '/var/lib/flatpak/exports/share/applications',
    '/var/lib/snapd/desktop/applications',
  ];
}
async function listLinuxApps(dirs) {
  const apps = [];
  const seen = new Set();
  for (const dir of dirs) {
    const names = await fsp.readdir(dir).catch(() => []);
    for (const name of names.filter((n) => n.endsWith('.desktop'))) {
      if (seen.has(name)) continue; // le premier dossier l'emporte (comme le système)
      seen.add(name);
      const text = await fsp.readFile(path.join(dir, name), 'utf8').catch(() => '');
      const entry = parseDesktopEntry(text);
      if (entry.application && !entry.hidden && entry.names.length)
        apps.push({
          names: entry.names,
          file: path.join(dir, name),
          id: name.replace(/\.desktop$/, ''),
        });
    }
  }
  return apps;
}

// --- Fichiers : parcours limité du dossier de l'utilisateur ---
// Dossiers jamais parcourus : cachés, données des applications, dépendances.
const SKIP_DIRS = new Set(['node_modules', 'AppData', 'Library', 'snap', '$Recycle.Bin']);
async function walkSearch(home, query, { maxVisited = 30000, maxDepth = 7, budgetMs = 4000 } = {}) {
  const words = foldText(query)
    .split(/[\s\-_.]+/)
    .filter((w) => w.length >= 2);
  if (!words.length) return [];
  const found = [];
  const started = Date.now();
  let visited = 0;
  const queue = [{ dir: home, depth: 0 }];
  while (queue.length && visited < maxVisited && Date.now() - started < budgetMs) {
    const { dir, depth } = queue.shift();
    const entries = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      visited++;
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (depth < maxDepth) queue.push({ dir: full, depth: depth + 1 });
      } else if (entry.isFile()) {
        const name = foldText(entry.name);
        if (words.every((w) => name.includes(w))) found.push(full);
      }
    }
  }
  // Les plus récents d'abord.
  const dated = await Promise.all(
    found.slice(0, 300).map(async (file) => ({
      file,
      time: (await fsp.stat(file).catch(() => null))?.mtimeMs || 0,
    })),
  );
  return dated.sort((a, b) => b.time - a.time).map((d) => d.file);
}

// --- Agenda : fichier .ics (heure locale « flottante ») ---
const icsEscape = (text) =>
  String(text)
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/([,;])/g, '\\$1');
const icsDate = (text) => text.replace(/[-:]/g, '').replace(' ', 'T') + '00';
// Lignes de plus de 75 octets repliées, comme le veut le format.
function icsFold(line) {
  const out = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 75) {
    let cut = 75;
    while (Buffer.byteLength(rest.slice(0, cut)) > 75) cut--;
    out.push(rest.slice(0, cut));
    rest = ' ' + rest.slice(cut);
  }
  out.push(rest);
  return out.join('\r\n');
}
function addMinutes(text, minutes) {
  const [, y, mo, d, h, mi] = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(text).map(Number);
  const date = new Date(y, mo - 1, d, h, mi + minutes);
  const p = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}`;
}
// event : { title, start, end, location?, notes?, alarm? (minutes avant) }, dates AAAA-MM-JJ HH:MM.
function buildIcs(event, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Localia//Agir//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${crypto.randomUUID()}@localia`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${icsDate(event.start)}`,
    `DTEND:${icsDate(event.end)}`,
    `SUMMARY:${icsEscape(event.title)}`,
    event.location ? `LOCATION:${icsEscape(event.location)}` : null,
    event.notes ? `DESCRIPTION:${icsEscape(event.notes)}` : null,
    ...(event.alarm != null
      ? [
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          `DESCRIPTION:${icsEscape(event.title)}`,
          `TRIGGER:-PT${event.alarm}M`,
          'END:VALARM',
        ]
      : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.filter(Boolean).map(icsFold).join('\r\n') + '\r\n';
}
// Rappel sous Windows et Linux : événement de 15 minutes à l'échéance, avec alerte.
function reminderEvent(a) {
  if (!a.due)
    throw new Error(
      'Sous Windows et Linux, un rappel devient un événement d’agenda : précisez la date et l’heure.',
    );
  return { title: a.title, start: a.due, end: addMinutes(a.due, 15), notes: a.notes, alarm: 0 };
}

// Nom de fichier sûr, à partir d'un titre.
function safeFileName(title, max = 80) {
  const clean = String(title)
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .replace(/[. ]+$/, '')
    .slice(0, max);
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(clean) || !clean ? 'Sans titre' : clean;
}
// Premier nom libre dans le dossier : « Titre.md », « Titre (2).md »…
async function freeName(dir, base, extension) {
  for (let i = 1; i < 1000; i++) {
    const file = path.join(dir, `${base}${i > 1 ? ` (${i})` : ''}${extension}`);
    if (!(await fsp.stat(file).catch(() => null))) return file;
  }
  throw new Error('Trop de fichiers du même nom.');
}
async function documentsDir(home) {
  const documents = path.join(home, 'Documents');
  return (await fsp.stat(documents).catch(() => null))?.isDirectory() ? documents : home;
}

// --- Courriel : lien mailto: (la messagerie par défaut l'ouvre, sans l'envoyer) ---
// Corps limité : certaines messageries refusent les liens trop longs.
const MAILTO_BODY_MAX = 1800;
function mailtoUrl({ to, subject, body }) {
  const truncated = body.length > MAILTO_BODY_MAX;
  const text = truncated ? `${body.slice(0, MAILTO_BODY_MAX)}\n[…]` : body;
  const query = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
  return {
    url: `mailto:${to ? encodeURIComponent(to).replace('%40', '@') : ''}?${query}`,
    truncated,
  };
}

// --- Volume ---
// Windows : interface audio du système (Core Audio), niveau lu dans LOCALIA_LEVEL (0 à 100).
const WINDOWS_VOLUME_SCRIPT = `$ErrorActionPreference = 'Stop'
$code = @'
using System;
using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int f(); int g(); int h(); int i();
  int SetMasterVolumeLevelScalar(float fLevel, Guid pguidEventContext);
  int j();
  int GetMasterVolumeLevelScalar(out float pfLevel);
  int k(); int l(); int m(); int n();
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, Guid pguidEventContext);
  int GetMute(out bool pbMute);
}
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  int Activate(ref Guid id, int clsCtx, int activationParams, out IAudioEndpointVolume aev);
}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  int f();
  int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
}
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorComObject { }
public class LocaliaVolume {
  public static void Set(float level) {
    var enumerator = new MMDeviceEnumeratorComObject() as IMMDeviceEnumerator;
    IMMDevice device = null;
    Marshal.ThrowExceptionForHR(enumerator.GetDefaultAudioEndpoint(0, 1, out device));
    IAudioEndpointVolume volume = null;
    var id = typeof(IAudioEndpointVolume).GUID;
    Marshal.ThrowExceptionForHR(device.Activate(ref id, 23, 0, out volume));
    Marshal.ThrowExceptionForHR(volume.SetMasterVolumeLevelScalar(level, Guid.Empty));
    if (level > 0) Marshal.ThrowExceptionForHR(volume.SetMute(false, Guid.Empty));
  }
}
'@
Add-Type -TypeDefinition $code
$level = [int]$env:LOCALIA_LEVEL
if ($level -lt 0 -or $level -gt 100) { throw 'niveau invalide' }
[LocaliaVolume]::Set([float]($level / 100))`;
const POWERSHELL_ARGS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command'];
// Linux : PipeWire, puis PulseAudio, puis ALSA.
const linuxVolumeCommands = (level) => [
  ['wpctl', ['set-volume', '@DEFAULT_AUDIO_SINK@', `${level}%`]],
  ['pactl', ['set-sink-volume', '@DEFAULT_SINK@', `${level}%`]],
  ['amixer', ['-q', 'sset', 'Master', `${level}%`]],
];

// --- Actions personnalisées (équivalent des Raccourcis) : scripts ajoutés par l'utilisateur ---
// Localia en garde une copie dans son dossier : le script lancé est celui que l'utilisateur a
// ajouté et coché, même si l'original change ensuite.
const SCRIPT_EXTENSIONS = { win32: '.ps1', linux: '.sh' };
const MAX_SCRIPT_SIZE = 200 * 1024;
const scriptId = (file) => `script:${path.basename(file)}`;
async function listScripts(dir, platform) {
  const extension = SCRIPT_EXTENSIONS[platform];
  if (!extension) return [];
  const names = await fsp.readdir(dir).catch(() => []);
  return names
    .filter((n) => n.toLowerCase().endsWith(extension) && !n.startsWith('.'))
    .sort((a, b) => a.localeCompare(b, 'fr'))
    .map((n) => ({
      id: scriptId(n),
      name: n.slice(0, -extension.length),
      file: path.join(dir, n),
    }));
}
// Windows PowerShell 5.1 lit un script sans BOM en Windows-1252 : un script UTF-8 accentué
// reçoit donc la marque UTF-8 dans la copie de Localia (le fichier d'origine n'est pas touché).
const UTF8_BOM = Buffer.from([0xef, 0xbb, 0xbf]);
function scriptCopy(bytes, platform) {
  if (platform !== 'win32' || bytes.subarray(0, 3).equals(UTF8_BOM)) return bytes;
  if (bytes.subarray(0, 2).equals(Buffer.from([0xff, 0xfe]))) return bytes; // UTF-16
  if (!bytes.some((b) => b > 0x7f)) return bytes; // ASCII seul
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return bytes; // pas de l'UTF-8 (Windows-1252) : laissé tel quel
  }
  return Buffer.concat([UTF8_BOM, bytes]);
}
async function addScript(dir, source, platform) {
  const extension = SCRIPT_EXTENSIONS[platform];
  if (!extension) throw new Error('Actions personnalisées : Windows et Linux seulement.');
  if (!String(source).toLowerCase().endsWith(extension))
    throw new Error(`Choisissez un script ${extension}.`);
  const info = await fsp.stat(source);
  if (!info.isFile() || info.size > MAX_SCRIPT_SIZE)
    throw new Error('Script trop volumineux (200 Ko au plus).');
  await fsp.mkdir(dir, { recursive: true });
  const base = safeFileName(path.basename(source).slice(0, -extension.length));
  const target = await freeName(dir, base, extension);
  await fsp.writeFile(target, scriptCopy(await fsp.readFile(source), platform));
  if (platform === 'linux') await fsp.chmod(target, 0o700);
  return { id: scriptId(target), name: path.basename(target, extension), file: target };
}
// Commande d'un script : le chemin vient de la liste de Localia, jamais du modèle.
// Windows : sortie du script en UTF-8 (sinon page de code de la console), chemin en variable.
const SCRIPT_WINDOWS_RUN =
  '[Console]::OutputEncoding = [Text.Encoding]::UTF8; & $env:LOCALIA_SCRIPT_FILE';
const scriptCommand = (platform, file) =>
  platform === 'win32'
    ? ['powershell.exe', [...POWERSHELL_ARGS, SCRIPT_WINDOWS_RUN], { LOCALIA_SCRIPT_FILE: file }]
    : ['bash', [file], {}];

// --- Pilotage d'une application sous Windows (UI Automation, expérimental) ---
// Scripts fixes, envoyés encodés (-EncodedCommand) : aucune valeur n'est insérée dans le code,
// tout passe par des variables d'environnement LOCALIA_*. Les rôles de UI Automation sont
// traduits dans ceux de macOS (AXButton…) : le reste de Localia ne voit qu'un seul vocabulaire.
const UI_WINDOWS_PRELUDE = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
# Fournisseurs côté client : description des contrôles Win32 classiques (champs, listes…).
try {
  Add-Type -AssemblyName UIAutomationClientsideProviders
  [Windows.Automation.ClientSettings]::RegisterClientSideProviderAssembly([UIAutomationClientsideProviders.UIAutomationClientSideProviders].Assembly.GetName())
} catch {}
$roles = @{ Button = 'AXButton'; Edit = 'AXTextField'; Document = 'AXTextArea'; ComboBox = 'AXComboBox';
  CheckBox = 'AXCheckBox'; RadioButton = 'AXRadioButton'; SplitButton = 'AXMenuButton';
  MenuItem = 'AXMenuItem'; Hyperlink = 'AXLink'; TabItem = 'AXTab'; ListItem = 'AXRow';
  TreeItem = 'AXRow'; DataItem = 'AXCell'; Text = 'AXStaticText'; Slider = 'AXSlider' }
$walker = [Windows.Automation.TreeWalker]::ControlViewWalker
function Get-Role($el) {
  $c = $el.Current
  if ($c.IsPassword) { return 'AXSecureTextField' }
  $role = $roles[($c.ControlType.ProgrammaticName -replace '^ControlType\\.', '')]
  if ($role) { return $role }
  # Contrôle classique mal décrit (ex. champ « Edit » vu comme « Pane ») : modifiable = champ.
  $vp = $null
  if ($el.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern, [ref]$vp) -and -not $vp.Current.IsReadOnly) { return 'AXTextArea' }
  return $null
}
function Get-Window {
  $p = Get-Process | Where-Object { $_.ProcessName -eq $env:LOCALIA_APP -and $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if ($null -eq $p) { throw 'APP_NOT_RUNNING' }
  return [Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
}
`;
// Applications ouvertes avec une fenêtre (nom du processus).
const UI_WINDOWS_LIST = `${UI_WINDOWS_PRELUDE}
$names = @(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } | ForEach-Object { $_.ProcessName } | Sort-Object -Unique)
ConvertTo-Json -InputObject $names -Compress`;
// Éléments de la fenêtre principale : rôle, nom, aide, valeur (jamais celle d'un mot de passe),
// chemin d'indices depuis la fenêtre.
const UI_WINDOWS_READ = `${UI_WINDOWS_PRELUDE}
$max = [int]$env:LOCALIA_MAX
$out = New-Object System.Collections.ArrayList
function Read-Children($el, $path, $depth) {
  if ($out.Count -ge $max -or $depth -gt 9) { return }
  $i = 0
  $k = $walker.GetFirstChild($el)
  while ($null -ne $k -and $out.Count -lt $max) {
    $i++
    $p = @($path) + $i
    $role = Get-Role $k
    if ($role) {
      $name = [string]$k.Current.Name
      $value = ''
      $vp = $null
      if ($role -ne 'AXSecureTextField' -and $k.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern, [ref]$vp)) { $value = [string]$vp.Current.Value }
      if ($role -ne 'AXStaticText' -or $name -or $value) {
        [void]$out.Add([ordered]@{ path = $p; role = $role; name = $name; desc = [string]$k.Current.HelpText; value = $value; enabled = [bool]$k.Current.IsEnabled })
      }
    }
    Read-Children $k $p ($depth + 1)
    $k = $walker.GetNextSibling($k)
  }
}
$win = Get-Window
Read-Children $win @() 0
ConvertTo-Json -InputObject ([ordered]@{ window = [string]$win.Current.Name; elements = $out }) -Depth 6 -Compress`;
// Action : l'élément est retrouvé par son chemin et doit avoir encore le même rôle et le même
// nom, sinon rien n'est fait.
const UI_WINDOWS_ACT = `${UI_WINDOWS_PRELUDE}
Add-Type -AssemblyName System.Windows.Forms
$win = Get-Window
try { $win.SetFocus() } catch {}
Start-Sleep -Milliseconds 200
if ($env:LOCALIA_ACTION -eq 'press') {
  $keys = @{ return = '{ENTER}'; tab = '{TAB}'; escape = '{ESC}'; space = ' '; up = '{UP}'; down = '{DOWN}'; left = '{LEFT}'; right = '{RIGHT}' }
  if (-not $keys.ContainsKey($env:LOCALIA_TEXT)) { throw 'UNKNOWN_ACTION' }
  [System.Windows.Forms.SendKeys]::SendWait($keys[$env:LOCALIA_TEXT])
  'ok'
  return
}
$el = $win
foreach ($i in @(ConvertFrom-Json $env:LOCALIA_PATH)) {
  $k = $walker.GetFirstChild($el)
  for ($j = 1; $j -lt $i -and $null -ne $k; $j++) { $k = $walker.GetNextSibling($k) }
  if ($null -eq $k) { throw 'ELEMENT_GONE' }
  $el = $k
}
if ((Get-Role $el) -cne $env:LOCALIA_ROLE -or [string]$el.Current.Name -cne $env:LOCALIA_NAME) { throw 'ELEMENT_CHANGED' }
if ($el.Current.IsPassword) { throw 'SECURE_FIELD' }
$p = $null
if ($env:LOCALIA_ACTION -eq 'click') {
  if ($el.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern, [ref]$p)) { $p.Invoke() }
  elseif ($el.TryGetCurrentPattern([Windows.Automation.TogglePattern]::Pattern, [ref]$p)) { $p.Toggle() }
  elseif ($el.TryGetCurrentPattern([Windows.Automation.SelectionItemPattern]::Pattern, [ref]$p)) { $p.Select() }
  elseif ($el.TryGetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern, [ref]$p)) { $p.Expand() }
  else { throw 'NOT_CLICKABLE' }
  'ok'
  return
}
if ($env:LOCALIA_ACTION -eq 'type') {
  if ($el.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern, [ref]$p) -and -not $p.Current.IsReadOnly) {
    $p.SetValue($env:LOCALIA_TEXT)
  } else {
    # Sans ValuePattern : focus, tout sélectionner, frappe du texte (caractères spéciaux protégés).
    $el.SetFocus()
    $text = [regex]::Replace($env:LOCALIA_TEXT, '[+^%~(){}\\[\\]]', '{$0}') -replace '\\r?\\n', '{ENTER}'
    [System.Windows.Forms.SendKeys]::SendWait('^a')
    [System.Windows.Forms.SendKeys]::SendWait($text)
  }
  'ok'
  return
}
throw 'UNKNOWN_ACTION'`;
// Arguments de powershell.exe pour un script encodé (UTF-16LE en base64).
const encodedPowerShell = (script) => [
  '-NoProfile',
  '-NonInteractive',
  '-ExecutionPolicy',
  'Bypass',
  '-EncodedCommand',
  Buffer.from(script, 'utf16le').toString('base64'),
];

// --- Pilotage d'une application sous Linux (AT-SPI, expérimental) ---
// Script Python fixe (python3-gi, Atspi), mode et valeurs en variables d'environnement. Mêmes
// rôles que macOS ; codes d'erreur sur la sortie d'erreur.
const UI_LINUX_SCRIPT = `import json, os, sys
def fail(code):
    sys.stderr.write(code)
    sys.exit(1)
try:
    import gi
    gi.require_version('Atspi', '2.0')
    from gi.repository import Atspi
except Exception:
    fail('ATSPI_MISSING')
ROLES = {'push button': 'AXButton', 'toggle button': 'AXCheckBox', 'check box': 'AXCheckBox',
    'radio button': 'AXRadioButton', 'combo box': 'AXComboBox', 'menu item': 'AXMenuItem',
    'check menu item': 'AXMenuItem', 'radio menu item': 'AXMenuItem', 'menu': 'AXMenuButton',
    'link': 'AXLink', 'page tab': 'AXTab', 'list item': 'AXRow', 'tree item': 'AXRow',
    'table cell': 'AXCell', 'label': 'AXStaticText', 'static': 'AXStaticText',
    'password text': 'AXSecureTextField', 'entry': 'AXTextField', 'spin button': 'AXTextField',
    'text': 'AXTextArea', 'slider': 'AXSlider'}
def state(acc, kind):
    try:
        return acc.get_state_set().contains(kind)
    except Exception:
        return False
def role(acc):
    try:
        r = ROLES.get(acc.get_role_name())
    except Exception:
        return None
    if r == 'AXTextArea' and state(acc, Atspi.StateType.SINGLE_LINE):
        r = 'AXTextField'
    return r
def name(acc):
    try:
        return acc.get_name() or ''
    except Exception:
        return ''
def value(acc):
    try:
        t = acc.get_text_iface()
        if t is not None:
            return t.get_text(0, -1) or ''
    except Exception:
        pass
    try:
        v = acc.get_value_iface()
        if v is not None:
            return str(v.get_current_value())
    except Exception:
        pass
    return ''
def children(acc):
    try:
        n = acc.get_child_count()
    except Exception:
        return []
    return [acc.get_child_at_index(i) for i in range(n)]
def apps():
    try:
        desktop = Atspi.get_desktop(0)
    except Exception:
        fail('ATSPI_UNAVAILABLE')
    return [a for a in children(desktop) if a is not None and name(a) and children(a)]
def window():
    app = next((a for a in apps() if name(a) == os.environ.get('LOCALIA_APP')), None)
    if app is None:
        fail('APP_NOT_RUNNING')
    wins = [w for w in children(app) if w is not None]
    if not wins:
        fail('APP_NOT_RUNNING')
    return next((w for w in wins if state(w, Atspi.StateType.ACTIVE)), wins[0])
mode = os.environ.get('LOCALIA_MODE')
if mode == 'list':
    print(json.dumps(sorted(set(name(a) for a in apps()))))
elif mode == 'read':
    limit = int(os.environ.get('LOCALIA_MAX', '150'))
    out = []
    def walk(acc, path, depth):
        if len(out) >= limit or depth > 14:
            return
        for i, k in enumerate(children(acc)):
            if len(out) >= limit:
                return
            if k is None:
                continue
            p = path + [i + 1]
            r = role(k)
            if r and state(k, Atspi.StateType.SHOWING):
                n = name(k)
                v = '' if r == 'AXSecureTextField' else value(k)
                if r != 'AXStaticText' or n or v:
                    out.append({'path': p, 'role': r, 'name': n, 'desc': '', 'value': v,
                        'enabled': state(k, Atspi.StateType.ENABLED) or state(k, Atspi.StateType.SENSITIVE)})
            walk(k, p, depth + 1)
    w = window()
    walk(w, [], 0)
    print(json.dumps({'window': name(w), 'elements': out}))
elif mode == 'act':
    action = os.environ.get('LOCALIA_ACTION')
    w = window()
    if action == 'press':
        keys = {'return': 0xff0d, 'tab': 0xff09, 'escape': 0xff1b, 'space': 0x20, 'up': 0xff52,
            'down': 0xff54, 'left': 0xff51, 'right': 0xff53}
        key = keys.get(os.environ.get('LOCALIA_TEXT'))
        if key is None:
            fail('UNKNOWN_ACTION')
        Atspi.generate_keyboard_event(key, None, Atspi.KeySynthType.SYM)
        print('ok')
        sys.exit(0)
    el = w
    for i in json.loads(os.environ.get('LOCALIA_PATH', '[]')):
        kids = children(el)
        if i < 1 or i > len(kids) or kids[i - 1] is None:
            fail('ELEMENT_GONE')
        el = kids[i - 1]
    if role(el) != os.environ.get('LOCALIA_ROLE') or name(el) != os.environ.get('LOCALIA_NAME'):
        fail('ELEMENT_CHANGED')
    if role(el) == 'AXSecureTextField':
        fail('SECURE_FIELD')
    if action == 'click':
        a = el.get_action_iface()
        count = a.get_n_actions() if a is not None else 0
        if not count:
            fail('NOT_CLICKABLE')
        names = [a.get_action_name(i) for i in range(count)]
        pick = next((names.index(x) for x in ('click', 'press', 'activate', 'toggle', 'jump') if x in names), 0)
        a.do_action(pick)
    elif action == 'type':
        e = el.get_editable_text_iface()
        if e is None:
            fail('NOT_EDITABLE')
        e.set_text_contents(os.environ.get('LOCALIA_TEXT', ''))
    else:
        fail('UNKNOWN_ACTION')
    print('ok')
else:
    fail('UNKNOWN_ACTION')
`;

module.exports = {
  UI_LINUX_SCRIPT,
  UI_WINDOWS_PRELUDE,
  UI_WINDOWS_LIST,
  UI_WINDOWS_READ,
  UI_WINDOWS_ACT,
  encodedPowerShell,
  SCRIPT_EXTENSIONS,
  listScripts,
  addScript,
  scriptCommand,
  foldText,
  matchApp,
  WINDOWS_APPS_SCRIPT,
  parseStartApps,
  parseDesktopEntry,
  linuxAppDirs,
  listLinuxApps,
  walkSearch,
  buildIcs,
  reminderEvent,
  addMinutes,
  safeFileName,
  freeName,
  documentsDir,
  mailtoUrl,
  MAILTO_BODY_MAX,
  WINDOWS_VOLUME_SCRIPT,
  POWERSHELL_ARGS,
  linuxVolumeCommands,
};
