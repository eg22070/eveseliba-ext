# E-veselība helper

Browser extension for pharmacists: copy e-veselība prescription data to the clipboard and send a full archive payload to **Saulesaptieka**.

Current version: see `manifest.json` (e.g. **0.2.5**).

## Install on another PC

### Option A — Load unpacked (development / internal)

1. Clone the repository:
   ```bash
   git clone https://github.com/eg22070/eveseliba-ext.git
   cd eveseliba-ext
   ```
2. **Chrome / Edge:** open `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select the repo folder.
3. **Firefox:** open `about:debugging` → **This Firefox** → **Load Temporary Add-on…** → choose `manifest.json`  
   (or install a signed `.xpi` if your team publishes one.)
4. Open the extension **options** (right-click the icon → Options / Manage → Preferences).
5. Set **Saulesaptieka bāzes URL** (e.g. `http://saulesaptieka` or your production URL).
6. Set **Importa tokens** to the same value as `EVESELIBA_IMPORT_TOKEN` in Saulesaptieka `.env`.
7. Click **Pārbaudīt savienojumu** — should succeed before using on e-veselība.
8. After code updates: reload the extension and hard-refresh the e-veselība tab.

**No import token is stored in the repo** — only in each browser’s extension storage after you save options.

### Option B — Packaged XPI (Firefox)

Requires `make` and `zip` (and `jq` for version from `manifest.json`):

```bash
make
```

Produces `eveseliba_helper-<version>.xpi`. Install via **about:addons** → gear → **Install Add-on From File…**.

```bash
make clean   # remove built .xpi
```

## Saulesaptieka server

The archive API (`POST /api/eveseliba/prescriptions`) and **E-receptes arhīvs** UI live in the separate **Saulesaptieka** Laravel app. Configure `EVESELIBA_IMPORT_TOKEN` there and run migrations on that project.

## Usage on e-veselība

- **Kopēt recepti** — JSON to clipboard + archive POST.
- **Reģistrēt izsniegšanu** — archive POST before navigation (same payload shape).

Green toast: `Saglabāta arhīvā (#id)` or `Atjaunināta arhīvā (#id)`. Errors show a red toast with the reason.