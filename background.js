importScripts('config/defaults.js');

const STORAGE_KEYS = {
  baseUrl: 'saulesaptiekaBaseUrl',
  importToken: 'saulesaptiekaImportToken',
  clientId: 'eveselibaClientId',
};

const LAST_RESULT_KEY = 'lastArchiveResult';

const EXTENSION_VERSION = '0.2.8';
const BUILT_IN_DEFAULTS = globalThis.EVeselibaDefaults || {};
const DEFAULT_BASE_URL =
  BUILT_IN_DEFAULTS.saulesaptiekaBaseUrl || 'http://192.168.10.15';
const DEFAULT_IMPORT_TOKEN = String(BUILT_IN_DEFAULTS.importToken || '').trim();
const API_PATH = '/api/eveseliba/prescriptions';
const PING_PATH = '/api/eveseliba/prescriptions/ping';

function runtimeApi() {
  return typeof browser !== 'undefined' ? browser : chrome;
}

function trimTrailingSlash(url) {
  return String(url || '').replace(/\/+$/, '');
}

function normalizeBaseUrl(url) {
  const trimmed = trimTrailingSlash(url);
  return trimmed || DEFAULT_BASE_URL;
}

async function getStorage(keys) {
  const api = runtimeApi();
  return api.storage.sync.get(keys);
}

async function ensureClientId() {
  const stored = await getStorage([STORAGE_KEYS.clientId]);
  if (stored[STORAGE_KEYS.clientId]) {
    return stored[STORAGE_KEYS.clientId];
  }
  const clientId =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `client-${Date.now()}`;
  await runtimeApi().storage.sync.set({ [STORAGE_KEYS.clientId]: clientId });
  return clientId;
}

function hostPermissionPattern(baseUrl) {
  try {
    const u = new URL(`${baseUrl}/`);
    const host = u.port ? `${u.hostname}:${u.port}` : u.hostname;
    return `${u.protocol}//${host}/*`;
  } catch {
    return null;
  }
}

async function ensureHostPermission(baseUrl) {
  const pattern = hostPermissionPattern(baseUrl);
  if (!pattern) {
    return { ok: false, error: 'invalid_base_url' };
  }

  const api = runtimeApi();
  if (!api.permissions) {
    return { ok: true };
  }

  const has = await api.permissions.contains({ origins: [pattern] });
  if (has) {
    return { ok: true };
  }

  const granted = await api.permissions.request({ origins: [pattern] });
  if (!granted) {
    return { ok: false, error: 'host_permission_denied', pattern };
  }

  return { ok: true };
}

async function readImportSettings() {
  const stored = await getStorage([
    STORAGE_KEYS.baseUrl,
    STORAGE_KEYS.importToken,
  ]);
  const baseUrl = normalizeBaseUrl(
    stored[STORAGE_KEYS.baseUrl] || DEFAULT_BASE_URL
  );
  const importToken = String(
    stored[STORAGE_KEYS.importToken] || DEFAULT_IMPORT_TOKEN
  ).trim();
  return { baseUrl, importToken };
}

async function saveLastResult(entry) {
  await runtimeApi().storage.local.set({
    [LAST_RESULT_KEY]: {
      ...entry,
      at: new Date().toISOString(),
    },
  });
}

async function setBadgeFromResult(result) {
  const api = runtimeApi();
  const action = api.action || api.browserAction;
  if (!action?.setBadgeText) {
    return;
  }

  if (result?.ok) {
    await action.setBadgeText({ text: 'OK' });
    await action.setBadgeBackgroundColor({ color: '#2e7d32' });
    return;
  }

  if (result?.skipped) {
    await action.setBadgeText({ text: '—' });
    await action.setBadgeBackgroundColor({ color: '#757575' });
    return;
  }

  const label =
    result?.status != null
      ? String(result.status)
      : result?.error
        ? '!'
        : '?';
  await action.setBadgeText({ text: label.slice(0, 4) });
  await action.setBadgeBackgroundColor({ color: '#c62828' });
}

function formatFetchFailure(response, responseBody) {
  const code = responseBody?.code;
  const message = responseBody?.message;
  if (code === 'server_token_not_configured') {
    return 'Serverī nav iestatīts EVESELIBA_IMPORT_TOKEN (.env).';
  }
  if (code === 'invalid_token' || response.status === 401) {
    return 'Importa tokens neatbilst serverim.';
  }
  if (message) {
    return message;
  }
  return `HTTP ${response.status}`;
}

