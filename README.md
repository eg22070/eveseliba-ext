# E-veselība helper

Browser extension for pharmacists: copy e-veselība prescription data to the clipboard and send a full archive payload to **Saulesaptieka**.

Current version: see `manifest.json`.

## Public repository and import token

This GitHub repository is **public**. The Saulesaptieka **import token** is committed in `config/defaults.js` so pharmacists can install with no manual setup.

That token is used only for:

- `POST /api/eveseliba/prescriptions` (create/update archive import)
- `GET` or `POST` `/api/eveseliba/prescriptions/ping` (connection check)

It does **not** grant access to read the archive or other data: routes such as `GET /api/eveseliba/prescriptions/latest`, `GET /api/eveseliba/prescriptions/lookup`, and the **E-recepšu arhīvs** web UI require a logged-in Saulesaptieka staff session, not the import token. Someone with only the token can send prescription payloads (same as the extension), not browse or export the archive.

If the token leaks, risk is limited to unsolicited or duplicate imports; rotate it if you suspect abuse.

### Rotating the import token

1. Set a new `EVESELIBA_IMPORT_TOKEN` in Saulesaptieka `.env` and run `php artisan config:clear`.
2. Update `importToken` in `config/defaults.js` in this repository.
3. Bump `manifest.json` version, commit, push, and reinstall or reload the extension on each PC (or distribute a new XPI).

## Install on another PC (no token setup)

1. Clone:
   ```bash
   git clone https://github.com/eg22070/eveseliba-ext.git
   cd eveseliba-ext
   ```
2. **Chrome / Edge:** `chrome://extensions` → **Developer mode** → **Load unpacked** → select this folder.
3. **Firefox:** `about:debugging` → **This Firefox** → **Load Temporary Add-on…** → `manifest.json`  
   Or build and install an XPI (see below).
4. Optional: open extension **options** and click **Pārbaudīt savienojumu**. Change URL/token only for non-default environments (e.g. local dev).

Each pharmacist PC must be on the pharmacy network and reach the Saulesaptieka host in `config/defaults.js` (see **Network** below).

### Packaged XPI (Firefox)

```bash
make        # creates eveseliba_helper-<version>.xpi
make clean  # remove built .xpi
```

## Network / base URL

The default base URL is **`http://192.168.10.15`** (port 80, pharmacy LAN). Override in extension **options** (`saulesaptiekaBaseUrl` in storage) for dev or staging.

`manifest.json` includes `host_permissions` for that host; `optional_host_permissions` (`http://*/*`, `https://*/*`) let the browser request access if you enter another URL in options.

Legacy hostname **`http://saulesaptieka`** is still listed in `host_permissions` so PCs with a `hosts` file entry keep working if you point options there.

## Troubleshooting import (401)

Toast or options test: **Importa tokens neatbilst serverim** means the server rejected `X-Eveseliba-Import-Token`. Common causes:

1. **Wrong server** — the PC still uses `http://saulesaptieka` or an old saved URL in extension storage, which resolves to a **dev** copy (or another machine) whose `.env` token does not match `config/defaults.js`. Fix: reload the extension (v0.2.8+), clear saved URL in options or reset to default, confirm **Pārbaudīt savienojumu** hits `http://192.168.10.15`.
2. **Stale config on production** — Laravel config cache still holds an old `EVESELIBA_IMPORT_TOKEN`. On the **production** server (`192.168.10.15`):

   ```bash
   # .env must match token in config/defaults.js
   php artisan config:clear
   php artisan migrate   # archive tables / events if not already applied
   ```

3. **Token mismatch after rotation** — update both Saulesaptieka `.env` and `config/defaults.js`, then `config:clear` and redistribute the extension.

Staff **E-recepšu arhīvs** in the browser is separate: log in to Saulesaptieka with an allowed role; it does not use the import token.

## Saulesaptieka server

Archive API and **E-recepšu arhīvs** live in the separate Saulesaptieka Laravel app (`EVESELIBA_IMPORT_TOKEN`, migrations).

## Usage on e-veselība

- **Kopēt recepti** — clipboard JSON + archive POST.
- **Reģistrēt izsniegšanu** — archive POST pēc reģistrācijas (kad izsniegšanas ziņojuma tabula atjaunināta), ar atkārtotu mēģinājumu pēc lapas pārlādes.

Toasts: green `Saglabāta arhīvā (#id)` / `Atjaunināta arhīvā (#id)`; errors in red.