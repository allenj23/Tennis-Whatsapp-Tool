# WhatsApp Campaign Tool — Architecture & Technical Design

## Key interpretation

- **"Group"** is a label in the spreadsheet `Group` / `שם קבוצה` column. Recipients are always **individual phone numbers**, optionally filtered by group label. WhatsApp group chats are not used.
- **One sheet row** can map to **multiple recipients** when it has separate phone columns (player, mother, father). Each valid phone becomes its own selectable contact with a role suffix in the display name.
- **Training days** (`ימים` / `Days`) enable day-of-week filtering in the recipient panel.

For a flow-by-flow map of the current codebase and file ownership, see [docs/FLOWS.md](docs/FLOWS.md).

---

## 1. System architecture

Single-process local app. The browser UI talks to a Node backend on `127.0.0.1`; the backend owns one WhatsApp Web session and one active Google Sheet source.

```mermaid
flowchart LR
  Browser["Browser UI (127.0.0.1)"] -->|"HTTP REST + Socket.IO"| Server["src/server.js"]
  Server --> WA["whatsapp-web.js"]
  WA --> WhatsApp["WhatsApp servers"]
  Server --> Sync["src/sync.js"]
  Sync --> Excel["src/excel.js buildContacts"]
  Sync --> Sheets["src/sheets.js"]
  Server --> GoogleAuth["src/google-auth/"]
  GoogleAuth -->|"SSO: identity"| Google["Google OAuth"]
  GoogleAuth -->|"SSO: data"| Sheets
  GoogleAuth -->|"user OAuth: data"| UserSheets["google-auth/sheets.js"]
  Server --> Sender["src/sender.js"]
  Sender --> WA
  Server --> Cache["data/contacts-cache.json"]
  Server --> Session[".wwebjs_auth/"]
```

**Properties:**

- One backend process, one WhatsApp client instance, one active sheet source.
- Contacts live **in memory** during runtime; last successful sync cached encrypted on disk.
- WhatsApp session persisted via `LocalAuth` (`.wwebjs_auth/`).
- Real-time events (QR, sync status, send progress) over Socket.IO; CRUD and send over REST.
- In **SSO release mode**, API routes and socket broadcasts require an authenticated, allowlisted Google session.

---

## 2. Tech stack

Goal: minimal moving parts for the app itself; optional release build bundles Node for customers.

| Concern | Choice | Reason |
|---|---|---|
| Runtime | Node.js LTS | Matches whatsapp-web.js; bundled in release |
| Backend | Express | Minimal boilerplate |
| WhatsApp | `whatsapp-web.js` | Puppeteer-based, `LocalAuth`, media support |
| Google APIs | `googleapis` | Sheets, Drive metadata, OAuth2, GCS allowlist |
| QR rendering | `qrcode` | QR string → data URL for browser |
| Excel parsing | `xlsx` (SheetJS) | Dev fallback upload |
| File upload | `multer` (memory) | Excel and campaign media — not persisted |
| Real-time | `socket.io` | QR, sync, contacts, send progress |
| Frontend | Vanilla HTML + CSS + JS | No build step |
| Phone normalization | `src/phone.js` | Default +972 → `<number>@c.us` |
| Encryption at rest | `src/dataCrypto.js` | Contact cache and OAuth tokens |

**Rejected for this product:**

- Baileys — more setup for media/session vs whatsapp-web.js
- React/Vite — build overhead not justified
- Server-side database — contacts sourced from Google Sheets; local JSON files only

---

## 3. Folder structure

