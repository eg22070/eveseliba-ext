const STORAGE_KEYS = {
  baseUrl: 'saulesaptiekaBaseUrl',
  importToken: 'saulesaptiekaImportToken',
};

const LAST_RESULT_KEY = 'lastArchiveResult';

const BUILT_IN = globalThis.EVeselibaDefaults || {};
const DEFAULT_BASE_URL = BUILT_IN.saulesaptiekaBaseUrl || 'http://saulesaptieka';
const DEFAULT_IMPORT_TOKEN = String(BUILT_IN.importToken || '').trim();

function runtimeApi() {
  return typeof browser !== 'undefined' ? browser : chrome;
}

const baseUrlEl = document.getElementById('baseUrl');
const importTokenEl = document.getElementById('importToken');
const saveBtn = document.getElementById('save');
const testBtn = document.getElementById('test');
const statusEl = document.getElementById('status');
const lastResultEl = document.getElementById('lastResult');

function setStatus(text, isError) {
  statusEl.textContent = text;
  statusEl.style.color = isError ? '#a00' : '#0a0';
}

function formatLastResult(entry) {
  if (!entry) {
    return 'Vēl nav importa mēģinājumu.';
  }
  const when = entry.at ? new Date(entry.at).toLocaleString() : '';
  const kind = entry.kind === 'ping' ? 'Pārbaude' : 'Importa';
  const status =
    entry.ok === true
      ? `OK${entry.status != null ? ` (HTTP ${entry.status})` : ''}`
      : entry.skipped
        ? 'Izlaists'
        : `Kļūda${entry.status != null ? ` HTTP ${entry.status}` : ''}`;
  const evt = entry.importEventType
    ? `\nNotikums: ${entry.importEventType}`
    : entry.body?.importEventType
      ? `\nNotikums: ${entry.body.importEventType}`
      : entry.body?.lastImportEventType
        ? `\nNotikums: ${entry.body.lastImportEventType}`
        : '';
  const msg = (entry.message || entry.error || '') + evt;
  const url = entry.url ? `\nURL: ${entry.url}` : '';
  return `${when} — ${kind}: ${status}\n${msg}${url}`;
}

function sendMessage(message) {
  const api = runtimeApi();
  return new Promise((resolve) => {
    api.runtime.sendMessage(message, (response) => {
      if (api.runtime.lastError) {
        resolve({ ok: false, message: api.runtime.lastError.message });
        return;
      }
      resolve(response || { ok: false, message: 'Nav atbildes no fona skripta.' });
    });
  });
}

runtimeApi().storage.sync.get(Object.values(STORAGE_KEYS), (stored) => {
  baseUrlEl.value = stored[STORAGE_KEYS.baseUrl] || DEFAULT_BASE_URL;
  importTokenEl.value = stored[STORAGE_KEYS.importToken] || '';
  if (!stored[STORAGE_KEYS.importToken] && DEFAULT_IMPORT_TOKEN) {
    importTokenEl.placeholder = 'Tukšs = iebūvētais tokens (aktīvs)';
  }
});

runtimeApi().storage.local.get([LAST_RESULT_KEY], (stored) => {
  lastResultEl.textContent = formatLastResult(stored[LAST_RESULT_KEY]);
});

saveBtn.addEventListener('click', () => {
  const baseUrl = String(baseUrlEl.value || DEFAULT_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
  const importToken = String(importTokenEl.value || '').trim();
  const toSet = { [STORAGE_KEYS.baseUrl]: baseUrl };
  if (importToken) {
    toSet[STORAGE_KEYS.importToken] = importToken;
  } else {
    runtimeApi().storage.sync.remove(STORAGE_KEYS.importToken);
  }
  runtimeApi().storage.sync.set(
    toSet,
    () => {
      setStatus('Saglabāts. Pēc izmaiņām pārbaudiet savienojumu.');
    }
  );
});

testBtn.addEventListener('click', async () => {
  setStatus('Pārbauda...', false);
  const baseUrl = String(baseUrlEl.value || DEFAULT_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
  const importToken = String(importTokenEl.value || '').trim();
  const overrides = { baseUrl };
  if (importToken) {
    overrides.importToken = importToken;
  }

  const result = await sendMessage({
    type: 'EVeselibaTestConnection',
    overrides,
  });

  lastResultEl.textContent = formatLastResult({
    ...result,
    at: new Date().toISOString(),
    kind: 'ping',
  });

  if (result.ok) {
    setStatus(result.message || 'Savienojums kārtībā.', false);
  } else {
    setStatus(result.message || 'Savienojums neizdevās.', true);
  }
});