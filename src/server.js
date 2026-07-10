const express = require('express');
const http    = require('http');
const fs      = require('fs');
const { Server } = require('socket.io');
const path    = require('path');
const multer  = require('multer');

const { PORT } = require('./config');
const whatsapp = require('./whatsapp');
const excel    = require('./excel');
const sheets   = require('./sheets');
const sources    = require('./sources');
const sync       = require('./sync');
const templates  = require('./templates');
const { sendCampaign, dedupeChatIds } = require('./sender');
const waGroups = require('./waGroups');

const app    = express();
const server = http.createServer(app);
const io     = new Server(server, {
  // Allow any local-network origin so both office PCs can connect
  cors: { origin: true, credentials: true },
});

const upload = multer({ storage: multer.memoryStorage() });

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const DOCS_DIR   = path.join(__dirname, '..', 'docs');

function computeAssetVersion() {
  const files = ['app.js', 'styles.css'].map((f) => path.join(PUBLIC_DIR, f));
  let max = 0;
  for (const file of files) {
    try {
      const mtime = fs.statSync(file).mtimeMs;
      if (mtime > max) max = mtime;
    } catch { /* ignore */ }
  }
  return String(Math.floor(max) || Date.now());
}

const ASSET_VERSION = computeAssetVersion();

function setNoCacheHeaders(res) {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
}

function serveIndexHtml(req, res) {
  setNoCacheHeaders(res);
  const raw = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
  const html = raw.replace(/__ASSET_VERSION__/g, ASSET_VERSION);
  res.type('html').send(html);
}

let isSending = false;

app.use(express.json());

app.get(['/', '/index.html'], serveIndexHtml);

app.get('/campaignDelivery.js', (req, res) => {
  setNoCacheHeaders(res);
  res.sendFile(path.join(__dirname, 'campaignDelivery.js'));
});

app.get('/waGroupUiSync.js', (req, res) => {
  setNoCacheHeaders(res);
  res.sendFile(path.join(__dirname, 'waGroupUiSync.js'));
});

app.get('/recipientSelectionUi.js', (req, res) => {
  setNoCacheHeaders(res);
  res.sendFile(path.join(__dirname, 'recipientSelectionUi.js'));
});

app.use(express.static(PUBLIC_DIR, {
  index: false,
  setHeaders(res, filePath) {
    if (/\.(html?|js|css)$/i.test(filePath)) setNoCacheHeaders(res);
  },
}));

app.use('/docs', express.static(DOCS_DIR, {
  setHeaders(res, filePath) {
    if (/\.(html?|js|css)$/i.test(filePath)) setNoCacheHeaders(res);
  },
}));

const googleAuthRoutes = require('./google-auth/routes');
googleAuthRoutes.mount(app);

const googleAuthConfig = require('./google-auth/config');
const spreadsheetAccess = require('./google-auth/spreadsheetAccess');

if (googleAuthConfig.isSsoMode() && googleAuthConfig.isVendorConfigured()) {
  app.use('/api', async (req, res, next) => {
    if (googleAuthRoutes.isPublicGooglePath(req.path)) return next();
    try {
      await googleAuthRoutes.requireAppAuth(req, res, next);
    } catch (err) {
      next(err);
    }
  });
}

// ── Upload contact list (Excel) ────────────────────────────────────────────────
app.post('/api/upload', upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No file provided.' });
  }
  try {
    const result = excel.parseBuffer(req.file.buffer);
    res.json(result);
  } catch (err) {
    console.error('Excel parse error:', err.message);
    res.status(400).json({ error: err.message || 'Failed to parse the Excel file.' });
  }
});

// ── Contacts state (for page reloads) ─────────────────────────────────────────
app.get('/api/contacts', (req, res) => {
  res.json({
    contacts:     excel.getContacts(),
    groups:       excel.getGroups(),
    groupCatalog: excel.getGroupCatalog(),
  });
});

app.get('/api/group-catalog', (req, res) => {
  res.json({ groupCatalog: excel.getGroupCatalog() });
});

