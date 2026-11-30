# E-veselība helper

Browser extension for pharmacists: copy e-veselība prescription data to the clipboard and send a full archive payload to **Saulesaptieka**.

Current version: see `manifest.json`.

**This repository must stay private.** It contains built-in API credentials in `config/defaults.js` for zero-config installs inside your team.

## Install on another PC (no token setup)

1. Clone (requires access to the private GitHub repo):
   ```bash
   git clone https://github.com/eg22070/eveseliba-ext.git
   cd eveseliba-ext
   ```
2. **Chrome / Edge:** `chrome://extensions` → **Developer mode** → **Load unpacked** → select this folder.
3. **Firefox:** `about:debugging` → **This Firefox** → **Load Temporary Add-on…** → `manifest.json`  
   Or build and install an XPI (see below).
4. Optional: open extension **options** and click **Pārbaudīt savienojumu** (defaults are already active). Change URL/token only if you need overrides for a non-standard environment.

Each pharmacist PC must reach the Saulesaptieka host named in `config/defaults.js` (see **Network** below).

### Packaged XPI (Firefox)

```bash
make        # creates eveseliba_helper-<version>.xpi
make clean  # remove built .xpi
```

## Rotating the import token

1. Set a new `EVESELIBA_IMPORT_TOKEN` in Saulesaptieka `.env` and run `php artisan config:clear`.
2. Update `importToken` in `config/defaults.js` in this repo.
3. Bump `manifest.json` version, commit, push, and reinstall/reload the extension on every PC (or distribute a new XPI).

## Network / base URL on other PCs

The default base URL is **`http://saulesaptieka`** (no port). That works only if each PC resolves the hostname `saulesaptieka` to your app server (e.g. Windows `hosts` file, internal DNS, or VPN). It is **not** a public internet URL.

If other sites use a different URL (e.g. `https://app.example.lv`), either deploy consistent internal DNS or change `saulesaptiekaBaseUrl` in `config/defaults.js` before rolling out.

## Saulesaptieka server

Archive API and **E-receptes arhīvs** live in the separate Saulesaptieka Laravel app (`EVESELIBA_IMPORT_TOKEN`, migrations).

## Usage on e-veselība

- **Kopēt recepti** — clipboard JSON + archive POST.
- **Reģistrēt izsniegšanu** — archive POST before navigation.

Toasts: green `Saglabāta arhīvā (#id)` / `Atjaunināta arhīvā (#id)`; errors in red.