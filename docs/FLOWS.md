# Application Flows & File Map

Current flows in the WhatsApp Campaign Tool and the files involved in each one.

**Entry point:** `npm start` → `src/server.js`  
**UI:** `public/index.html` + `public/app.js` + `public/styles.css`

---

## High-level architecture

```mermaid
flowchart TB
  Browser["Browser (localhost)"]
  Server["src/server.js"]
  WA["src/whatsapp.js"]
  Sync["src/sync.js"]
  Excel["src/excel.js"]
  Sender["src/sender.js"]
  GoogleAuth["src/google-auth/"]
  Sheets["src/sheets.js"]

  Browser -->|"HTTP REST + Socket.IO"| Server
  Server --> WA
  Server --> Sync
  Server --> Sender
  Server --> GoogleAuth
  Sync --> Excel
  Sync --> Sheets
  GoogleAuth --> Sheets
  Sender --> WA
```

---

## 1. Application startup

Server boots, mounts routes, initializes WhatsApp client, and starts the Google Sheets poll loop if a source is configured.

| Step | What happens |
|------|----------------|
| 1 | Express serves static files from `public/` |
| 2 | Google OAuth routes mounted via `google-auth/routes.js` |
| 3 | In SSO mode, non-public `/api/*` routes gated by `requireAppAuth` |
| 4 | `whatsapp.init(io)` starts the Puppeteer-backed WhatsApp client |
| 5 | `sync.start(io)` restores contacts from disk cache and begins polling |
| 6 | Browser connects → `server:ready` socket event with mode flags |

**Related files**

| Role | Files |
|------|-------|
| Server wiring | `src/server.js` |
| Port & env defaults | `src/config.js` |
| Socket authorization | `src/google-auth/socketAuth.js` |
| OAuth route mount | `src/google-auth/routes.js` |
| Frontend bootstrap | `public/app.js` (socket `connect`, `server:ready`) |

---

## 2. WhatsApp connection (QR scan)

Staff links their WhatsApp account via QR code. Session persists on disk between restarts.

| Step | What happens |
|------|----------------|
| 1 | `whatsapp.init()` creates a `whatsapp-web.js` client with `LocalAuth` |
| 2 | `qr` event → QR string converted to data URL → `wa:qr` over Socket.IO |
| 3 | User scans → `wa:authenticated` → `wa:ready` with `{ name, phone }` |
| 4 | Disconnect/logout → `POST /api/whatsapp/disconnect` → new client started |
| 5 | Failures emit `wa:auth_failure` or `wa:disconnected` |

**Related files**

| Role | Files |
|------|-------|
| Client lifecycle | `src/whatsapp.js` |
| Disconnect endpoint | `src/server.js` (`POST /api/whatsapp/disconnect`) |
| QR UI & state | `public/app.js` (`showWaState`, socket handlers) |
| QR container markup | `public/index.html` (`#header-wa-setup`, `#qr-container`) |
| Session files (git-ignored) | `.wwebjs_auth/` |

**Socket events:** `wa:qr`, `wa:authenticated`, `wa:ready`, `wa:auth_failure`, `wa:disconnected`

---

## 3. Google sign-in (OAuth / SSO)

Two auth modes (set in `google-auth/config.js` or baked at build time):

| Mode | `AUTH_MODE` | User grants | Sheets access via |
|------|-------------|-------------|-------------------|
| **SSO** (release default) | `sso` | Identity only (`openid`, `email`, `profile`) | Hidden service account |
| **User OAuth** (dev) | `oauth` | Identity + Sheets/Drive readonly scopes | User's own Google token |

### SSO sign-in flow

| Step | What happens |
|------|----------------|
| 1 | User clicks "Sign in with Google" → `GET /api/google/auth/login` |
| 2 | PKCE state stored in `oauthPending.js`; browser redirected to Google |
| 3 | Callback → `GET /api/google/auth/callback` → tokens + profile saved encrypted |
| 4 | Email checked against GCS allowlist (`allowlist.js`) |
| 5 | Socket joins `authenticated` room; campaign UI unlocks |
| 6 | Revoked users get `auth:revoked`; unsigned SSO users get `auth:required` |