app.get('/api/wa-groups/status', async (req, res) => {
  const ready = await whatsapp.ensureReady(io);
  if (!ready.ok) {
    return res.status(503).json({ error: ready.error || whatsapp.MSG_NOT_READY });
  }

  try {
    const catalog = excel.getGroupCatalog();
    const waGroupList = await waGroups.listWaGroups();
    const entries = await waGroups.matchCatalogToWaGroups(catalog, waGroupList);
    res.json({ entries, waGroupCount: waGroupList.length });
  } catch (err) {
    if (whatsapp.isStaleSessionError(err)) {
      console.warn('[wa-groups] status: connection stale — reconnecting');
      whatsapp.ensureReady(io).catch(() => {});
      return res.status(503).json({ error: whatsapp.MSG_RECONNECTING });
    }
    console.error('[wa-groups] status:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/wa-groups/audit', async (req, res) => {
  const ready = await whatsapp.ensureReady(io);
  if (!ready.ok) {
    return res.status(503).json({ error: ready.error || whatsapp.MSG_NOT_READY });
  }

  const { info } = whatsapp.getStatus();
  const key = String(req.query.key || '').trim();
  if (!key) {
    return res.status(400).json({ error: 'Missing group key.' });
  }

  try {
    const report = await waGroups.auditCatalogEntry(
      key,
      excel.getGroupCatalog(),
      excel.getContacts(),
      { selfPhone: info?.phone || null }
    );
    res.json(report);
  } catch (err) {
    if (err.code === 'ambiguous') {
      return res.status(400).json({
        error:   err.message,
        matches: err.matches,
      });
    }
    if (err.code === 'not_matched') {
      return res.status(400).json({ error: err.message });
    }
    if (whatsapp.isStaleSessionError(err)) {
      console.warn('[wa-groups] audit: connection stale — reconnecting');
      whatsapp.ensureReady(io).catch(() => {});
      return res.status(503).json({ error: whatsapp.MSG_RECONNECTING });
    }
    console.error('[wa-groups] audit:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── Sources — CRUD ─────────────────────────────────────────────────────────────

app.get('/api/sources', (req, res) => {
  res.json({ sources: sources.getAll(), activeIndex: sources.getActiveIndex() });
});

app.post('/api/sources', async (req, res) => {
  if (googleAuthConfig.isSsoMode()) {
    return res.status(403).json({
      error: 'Use the Google sheet picker to connect a spreadsheet in SSO mode.',
    });
  }

  try {
    const { url, id: rawId, name, tabName = '' } = req.body || {};

    let spreadsheetId = rawId || '';
    if (!spreadsheetId && url) {
      const match = String(url).match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
      if (!match) {
        return res.status(400).json({ error: 'Could not extract a spreadsheet ID from the URL.' });
      }
      spreadsheetId = match[1];
    }

    const index = sources.add({ id: spreadsheetId, name, tabName });
    res.json({ ok: true, index, sources: sources.getAll(), activeIndex: sources.getActiveIndex() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/sources/:index', (req, res) => {
  try {
    sources.remove(Number(req.params.index));
    res.json({ ok: true, sources: sources.getAll(), activeIndex: sources.getActiveIndex() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/sources/:index/activate', (req, res) => {
  try {
    sync.switchSource(Number(req.params.index));
    res.json({ ok: true, sources: sources.getAll(), activeIndex: sources.getActiveIndex() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.patch('/api/sources/:index', (req, res) => {
  try {
    const index   = Number(req.params.index);
    const tabName = req.body.tabName ?? '';
    sources.updateTab(index, tabName);

    if (index === sources.getActiveIndex()) {
      sync.triggerNow();
    }

    res.json({ ok: true, sources: sources.getAll(), activeIndex: sources.getActiveIndex() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/sources/:index/tabs', async (req, res) => {
  try {
    const index  = Number(req.params.index);
    const source = sources.getAll()[index];
    if (!source) return res.status(404).json({ error: 'Source not found.' });

    if (googleAuthConfig.isSsoMode()) {
      await spreadsheetAccess.assertAccessible(source.id);
    }

    const googleOAuth = require('./google-auth/oauth');
    const googleSheets = require('./google-auth/sheets');
    let tabs;
    if (googleOAuth.isConnected() && !googleAuthConfig.isSsoMode()) {
      const meta = await googleSheets.fetchSheetTabs(source.id);
      tabs = meta.tabs;
    } else {
      tabs = await sheets.fetchSheetTabs(source.id);
    }
    res.json({ tabs });
  } catch (err) {
    const status = /not available/i.test(err.message) ? 403 : 500;
    res.status(status).json({ error: err.message });
  }
});

app.post('/api/whatsapp/disconnect', async (_req, res) => {
  try {
    await whatsapp.disconnect(io);
    res.json({ ok: true });
  } catch (err) {
    console.error('WhatsApp disconnect error:', err.message);
    res.status(500).json({ error: err.message || 'Failed to disconnect WhatsApp.' });
  }
});

app.get('/api/templates', (_req, res) => {
  res.json({ templates: templates.getAll() });
});

app.post('/api/templates', (req, res) => {
  try {
    const entry = templates.add(req.body || {});
    res.json({ ok: true, template: entry, templates: templates.getAll() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/api/templates/:id', (req, res) => {
  try {
    const list = templates.remove(req.params.id);
    res.json({ ok: true, templates: list });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.put('/api/templates/:id', (req, res) => {
  try {
    const template = templates.update(req.params.id, req.body || {});
    res.json({ ok: true, template, templates: templates.getAll() });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/sync', (req, res) => {
  if (!sources.isConfigured()) {
    return res.status(400).json({ error: 'Google Sheets is not configured.' });
  }
  sync.triggerNow();
  res.json({ ok: true });
});

app.post('/api/send', upload.single('media'), async (req, res) => {
  if (isSending) {
    return res.status(409).json({ error: 'A send is already in progress.' });
  }

  const ready = await whatsapp.ensureReady(io);
  if (!ready.ok) {
    return res.status(503).json({ error: ready.error || whatsapp.MSG_NOT_READY });
  }

  const message = (req.body.message || '').trim();
  if (!message && !req.file) {
    return res.status(400).json({ error: 'Message or media is required.' });
  }

  const media = req.file
    ? { buffer: req.file.buffer, mimetype: req.file.mimetype, filename: req.file.originalname }
    : null;

  const deliveryMode = req.body.deliveryMode === 'wa_groups' ? 'wa_groups' : 'individuals';

  if (deliveryMode === 'wa_groups') {
    let groupKeys;
    try {
      groupKeys = JSON.parse(req.body.groupKeys || '[]');
    } catch {
      return res.status(400).json({ error: 'Invalid group list.' });
    }
    if (!Array.isArray(groupKeys) || groupKeys.length === 0) {
      return res.status(400).json({ error: 'No groups selected.' });
    }

    const { chatIds, names, errors } = await waGroups.resolveGroupKeys(
      groupKeys,
      excel.getGroupCatalog()
    );
    if (errors.length > 0) {
      return res.status(400).json({
        error:   'Some selected groups could not be matched to WhatsApp.',
        details: errors,
      });
    }

    const uniqueChatIds = dedupeChatIds(chatIds);
    isSending = true;
    res.json({ ok: true, total: uniqueChatIds.length, deliveryMode });

    const nameMapContacts = names.map((name, i) => ({
      name,
      chatId: uniqueChatIds[i],
    }));

    try {
      await sendCampaign({
        chatIds:  uniqueChatIds,
        message,
        media,
        io,
        contacts: nameMapContacts,
      });
    } finally {
      isSending = false;
    }
    return;
  }

  // ── individuals: unchanged path ─────────────────────────────────────────────
  let chatIds;
  try {
    chatIds = JSON.parse(req.body.chatIds || '[]');
  } catch {
    return res.status(400).json({ error: 'Invalid recipient list.' });
  }

  chatIds = dedupeChatIds(chatIds);
  if (chatIds.length === 0) {
    return res.status(400).json({ error: 'No recipients selected.' });
  }

  isSending = true;
  res.json({ ok: true, total: chatIds.length });

  try {
    await sendCampaign({ chatIds, message, media, io, contacts: excel.getContacts() });
  } finally {
    isSending = false;
  }
});

// ── Socket connection ──────────────────────────────────────────────────────────
io.on('connection', async (socket) => {
  console.log('Browser connected:', socket.id);

  const googleAuth   = require('./google-auth/oauth');
  const googleCfg    = require('./google-auth/config');
  const { authorizeSocket } = require('./google-auth/socketAuth');

  const auth = await authorizeSocket(socket);

  socket.emit('server:ready', {
    sheetsConfigured: sources.isConfigured(),
    googleOAuthMode:  googleCfg.isVendorConfigured(),
    googleSsoMode:    googleCfg.isSsoMode(),
    googleConnected:  auth.authorized,
  });

  if (auth.revoked) {
    socket.emit('auth:revoked', { message: 'Your access was revoked. Sign in again.' });
  } else if (auth.needsSignIn && googleCfg.isSsoMode() && googleCfg.isVendorConfigured()) {
    socket.emit('auth:required');
  }

  const { state, info } = whatsapp.getStatus();
  if (state === 'ready') {
    const healthy = await whatsapp.isClientHealthy();
    if (healthy) socket.emit('wa:ready', info);
    else {
      socket.emit('wa:reconnecting', { reason: 'socket_connect' });
      whatsapp.ensureReady(io).catch((err) => {
        console.error('[whatsapp] ensureReady on socket connect failed:', err.message);
      });
    }
  } else if (state === 'reconnecting') {
    socket.emit('wa:reconnecting', { reason: 'in_progress' });
  } else if (state === 'authenticating') {
    const lastQr = whatsapp.getLastQr();
    if (lastQr) socket.emit('wa:qr', lastQr);
    else socket.emit('wa:authenticated');
  } else {
    const lastQr = whatsapp.getLastQr();
    if (lastQr) socket.emit('wa:qr', lastQr);
  }

  if (!auth.authorized) {
    socket.on('disconnect', () => console.log('Browser disconnected:', socket.id));
    return;
  }

  const contacts = excel.getContacts();
  if (contacts.length > 0) {
    socket.emit('contacts:loaded', {
      contacts,
      groups:       excel.getGroups(),
      groupCatalog: excel.getGroupCatalog(),
    });
  }

  if (sources.isConfigured()) {
    const syncStatus = sync.getStatus();
    if (syncStatus.status !== 'idle') socket.emit('sync:status', syncStatus);
    socket.emit('sources:updated', {
      sources:     sources.getAll(),
      activeIndex: sources.getActiveIndex(),
    });
  }

  socket.on('disconnect', () => console.log('Browser disconnected:', socket.id));
});

whatsapp.init(io);

process.on('unhandledRejection', (reason) => {
  if (whatsapp.isSessionLockError(reason)) {
    console.warn('[whatsapp] Browser/session lock in unhandled rejection — soft restarting...');
    whatsapp.softRestart(io, 'unhandled_lock').catch((err) => {
      console.error('[whatsapp] Soft restart after lock failed:', err.message);
    });
    return;
  }
  if (whatsapp.isStaleSessionError(reason)) {
    console.warn('[whatsapp] Stale session detected in unhandled rejection — soft restarting...');
    whatsapp.softRestart(io, 'unhandled_rejection').catch((err) => {
      console.error('[whatsapp] Soft restart failed:', err.message);
    });
    return;
  }
  console.error('Unhandled rejection:', reason);
});

let _shuttingDown = false;
async function gracefulShutdown(signal) {
  if (_shuttingDown) return;
  _shuttingDown = true;
  console.log(`[server] ${signal} — shutting down WhatsApp client...`);
  try {
    await whatsapp.shutdown();
  } catch (err) {
    console.warn('[server] WhatsApp shutdown:', err.message);
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

const HOST = process.env.HOST || '0.0.0.0';

server.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}`;
  console.log(`WhatsApp Campaign Tool running at ${url}`);
  if (require('./google-auth/config').isVendorConfigured()) {
    console.log(`[google-auth] OAuth redirect: ${require('./google-auth/config').redirectUri}`);
  }
  sync.start(io);
});

