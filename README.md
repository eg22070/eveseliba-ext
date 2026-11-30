# E-veselība helper

Browser extension for pharmacists: copy e-veselība prescription data to the clipboard and send a full archive payload to **Saulesaptieka**.

Current version: see `manifest.json`.

## Public repository and import token

This GitHub repository is **public**. The Saulesaptieka **import token** is committed in `config/defaults.js` so pharmacists can install with no manual setup.

That token is used only for:

- `POST /api/eveseliba/prescriptions` (create/update archive import)
- `GET` or `POST /api/eveseliba/prescriptions/ping` (connection check)

It does **not** grant access to read the archive or other data: routes such as `GET /api/eveseliba/prescriptions/latest`, `GET /api/eveseliba/prescriptions/lookup`, and the **E-receptes arhīvs** web UI require a logged-in Saulesaptieka staff session, not the import token. Someone with only the token can send prescription payloads (same as the extension), not browse or export the archive.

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
4. Optional: open extension **options** and click **Pārbaudīt savienojumu**. Change URL/token only for non-default environments.

Each pharmacist PC must reach the Saulesaptieka host in `config/defaults.js` (see **Network** below).

### Packaged XPI (Firefox)

```bash
make        # creates eveseliba_helper-<version>.xpi
make clean  # remove built .xpi
```

## Network / base URL on other PCs

The default base URL is **`http://saulesaptieka`** (no port). That works only if each PC resolves the hostname `saulesaptieka` to your app server (e.g. Windows `hosts` file, internal DNS, or VPN). It is **not** a public internet URL unless you configure it that way.

If your deployment uses another URL, change `saulesaptiekaBaseUrl` in `config/defaults.js` before rolling out.

## Saulesaptieka server

Archive API and **E-receptes arhīvs** live in the separate Saulesaptieka Laravel app (`EVESELIBA_IMPORT_TOKEN`, migrations).

## Usage on e-veselība

- **Kopēt recepti** — clipboard JSON + archive POST.
- **Reģistrēt izsniegšanu** — archive POST before navigation.

Toasts: green `Saglabāta arhīvā (#id)` / `Atjaunināta arhīvā (#id)`; errors in red.