### User OAuth sign-in flow

Same redirect/callback path, but broader scopes and Sheets API calls use the user's refreshed OAuth client (`google-auth/sheets.js`).

**Related files**

| Role | Files |
|------|-------|
| OAuth config & modes | `src/google-auth/config.js` |
| Login URL, callback, refresh | `src/google-auth/oauth.js` |
| PKCE pending state | `src/google-auth/oauthPending.js` |
| Encrypted token storage | `src/google-auth/tokenStore.js`, `src/dataCrypto.js` |
| API routes | `src/google-auth/routes.js` |
| Email allowlist (SSO) | `src/google-auth/allowlist.js` |
| Socket gate | `src/google-auth/socketAuth.js` |
| Service account (SSO sheets) | `src/google-auth/serviceAccount.js` |
| Baked release credentials | `src/google-auth/baked-credentials.js` (from `scripts/bake-oauth.js`) |
| Dev credential files | `vendor-google-oauth.json`, `oauth-spike.credentials.json` |
| Sign-in UI | `public/app.js`, `public/index.html` (header chips, reconnect banner) |
| Persisted tokens (git-ignored) | `data/google-connection.json` |

**HTTP routes:** `GET /api/google/status`, `GET /api/google/auth/login`, `GET /api/google/auth/callback`, `POST /api/google/disconnect`

**Socket events:** `auth:required`, `auth:revoked`

---

## 4. Google Sheet selection & connect

After Google sign-in, staff picks a spreadsheet and worksheet tab. This becomes the active sync source.

| Step | What happens |
|------|----------------|
| 1 | `GET /api/google/spreadsheets` lists spreadsheets (user OAuth or service account) |
| 2 | User selects sheet + tab in header UI |
| 3 | `POST /api/google/select-source` → `sources.setActiveSource()` → `sync.triggerNow()` |
| 4 | In SSO mode, `spreadsheetAccess.assertAccessible()` ensures sheet is shared with service account |
| 5 | Tab changes via header select → `PATCH /api/sources/:index` or OAuth connect flow |

**Related files**

| Role | Files |
|------|-------|
| Sheet picker routes | `src/google-auth/routes.js` |
| Source persistence | `src/sources.js` → `data/settings.json` |
| SSO sheet allowlist | `src/google-auth/spreadsheetAccess.js` |
| User OAuth Sheets API | `src/google-auth/sheets.js` |
| Service account Sheets API | `src/sheets.js` |
| Legacy source CRUD (dev) | `src/server.js` (`/api/sources/*`) |
| Sheet picker UI | `public/app.js` (`loadGoogleSpreadsheets`, `connectGoogleSheet`, header tab select) |
| Header markup | `public/index.html` (`#header-sheet-chip`, `#google-connected-tab-select`) |

**HTTP routes:** `GET /api/google/spreadsheets`, `GET /api/google/spreadsheets/:id/tabs`, `POST /api/google/select-source`, `GET /api/sources`, `PATCH /api/sources/:index`

---

## 5. Google Sheets contact sync (primary data path)

Polls the active spreadsheet on an interval and keeps contacts in memory (and disk cache).

| Step | What happens |
|------|----------------|
| 1 | `sync.start()` loads `data/contacts-cache.json` if present |
| 2 | Every `SHEETS_POLL_INTERVAL_MS` (default 60s), `_runPoll()` fetches rows |
| 3 | Rows fetched via OAuth client or service account depending on mode |
| 4 | `excel.buildContacts(rows)` normalizes phones, groups, training days |
| 5 | Results saved to cache; `contacts:loaded` + `sync:status` broadcast |
| 6 | Manual sync: `POST /api/sync` or header ↻ button |
| 7 | On error, exponential backoff up to 10 minutes |

**Related files**

