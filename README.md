# WhatsApp Campaign Tool

Internal tool for tennis club office staff to send WhatsApp messages, images, and PDFs to selected contacts from a **Google Sheet** (primary) or an Excel file (dev fallback).

## Documentation

| Document | Contents |
|---|---|
| [PROJECT.md](PROJECT.md) | Product requirements, features, and scope |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Technical design, tech stack, folder structure, risks |
| [docs/FLOWS.md](docs/FLOWS.md) | Current application flows and related source files |
| [BACKLOG.md](BACKLOG.md) | Planned future features (not yet implemented) |
| [README-INSTALL.md](README-INSTALL.md) | Customer install guide (Windows release) |
| [docs/RELEASE.md](docs/RELEASE.md) | Vendor release build instructions |
| [docs/GOOGLE_OAUTH_ROLLOUT.md](docs/GOOGLE_OAUTH_ROLLOUT.md) | Google OAuth rollout phases |

---

## Prerequisites

- **Node.js** LTS (v18 or v20 recommended) — [nodejs.org](https://nodejs.org)
- npm (included with Node.js)

On first install, `whatsapp-web.js` downloads a Chromium browser automatically (~150 MB). This takes a few minutes and only happens once.

For the **customer release build**, Node is bundled — see [README-INSTALL.md](README-INSTALL.md).

---

## First-time setup (development)

```
npm install
```

For Google sign-in in dev, copy `vendor-google-oauth.example.json` to `vendor-google-oauth.json` (or `oauth-spike.credentials.json`) and configure the redirect URI in Google Cloud. See [docs/RELEASE.md](docs/RELEASE.md) for vendor setup details.

---

## Starting the app

**On Windows PowerShell** (use `npm.cmd` if plain `npm` gives a policy error):

```
npm.cmd start
```

**On Mac / Linux / Git Bash:**

```
npm start
```

You should see:

```
WhatsApp client initializing...
WhatsApp Campaign Tool running at http://127.0.0.1:3000
```

Open **http://127.0.0.1:3000** (or **http://localhost:3000**) in your browser. The terminal must stay open while the app is running.

---

## How to use

### Customer path (Google OAuth — recommended)

1. **Connect WhatsApp** — scan the QR code (WhatsApp → Linked Devices → Link a device). Status appears in the header.
2. **Sign in with Google** — click **Sign in with Google** in the header (release builds require an allowlisted account).
3. **Connect a spreadsheet** — pick your contacts sheet and worksheet tab from the header. Contacts sync automatically.
4. **Select recipients** — check groups or individual contacts; filter by training day if needed.
5. **Compose** — type a message, pick a template shortcut, and optionally attach an image or PDF.
6. **Send** — watch live per-recipient status. Failed recipients can be retried.

See [README-INSTALL.md](README-INSTALL.md) for the Windows installer flow.

### Developer path (legacy)

When OAuth is not configured, or for local testing:

- **Service account sync** — configure `SHEETS_SPREADSHEET_ID` and `SHEETS_CREDENTIALS_FILE` in `src/config.js`, or add sources via the legacy multi-source panel (hidden in OAuth UI).
- **Excel upload** — upload a `.xlsx` / `.xls` file via the hidden fallback control (not shown when OAuth onboarding is active).

---

## Contact data format

Contacts come from the active Google Sheet tab or an Excel upload. Parsing is shared (`src/excel.js`).

Each **row** is one client enrollment. A row can produce **multiple recipients** when it has several phone columns (player, mother, father).

| Column (examples) | Purpose |
|---|---|
| `שם הלקוח`, `Name`, `שם` | Client name (required) |
| `שם קבוצה`, `Group` | Group label for filtering (defaults to "Ungrouped") |
| `ימים`, `Days` | Training days — used for day-of-week filter in the UI |
| `טלפון שחקן` | Player phone |
| `טלפון אמא` | Mother's phone |
| `טלפון אבא` | Father's phone |
| `Phone`, `טלפון` | Generic single phone column |

Header matching is case- and bidi-mark tolerant. Rows without a valid phone appear as unavailable enrollments (visible but not selectable). Duplicate phones across rows are kept; deduplication happens at send time only.

Default country code for local numbers is Israel (+972), configurable in `src/config.js`.

---

## Google Sheets sync

When a sheet source is configured, contacts load automatically — no manual upload needed.

### Runtime behavior

- **On startup** — last successful sync restored from encrypted `data/contacts-cache.json`; live poll runs in parallel.
- **Every 60 seconds** (default) — active tab fetched; contacts and groups refresh; UI selection reconciled.
- **On failure** — last-good list stays in memory; sync badge shows error; retries with exponential backoff (up to 10 minutes).
- **Manual sync** — click **↻** in the header sync chip.

Change the interval in `src/config.js` (`SHEETS_POLL_INTERVAL_MS`) or via the `SHEETS_POLL_INTERVAL_MS` environment variable.

### OAuth path (production)

Customer signs in with Google, picks a spreadsheet and tab in the header. In **SSO mode** (release default):

- Google sign-in verifies identity only (email allowlist in GCS).
- Sheet data is read via a vendor-managed **service account** shared with club spreadsheets.
- Tokens and settings persist in `data/google-connection.json` and `data/settings.json`.

Rollout details: [docs/GOOGLE_OAUTH_ROLLOUT.md](docs/GOOGLE_OAUTH_ROLLOUT.md)

### Legacy service account (developer)

For local dev without OAuth:

| Step | What to do |
|---|---|
| 1. Google Cloud project | Enable **Google Sheets API** (and **Drive API** if listing spreadsheets) |
| 2. Service account | Create a JSON key; place it in the project folder |
| 3. Share the sheet | Share with the service-account email as **Viewer** |
| 4. Configure | Set `SHEETS_SPREADSHEET_ID` and `SHEETS_CREDENTIALS_FILE` in `src/config.js` |
| 5. Restart | Sync starts automatically on the configured sheet |

---

## Message templates

Pre-written Hebrew shortcuts (rain cancel, schedule change, etc.) appear in the compose panel. Custom templates can be saved per install and persist in `data/templates.json`.

---

## Stopping the app

Press **Ctrl+C** in the terminal where `npm start` is running.

If the terminal is gone but the server is still running (site still loads), kill it from PowerShell:

```powershell
Get-NetTCPConnection -LocalPort 3000 -ErrorAction SilentlyContinue |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

---

## Restarting after code changes

1. Stop the server (Ctrl+C or kill port 3000 as above)
2. Run `npm start` again
3. Refresh the browser (F5)

---

## Resetting sessions

### WhatsApp

Use **Sign out** in the header, or:

1. Stop the server
2. Delete the session folder:

```powershell
Remove-Item -Recurse -Force .wwebjs_auth
```

3. Start again — a fresh QR code will appear

### Google

Use **Sign out** in the header, or delete `data/google-connection.json` and restart.

---

## Windows release (vendor)

```powershell
npm run build:release
```

Produces `dist/WhatsApp-Campaign-Tool/` and optionally `dist/WhatsAppCampaignTool-Setup.exe`. See [docs/RELEASE.md](docs/RELEASE.md) for prerequisites (OAuth bake, allowlist GCS URI, service account).

---

## Troubleshooting

| Problem | Cause | Fix |
|---|---|---|
| `npm start` gives a policy error | PowerShell script execution policy | Use `npm.cmd start` instead |
| `EADDRINUSE: address already in use` | Old server still running on port 3000 | Kill the process (see Stopping section) |
| QR code never appears | Puppeteer/Chromium failed to launch | Check Node.js version; try `npm install` again |
| "WhatsApp disconnected" in UI | Phone went offline or session timed out | Reload the page or use header Sign out → reconnect |
| Phone numbers show as "Failed" | Wrong country code or number format | Include country code or use local format (e.g. `05x`); default is +972 |
| 0 contacts after sync | Wrong headers or empty tab | Check column names match the contact format section |
| Google sign-in fails | OAuth misconfiguration | Verify redirect URI `http://127.0.0.1:3000/api/google/auth/callback` in Google Cloud |
| "Your access was revoked" | Email not on allowlist (SSO) | Vendor adds email to GCS allowlist |
| "Spreadsheet not available" (SSO) | Sheet not shared with service account | Share sheet with vendor service-account email |
| Sync badge shows error | API or auth failure | Check service account key, sheet sharing, or reconnect Google |
| Contacts not updating | Waiting for next poll | Click header **↻** for immediate sync |

---

## Notes

- **Single-user, local app** — runs on the staff member's machine; binds to `127.0.0.1` in release builds.
- **Authentication** — release builds use Google SSO (allowlisted emails). Dev mode without OAuth has no app login.
- **"Group"** is a spreadsheet label — messages go to individual phone numbers, not WhatsApp group chats.
- **Contacts survive restarts** when Google sync is configured (`data/contacts-cache.json`).
- Messages are sent with a **2–5 second** randomized delay between recipients to reduce spam detection risk.
- **Sent** means WhatsApp accepted the message, not that it was read.