async function postPrescriptionToSaulesaptieka(payload) {
  const { baseUrl, importToken } = await readImportSettings();
  if (!importToken) {
    const result = {
      ok: false,
      skipped: true,
      reason: 'missing_token',
      message:
        'Nav iestatīts importa tokens. Atveriet paplašinājuma opcijas un saglabājiet tokenu.',
    };
    console.warn('[eveseliba-helper]', result.message);
    await saveLastResult({ ...result, baseUrl, kind: 'import' });
    await setBadgeFromResult(result);
    return result;
  }

  const perm = await ensureHostPermission(baseUrl);
  if (!perm.ok) {
    const result = {
      ok: false,
      error: perm.error,
      pattern: perm.pattern,
      message:
        perm.error === 'host_permission_denied'
          ? `Paplašinājumam nav atļaujas piekļūt ${baseUrl}. Apstipriniet pieprasījumu vai pielāgojiet host_permissions.`
          : 'Nepareizs Saulesaptieka URL.',
    };
    console.warn('[eveseliba-helper]', result.message);
    await saveLastResult({ ...result, baseUrl, kind: 'import' });
    await setBadgeFromResult(result);
    return result;
  }

  const clientId = await ensureClientId();
  const url = `${baseUrl}${API_PATH}`;
  const body = {
    ...payload,
    clientId,
    source: 'eveseliba-helper',
  };

  try {
    const useKeepalive = body?.importEvent?.type === 'dispensing_registered';
    const response = await fetch(url, {
      method: 'POST',
      keepalive: useKeepalive,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Eveseliba-Import-Token': importToken,
      },
      body: JSON.stringify(body),
    });

    const responseBody = await response.json().catch(() => ({}));
    if (!response.ok) {
      const result = {
        ok: false,
        status: response.status,
        body: responseBody,
        url,
        message: formatFetchFailure(response, responseBody),
      };
      console.warn('[eveseliba-helper] Saulesaptieka POST failed', result);
      await saveLastResult({
        ...result,
        kind: 'import',
        importEventType: body?.importEvent?.type,
      });
      await setBadgeFromResult(result);
      return result;
    }

    const result = {
      ok: true,
      status: response.status,
      body: responseBody,
      url,
      id: responseBody.id,
      updated: responseBody.updated === true,
      importEventType: body?.importEvent?.type,
    };
    await saveLastResult({ ...result, kind: 'import' });
    await setBadgeFromResult(result);
    return result;
  } catch (error) {
    const result = {
      ok: false,
      error: String(error),
      url,
      message: `Tīkla kļūda: ${error}`,
    };
    console.warn('[eveseliba-helper] Saulesaptieka POST error', error);
    await saveLastResult({
      ...result,
      kind: 'import',
      importEventType: body?.importEvent?.type,
    });
    await setBadgeFromResult(result);
    return result;
  }
}

async function testSaulesaptiekaConnection(overrides = {}) {
  const stored = await readImportSettings();
  const baseUrl = normalizeBaseUrl(overrides.baseUrl ?? stored.baseUrl);
  const importToken = String(
    overrides.importToken ?? stored.importToken
  ).trim();

  if (!importToken) {
    return {
      ok: false,
      message: 'Ievadiet importa tokenu pirms pārbaudes.',
    };
  }

  const perm = await ensureHostPermission(baseUrl);
  if (!perm.ok) {
    return {
      ok: false,
      message:
        perm.error === 'host_permission_denied'
          ? `Nav host atļaujas: ${perm.pattern || baseUrl}`
          : 'Nepareizs URL.',
    };
  }

  const url = `${baseUrl}${PING_PATH}`;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Eveseliba-Import-Token': importToken,
      },
      body: '{}',
    });
    const body = await response.json().catch(() => ({}));
    const result = {
      ok: response.ok && body.ok !== false,
      status: response.status,
      body,
      url,
      message:
        body.message ||
        (response.ok ? 'Savienojums kārtībā.' : `HTTP ${response.status}`),
    };
    await saveLastResult({ ...result, kind: 'ping' });
    await setBadgeFromResult(result);
    return result;
  } catch (error) {
    const result = {
      ok: false,
      error: String(error),
      url,
      message: `Tīkla kļūda: ${error}`,
    };
    await saveLastResult({ ...result, kind: 'ping' });
    await setBadgeFromResult(result);
    return result;
  }
}

runtimeApi().runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || !message.type) {
    return false;
  }

  if (message.type === 'EVeselibaPrescriptionImport') {
    postPrescriptionToSaulesaptieka(message.payload)
      .then((result) => sendResponse(result))
      .catch((error) =>
        sendResponse({ ok: false, error: String(error), message: String(error) })
      );
    return true;
  }

  if (message.type === 'EVeselibaTestConnection') {
    testSaulesaptiekaConnection(message.overrides || {})
      .then((result) => sendResponse(result))
      .catch((error) =>
        sendResponse({ ok: false, error: String(error), message: String(error) })
      );
    return true;
  }

  return false;
});

console.info('[eveseliba-helper] service worker', EXTENSION_VERSION);