| Role | Files |
|------|-------|
| Poll loop | `src/sync.js` |
| Row → contact transform | `src/excel.js` (`buildContacts`, `setContacts`) |
| Phone normalization | `src/phone.js` |
| Training day parsing | `src/days.js` |
| Service account fetch | `src/sheets.js` |
| OAuth fetch | `src/google-auth/sheets.js` |
| Active source | `src/sources.js` |
| Encrypted contact cache | `src/cache.js` → `data/contacts-cache.json` |
| Poll interval | `src/config.js` (`SHEETS_POLL_INTERVAL_MS`) |
| Sync badge & status UI | `public/app.js` (`sync:status`, `contacts:loaded`) |

**HTTP routes:** `POST /api/sync`, `GET /api/contacts`

**Socket events:** `contacts:loaded`, `sync:status`, `sources:updated`

---

## 6. Legacy contact sources (dev / fallback)

Hidden in production OAuth UI but still wired for developers and offline use.

### 6a. Multi-source service account (paste URL)

| Step | What happens |
|------|----------------|
| 1 | `POST /api/sources` adds spreadsheet by URL/ID (blocked in SSO mode) |
| 2 | `POST /api/sources/:index/activate` switches active source |
| 3 | `GET /api/sources/:index/tabs` lists worksheet tabs |

**Related files:** `src/server.js`, `src/sources.js`, `src/sheets.js`, `src/sync.js`, `public/app.js` (legacy `#sources-panel` handlers)

### 6b. Excel file upload

| Step | What happens |
|------|----------------|
| 1 | `POST /api/upload` with multipart file |
| 2 | `excel.parseBuffer()` reads first sheet, validates rows |
| 3 | Contacts stored in memory; UI shows summary |

**Related files:** `src/server.js`, `src/excel.js`, `src/phone.js`, `src/days.js`, `public/app.js` (`#excel-file`), `public/index.html` (`#excel-fallback`)

**HTTP routes:** `POST /api/upload`, `GET /api/contacts`

---

## 7. Recipient selection

Staff filter and select who receives the campaign. "Group" is a label from the sheet — not a WhatsApp group chat.

| Step | What happens |
|------|----------------|
| 1 | Contacts loaded via sync or upload populate `allContacts` / `allGroups` in UI |
| 2 | Groups rendered with expand/collapse; checkboxes per enrollment |
| 3 | Day filter chips filter by `trainingDays` (Hebrew day labels) |
| 4 | Select all / clear; live selected count |
| 5 | Unavailable enrollments (missing phone) shown but not selectable |
| 6 | Selected keys deduplicated by `chatId` at send time |

**Related files**

| Role | Files |
|------|-------|
| Contact model & groups | `src/excel.js` |
| Day parsing & Hebrew labels | `src/days.js` |
| Phone → `chatId` | `src/phone.js` |
| Selection UI | `public/app.js` (`renderGroups`, `updateSelectedCount`, day filter) |
| Recipients panel | `public/index.html` (`#step-recipients`, `#groups-list`, `#day-filter`) |
| Styles | `public/styles.css` |

---

## 8. Message templates

Pre-written Hebrew message shortcuts (rain cancel, schedule change, etc.) persisted per install.

| Step | What happens |
|------|----------------|
| 1 | `GET /api/templates` returns saved + default templates |
| 2 | User clicks chip → message textarea filled |
| 3 | Save current message → `POST /api/templates` |
| 4 | Delete custom template → `DELETE /api/templates/:id` |

**Related files**

| Role | Files |
|------|-------|
| Template CRUD & defaults | `src/templates.js` → `data/templates.json` |
| API routes | `src/server.js` |
| Template UI | `public/app.js`, `public/index.html` (`#template-urgent`, `#template-chips`, `#template-manage`) |

**HTTP routes:** `GET /api/templates`, `POST /api/templates`, `DELETE /api/templates/:id`

---

## 9. Campaign send

Sequential, throttled WhatsApp messages with live per-recipient status.