```text
Tennis-Whatsapp-Tool/
  README.md
  README-INSTALL.md          # Customer install guide (copied to release)
  PROJECT.md
  ARCHITECTURE.md
  BACKLOG.md
  docs/
    FLOWS.md                 # Flow-by-flow file map
    RELEASE.md               # Vendor build instructions
    GOOGLE_OAUTH_ROLLOUT.md
  package.json
  scripts/
    bake-oauth.js              # Embed vendor OAuth into release build
    build-release.ps1
  installer/
    WhatsAppCampaignTool.iss   # Inno Setup → Setup.exe
  src/
    server.js                  # Express + Socket.IO + route wiring
    config.js                  # Port, country code, legacy sheet env vars
    whatsapp.js                # Client init, QR, ready/disconnect
    sender.js                  # Throttled campaign send
    excel.js                   # buildContacts — shared by upload & sync
    phone.js                   # Normalize phone → chatId
    days.js                    # Training day parsing & Hebrew labels
    sheets.js                  # Service-account Sheets/Drive API
    sources.js                 # Active sheet source → data/settings.json
    sync.js                    # Poll loop, cache, broadcast
    cache.js                   # Encrypted contacts-cache.json
    templates.js               # Message templates → data/templates.json
    dataCrypto.js              # AES encrypt/decrypt for local data files
    google-auth/
      config.js                # OAuth modes (sso vs user), baked credentials
      oauth.js                 # Login URL, callback, token refresh
      oauthPending.js          # PKCE state
      routes.js                # /api/google/* routes
      tokenStore.js            # Encrypted google-connection.json
      sheets.js                # User-OAuth Sheets API
      serviceAccount.js        # SSO sheet access
      allowlist.js             # GCS email allowlist (SSO)
      spreadsheetAccess.js     # SSO sheet ID gate
      socketAuth.js            # Socket room + broadcastTarget
      baked-credentials.js     # Release build (git-ignored)
  public/
    index.html                 # Header ops + campaign workspace
    app.js                     # Socket handlers, selection, compose, send
    styles.css
  test/                        # Unit tests (excel, phone, sender, auth)
  data/                        # Runtime (git-ignored)
    settings.json              # Active spreadsheet source
    contacts-cache.json        # Last sync snapshot
    google-connection.json     # OAuth tokens
    templates.json
  .wwebjs_auth/                # WhatsApp session (git-ignored)
```

---

## 4. WhatsApp integration

Implemented in `src/whatsapp.js`.

- One `whatsapp-web.js` client with `LocalAuth`; session files in `.wwebjs_auth/`.
- `qr` → data URL → Socket.IO `wa:qr`.
- `authenticated` → `wa:authenticated`; `ready` → `wa:ready` with `{ name, phone }`.
- `auth_failure` / `disconnected` → UI error states; user can reload or sign out.
- `POST /api/whatsapp/disconnect` logs out and starts a fresh client.
- Send path: `sender.js` calls `client.sendMessage(chatId, …)` with optional `MessageMedia` (image/PDF + caption).
- Throttle: sequential sends, **2–5 s** random delay between recipients.
- Progress: `send:progress` per recipient, `send:done` summary.

---

## 5. Contact data pipeline

All contact sources converge on `excel.buildContacts()` in `src/excel.js`.

| Source | Entry | Notes |
|---|---|---|
| Google Sheets sync | `sync.js` → `buildContacts(rows)` | Primary production path |
| Excel upload | `POST /api/upload` → `parseBuffer()` | Dev / fallback |
| Startup cache | `cache.load()` → `setContacts()` | Instant UI before first poll |

**Parsing rules:**

- Flexible Hebrew/English headers (see `NAME_HEADERS`, `GROUP_HEADERS`, `PHONE_COLUMNS`, `DAYS_HEADERS` in `excel.js`).
- Multiple phones per row → multiple contacts with `role` (שחקן / אמא / אבא).
- Invalid/missing phones → `unavailable` enrollment rows (shown, not selectable).
- Groups derived from distinct `group` values; empty → `"Ungrouped"`.
- `phone.js` normalizes numbers; default country +972.

---

## 6. Google Sheets sync

Implemented in `src/sync.js`, driven by active source in `src/sources.js`.

- Poll interval: `SHEETS_POLL_INTERVAL_MS` (default 60 s).
- Fetches active spreadsheet + tab (or all tabs when `tabName === '__all__'`).
- On success: update in-memory contacts, save encrypted cache, emit `contacts:loaded` + `sync:status`.
- On error: keep last-good data, exponential backoff (max 10 min).
- Manual trigger: `POST /api/sync` or `sync.triggerNow()` from source switch.

**API backend selection:**

| Mode | Identity | Sheet reads |
|---|---|---|
| SSO (`AUTH_MODE=sso`) | User Google OAuth (allowlist) | Service account (`sheets.js`) |
| User OAuth (dev) | User Google OAuth (Sheets scopes) | User token (`google-auth/sheets.js`) |
| Legacy (no OAuth) | None | Service account from `config.js` |

SSO sheet picker validates spreadsheet IDs against the service account's accessible set (`spreadsheetAccess.js`).

---

## 7. Google OAuth & SSO

Implemented under `src/google-auth/`.

**Customer flow:** Sign in → list spreadsheets → select source + tab → sync starts.