| Step | What happens |
|------|----------------|
| 1 | User composes text + optional image/PDF in `#step-compose` |
| 2 | `POST /api/send` with `chatIds` JSON + optional `media` file |
| 3 | Server checks WhatsApp `ready` and no concurrent send |
| 4 | `sender.sendCampaign()` loops recipients with 2–5s random delay |
| 5 | Each attempt emits `send:progress`; completion emits `send:done` |
| 6 | Failed recipients can be retried from UI |

**Related files**

| Role | Files |
|------|-------|
| Send endpoint | `src/server.js` (`POST /api/send`) |
| Throttled sender | `src/sender.js` |
| WhatsApp client | `src/whatsapp.js` |
| Socket broadcast (SSO-aware) | `src/google-auth/socketAuth.js` (`broadcastTarget`) |
| Compose & send UI | `public/app.js` (`doSend`, progress handlers) |
| Compose panel | `public/index.html` (`#step-compose`, `#step-status`) |
| Tests | `test/sender.test.js`, `test/helpers/wa-mock.js` |

**HTTP routes:** `POST /api/send`

**Socket events:** `send:progress`, `send:done`

---

## 10. Release build & packaging

Produces a customer-installable Windows bundle with baked OAuth credentials.

| Step | What happens |
|------|----------------|
| 1 | `npm run bake-oauth` embeds vendor credentials into `baked-credentials.js` |
| 2 | `npm run build:release` runs `scripts/build-release.ps1` |
| 3 | Output: portable Node + deps in `dist/WhatsApp-Campaign-Tool/` |
| 4 | Inno Setup (`installer/WhatsAppCampaignTool.iss`) → Setup.exe |

**Related files**

| Role | Files |
|------|-------|
| Bake script | `scripts/bake-oauth.js` |
| Release build | `scripts/build-release.ps1`, `scripts/lib.ps1` |
| Credential template | `src/google-auth/baked-credentials.example.js` |
| Installer | `installer/WhatsAppCampaignTool.iss` |
| Customer docs | `README-INSTALL.md`, `docs/RELEASE.md` |
| OAuth rollout notes | `docs/GOOGLE_OAUTH_ROLLOUT.md` |

---

## Shared / cross-cutting files

| File | Used by |
|------|---------|
| `src/config.js` | Server port, default country code, legacy sheet env vars, poll interval |
| `src/dataCrypto.js` | `cache.js`, `google-auth/tokenStore.js` |
| `src/phone.js` | `excel.js`, contact display |
| `src/excel.js` | Upload, sync, send (name lookup) |
| `src/google-auth/index.js` | Re-exports google-auth modules |
| `public/styles.css` | All UI sections |
| `package.json` | Dependencies, `start`, `build:release` scripts |

---

## Persisted data (runtime, git-ignored)

| Path | Flow |
|------|------|
| `.wwebjs_auth/` | WhatsApp session |
| `data/settings.json` | Active Google Sheet source |
| `data/contacts-cache.json` | Last successful sync snapshot |
| `data/google-connection.json` | Encrypted Google OAuth tokens |
| `data/templates.json` | Custom message templates |

---

## Test files by flow

| Flow | Tests |
|------|-------|
| Contact parsing | `test/excel.test.js`, `test/days.test.js`, `test/phone.test.js` |
| Campaign send | `test/sender.test.js` |
| Google auth security | `test/google-auth-security.test.js` |
| WA mocks | `test/helpers/wa-mock.js`, `test/helpers/fixtures.js` |

---

## Typical customer journey (release / SSO)

1. **Start app** → `server:ready`
2. **Scan WhatsApp QR** → flow 2
3. **Sign in with Google** → flow 3 (SSO + allowlist)
4. **Pick spreadsheet + tab** → flow 4
5. **Auto sync contacts** → flow 5
6. **Select recipients** → flow 7
7. **Compose (optional template)** → flow 8
8. **Send campaign** → flow 9

Legacy Excel upload and multi-source URL management (flow 6) remain available for development but are hidden when OAuth is the active onboarding path.