| Component | Role |
|---|---|
| `config.js` | Client ID/secret from baked credentials, env, or JSON file |
| `oauth.js` | PKCE login URL, callback, token refresh, SSO session verify |
| `allowlist.js` | GCS JSON `{ emails: [...] }` — checked on login and each API call |
| `tokenStore.js` | Encrypted persistence of tokens and profile |
| `routes.js` | `/api/google/status`, auth login/callback, disconnect, spreadsheets, select-source |
| `socketAuth.js` | Gate socket events in SSO mode; `broadcastTarget()` for send/sync |

Release builds bake credentials via `scripts/bake-oauth.js` — customers never see JSON key files.

---

## 8. UI layout

Single-page app in `public/`. Operational controls live in a **header**; campaign work in a **main workspace**.

### Header (always visible when connected)

| Chip | Purpose |
|---|---|
| WhatsApp | Online/offline badge, connected name, sign out |
| Google | Sign in link or account badge + sign out |
| Spreadsheet | Connected sheet name, tab selector, change sheet |
| Sync | Last sync time, status badge, manual ↻ |

QR / connection errors render in a strip below the header (`#header-wa-setup`).

### Campaign workspace

| Panel | Purpose |
|---|---|
| Recipients | Group list with expand/collapse, per-contact checkboxes, day filter chips, select all/clear |
| Compose | Message textarea, template shortcuts (urgent + standard), media attach, send button |
| Send status | Progress bar, per-recipient live status, summary, retry failed |

Legacy Step 2 UI (multi-source list, Excel upload, wizard) remains in the DOM but hidden when OAuth onboarding is active.

---

## 9. Message templates

`src/templates.js` — defaults (Hebrew club scenarios) plus user-saved templates in `data/templates.json`.

- `GET/POST/DELETE /api/templates`
- UI: urgent chips, standard chips, save/delete in manage panel
- Selecting a chip fills the compose textarea

---

## 10. Persistence (local files, no database)

| Path | Contents |
|---|---|
| `data/settings.json` | Saved spreadsheet sources, active index |
| `data/contacts-cache.json` | Encrypted last sync snapshot |
| `data/google-connection.json` | Encrypted OAuth tokens + profile |
| `data/templates.json` | Custom message templates |
| `.wwebjs_auth/` | WhatsApp Web session |

All under `data/` and `.wwebjs_auth/` are git-ignored.

---

## 11. Release packaging

Vendor-only (`docs/RELEASE.md`):

1. `npm run bake-oauth` — embed OAuth + SSO config into `baked-credentials.js`
2. `npm run build:release` — portable Node, production deps, `dist/WhatsApp-Campaign-Tool/`
3. Inno Setup — `WhatsAppCampaignTool-Setup.exe`

Customer receives Install.bat / Start.bat and [README-INSTALL.md](README-INSTALL.md).

---

## 12. Implementation status

Phase 1 (Excel → WhatsApp send) is complete. Post–Phase 1 additions:

| Feature | Status |
|---|---|
| Google Sheets auto-sync | Done |
| Encrypted contact cache | Done |
| Google OAuth sign-in | Done |
| SSO mode + GCS allowlist | Done |
| Header-based sheet/tab picker | Done |
| Hebrew multi-phone columns | Done |
| Training day filter | Done |
| Message templates | Done |
| Windows release build | Done |
| Legacy Excel / multi-source | Retained for dev |

---

## 13. Risks and limitations

| Risk | Detail | Mitigation |
|---|---|---|
| Unofficial WhatsApp API | `whatsapp-web.js` can break on WhatsApp Web changes | Pin version; monitor updates |
| Ban risk | Bulk sending triggers warnings | 2–5 s throttle; modest volumes |
| Session fragility | Phone must stay online | Clear reconnect UI; `LocalAuth` reduces re-scan |
| Phone formatting | Local numbers need country code | Default +972; validate on parse |
| Single user / local | One machine, one WA session | By design |
| SSO allowlist | Revoked email blocked on next request | Reconnect banner; vendor manages GCS list |
| Service account sharing | SSO requires sheets shared with vendor SA | Documented in release setup |
| Puppeteer footprint | Chromium download on first run | Bundled in release; documented |
| No read receipts | "Sent" ≠ read | Labeled in UI |
| In-memory send state | Progress lost on refresh mid-send | Acceptable; retry failed available after |
