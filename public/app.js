const socket = io();

// ── Security helper ───────────────────────────────────────────────────────────
/**
 * Escape a string for safe insertion into HTML.
 * Prevents XSS from user-controlled content (contact names, group names,
 * filenames, server error messages, etc.) that flows through innerHTML.
 */
function esc(str) {
  const d = document.createElement('div');
  d.textContent = String(str ?? '');
  return d.innerHTML;
}

// ── Element refs ──────────────────────────────────────────────────────────────
const serverStatus     = document.getElementById('server-status');
const waStateWaiting   = document.getElementById('wa-state-waiting');
const waStateLoading   = document.getElementById('wa-state-loading');
const waStateError     = document.getElementById('wa-state-error');
const headerWaSetup    = document.getElementById('header-wa-setup');
const headerWaBadge    = document.getElementById('header-wa-badge');
const qrContainer      = document.getElementById('qr-container');
const waStatus         = document.getElementById('wa-status');
const waConnectedName  = document.getElementById('wa-connected-name');
const waErrorMsg       = document.getElementById('wa-error-msg');

const campaignWorkspace  = document.getElementById('campaign-workspace');
const headerSheetChip       = document.getElementById('header-sheet-chip');
const headerSheetConnected  = document.getElementById('header-sheet-connected');
const headerSheetSetup      = document.getElementById('header-sheet-setup');
const headerSyncChip        = document.getElementById('header-sync-chip');
const btnGoogleSignin       = document.getElementById('btn-google-signin');
const googlePanel        = document.getElementById('google-panel');
const googleSigninBlock  = document.getElementById('google-signin-block');
const googleSheetPicker       = document.getElementById('google-sheet-picker');
const googleSheetSummary      = document.getElementById('google-sheet-summary');
const googleAuthStatus        = document.getElementById('google-auth-status');
const googleSheetSelect       = document.getElementById('google-sheet-select');
const googleConnectedTabSelect = document.getElementById('google-connected-tab-select');
const btnGoogleConnect        = document.getElementById('btn-google-connect');
const btnChangeSheet          = document.getElementById('btn-change-sheet');
const btnGoogleDisconnect     = document.getElementById('btn-google-disconnect');
const wizardTrack             = document.getElementById('wizard-track');
const oauthSyncActions        = document.getElementById('oauth-sync-actions');
const btnWaDisconnect         = document.getElementById('btn-wa-disconnect');
const googleError        = document.getElementById('google-error');
const googleHeaderAccount = document.getElementById('google-header-account');
const googleHeaderBadge  = document.getElementById('google-header-badge');
const googleReconnectBanner = document.getElementById('google-reconnect-banner');
const googleReconnectMsg = document.getElementById('google-reconnect-msg');
const wizStepGoogle      = document.getElementById('wiz-step-google');
const wizStepSheet       = document.getElementById('wiz-step-sheet');
const excelFallback      = document.getElementById('excel-fallback');
const legacySourceActions = document.getElementById('legacy-source-actions');
const sourcesPanel       = document.getElementById('sources-panel');
const syncBadge       = document.getElementById('sync-badge');
const syncLastTime    = document.getElementById('sync-last-time');
const syncBadgeSetup  = document.getElementById('sync-badge-setup');
const syncLastTimeSetup = document.getElementById('sync-last-time-setup');
const sourcesList     = document.getElementById('sources-list');
const addSourceForm   = document.getElementById('add-source-form');
const addSourceUrl    = document.getElementById('add-source-url');
const addSourceName   = document.getElementById('add-source-name');
const addSourceError  = document.getElementById('add-source-error');
const btnShowAdd      = document.getElementById('btn-show-add');
const btnConfirmAdd   = document.getElementById('btn-confirm-add');
const btnCancelAdd    = document.getElementById('btn-cancel-add');
const btnSync         = document.getElementById('btn-sync');
const btnSyncLegacy   = document.getElementById('btn-sync-legacy');
const syncSummary     = document.getElementById('sync-summary');
const excelFile       = document.getElementById('excel-file');
const uploadSummary   = document.getElementById('upload-summary');

const stepRecipients        = document.getElementById('step-recipients');
const groupsList            = document.getElementById('groups-list');
const selectedCount         = document.getElementById('selected-count');
const waGroupsSetup         = document.getElementById('wa-groups-setup');
const waGroupsSetupTable    = document.getElementById('wa-groups-setup-table');
const waGroupsSetupStatus   = document.getElementById('wa-groups-setup-status');
const btnWaGroupsRefresh    = document.getElementById('btn-wa-groups-refresh');
const waGroupAuditDialog    = document.getElementById('wa-group-audit-dialog');
const waAuditTitle          = document.getElementById('wa-audit-title');
const waAuditSubtitle       = document.getElementById('wa-audit-subtitle');
const waAuditSummary        = document.getElementById('wa-audit-summary');
const waAuditEnrollments    = document.getElementById('wa-audit-enrollments');
const waAuditMissing        = document.getElementById('wa-audit-missing');
const waAuditExtras         = document.getElementById('wa-audit-extras');
const waAuditUnidentified   = document.getElementById('wa-audit-unidentified');
const btnWaAuditRefresh     = document.getElementById('wa-audit-refresh');
const btnWaAuditDismiss     = document.getElementById('wa-audit-dismiss');
const btnWaAuditClose       = document.getElementById('wa-audit-close');
const deliveryModeRadios    = document.querySelectorAll('input[name="delivery-mode"]');
const btnSelectAll          = document.getElementById('btn-select-all');
const btnClearAll      = document.getElementById('btn-clear-all');
const coachFilter        = document.getElementById('coach-filter');
const coachFilterSelect  = document.getElementById('coach-filter-select');
const dayFilter        = document.getElementById('day-filter');
const dayFilterChips   = document.getElementById('day-filter-chips');
const stepCompose      = document.getElementById('step-compose');
const messageText      = document.getElementById('message-text');
const mediaFile        = document.getElementById('media-file');
const mediaPreview     = document.getElementById('media-preview');
const btnSend              = document.getElementById('btn-send');
const btnSendCount         = document.getElementById('btn-send-count');
const composeCount         = document.getElementById('compose-recipient-count');
const templateUrgent       = document.getElementById('template-urgent');
const templateChips        = document.getElementById('template-chips');
const btnTemplateAdd       = document.getElementById('btn-template-add');
const templateError        = document.getElementById('template-error');

const stepStatus           = document.getElementById('step-status');
const sendOverallProgress  = document.getElementById('send-overall-progress');
const sendProgressFill     = document.getElementById('send-progress-fill');
const sendProgressLabel    = document.getElementById('send-progress-label');
const sendProgress         = document.getElementById('send-progress');
const sendSummary          = document.getElementById('send-summary');
const waStatusBanner       = document.getElementById('wa-status-banner');
const waStatusBannerText   = document.getElementById('wa-status-banner-text');
const sendRetryFooter      = document.getElementById('send-retry-footer');
const btnRetryFailed       = document.getElementById('btn-retry-failed');

// ── App state ─────────────────────────────────────────────────────────────────
let allContacts       = [];
let allGroups         = [];
let allGroupCatalog   = [];
let waGroupStatusMap  = new Map();
let waGroupAuditMap   = new Map();
let waAuditActiveKey  = null;
let deliveryMode      = 'individuals';
let selectedGroupKeys = new Set();
let selectedKeys      = new Set();
let failedChatIds     = [];
let _googleOAuthMode    = false;
let _googleSsoMode      = false;
let _googleSpreadsheets = [];
let _googleConnected    = false;
let _sheetConfigured    = false;
let _activeSheetLabel   = '';
let _templates          = [];
let _selectedTemplateId = '';
let editingTemplateId   = null;
let editingTemplateNameDraft = '';
let templateDraftBeforeInlineEdit = null;
let _waReady            = false;
let activeDayFilter     = new Set();
let activeCoachFilter   = ''; // '' = all coaches

const DAY_CHIP_DEFS = [
  { token: 'today', label: 'היום' },
  { token: 0, label: 'א׳' },
  { token: 1, label: 'ב׳' },
  { token: 2, label: 'ג׳' },
  { token: 3, label: 'ד׳' },
  { token: 4, label: 'ה׳' },
  { token: 5, label: 'ו׳' },
  { token: 6, label: 'ש׳' },
];

const DAY_LABELS_HE = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const CD = window.CampaignDelivery;
const WGS = window.WaGroupUiSync;
// Fallback if /recipientSelectionUi.js failed to load (old server / 404).
const RSU = window.RecipientSelectionUi || {
  triStateCheckbox(total, checked) {
    const t = Number(total) || 0;
    const c = Number(checked) || 0;
    if (t <= 0) return { checked: false, indeterminate: false };
    return { checked: c === t, indeterminate: c > 0 && c < t };
  },
  findByDataset(elements, datasetKey, value) {
    return [...(elements || [])].find((el) => el?.dataset?.[datasetKey] === value) || null;
  },
};

// ── Generic helpers ───────────────────────────────────────────────────────────
const WA_BANNER_READY = 'מחובר לוואטסאפ — אפשר לשלוח';
const WA_BANNER_RECONNECTING = 'מתחבר מחדש לוואטסאפ... המתינו רגע';
const WA_BANNER_QR = 'נדרש לסרוק QR — פנו למשרד או סרקו מחדש';
const WA_BANNER_OFFLINE = 'וואטסאפ לא מחובר';

function mapFriendlyWaError(error) {
  const msg = String(error || '').toLowerCase();
  if (!msg) return 'שגיאה לא ידועה';
  if (msg.includes('no lid') || msg.includes('lid for user') || msg.includes('not registered')
    || msg.includes('invalid wid') || msg.includes('no wid')
    || (msg.includes('lid') && (msg.includes('not found') || msg.includes('undefined')))
    || msg.includes('לא מזהה את המספר')) {
    return 'וואטסאפ לא מזהה את המספר. בדקו בגיליון שהמספר נכון ושיש עליו וואטסאפ, '
      + 'או פתחו שיחה ידנית פעם אחת מהטלפון של המשרד ואז נסו שוב («נסה שוב את שנכשלו»).';
  }
  if (msg.includes('send_ack_timeout') || msg.includes('send_no_message_id')
    || msg.includes('delivery_unconfirmed') || msg.includes('לא אושרה על ידי וואטסאפ')) {
    return 'השליחה לא אושרה על ידי וואטסאפ (החיבור כנראה נותק בשקט). '
      + 'המערכת מתחברת מחדש — בדקו בצ׳אטים בוואטסאפ ואז שלחו שוב את שנכשלו.';
  }
  if (msg.includes('send_session_unhealthy') || msg.includes('לא תקין כרגע')) {
    return 'החיבור לוואטסאפ לא תקין כרגע. המערכת מתחברת מחדש — המתינו ואז שלחו שוב.';
  }
  if (msg.includes('browser is already running') || msg.includes('userdatadir')
    || msg.includes('singletonlock') || msg.includes('profile appears to be in use')
    || (msg.includes('ebusy') && (msg.includes('wwebjs') || msg.includes('session')))) {
    return 'המערכת מתחברת מחדש לוואטסאפ. המתינו רגע.';
  }
  if (msg.includes('detached frame') || msg.includes('target closed') || msg.includes('session closed')
    || msg.includes('protocol error')) {
    return 'החיבור לוואטסאפ התנתק. המערכת מנסה להתחבר מחדש.';
  }
  if (msg.includes('not connected') || msg.includes('not ready') || msg.includes('לא מוכן')) {
    return 'וואטסאפ עדיין לא מוכן לשליחה.';
  }
  if (msg.includes('reconnect') || msg.includes('מתחבר מחדש') || msg.includes('נדרש לסרוק')) {
    return String(error).includes('נדרש') ? String(error) : 'וואטסאפ מתחבר מחדש. נסו שוב בעוד כמה שניות.';
  }
  if (msg.includes('failed to fetch') || msg.includes('network') || msg.includes('could not reach')) {
    return 'לא ניתן להגיע למערכת. בדקו שהמחשב במשרד דלוק.';
  }
  // Never show raw English technical errors to the clerk
  if (/^[a-z0-9].*[.!]?\s*$/i.test(String(error)) && /[A-Za-z]{4,}/.test(String(error))
    && !/[\u0590-\u05FF]/.test(String(error))) {
    return 'וואטסאפ מתחבר מחדש. נסו שוב בעוד כמה שניות.';
  }
  return String(error);
}

function isBrowserLockMessage(msg) {
  const s = String(msg || '').toLowerCase();
  return s.includes('browser is already running') || s.includes('userdatadir')
    || s.includes('singletonlock') || s.includes('profile appears to be in use')
    || (s.includes('ebusy') && (s.includes('wwebjs') || s.includes('session')));
}

function updateWaBanner(mode) {
  if (!waStatusBanner || !waStatusBannerText) return;
  if (mode === 'ready') {
    waStatusBanner.className = 'wa-status-banner wa-status-banner--ready';
    waStatusBannerText.textContent = WA_BANNER_READY;
    waStatusBanner.classList.remove('hidden');
  } else if (mode === 'reconnecting') {
    waStatusBanner.className = 'wa-status-banner wa-status-banner--reconnecting';
    waStatusBannerText.textContent = WA_BANNER_RECONNECTING;
    waStatusBanner.classList.remove('hidden');
  } else if (mode === 'qr') {
    waStatusBanner.className = 'wa-status-banner wa-status-banner--offline';
    waStatusBannerText.textContent = WA_BANNER_QR;
    waStatusBanner.classList.remove('hidden');
  } else if (mode === 'hidden') {
    waStatusBanner.classList.add('hidden');
  } else {
    waStatusBanner.className = 'wa-status-banner wa-status-banner--offline';
    waStatusBannerText.textContent = WA_BANNER_OFFLINE;
    waStatusBanner.classList.remove('hidden');
  }
}

function showWaState(state) {
  waStateWaiting.classList.toggle('hidden', state !== 'waiting');
  waStateLoading.classList.toggle('hidden', state !== 'loading');
  waStateError.classList.toggle('hidden',   state !== 'error');

  const stripVisible = state === 'waiting' || state === 'loading' || state === 'error';
  if (headerWaSetup) headerWaSetup.classList.toggle('hidden', !stripVisible);

  if (!headerWaBadge) return;
  if (state === 'ready') {
    headerWaBadge.textContent = 'מחובר';
    headerWaBadge.className = 'badge badge--online';
    waConnectedName.classList.remove('hidden');
    btnWaDisconnect.classList.remove('hidden');
    updateWaBanner('ready');
  } else if (state === 'reconnecting') {
    headerWaBadge.textContent = 'מתחבר מחדש';
    headerWaBadge.className = 'badge badge--sending';
    waConnectedName.classList.add('hidden');
    btnWaDisconnect.classList.add('hidden');
    updateWaBanner('reconnecting');
  } else if (state === 'loading') {
    headerWaBadge.textContent = 'טוען...';
    headerWaBadge.className = 'badge badge--sending';
    waConnectedName.classList.add('hidden');
    btnWaDisconnect.classList.add('hidden');
    updateWaBanner('reconnecting');
  } else if (state === 'error') {
    headerWaBadge.textContent = 'שגיאה';
    headerWaBadge.className = 'badge badge--failed';
    waConnectedName.classList.add('hidden');
    btnWaDisconnect.classList.add('hidden');
    updateWaBanner('qr');
  } else if (state === 'waiting') {
    headerWaBadge.textContent = 'ממתין ל-QR';
    headerWaBadge.className = 'badge badge--offline';
    waConnectedName.classList.add('hidden');
    btnWaDisconnect.classList.add('hidden');
    updateWaBanner('qr');
  } else {
    headerWaBadge.textContent = 'לא מחובר';
    headerWaBadge.className = 'badge badge--offline';
    waConnectedName.classList.add('hidden');
    btnWaDisconnect.classList.add('hidden');
    updateWaBanner('offline');
  }
  validateSendButton();
}

function unlockStep(el) { if (el) el.classList.remove('hidden'); }
function lockStep(el)   { if (el) el.classList.add('hidden'); }

function isCampaignReady() {
  if (!_waReady || allContacts.length === 0) return false;
  if (_googleOAuthMode) return _sheetConfigured;
  return true;
}

function updateHeaderOps() {
  if (headerSyncChip) {
    const showSync = _googleOAuthMode
      ? (_googleConnected && _sheetConfigured)
      : !!_sheetConfigured;
    headerSyncChip.classList.toggle('hidden', !showSync);
  }
}

function updateLayoutMode() {
  updateHeaderOps();
  campaignWorkspace.classList.remove('hidden');

  if (isCampaignReady()) {
    unlockStep(stepRecipients);
    unlockStep(stepCompose);
    loadTemplates();
    // Keep recipients panel + send button counts in lockstep (do not update
    // compose header alone — that left "שלח ל-0" while selected-count stayed stale).
    updateSelectionUI();
  } else {
    lockStep(stepRecipients);
    lockStep(stepCompose);
  }
}

// ── Server connection ─────────────────────────────────────────────────────────
socket.on('connect', () => {
  serverStatus.textContent = 'Server online';
  serverStatus.className = 'badge badge--online';
});

socket.on('disconnect', () => {
  serverStatus.textContent = 'Server offline';
  serverStatus.className = 'badge badge--offline';
  _waReady = false;
  updateWaBanner('offline');
  validateSendButton();
});

socket.on('auth:revoked', ({ message } = {}) => {
  handleAccessRevoked(message);
});

socket.on('auth:required', () => {
  if (_googleOAuthMode) showGooglePhase('google');
});

socket.on('server:ready', ({ sheetsConfigured, googleOAuthMode, googleConnected } = {}) => {
  showWaState('waiting');
  waStatus.textContent = 'Initializing WhatsApp...';
  _googleOAuthMode = !!googleOAuthMode;
  _sheetConfigured = !!sheetsConfigured;
  _googleConnected = !!googleConnected;

  if (_googleOAuthMode) {
    applyOAuthModeUi();
    refreshGoogleUi();
  }
  updateLayoutMode();
});

function applyOAuthModeUi() {
  googlePanel.classList.remove('hidden');
  excelFallback.classList.add('hidden');
  legacySourceActions.classList.add('hidden');
  sourcesList.classList.add('hidden');
  oauthSyncActions.classList.remove('hidden');
  sourcesPanel.classList.add('hidden');
}

function showGoogleError(msg) {
  if (!msg) {
    googleError.classList.add('hidden');
    googleError.textContent = '';
    return;
  }
  googleError.textContent = msg;
  googleError.classList.remove('hidden');
}

function isGoogleAuthError(msg) {
  return /invalid_grant|not signed in|insufficient|unauthorized|revoked|token|authentication/i.test(String(msg || ''));
}

function showReconnectBanner(msg) {
  if (!_googleOAuthMode) return;
  googleReconnectMsg.textContent = msg || 'Google connection lost. Sign in again to resume syncing.';
  googleReconnectBanner.classList.remove('hidden');
}

function hideReconnectBanner() {
  googleReconnectBanner.classList.add('hidden');
}

function handleAccessRevoked(msg) {
  _googleConnected  = false;
  _sheetConfigured  = false;
  allContacts       = [];
  allGroups         = [];
  selectedKeys.clear();
  updateGoogleHeaderBadge('');
  showGoogleError(msg || 'Your access was revoked. Sign in again.');
  showReconnectBanner(msg || 'Your access was revoked. Sign in again.');
  showGooglePhase('google');
  updateLayoutMode();
}

function checkApiAuthError(data) {
  if (data?.code === 'access_revoked') {
    handleAccessRevoked(data.error);
    return true;
  }
  return false;
}

function updateGoogleHeaderBadge(email) {
  if (!_googleOAuthMode || !email) {
    googleHeaderAccount.classList.add('hidden');
    return;
  }
  googleHeaderBadge.textContent = email;
  googleHeaderAccount.classList.remove('hidden');
}

function updateWizardSteps(phase) {
  const steps = { google: wizStepGoogle, sheet: wizStepSheet };
  Object.values(steps).forEach((el) => {
    el.classList.remove('wizard-step--active', 'wizard-step--done');
  });

  if (phase === 'google') {
    steps.google.classList.add('wizard-step--active');
  } else if (phase === 'picker') {
    steps.google.classList.add('wizard-step--done');
    steps.sheet.classList.add('wizard-step--active');
  } else if (phase === 'connected') {
    steps.google.classList.add('wizard-step--done');
    steps.sheet.classList.add('wizard-step--done');
  }
}

function showGooglePhase(phase) {
  if (googleSigninBlock) googleSigninBlock.classList.toggle('hidden', phase !== 'google');
  if (googleSheetPicker) googleSheetPicker.classList.toggle('hidden', phase !== 'picker');
  if (wizardTrack) wizardTrack.classList.toggle('hidden', phase === 'connected');
  updateWizardSteps(phase);

  if (_googleOAuthMode) {
    if (btnGoogleSignin) btnGoogleSignin.classList.toggle('hidden', phase !== 'google');
    if (googleHeaderAccount) googleHeaderAccount.classList.toggle('hidden', phase === 'google');
    if (headerSheetChip) {
      headerSheetChip.classList.toggle('hidden', phase === 'google');
      if (phase === 'picker') {
        headerSheetConnected?.classList.add('hidden');
        headerSheetSetup?.classList.remove('hidden');
      } else if (phase === 'connected') {
        headerSheetConnected?.classList.remove('hidden');
        headerSheetSetup?.classList.add('hidden');
      }
    }
  }

  if (phase === 'connected') updateLayoutMode();
}

async function refreshGoogleUi() {
  if (!_googleOAuthMode) return;
  try {
    const statusRes = await fetch('/api/google/status');
    const status = await statusRes.json();
    if (checkApiAuthError(status)) return;
    if (!status.vendorConfigured) {
      showGooglePhase('google');
      showGoogleError('Google sign-in is not available.');
      return;
    }

    _googleSsoMode   = !!status.ssoMode;
    _googleConnected = !!status.connected;
    updateGoogleHeaderBadge(status.connected ? status.email : '');

    if (!status.connected) {
      showGooglePhase('google');
      hideReconnectBanner();
      return;
    }

    if (_sheetConfigured) {
      await showConnectedSpreadsheet();
      hideReconnectBanner();
      return;
    }

    showGooglePhase('picker');
    googleAuthStatus.textContent = `Signed in as ${status.email || 'Google user'}`;
    await loadGoogleSpreadsheets();
  } catch {
    showGoogleError('Could not check Google connection status.');
  }
}

async function showConnectedSpreadsheet() {
  try {
    const { sources, activeIndex } = await fetch('/api/sources').then((r) => r.json());
    const active = sources?.[activeIndex];
    if (active) {
      _activeSheetLabel = active.name;
      googleSheetSummary.textContent = active.name;
      _sourcesData = sources;
      _activeIndex = activeIndex;
      await populateConnectedTabSelect(active);
    }
  } catch { /* non-fatal */ }
  showGooglePhase('connected');
}

async function populateConnectedTabSelect(src) {
  googleConnectedTabSelect.disabled = true;
  googleConnectedTabSelect.innerHTML = '<option value="">Loading…</option>';
  const tabs = await getTabs(src.id, _activeIndex);
  if (tabs.length > 0) {
    populateSelect(googleConnectedTabSelect, src, tabs);
  } else {
    googleConnectedTabSelect.innerHTML = '<option value="">No tabs found</option>';
  }
  googleConnectedTabSelect.disabled = false;
}

async function loadGoogleSpreadsheets() {
  googleSheetSelect.innerHTML = '<option value="">Loading…</option>';
  btnGoogleConnect.disabled = true;
  try {
    const res  = await fetch('/api/google/spreadsheets');
    const data = await res.json();
    if (checkApiAuthError(data)) return;
    if (!res.ok) throw new Error(data.error || 'Failed to load spreadsheets');
    _googleSpreadsheets = data.spreadsheets || [];
    if (_googleSpreadsheets.length === 0) {
      googleSheetSelect.innerHTML = '<option value="">No spreadsheets found</option>';
      return;
    }
    googleSheetSelect.innerHTML = '<option value="">— Choose a spreadsheet —</option>' +
      _googleSpreadsheets.map((s) =>
        `<option value="${esc(s.id)}">${esc(s.name)}</option>`
      ).join('');
  } catch (err) {
    if (err.message && isGoogleAuthError(err.message)) {
      showReconnectBanner(err.message);
    } else {
      showGoogleError(err.message);
    }
    googleSheetSelect.innerHTML = '<option value="">Failed to load</option>';
  }
}

googleSheetSelect.addEventListener('change', (e) => {
  showGoogleError('');
  btnGoogleConnect.disabled = !e.target.value;
});

btnGoogleConnect.addEventListener('click', async () => {
  const spreadsheetId = googleSheetSelect.value;
  const picked        = _googleSpreadsheets.find((s) => s.id === spreadsheetId);
  if (!spreadsheetId) return;

  btnGoogleConnect.disabled = true;
  showGoogleError('');
  try {
    const res  = await fetch('/api/google/select-source', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({
        spreadsheetId,
        name: picked?.name || 'Google Sheet',
      }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to connect spreadsheet');

    _sheetConfigured = true;
    _sourcesData = data.sources || [];
    _activeIndex = data.activeIndex ?? 0;
    const active = _sourcesData[_activeIndex];
    if (active) {
      _activeSheetLabel = active.name;
      googleSheetSummary.textContent = active.name;
      await populateConnectedTabSelect(active);
    }
    showGooglePhase('connected');
    hideReconnectBanner();
    showGoogleError('');
    syncSummary.innerHTML = '';
  } catch (err) {
    if (isGoogleAuthError(err.message)) {
      showReconnectBanner(err.message);
    } else {
      showGoogleError(err.message);
    }
  } finally {
    btnGoogleConnect.disabled = !googleSheetSelect.value;
  }
});

btnChangeSheet.addEventListener('click', async () => {
  showGooglePhase('picker');
  await loadGoogleSpreadsheets();
});

googleConnectedTabSelect.addEventListener('change', async () => {
  const tabName = googleConnectedTabSelect.value;
  if (!tabName) return;
  googleConnectedTabSelect.disabled = true;
  try {
    const res  = await fetch(`/api/sources/${_activeIndex}`, {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ tabName }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to switch tab');
    _sourcesData = data.sources || [];
    const active = _sourcesData[data.activeIndex ?? _activeIndex];
    if (active) {
      const src = _sourcesData[_activeIndex];
      if (src) _tabsCache[src.id] = _tabsCache[src.id];
      populateSelect(googleConnectedTabSelect, active, await getTabs(active.id, _activeIndex));
    }
  } catch (err) {
    if (isGoogleAuthError(err.message)) {
      showReconnectBanner(err.message);
    } else {
      showGoogleError(err.message);
    }
  } finally {
    googleConnectedTabSelect.disabled = false;
  }
});

btnGoogleDisconnect.addEventListener('click', async () => {
  if (!confirm('Sign out of Google? You will need to sign in again to sync contacts.')) return;
  btnGoogleDisconnect.disabled = true;
  try {
    await fetch('/api/google/disconnect', { method: 'POST' });
    _googleConnected = false;
    _sheetConfigured = false;
    _sourcesData = [];
    updateGoogleHeaderBadge('');
    hideReconnectBanner();
    showGoogleError('');
    _setSyncBadge(syncBadge, 'Not synced', 'badge badge--offline');
    _setSyncBadge(syncBadgeSetup, 'Not synced', 'badge badge--offline');
    if (syncLastTime) syncLastTime.textContent = '';
    if (syncLastTimeSetup) syncLastTimeSetup.textContent = '';
    showGooglePhase('google');
    updateLayoutMode();
  } catch {
    showGoogleError('Could not disconnect Google.');
  } finally {
    btnGoogleDisconnect.disabled = false;
  }
});

btnWaDisconnect.addEventListener('click', async () => {
  if (!confirm('Sign out of WhatsApp? You will need to scan the QR code again.')) return;
  btnWaDisconnect.disabled = true;
  try {
    const res = await fetch('/api/whatsapp/disconnect', { method: 'POST' });
    if (!res.ok) {
      const data = await res.json();
      throw new Error(data.error || 'Disconnect failed');
    }
  } catch (err) {
    waErrorMsg.textContent = err.message;
    showWaState('error');
  } finally {
    btnWaDisconnect.disabled = false;
  }
});

// OAuth callback query params
(() => {
  const params = new URLSearchParams(location.search);
  const err = params.get('google_error');
  if (err) showGoogleError(decodeURIComponent(err));
  if (params.get('google_connected') || params.get('google_error')) {
    history.replaceState({}, '', location.pathname);
  }
})();

// ── WhatsApp events ───────────────────────────────────────────────────────────
socket.on('wa:reconnecting', () => {
  _waReady = false;
  showWaState('reconnecting');
  updateLayoutMode();
});

socket.on('wa:qr', (dataUrl) => {
  _waReady = false;
  showWaState('waiting');
  waStatus.textContent = 'Scan the QR code with your phone.';
  // dataUrl is generated server-side by the qrcode library — not user input.
  // We still build this safely without string interpolation into other tags.
  const img = document.createElement('img');
  img.src = dataUrl;
  img.alt = 'WhatsApp QR code';
  img.width = 220;
  img.height = 220;
  qrContainer.innerHTML = '';
  qrContainer.appendChild(img);
});

socket.on('wa:authenticated', () => {
  showWaState('loading');
  qrContainer.innerHTML = '';
});

socket.on('wa:ready', ({ name, phone }) => {
  _waReady = true;
  showWaState('ready');
  waConnectedName.textContent = `${name} (+${phone})`;
  updateLayoutMode();
  maybeRefreshWaGroupsStatus();
});

socket.on('wa:auth_failure', (msg) => {
  _waReady = false;
  if (isBrowserLockMessage(msg)) {
    showWaState('reconnecting');
    qrContainer.innerHTML = '';
    updateLayoutMode();
    return;
  }
  showWaState('error');
  waErrorMsg.textContent = mapFriendlyWaError(msg);
  qrContainer.innerHTML = '';
  updateLayoutMode();
});

socket.on('wa:disconnected', (reason) => {
  _waReady = false;
  if (reason === 'logged_out' || String(reason).toUpperCase() === 'LOGOUT') {
    showWaState('waiting');
    waStatus.textContent = 'סרקו את קוד ה-QR בטלפון.';
    qrContainer.innerHTML = '<p class="placeholder">ממתין לקוד QR...</p>';
  } else {
    showWaState('reconnecting');
    qrContainer.innerHTML = '';
  }
  lockStep(stepStatus);
  updateLayoutMode();
});

// ── Contacts loaded (Excel upload response, page reload, or background sync) ──
socket.on('contacts:loaded', ({ contacts, groups, groupCatalog }) => {
  handleContactsLoaded({ contacts, groups, groupCatalog }).catch((err) => {
    console.error('handleContactsLoaded:', err);
  });
});

async function handleContactsLoaded({ contacts, groups, groupCatalog }) {
  // Sheet sync refreshes data only — keep compose draft and reconcile selection.
  applyContacts(contacts, groups, groupCatalog);
  const resolved = CD.resolveDeliveryModeAfterCatalogChange(deliveryMode, allGroupCatalog);
  if (resolved.mode !== deliveryMode) {
    setDeliveryMode(resolved.mode, { clearSelection: true });
  }
  waGroupStatusMap = WGS.pruneStatusMapForCatalog(waGroupStatusMap, allGroupCatalog);
  if (WGS.shouldRefreshWaStatusBeforeRender({
    waReady: _waReady,
    catalogLength: allGroupCatalog.length,
  })) {
    await refreshWaGroupsStatus();
  }

  // Snapshot after any await so clicks during refresh are kept.
  const previousSelection = new Set(selectedKeys);
  const previousGroupKeys = new Set(selectedGroupKeys);

  // Drop keys that disappeared from the sheet; keep everything else.
  if (deliveryMode === 'wa_groups') {
    selectedGroupKeys = CD.reconcileGroupKeys(previousGroupKeys, allGroupCatalog);
    selectedKeys.clear();
  } else {
    const validKeys = new Set(
      contacts.map((c) => selectionKey(c.clientId, c.chatId))
    );
    selectedKeys = CD.reconcileKeys(previousSelection, validKeys);
    selectedGroupKeys.clear();
  }

  renderGroupsList();
  renderWaGroupsSetupTable();
  updateLayoutMode();
  syncDeliveryModeUi();
  updateSelectionUI();

  const removedCount = deliveryMode === 'wa_groups'
    ? previousGroupKeys.size - selectedGroupKeys.size
    : previousSelection.size - selectedKeys.size;
  if (removedCount > 0) {
    uploadSummary.innerHTML =
      `<p class="warn-text">⚠ ${removedCount} previously selected enrollment(s) were removed ` +
      `from the sheet and have been deselected.</p>`;
  }
}

// ── Excel upload ──────────────────────────────────────────────────────────────
excelFile.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  uploadSummary.innerHTML = '<p class="status-text">Parsing file...</p>';
  lockStep(stepStatus);
  selectedKeys.clear();
  selectedGroupKeys.clear();

  const formData = new FormData();
  formData.append('file', file);

  try {
    const res = await fetch('/api/upload', { method: 'POST', body: formData });
    const data = await res.json();

    if (!res.ok) {
      // esc() the server error message before injecting into the DOM (R2).
      uploadSummary.innerHTML = `<p class="error-text">${esc(data.error)}</p>`;
      return;
    }

    applyContacts(data.contacts, data.groups, data.groupCatalog);
    renderUploadSummary(data);
    renderGroupsList();
    renderWaGroupsSetupTable();
    maybeRefreshWaGroupsStatus();
    syncDeliveryModeUi();

    if (data.contacts.length > 0) {
      updateLayoutMode();
    } else {
      uploadSummary.innerHTML += '<p class="warn-text">No valid contacts found. Check the file format.</p>';
    }
  } catch {
    uploadSummary.innerHTML = '<p class="error-text">Could not reach the server. Is it running?</p>';
  }
});

function applyContacts(contacts, groups, groupCatalog = []) {
  allContacts     = contacts;
  allGroups       = groups;
  allGroupCatalog = groupCatalog || [];
  if (waGroupsSetup) {
    waGroupsSetup.classList.toggle('hidden', allGroupCatalog.length === 0);
  }
  updateCoachFilterUi();
  updateDayFilterUi();
}

function hasTrainingDayData() {
  return allContacts.some((c) => (c.trainingDays || []).length > 0);
}

function resolveActiveFilterDays() {
  const out = new Set();
  for (const token of activeDayFilter) {
    if (token === 'today') out.add(new Date().getDay());
    else out.add(token);
  }
  return out;
}

function groupPassesDayFilter(group) {
  const filter = resolveActiveFilterDays();
  if (filter.size === 0) return true;
  return allContacts
    .filter((c) => c.group === group)
    .some((c) => (c.trainingDays || []).some((d) => filter.has(d)));
}

function getCoachForGroup(group) {
  const entry = getCatalogForSheetGroup(group);
  return String(entry?.coach || '').trim();
}

function listCoaches() {
  const set = new Set();
  for (const entry of allGroupCatalog) {
    const coach = String(entry?.coach || '').trim();
    if (coach) set.add(coach);
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'he'));
}

function groupPassesCoachFilter(group) {
  if (!activeCoachFilter) return true;
  return getCoachForGroup(group) === activeCoachFilter;
}

function groupPassesFilters(group) {
  return groupPassesDayFilter(group) && groupPassesCoachFilter(group);
}

function getGroupTrainingDays(group) {
  const days = new Set();
  allContacts.filter((c) => c.group === group).forEach((c) => {
    (c.trainingDays || []).forEach((d) => days.add(d));
  });
  return [...days].sort((a, b) => a - b);
}

function formatGroupDays(days) {
  return days.map((d) => DAY_LABELS_HE[d] || '').filter(Boolean).join(', ');
}

function updateCoachFilterUi() {
  if (!coachFilter || !coachFilterSelect) return;
  const coaches = listCoaches();
  const show = coaches.length > 0;
  coachFilter.classList.toggle('hidden', !show);
  if (!show) {
    activeCoachFilter = '';
    coachFilterSelect.replaceChildren();
    const allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = 'כל המאמנים';
    coachFilterSelect.appendChild(allOpt);
    return;
  }

  const previous = activeCoachFilter;
  coachFilterSelect.replaceChildren();
  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = 'כל המאמנים';
  coachFilterSelect.appendChild(allOpt);
  for (const coach of coaches) {
    const opt = document.createElement('option');
    opt.value = coach;
    opt.textContent = coach;
    coachFilterSelect.appendChild(opt);
  }

  if (previous && coaches.includes(previous)) {
    activeCoachFilter = previous;
    coachFilterSelect.value = previous;
  } else {
    activeCoachFilter = '';
    coachFilterSelect.value = '';
  }
}

if (coachFilterSelect) {
  coachFilterSelect.addEventListener('change', () => {
    activeCoachFilter = coachFilterSelect.value || '';
    applyGroupFilters();
  });
}

function updateDayFilterUi() {
  if (!dayFilter || !dayFilterChips) return;
  const show = hasTrainingDayData();
  dayFilter.classList.toggle('hidden', !show);
  if (!show) {
    activeDayFilter.clear();
    return;
  }
  if (dayFilterChips.childElementCount === 0) {
    DAY_CHIP_DEFS.forEach(({ token, label }) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'day-chip';
      btn.dataset.dayToken = String(token);
      btn.textContent = label;
      btn.addEventListener('click', () => {
        if (activeDayFilter.has(token)) activeDayFilter.delete(token);
        else activeDayFilter.add(token);
        syncDayChipStyles();
        applyGroupFilters();
      });
      dayFilterChips.appendChild(btn);
    });
  }
  syncDayChipStyles();
}

function syncDayChipStyles() {
  if (!dayFilterChips) return;
  dayFilterChips.querySelectorAll('.day-chip').forEach((btn) => {
    const token = btn.dataset.dayToken === 'today' ? 'today' : Number(btn.dataset.dayToken);
    btn.classList.toggle('day-chip--active', activeDayFilter.has(token));
  });
}

function applyGroupFilters() {
  if (!groupsList) return;
  groupsList.querySelectorAll('.group-block').forEach((block) => {
    const group = block.dataset.group;
    block.classList.toggle('hidden', !groupPassesFilters(group));
  });
}

function renderUploadSummary({ contacts, groups, skipped }) {
  // esc() group names — they come from the Excel file (R2).
  const groupTags = groups.map((g) => `<span class="tag">${esc(g)}</span>`).join('');
  const skipNote  = skipped.length > 0
    ? `<p class="warn-text">${skipped.length} row(s) skipped — missing name, phone, or invalid number.</p>`
    : '';

  // contacts.length and groups.length are integers — safe without escaping.
  uploadSummary.innerHTML = `
    <div class="summary-box">
      <p><strong>${contacts.length}</strong> contact(s) loaded &nbsp;·&nbsp;
         <strong>${groups.length}</strong> group(s) found</p>
      <div class="tag-row">${groupTags}</div>
      ${skipNote}
    </div>`;
}

// ── Sources panel ─────────────────────────────────────────────────────────────

let _sourcesData  = []; // local mirror of server sources list
let _activeIndex  = 0;  // stored so re-renders after tab changes work correctly
const _tabsCache  = {}; // spreadsheetId → string[] (cached to avoid refetches)

/**
 * Fetch the tab list for a source, using the in-memory cache.
 * Caches empty array on error so we don't hammer the API on repeated failures.
 */
async function getTabs(sourceId, index) {
  if (_tabsCache[sourceId] !== undefined) return _tabsCache[sourceId];
  try {
    const res  = await fetch(`/api/sources/${index}/tabs`);
    const data = await res.json();
    _tabsCache[sourceId] = res.ok ? (data.tabs || []) : [];
  } catch {
    _tabsCache[sourceId] = [];
  }
  return _tabsCache[sourceId];
}

/**
 * Populate a <select> with the real tab list.
 * Options: one per real tab, then "All tabs (merged)".
 * Preselects src.tabName if set, otherwise the first real tab.
 */
function populateSelect(select, src, tabs) {
  const current = select.value; // preserve what was showing while loading
  select.innerHTML = '';

  tabs.forEach((t) => {
    const opt = document.createElement('option');
    opt.value       = t;
    opt.textContent = t;
    select.appendChild(opt);
  });

  const mergeOpt = document.createElement('option');
  mergeOpt.value       = '__all__';
  mergeOpt.textContent = 'All tabs (merged)';
  select.appendChild(mergeOpt);

  // Preselect: saved tab → first real tab → keep whatever was seeded
  if (src.tabName && src.tabName !== '__all__') {
    select.value = src.tabName;
  } else if (src.tabName === '__all__') {
    select.value = '__all__';
  } else {
    select.value = tabs[0] || current;
  }
}

/** Build the initial single-option seed shown while tabs are loading. */
function _seedOption(src) {
  const opt = document.createElement('option');
  if (src.tabName === '__all__') {
    opt.value       = '__all__';
    opt.textContent = 'All tabs (merged)';
  } else if (src.tabName) {
    opt.value       = src.tabName;
    opt.textContent = src.tabName;
  } else {
    opt.value       = '';
    opt.textContent = 'Loading…';
    opt.className   = 'tab-placeholder';
  }
  return opt;
}

/** Render the saved-sources list. */
function renderSources(sourceArr, activeIndex) {
  _sourcesData = sourceArr;
  _activeIndex = activeIndex;
  sourcesList.innerHTML = '';

  if (sourceArr.length === 0) {
    sourcesList.innerHTML = '<p class="status-text">No sheets added yet.</p>';
    return;
  }

  sourceArr.forEach((src, i) => {
    const isActive = i === activeIndex;
    const row = document.createElement('div');
    row.className = `source-row${isActive ? ' source-row--active' : ''}`;
    row.dataset.index = i;

    // Build row skeleton (no Tab button — the select IS the control)
    row.innerHTML = `
      <div class="source-row-main">
        <span class="source-dot">${isActive ? '●' : '○'}</span>
        <span class="source-name">${esc(src.name)}</span>
      </div>
      <div class="source-row-actions">
        ${!isActive ? `<button class="btn btn--primary btn--xs btn-activate" data-index="${i}">Use</button>` : '<span class="source-active-label">Active</span>'}
        ${!isActive ? `<button class="btn btn--danger btn--xs btn-remove" data-index="${i}" title="Remove">✕</button>` : ''}
      </div>`;

    // Build the persistent tab <select> and insert it into the actions bar
    const select = document.createElement('select');
    select.className     = 'source-tab-select';
    select.dataset.index = i;
    select.appendChild(_seedOption(src));

    const actions = row.querySelector('.source-row-actions');
    // Insert before the remove button (or append if no remove button)
    const removeBtn = actions.querySelector('.btn-remove');
    if (removeBtn) actions.insertBefore(select, removeBtn);
    else           actions.appendChild(select);

    sourcesList.appendChild(row);

    // Lazily populate with the real tab list (instant if already cached)
    getTabs(src.id, i).then((tabs) => {
      if (tabs.length > 0) populateSelect(select, src, tabs);
    });
  });
}

/** Update only the active-indicator styling without a full re-render. */
function highlightActiveSource(activeIndex) {
  _activeIndex = activeIndex;
  sourcesList.querySelectorAll('.source-row').forEach((row, i) => {
    row.classList.toggle('source-row--active', i === activeIndex);
  });
}

// Activate a source
sourcesList.addEventListener('click', async (e) => {
  const btn = e.target.closest('.btn-activate');
  if (!btn) return;
  const index = Number(btn.dataset.index);
  btn.disabled = true;
  try {
    const res  = await fetch(`/api/sources/${index}/activate`, { method: 'POST' });
    const data = await res.json();
    if (res.ok) renderSources(data.sources, data.activeIndex);
    else syncSummary.innerHTML = `<p class="error-text">${esc(data.error)}</p>`;
  } catch {
    syncSummary.innerHTML = '<p class="error-text">Could not reach the server.</p>';
  } finally {
    btn.disabled = false;
  }
});

// Remove a source
sourcesList.addEventListener('click', async (e) => {
  const btn = e.target.closest('.btn-remove');
  if (!btn) return;
  const index = Number(btn.dataset.index);
  const src   = _sourcesData[index];
  if (!confirm(`Remove "${src?.name}"?`)) return;
  btn.disabled = true;
  try {
    const res  = await fetch(`/api/sources/${index}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) renderSources(data.sources, data.activeIndex);
    else syncSummary.innerHTML = `<p class="error-text">${esc(data.error)}</p>`;
  } catch {
    syncSummary.innerHTML = '<p class="error-text">Could not reach the server.</p>';
  } finally {
    btn.disabled = false;
  }
});

// Tab change — delegated handler on the persistent <select> in each row
sourcesList.addEventListener('change', async (e) => {
  const sel = e.target.closest('.source-tab-select');
  if (!sel) return;
  const index   = Number(sel.dataset.index);
  const tabName = sel.value;
  sel.disabled  = true;
  try {
    const res  = await fetch(`/api/sources/${index}`, {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ tabName }),
    });
    const data = await res.json();
    if (res.ok) {
      // Update the cache entry so the next renderSources shows the right value
      const src = _sourcesData[index];
      if (src) _tabsCache[src.id] = _tabsCache[src.id]; // keep cache, renderSources will re-use it
      renderSources(data.sources, data.activeIndex);
    } else {
      syncSummary.innerHTML = `<p class="error-text">${esc(data.error)}</p>`;
      sel.disabled = false;
    }
  } catch {
    syncSummary.innerHTML = '<p class="error-text">Could not reach the server.</p>';
    sel.disabled = false;
  }
});

// Show add-source form
btnShowAdd.addEventListener('click', () => {
  addSourceForm.classList.remove('hidden');
  btnShowAdd.classList.add('hidden');
  addSourceUrl.focus();
  addSourceError.classList.add('hidden');
  addSourceError.textContent = '';
});

// Cancel add
btnCancelAdd.addEventListener('click', () => {
  addSourceForm.classList.add('hidden');
  btnShowAdd.classList.remove('hidden');
  addSourceUrl.value  = '';
  addSourceName.value = '';
});

// Confirm add
btnConfirmAdd.addEventListener('click', async () => {
  const url  = addSourceUrl.value.trim();
  const name = addSourceName.value.trim();
  if (!url)  { showAddError('Please paste a Google Sheet URL.'); return; }
  if (!name) { showAddError('Please give this sheet a name.'); return; }

  btnConfirmAdd.disabled = true;
  addSourceError.classList.add('hidden');

  try {
    const res  = await fetch('/api/sources', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ url, name }),
    });
    const data = await res.json();
    if (!res.ok) { showAddError(data.error || 'Failed to add sheet.'); return; }

    // Added successfully — close form and activate the new source
    addSourceForm.classList.add('hidden');
    btnShowAdd.classList.remove('hidden');
    addSourceUrl.value  = '';
    addSourceName.value = '';

    renderSources(data.sources, data.activeIndex);

    // Activate the newly added source and sync immediately
    const newIndex = data.index;
    const activateRes  = await fetch(`/api/sources/${newIndex}/activate`, { method: 'POST' });
    const activateData = await activateRes.json();
    if (activateRes.ok) renderSources(activateData.sources, activateData.activeIndex);
  } catch {
    showAddError('Could not reach the server.');
  } finally {
    btnConfirmAdd.disabled = false;
  }
});

function showAddError(msg) {
  addSourceError.textContent = msg;
  addSourceError.classList.remove('hidden');
}

async function triggerManualSync(btn) {
  if (btn) btn.disabled = true;
  syncSummary.innerHTML = '';
  setSyncStatus('syncing');
  try {
    const res  = await fetch('/api/sync', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      const msg = data.error || 'Sync failed.';
      if (!_googleOAuthMode) {
        syncSummary.innerHTML = `<p class="error-text">${esc(msg)}</p>`;
      }
      setSyncStatus('error', msg);
    }
  } catch {
    if (!_googleOAuthMode) {
      syncSummary.innerHTML = '<p class="error-text">Could not reach the server. Is it running?</p>';
    }
    setSyncStatus('error', 'No connection');
  } finally {
    if (btn) btn.disabled = false;
  }
}

btnSync.addEventListener('click', () => triggerManualSync(btnSync));
btnSyncLegacy.addEventListener('click', () => triggerManualSync(btnSyncLegacy));

// Sources list pushed from server (on connection and after any mutation)
socket.on('sources:updated', ({ sources: list, activeIndex } = {}) => {
  renderSources(list, activeIndex);
});

// Sync status updates
socket.on('sync:status', ({ status, syncedAt, total, skipped, message, sheetTitle, activeIndex } = {}) => {
  setSyncStatus(status, message, syncedAt, total, skipped, sheetTitle);
  if (activeIndex !== undefined && !_googleOAuthMode) highlightActiveSource(activeIndex);
});

function _setSyncBadge(el, text, className) {
  if (!el) return;
  el.textContent = text;
  el.className = className;
}

function setSyncStatus(status, message, syncedAt, total, skipped, sheetTitle) {
  if (status === 'syncing') {
    const cls = 'badge badge--sending';
    _setSyncBadge(syncBadge, 'Syncing…', cls);
    _setSyncBadge(syncBadgeSetup, 'Syncing…', cls);
    if (syncLastTime) syncLastTime.textContent = '';
    if (syncLastTimeSetup) syncLastTimeSetup.textContent = '';
    return;
  }
  if (status === 'ok') {
    const cls = 'badge badge--sent';
    _setSyncBadge(syncBadge, 'Synced ✓', cls);
    _setSyncBadge(syncBadgeSetup, 'Synced ✓', cls);
    const time     = syncedAt ? new Date(syncedAt).toLocaleTimeString() : '';
    const skipNote = (skipped > 0) ? ` · ${skipped} skipped` : '';
    const timeText = time ? `${time} · ${total} contacts${skipNote}` : '';
    if (syncLastTime) syncLastTime.textContent = timeText;
    if (syncLastTimeSetup) syncLastTimeSetup.textContent = timeText;
    hideReconnectBanner();

    if (_googleOAuthMode && sheetTitle) {
      _sheetConfigured = true;
      _activeSheetLabel = sheetTitle;
      googleSheetSummary.textContent = sheetTitle;
      showGooglePhase('connected');
      updateLayoutMode();
    }
    return;
  }
  if (status === 'error') {
    const cls = 'badge badge--failed';
    _setSyncBadge(syncBadge, 'Error', cls);
    _setSyncBadge(syncBadgeSetup, 'Error', cls);
    const errText = message ? message : '';
    if (syncLastTime) syncLastTime.textContent = errText;
    if (syncLastTimeSetup) syncLastTimeSetup.textContent = errText;
    if (_googleOAuthMode && isGoogleAuthError(message)) {
      showReconnectBanner(message);
    }
  }
}

// ── WhatsApp groups (setup panel + group send mode) ───────────────────────────

function matchStatusLabel(status) {
  if (status === 'matched') return 'נמצא';
  if (status === 'missing') return 'חסר';
  if (status === 'ambiguous') return 'כפול';
  return '';
}

function matchStatusClass(status) {
  if (status === 'matched') return 'match-badge--matched';
  if (status === 'missing') return 'match-badge--missing';
  if (status === 'ambiguous') return 'match-badge--ambiguous';
  return '';
}

function getCatalogForSheetGroup(sheetGroup) {
  return allGroupCatalog.find((e) => e.sheetGroup === sheetGroup);
}

function getGroupMatchStatus(sheetGroup) {
  const entry = getCatalogForSheetGroup(sheetGroup);
  return WGS.matchStatusForEntry(entry, waGroupStatusMap);
}

function isGroupCheckboxEnabled(group, groupHasSelectable) {
  return CD.isGroupCheckboxEnabledForMode(deliveryMode, getGroupMatchStatus(group), groupHasSelectable);
}

function setDeliveryMode(mode, { clearSelection = false, rerender = false } = {}) {
  deliveryMode = CD.normalizeDeliveryMode(mode);
  syncDeliveryModeRadios();
  if (clearSelection) {
    selectedKeys.clear();
    selectedGroupKeys.clear();
  }
  if (rerender) {
    renderGroupsList();
    updateSelectionUI();
  }
}

function syncDeliveryModeRadios() {
  const target = CD.radioValueForMode(deliveryMode);
  deliveryModeRadios.forEach((radio) => {
    radio.checked = radio.value === target;
  });
}

function auditBadgeClass(report) {
  if (!report) return 'audit-badge--idle';
  const { present, expected, missing, extras } = report.summary;
  if (expected > 0 && present === expected && missing === 0 && extras === 0) return 'audit-badge--ok';
  if (missing > 0 || extras > 0) return 'audit-badge--bad';
  return 'audit-badge--warn';
}

function auditBadgeLabel(report) {
  if (!report) return 'בדוק';
  const { present, expected } = report.summary;
  if (expected === 0) return 'אין טלפונים';
  return `${present}/${expected}`;
}

function auditSlotSymbol(status) {
  if (status === 'present') return '✓';
  if (status === 'missing') return '✗';
  return '—';
}

function auditSlotClass(status) {
  if (status === 'present') return 'audit-slot--present';
  if (status === 'missing') return 'audit-slot--missing';
  return 'audit-slot--no_phone';
}

function formatAuditPhone(phone) {
  if (!phone) return '';
  if (phone.startsWith('972') && phone.length >= 11) {
    return `0${phone.slice(3)}`;
  }
  return phone;
}

function createAuditBadge(entry, report) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `match-badge audit-badge ${auditBadgeClass(report)}`;
  btn.textContent = auditBadgeLabel(report);
  btn.title = 'פירוט חברות בקבוצה';
  btn.addEventListener('click', () => openGroupAuditDialog(entry.key));
  return btn;
}

async function fetchGroupAudit(key, { force = false } = {}) {
  if (!force && waGroupAuditMap.has(key)) return waGroupAuditMap.get(key);

  const res = await fetch(`/api/wa-groups/audit?key=${encodeURIComponent(key)}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'שגיאה בבדיקת חברות');

  waGroupAuditMap.set(key, data);
  return data;
}

function renderAuditDialogContent(report) {
  if (!waAuditTitle || !report) return;

  waAuditTitle.textContent = report.sheetGroup;
  waAuditSubtitle.textContent = report.waName
    ? `קבוצה בוואטסאפ: ${report.waName}`
    : '';

  const s = report.summary;
  waAuditSummary.textContent =
    `${s.present}/${s.expected} נמצאו · ${s.missing} חסרים` +
    (s.extras ? ` · ${s.extras} זרים` : '') +
    (s.unidentified ? ` · ${s.unidentified} לא מזוהים` : '');

  if (waAuditEnrollments) {
    waAuditEnrollments.innerHTML = '<h4>לפי משפחה</h4>';
    const table = document.createElement('table');
    table.className = 'wa-audit-table';
    table.innerHTML = `
      <thead><tr>
        <th>שם</th><th>שחקן</th><th>אמא</th><th>אבא</th>
      </tr></thead>`;
    const tbody = document.createElement('tbody');

    (report.enrollments || []).forEach((enrollment) => {
      const tr = document.createElement('tr');
      const tdName = document.createElement('td');
      tdName.textContent = enrollment.client;
      tr.appendChild(tdName);

      ['שחקן', 'אמא', 'אבא'].forEach((role) => {
        const slot = enrollment.slots.find((x) => x.role === role) || { status: 'no_phone' };
        const td = document.createElement('td');
        td.className = auditSlotClass(slot.status);
        td.textContent = auditSlotSymbol(slot.status);
        if (slot.phone) td.title = formatAuditPhone(slot.phone);
        tr.appendChild(td);
      });

      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    waAuditEnrollments.appendChild(table);
  }

  if (waAuditMissing) {
    waAuditMissing.innerHTML = '';
    if (report.missing?.length) {
      waAuditMissing.innerHTML = '<h4>חסרים מהגיליון</h4>';
      const ul = document.createElement('ul');
      report.missing.forEach((m) => {
        const li = document.createElement('li');
        li.textContent = `${m.client} – ${m.role}: ${formatAuditPhone(m.phone)}`;
        ul.appendChild(li);
      });
      waAuditMissing.appendChild(ul);
    }
  }

  if (waAuditExtras) {
    waAuditExtras.innerHTML = '';
    if (report.extras?.length) {
      waAuditExtras.innerHTML = '<h4>מספרים בקבוצה שלא בגיליון</h4>';
      const ul = document.createElement('ul');
      report.extras.forEach((x) => {
        const li = document.createElement('li');
        li.textContent = formatAuditPhone(x.phone);
        ul.appendChild(li);
      });
      waAuditExtras.appendChild(ul);
    }
  }

  if (waAuditUnidentified) {
    waAuditUnidentified.innerHTML = '';
    if (report.unidentified?.length) {
      waAuditUnidentified.innerHTML = '<h4>משתתפים שלא ניתן לזהות (LID)</h4>';
      const ul = document.createElement('ul');
      report.unidentified.forEach((u) => {
        const li = document.createElement('li');
        li.textContent = u.hint || u.chatId;
        ul.appendChild(li);
      });
      waAuditUnidentified.appendChild(ul);
    }
  }
}

async function openGroupAuditDialog(key) {
  if (!waGroupAuditDialog) return;
  waAuditActiveKey = key;

  const entry = allGroupCatalog.find((e) => e.key === key);
  if (waAuditTitle) waAuditTitle.textContent = entry?.sheetGroup || 'בדיקת חברות';
  if (waAuditSubtitle) waAuditSubtitle.textContent = 'טוען…';
  if (waAuditSummary) waAuditSummary.textContent = '';
  [waAuditEnrollments, waAuditMissing, waAuditExtras, waAuditUnidentified].forEach((el) => {
    if (el) el.innerHTML = '';
  });

  waGroupAuditDialog.showModal();

  const cached = waGroupAuditMap.get(key);
  if (cached) {
    renderAuditDialogContent(cached);
    return;
  }

  try {
    const report = await fetchGroupAudit(key, { force: true });
    renderAuditDialogContent(report);
    renderWaGroupsSetupTable();
  } catch (err) {
    if (waAuditSubtitle) waAuditSubtitle.textContent = err.message || 'שגיאה';
  }
}

function maybeRefreshWaGroupsStatus() {
  if (_waReady && allGroupCatalog.length > 0) {
    refreshWaGroupsStatus();
  }
}

async function refreshWaGroupsStatus() {
  if (!waGroupsSetupStatus) return;
  if (!_waReady) {
    waGroupsSetupStatus.textContent = 'חברו את וואטסאפ כדי לבדוק קבוצות.';
    return;
  }
  waGroupsSetupStatus.textContent = 'טוען…';
  try {
    const res  = await fetch('/api/wa-groups/status');
    const data = await res.json();
    if (!res.ok) {
      waGroupsSetupStatus.textContent = data.error || 'שגיאה';
      return;
    }
    waGroupStatusMap = WGS.buildStatusMap(data.entries || []);
    waGroupAuditMap.clear();
    const matched = [...waGroupStatusMap.values()].filter((e) => e.matchStatus === 'matched').length;
    waGroupsSetupStatus.textContent = `${data.waGroupCount || 0} קבוצות בוואטסאפ · ${matched} התאמות`;
    renderWaGroupsSetupTable();
    applyWaStatusBadgesInTree();
    syncDeliveryModeUi();
  } catch {
    waGroupsSetupStatus.textContent = 'לא ניתן לטעון';
  }
}

function renderWaGroupsSetupTable() {
  if (!waGroupsSetupTable) return;
  if (allGroupCatalog.length === 0) {
    waGroupsSetupTable.innerHTML = '';
    return;
  }

  const table = document.createElement('table');
  table.className = 'wa-groups-table';
  table.innerHTML = `
    <thead><tr>
      <th>שם בגיליון</th><th>שם מומלץ</th><th>ילדים</th><th>סטטוס</th><th>חברות</th>
    </tr></thead>`;
  const tbody = document.createElement('tbody');

  allGroupCatalog.forEach((entry) => {
    if (!entry.groupId) return;
    const st = waGroupStatusMap.get(entry.key)?.matchStatus || 'unknown';
    const tr = document.createElement('tr');
    const tdName = document.createElement('td');
    tdName.textContent = entry.sheetGroup;
    const tdSuggested = document.createElement('td');
    const code = document.createElement('code');
    code.textContent = entry.suggestedWaName;
    tdSuggested.appendChild(code);
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'row-action';
    copyBtn.textContent = 'העתק';
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(entry.suggestedWaName);
        copyBtn.textContent = 'הועתק';
        setTimeout(() => { copyBtn.textContent = 'העתק'; }, 1200);
      } catch { /* ignore */ }
    });
    tdSuggested.appendChild(copyBtn);
    const tdCount = document.createElement('td');
    tdCount.textContent = String(entry.memberCount);
    const tdStatus = document.createElement('td');
    const badge = document.createElement('span');
    badge.className = `match-badge ${matchStatusClass(st)}`;
    badge.textContent = matchStatusLabel(st) || '—';
    tdStatus.appendChild(badge);

    const tdAudit = document.createElement('td');
    if (st === 'matched') {
      tdAudit.appendChild(createAuditBadge(entry, waGroupAuditMap.get(entry.key)));
    } else {
      tdAudit.textContent = '—';
    }

    tr.append(tdName, tdSuggested, tdCount, tdStatus, tdAudit);
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  waGroupsSetupTable.innerHTML = '';
  waGroupsSetupTable.appendChild(table);
}

function applyWaStatusBadgesInTree() {
  if (!groupsList) return;
  groupsList.querySelectorAll('.group-block').forEach((block) => {
    const group = block.dataset.group;
    const entry = WGS.catalogEntryForSheetGroup(allGroupCatalog, group);
    const st = WGS.matchStatusForEntry(entry, waGroupStatusMap);
    const label = block.querySelector('.group-label');
    if (!label) return;

    let badge = block.querySelector('.group-wa-status');
    if (!entry?.groupId || !st) {
      if (badge) badge.remove();
      return;
    }

    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'group-wa-status match-badge';
      const countBadge = label.querySelector('.group-badge');
      if (countBadge) label.insertBefore(badge, countBadge);
      else label.appendChild(badge);
    }

    badge.className = `group-wa-status match-badge ${matchStatusClass(st)}`;
    badge.textContent = matchStatusLabel(st);
  });
}

function applyDeliveryModeUi() {
  if (!groupsList) return;
  groupsList.classList.toggle('recipients--group-mode', deliveryMode === 'wa_groups');

  // Read group name from the block (JS-set), not from the checkbox HTML attribute —
  // esc()/innerHTML can diverge from allContacts[].group and wrongly disable the parent.
  groupsList.querySelectorAll('.group-block').forEach((block) => {
    const group = block.dataset.group;
    const cb = block.querySelector('.group-checkbox');
    if (!cb || group == null) return;
    const members = allContacts.filter((c) => c.group === group);
    const groupHasSelectable = members.some(isSelectableContact);
    cb.disabled = !isGroupCheckboxEnabled(group, groupHasSelectable);
    if (deliveryMode === 'wa_groups' && cb.disabled) {
      cb.checked = false;
      cb.indeterminate = false;
    }
  });

  groupsList.querySelectorAll('.client-checkbox, .contact-checkbox').forEach((cb) => {
    if (deliveryMode === 'wa_groups') {
      cb.disabled = true;
      cb.checked = false;
      cb.indeterminate = false;
    }
  });
}

function syncDeliveryModeUi() {
  syncDeliveryModeRadios();
  applyDeliveryModeUi();
  if (deliveryMode === 'wa_groups') syncWaGroupCheckboxesFromSelection();
  else syncIndividualCheckboxesFromSelection();
}

function syncWaGroupCheckboxesFromSelection() {
  groupsList.querySelectorAll('.group-block').forEach((block) => {
    const cb = block.querySelector('.group-checkbox');
    if (!cb) return;
    const entry = getCatalogForSheetGroup(block.dataset.group);
    cb.checked = !!(entry && selectedGroupKeys.has(entry.key));
    cb.indeterminate = false;
  });
}

/** Re-apply individual phone/client/group checkbox UI from selectedKeys. */
function syncIndividualCheckboxesFromSelection() {
  if (!groupsList) return;
  groupsList.querySelectorAll('.contact-checkbox').forEach((cb) => {
    cb.checked = selectedKeys.has(cb.dataset.selkey);
  });
  const seenClients = new Set();
  groupsList.querySelectorAll('.client-checkbox').forEach((cb) => {
    const cid = cb.dataset.clientid;
    if (!cid || seenClients.has(cid)) return;
    seenClients.add(cid);
    syncClientCheckbox(cid, cb.dataset.group);
  });
  allGroups.forEach((g) => syncGroupCheckbox(g));
}

if (btnWaGroupsRefresh) {
  btnWaGroupsRefresh.addEventListener('click', () => refreshWaGroupsStatus());
}

function closeWaAuditDialog() {
  if (waGroupAuditDialog?.open) waGroupAuditDialog.close();
  waAuditActiveKey = null;
}

if (btnWaAuditDismiss) btnWaAuditDismiss.addEventListener('click', closeWaAuditDialog);
if (btnWaAuditClose) btnWaAuditClose.addEventListener('click', closeWaAuditDialog);

if (btnWaAuditRefresh) {
  btnWaAuditRefresh.addEventListener('click', async () => {
    if (!waAuditActiveKey) return;
    if (waAuditSubtitle) waAuditSubtitle.textContent = 'טוען…';
    try {
      const report = await fetchGroupAudit(waAuditActiveKey, { force: true });
      renderAuditDialogContent(report);
      renderWaGroupsSetupTable();
    } catch (err) {
      if (waAuditSubtitle) waAuditSubtitle.textContent = err.message || 'שגיאה';
    }
  });
}

if (waGroupAuditDialog) {
  waGroupAuditDialog.addEventListener('close', () => { waAuditActiveKey = null; });
}

deliveryModeRadios.forEach((radio) => {
  radio.addEventListener('change', () => {
    if (!radio.checked) return;
    setDeliveryMode(radio.value, { clearSelection: true, rerender: true });
  });
});

if (groupsList) {
  // Delegated handler for individual phone checkbox changes (attach once).
  groupsList.addEventListener('change', (e) => {
    if (deliveryMode === 'wa_groups') return;
    if (!e.target.classList.contains('contact-checkbox')) return;
    const cb = e.target;
    cb.checked ? selectedKeys.add(cb.dataset.selkey) : selectedKeys.delete(cb.dataset.selkey);
    if (cb.dataset.clientid) syncClientCheckbox(cb.dataset.clientid, cb.dataset.group);
    syncGroupCheckbox(cb.dataset.group);
    updateSelectionUI();
  });
}

// ── Recipient selection (3-tier: group → client → phone) ─────────────────────

function selectionKey(clientId, chatId) {
  return `${clientId}:${chatId || '__none__'}`;
}

function isSelectableContact(c) {
  return !c.unavailable && !!c.chatId;
}

function getSelectedContacts() {
  return allContacts.filter(
    (c) => isSelectableContact(c) && selectedKeys.has(selectionKey(c.clientId, c.chatId))
  );
}

function getEnrollmentCount() {
  return new Set(getSelectedContacts().map((c) => c.clientId)).size;
}

function getUniqueRecipientCount() {
  return new Set(getSelectedContacts().map((c) => c.chatId)).size;
}

function getDedupedChatIds() {
  const ids  = [];
  const seen = new Set();
  for (const c of getSelectedContacts()) {
    if (seen.has(c.chatId)) continue;
    seen.add(c.chatId);
    ids.push(c.chatId);
  }
  return ids;
}

function formatSelectionCounts() {
  if (deliveryMode === 'wa_groups') {
    const n = selectedGroupKeys.size;
    return n === 0 ? 'לא נבחרו נמענים' : `קבוצות: ${n}`;
  }
  const enrollments = getEnrollmentCount();
  if (enrollments === 0) return 'לא נבחרו נמענים';
  const recipients = getUniqueRecipientCount();
  let text = `רישומים: ${enrollments}`;
  if (recipients !== enrollments) text += ` · נמענים ייחודיים: ${recipients}`;
  return text;
}

/**
 * Group an array of contacts by clientId.
 * Returns an array of { clientId, client, phones[] } in insertion order.
 */
function groupByClient(contacts) {
  const map = new Map();
  contacts.forEach((c) => {
    if (!map.has(c.clientId)) {
      map.set(c.clientId, { clientId: c.clientId, client: c.client || c.name, phones: [] });
    }
    map.get(c.clientId).phones.push(c);
  });
  return [...map.values()];
}

function renderGroupsList() {
  // Do not clear selection here — callers that need a reset clear explicitly.
  // After rebuild, checkbox UI is synced from selectedKeys / selectedGroupKeys.
  groupsList.innerHTML = '';

  allGroups.forEach((group) => {
    const members  = allContacts.filter((c) => c.group === group);
    const clients  = groupByClient(members);
    const catalogEntry = getCatalogForSheetGroup(group);
    const matchSt = WGS.matchStatusForEntry(catalogEntry, waGroupStatusMap);
    const waBadge = matchSt
      ? `<span class="group-wa-status match-badge ${matchStatusClass(matchSt)}">${esc(matchStatusLabel(matchSt))}</span>`
      : '';

    const groupHasSelectable = members.some(isSelectableContact);
    const groupCbEnabled = isGroupCheckboxEnabled(group, groupHasSelectable);

    const block = document.createElement('div');
    block.className = 'group-block';
    block.dataset.group = group;
    if (catalogEntry) block.dataset.catalogKey = catalogEntry.key;

    // ── Group header row ───────────────────────────────────────────────────
    const header = document.createElement('div');
    header.className = 'group-header';
    const groupDays = getGroupTrainingDays(group);
    const daysLabel = groupDays.length ? formatGroupDays(groupDays) : '';

    header.innerHTML = `
      <label class="group-label">
        <input type="checkbox" class="group-checkbox"
               ${groupCbEnabled ? '' : 'disabled'} />
        <span class="group-name">${esc(group)}</span>
        ${daysLabel ? `<span class="group-days">${esc(daysLabel)}</span>` : ''}
        ${waBadge}
        <span class="group-badge">${clients.length}</span>
      </label>
      <button class="btn-toggle" aria-expanded="false">הצג</button>`;
    const groupCbEl = header.querySelector('.group-checkbox');
    groupCbEl.dataset.group = group;
    block.appendChild(header);

    const contactsDiv = document.createElement('div');
    contactsDiv.className = 'contacts-list hidden';
    contactsDiv.id = `contacts-${CSS.escape(group)}`;

    // ── One client block per enrollment (group → client → phone) ──
    clients.forEach(({ clientId, client, phones }) => {
      const clientBlock = document.createElement('div');
      clientBlock.className = 'client-block';

      const clientHasSelectable = phones.some(isSelectableContact);
      const clientHeader = document.createElement('div');
      clientHeader.className = 'client-header';
      clientHeader.innerHTML = `
        <label class="client-label">
          <input type="checkbox" class="client-checkbox"
                 ${clientHasSelectable ? '' : 'disabled'} />
          <span class="client-name">${esc(client)}</span>
          <span class="group-badge">${phones.length}</span>
        </label>
        <button class="btn-toggle btn-toggle--client" aria-expanded="false">הצג</button>`;
      const clientCbEl = clientHeader.querySelector('.client-checkbox');
      clientCbEl.dataset.group = group;
      clientCbEl.dataset.clientid = clientId;
      clientHeader.querySelector('.btn-toggle--client').dataset.clientid = clientId;
      clientBlock.appendChild(clientHeader);

      const phonesDiv = document.createElement('div');
      phonesDiv.className = 'phones-list hidden';
      phonesDiv.dataset.clientid = clientId;

      phones.forEach((contact) => {
        const selKey = selectionKey(contact.clientId, contact.chatId);
        const row = document.createElement('label');
        row.className = 'contact-row contact-row--phone' +
          (contact.unavailable ? ' contact-row--unavailable' : '');
        if (contact.unavailable) {
          row.innerHTML = `
            <input type="checkbox" class="contact-checkbox" disabled />
            <span class="contact-name">${esc(contact.client)}</span>
            <span class="contact-phone contact-phone--missing">${esc(contact.unavailableReason || 'אין טלפון')}</span>`;
        } else {
          row.innerHTML = `
            <input type="checkbox" class="contact-checkbox" />
            <span class="contact-name">${esc(contact.role || contact.name)}</span>
            <span class="contact-phone">+${esc(contact.phone)}</span>`;
        }
        const phoneCb = row.querySelector('.contact-checkbox');
        phoneCb.dataset.selkey = selKey;
        phoneCb.dataset.chatid = contact.chatId || '';
        phoneCb.dataset.group = group;
        phoneCb.dataset.clientid = clientId;
        phonesDiv.appendChild(row);
      });

      clientBlock.appendChild(phonesDiv);
      contactsDiv.appendChild(clientBlock);

      clientHeader.querySelector('.btn-toggle--client').addEventListener('click', (e) => {
        const btn = e.currentTarget;
        const expanded = btn.getAttribute('aria-expanded') === 'true';
        phonesDiv.classList.toggle('hidden', expanded);
        btn.setAttribute('aria-expanded', String(!expanded));
        btn.textContent = expanded ? 'הצג' : 'הסתר';
      });

      clientHeader.querySelector('.client-checkbox').addEventListener('change', (e) => {
        if (deliveryMode === 'wa_groups') return;
        const checked = e.target.checked;
        phonesDiv.querySelectorAll('.contact-checkbox:not(:disabled)').forEach((cb) => {
          cb.checked = checked;
          checked ? selectedKeys.add(cb.dataset.selkey) : selectedKeys.delete(cb.dataset.selkey);
        });
        syncGroupCheckbox(group);
        updateSelectionUI();
      });
    });

    block.appendChild(contactsDiv);
    block.classList.toggle('hidden', !groupPassesFilters(group));
    groupsList.appendChild(block);

    // Group toggle
    header.querySelector('.btn-toggle').addEventListener('click', (e) => {
      const btn = e.currentTarget;
      const expanded = btn.getAttribute('aria-expanded') === 'true';
      contactsDiv.classList.toggle('hidden', expanded);
      btn.setAttribute('aria-expanded', String(!expanded));
      btn.textContent = expanded ? 'הצג' : 'הסתר';
    });

    // Group checkbox — individuals: cascade; wa_groups: catalog key only
    header.querySelector('.group-checkbox').addEventListener('change', (e) => {
      const checked = e.target.checked;
      const sheetGroup = e.target.dataset.group;

      if (deliveryMode === 'wa_groups') {
        const entry = getCatalogForSheetGroup(sheetGroup);
        if (!entry) return;
        if (checked) selectedGroupKeys.add(entry.key);
        else selectedGroupKeys.delete(entry.key);
        updateSelectionUI();
        return;
      }

      contactsDiv.querySelectorAll('.contact-checkbox:not(:disabled)').forEach((cb) => {
        cb.checked = checked;
        if (checked) selectedKeys.add(cb.dataset.selkey);
        else selectedKeys.delete(cb.dataset.selkey);
      });
      contactsDiv.querySelectorAll('.client-checkbox:not(:disabled)').forEach((cb) => {
        cb.checked       = checked;
        cb.indeterminate = false;
      });
      updateSelectionUI();
    });
  });

  updateCoachFilterUi();
  updateDayFilterUi();
  applyGroupFilters();
  applyDeliveryModeUi();
  if (deliveryMode === 'wa_groups') syncWaGroupCheckboxesFromSelection();
  else syncIndividualCheckboxesFromSelection();
  applyWaStatusBadgesInTree();
}

/** Sync the client-level checkbox indeterminate/checked state from selectedKeys. */
function syncClientCheckbox(clientId, _group) {
  const clientCb = RSU.findByDataset(
    groupsList.querySelectorAll('.client-checkbox'),
    'clientid',
    clientId
  );
  if (!clientCb) return;
  const phones = allContacts.filter(
    (c) => c.clientId === clientId && isSelectableContact(c)
  );
  const checkedCount = phones.filter((c) =>
    selectedKeys.has(selectionKey(c.clientId, c.chatId))
  ).length;
  const state = RSU.triStateCheckbox(phones.length, checkedCount);
  clientCb.checked = state.checked;
  clientCb.indeterminate = state.indeterminate;
}

/** Sync the group-level checkbox from selectedKeys (source of truth), not DOM. */
function syncGroupCheckbox(group) {
  const block = RSU.findByDataset(
    groupsList.querySelectorAll('.group-block'),
    'group',
    group
  );
  if (!block) return;
  const groupCb = block.querySelector('.group-checkbox');
  if (!groupCb) return;
  // Do not skip when disabled — still reflect selection visually.
  const members = allContacts.filter(
    (c) => c.group === group && isSelectableContact(c)
  );
  const checkedCount = members.filter((c) =>
    selectedKeys.has(selectionKey(c.clientId, c.chatId))
  ).length;
  const state = RSU.triStateCheckbox(members.length, checkedCount);
  groupCb.checked = state.checked;
  groupCb.indeterminate = state.indeterminate;
}

function updateSelectionUI() {
  selectedCount.textContent = formatSelectionCounts();
  updateComposeHeader();
}

btnSelectAll.addEventListener('click', () => {
  if (deliveryMode === 'wa_groups') {
    allGroups.forEach((group) => {
      if (!groupPassesFilters(group)) return;
      if (getGroupMatchStatus(group) !== 'matched') return;
      const entry = getCatalogForSheetGroup(group);
      if (entry) selectedGroupKeys.add(entry.key);
    });
    syncWaGroupCheckboxesFromSelection();
    updateSelectionUI();
    return;
  }

  allContacts
    .filter((c) => isSelectableContact(c) && groupPassesFilters(c.group))
    .forEach((c) => selectedKeys.add(selectionKey(c.clientId, c.chatId)));
  groupsList.querySelectorAll('.group-block:not(.hidden) .contact-checkbox:not(:disabled)').forEach((cb) => {
    cb.checked = true;
  });
  groupsList.querySelectorAll('.group-block:not(.hidden) .client-checkbox:not(:disabled)').forEach((cb) => {
    cb.checked = true; cb.indeterminate = false;
  });
  groupsList.querySelectorAll('.group-block:not(.hidden) .group-checkbox:not(:disabled)').forEach((cb) => {
    cb.checked = true; cb.indeterminate = false;
  });
  updateSelectionUI();
});

btnClearAll.addEventListener('click', () => {
  selectedKeys.clear();
  selectedGroupKeys.clear();
  groupsList.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
    cb.checked = false;
    cb.indeterminate = false;
  });
  updateSelectionUI();
});

// ── Message templates ─────────────────────────────────────────────────────────

function isBuiltinTemplate(t) {
  return String(t.id || '').startsWith('scenario-');
}

function showTemplateError(msg) {
  if (!msg) {
    templateError.classList.add('hidden');
    templateError.textContent = '';
    return;
  }
  templateError.textContent = msg;
  templateError.classList.remove('hidden');
}

function applyTemplate(t) {
  if (isTemplateInlineMode()) return;
  messageText.value = t.body;
  _selectedTemplateId = t.id;
  renderTemplates();
  validateSendButton();
  messageText.focus();
}

function getTemplateById(id) {
  return _templates.find((t) => t.id === id) || null;
}

const NEW_TEMPLATE_ID = '__new_template__';

function isTemplateInlineMode() {
  return !!editingTemplateId;
}

function syncTemplateSaveState() {
  const hasName = !!String(editingTemplateNameDraft || '').trim();
  const body = messageText.value.trim();
  const hasBody = !!body;

  if (!hasName || !hasBody) {
    return;
  }
}

function beginTemplateInlineMode() {
  if (templateDraftBeforeInlineEdit === null) {
    templateDraftBeforeInlineEdit = messageText.value;
  }
}

function startCreateTemplate() {
  beginTemplateInlineMode();
  editingTemplateId = NEW_TEMPLATE_ID;
  editingTemplateNameDraft = 'הודעה חדשה';
  messageText.value = '';
  validateSendButton();
  showTemplateError('');
  renderTemplates();
  messageText.focus();
}

function startEditTemplate(id) {
  const t = getTemplateById(id);
  if (!t) return;
  beginTemplateInlineMode();
  editingTemplateId = id;
  editingTemplateNameDraft = t.name || '';
  messageText.value = t.body || '';
  validateSendButton();
  showTemplateError('');
  renderTemplates();
}

function cancelInlineTemplateEdit() {
  if (templateDraftBeforeInlineEdit !== null) {
    messageText.value = templateDraftBeforeInlineEdit;
    validateSendButton();
  }
  templateDraftBeforeInlineEdit = null;
  editingTemplateId = null;
  editingTemplateNameDraft = '';
  renderTemplates();
}

async function updateTemplate(id, payload) {
  const res = await fetch(`/api/templates/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Update failed');
  _templates = data.templates || [];
  renderTemplates();
}

async function confirmInlineTemplateSave() {
  const name = String(editingTemplateNameDraft || '').trim();
  const body = messageText.value.trim();
  if (!name || !body) {
    showTemplateError('יש למלא שם ותוכן לתבנית.');
    return;
  }
  showTemplateError('');
  try {
    if (editingTemplateId === NEW_TEMPLATE_ID) {
      const res  = await fetch('/api/templates', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ name, body, icon: '💬' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Save failed');
      _templates = data.templates || [];
      const created = data.template;
      if (created?.id) _selectedTemplateId = created.id;
    } else if (editingTemplateId) {
      await updateTemplate(editingTemplateId, { name, body });
      _selectedTemplateId = editingTemplateId;
    }
    templateDraftBeforeInlineEdit = null;
    editingTemplateId = null;
    editingTemplateNameDraft = '';
    cancelInlineTemplateEdit();
  } catch (err) {
    showTemplateError(err.message);
  }
}

function _makeChip(t) {
  const row = document.createElement('div');
  const editingThis = editingTemplateId === t.id;
  const lockedOther = isTemplateInlineMode() && !editingThis;
  row.className = 'template-chip'
    + (t.urgent ? ' template-chip--urgent' : '')
    + (t.id === _selectedTemplateId ? ' template-chip--selected' : '')
    + (editingThis ? ' template-chip--editing' : '')
    + (lockedOther ? ' template-chip--locked' : '');
  row.dataset.id = t.id;

  const main = document.createElement('button');
  main.type = 'button';
  main.className = 'template-chip-main';
  main.disabled = lockedOther || t.id === NEW_TEMPLATE_ID;
  const icon = document.createElement('span');
  icon.className = 'template-chip-icon';
  icon.textContent = t.icon || '💬';
  icon.setAttribute('aria-hidden', 'true');

  const label = document.createElement('span');
  if (editingThis) {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'template-chip-name-input';
    input.maxLength = 40;
    input.value = editingTemplateNameDraft;
    input.placeholder = 'שם תבנית';
    input.addEventListener('click', (e) => e.stopPropagation());
    input.addEventListener('input', () => {
      editingTemplateNameDraft = input.value;
      syncTemplateSaveState();
    });
    label.appendChild(input);
    setTimeout(() => input.focus(), 0);
  } else {
    label.className = 'template-chip-label';
    label.textContent = t.name;
  }

  main.appendChild(icon);
  main.appendChild(label);
  main.title = lockedOther ? 'סיימו עריכה לפני מעבר לקיצור אחר' : t.name;
  main.addEventListener('click', () => {
    if (editingThis || lockedOther || t.id === NEW_TEMPLATE_ID) return;
    applyTemplate(t);
  });

  const actions = document.createElement('div');
  actions.className = 'template-chip-actions';

  const edit = document.createElement('button');
  edit.type = 'button';
  edit.className = editingThis
    ? 'template-icon-btn template-icon-btn--save'
    : 'template-icon-btn template-icon-btn--edit';
  edit.textContent = editingThis ? '✓' : '✎';
  edit.title = editingThis ? 'שמירה' : 'עריכה';
  edit.setAttribute('aria-label', edit.title);
  edit.disabled = lockedOther;
  edit.addEventListener('click', (e) => {
    e.stopPropagation();
    if (lockedOther) return;
    if (editingThis) {
      confirmInlineTemplateSave();
      return;
    }
    startEditTemplate(t.id);
  });

  const del = document.createElement('button');
  del.type = 'button';
  del.className = editingThis
    ? 'template-icon-btn template-icon-btn--cancel'
    : 'template-icon-btn template-icon-btn--delete';
  del.textContent = '✕';
  del.title = editingThis ? 'ביטול עריכה' : 'מחיקה';
  del.setAttribute('aria-label', del.title);
  del.disabled = lockedOther;
  del.addEventListener('click', (e) => {
    e.stopPropagation();
    if (lockedOther) return;
    if (editingThis) {
      cancelInlineTemplateEdit();
      return;
    }
    deleteTemplate(t.id);
  });

  actions.appendChild(edit);
  actions.appendChild(del);
  row.appendChild(main);
  row.appendChild(actions);
  return row;
}

function _renderChipGroup(container, labelText, items) {
  container.innerHTML = '';
  if (items.length === 0) return;

  const lbl = document.createElement('div');
  lbl.className = 'template-group-label';
  lbl.textContent = labelText;
  container.appendChild(lbl);

  items.forEach((t) => container.appendChild(_makeChip(t)));
}

function syncTemplateAddButtonState() {
  if (!btnTemplateAdd) return;
  // While editing/creating: keep + only as a cancel toggle for "new" mode.
  // Block starting a new create while editing an existing template.
  const editingExisting = isTemplateInlineMode() && editingTemplateId !== NEW_TEMPLATE_ID;
  btnTemplateAdd.disabled = editingExisting;
  btnTemplateAdd.title = editingExisting
    ? 'סיימו עריכה לפני יצירת תבנית חדשה'
    : 'תבנית חדשה';
}

function renderTemplates() {
  const urgent = _templates.filter((t) => t.urgent);
  const regular = _templates.filter((t) => !t.urgent);
  const renderedRegular = [...regular];

  if (editingTemplateId === NEW_TEMPLATE_ID) {
    renderedRegular.unshift({
      id: NEW_TEMPLATE_ID,
      icon: '💬',
      name: editingTemplateNameDraft || 'הודעה חדשה',
      urgent: false,
      isNewTemplate: true,
    });
  }

  _renderChipGroup(templateUrgent, 'דחוף', urgent);
  _renderChipGroup(templateChips, 'עוד', renderedRegular);

  templateUrgent.classList.toggle('hidden', urgent.length === 0);
  syncTemplateAddButtonState();
}

async function loadTemplates() {
  try {
    const data = await fetch('/api/templates').then((r) => r.json());
    _templates = data.templates || [];
    renderTemplates();
  } catch {
    templateChips.innerHTML = '<span class="status-text">לא ניתן לטעון הודעות מוכנות.</span>';
  }
}

async function deleteTemplate(id) {
  if (!confirm('להסיר הודעה שמורה?')) return;
  showTemplateError('');
  try {
    const res  = await fetch(`/api/templates/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Delete failed');
    _templates = data.templates || [];
    if (_selectedTemplateId === id) _selectedTemplateId = '';
    if (editingTemplateId === id) cancelInlineTemplateEdit();
    renderTemplates();
  } catch (err) {
    showTemplateError(err.message);
  }
}

btnTemplateAdd.addEventListener('click', () => {
  if (editingTemplateId === NEW_TEMPLATE_ID) {
    cancelInlineTemplateEdit();
    return;
  }
  if (isTemplateInlineMode()) return;
  startCreateTemplate();
});

loadTemplates();

// ── Compose ───────────────────────────────────────────────────────────────────

function updateComposeHeader() {
  if (deliveryMode === 'wa_groups') {
    const n = selectedGroupKeys.size;
    composeCount.textContent = n === 0 ? '' : `קבוצות: ${n}`;
    btnSendCount.textContent = n;
  } else {
    const enrollments = getEnrollmentCount();
    const recipients  = getUniqueRecipientCount();
    composeCount.textContent = enrollments === 0 ? '' : formatSelectionCounts();
    btnSendCount.textContent = recipients;
  }
  validateSendButton();
}

function validateSendButton() {
  const hasRecipients = deliveryMode === 'wa_groups'
    ? selectedGroupKeys.size > 0
    : getUniqueRecipientCount() > 0;
  const hasContent    = messageText.value.trim().length > 0 || mediaFile.files.length > 0;
  btnSend.disabled    = !(_waReady && hasRecipients && hasContent);
}

messageText.addEventListener('input', () => {
  validateSendButton();
  if (isTemplateInlineMode()) syncTemplateSaveState();
});

mediaFile.addEventListener('change', () => {
  mediaPreview.innerHTML = '';
  const file = mediaFile.files[0];
  if (!file) { validateSendButton(); return; }

  if (file.type.startsWith('image/')) {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = document.createElement('img');
      img.src = ev.target.result;
      img.alt = 'Preview';
      img.className = 'media-thumb';
      mediaPreview.appendChild(img);
    };
    reader.readAsDataURL(file);
  } else {
    // esc() the filename — user-chosen file names are untrusted (R2).
    mediaPreview.innerHTML = `<div class="file-attachment">📎 <span>${esc(file.name)}</span></div>`;
  }
  validateSendButton();
});

btnSend.addEventListener('click', async () => {
  if (btnSend.disabled) return;

  const message = messageText.value.trim();
  const formData = new FormData();
  formData.append('message', message);

  let statusIds = [];
  const statusNames = new Map();

  if (deliveryMode === 'wa_groups') {
    formData.append('deliveryMode', 'wa_groups');
    formData.append('groupKeys', JSON.stringify([...selectedGroupKeys]));
    [...selectedGroupKeys].forEach((key) => {
      const entry = allGroupCatalog.find((e) => e.key === key);
      const status = waGroupStatusMap.get(key);
      const chatId = status?.waChatId || key;
      const name = status?.waName || entry?.suggestedWaName || entry?.sheetGroup || key;
      statusIds.push(chatId);
      statusNames.set(chatId, name);
    });
  } else {
    const chatIds = getDedupedChatIds();
    formData.append('chatIds', JSON.stringify(chatIds));
    statusIds = chatIds;
    chatIds.forEach((chatId) => {
      const contact = allContacts.find((c) => c.chatId === chatId);
      statusNames.set(chatId, contact ? contact.name : chatId);
    });
  }

  if (mediaFile.files[0]) formData.append('media', mediaFile.files[0]);

  btnSend.disabled = true;
  sendSummary.innerHTML = '';
  lockStep(sendRetryFooter);
  failedChatIds = [];

  unlockStep(stepStatus);
  renderStatusShell(statusIds, statusNames);
  stepStatus.scrollIntoView({ behavior: 'smooth' });

  try {
    const res = await fetch('/api/send', { method: 'POST', body: formData });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      let errHtml = `<p class="error-text">${esc(mapFriendlyWaError(data.error || 'לא ניתן להתחיל שליחה.'))}</p>`;
      if (data.details?.length) {
        errHtml += '<ul>' + data.details.map((d) =>
          `<li>${esc(d.sheetGroup || d.suggestedWaName || d.key)}: ${esc(d.reason)}</li>`
        ).join('') + '</ul>';
      }
      sendSummary.innerHTML = errHtml;
      btnSend.disabled = false;
    }
  } catch {
    sendSummary.innerHTML = `<p class="error-text">${esc(mapFriendlyWaError('could not reach server'))}</p>`;
    btnSend.disabled = false;
  }
});

// ── Status view ───────────────────────────────────────────────────────────────

function renderStatusShell(chatIds, nameMap = null) {
  sendSummary.innerHTML = '';
  sendProgressFill.style.width = '0%';
  sendProgressLabel.textContent = `0 / ${chatIds.length}`;
  unlockStep(sendOverallProgress);

  sendProgress.innerHTML = '';
  chatIds.forEach((chatId) => {
    const contact = allContacts.find((c) => c.chatId === chatId);
    const name    = (nameMap && nameMap.get(chatId)) || (contact ? contact.name : chatId);
    sendProgress.appendChild(makeStatusRow(chatId, name, 'pending'));
  });
}

function makeStatusRow(chatId, name, status, error) {
  const row = document.createElement('div');
  row.className = 'status-row';
  row.dataset.chatid = chatId;
  // esc() name — comes from Excel file (R2).
  row.innerHTML = `
    <span class="status-name">${esc(name)}</span>
    ${renderStatusBadge(status, error)}
    ${renderStatusErrorDetail(status, error)}`;
  return row;
}

function renderStatusErrorDetail(status, error) {
  if (status !== 'failed' || !error) return '';
  const friendly = mapFriendlyWaError(error);
  return `<span class="status-error-detail">${esc(friendly)}</span>`;
}

function renderStatusBadge(status, error, ack) {
  const friendly = error ? mapFriendlyWaError(error) : '';
  const title = friendly ? ` title="${esc(friendly)}"` : '';
  if (status === 'pending') return '<span class="badge badge--pending">ממתין</span>';
  if (status === 'sending') return '<span class="badge badge--sending">שולח...</span>';
  if (status === 'confirming') return '<span class="badge badge--sending">מאשר מול וואטסאפ...</span>';
  if (status === 'sent') {
    const ackNote = ack >= 2 ? ' (הגיע למכשיר)' : ' (אושר בשרת)';
    return `<span class="badge badge--sent" title="ack=${esc(String(ack ?? ''))}">נשלח ✓${ackNote}</span>`;
  }
  if (status === 'failed')  return `<span class="badge badge--failed"${title}>נכשל ✗</span>`;
  return '';
}

function updateStatusRow(chatId, status, error, ack) {
  const row = sendProgress.querySelector(`.status-row[data-chatid="${chatId}"]`);
  if (!row) return;
  const badge = row.querySelector('.badge');
  const newBadge = renderStatusBadge(status, error, ack);
  if (badge) badge.outerHTML = newBadge;
  else row.insertAdjacentHTML('beforeend', newBadge);

  row.querySelector('.status-error-detail')?.remove();
  const detail = renderStatusErrorDetail(status, error);
  if (detail) row.insertAdjacentHTML('beforeend', detail);
}

// ── Socket: live send progress ────────────────────────────────────────────────

socket.on('send:progress', ({ chatId, name, status, index, total, error, ack }) => {
  updateStatusRow(chatId, status, error, ack);

  if (status === 'sent' || status === 'failed') {
    if (status === 'failed') failedChatIds.push(chatId);
    const done = sendProgress.querySelectorAll('.badge--sent, .badge--failed').length;
    const pct  = Math.round((done / total) * 100);
    sendProgressFill.style.width = `${pct}%`;
    sendProgressLabel.textContent = `${done} / ${total}`;
  }
});

socket.on('send:aborted', ({ message } = {}) => {
  sendSummary.innerHTML = `
    <div class="summary-box">
      <p class="warn-text">${esc(message || 'החיבור לוואטסאפ התנתק. המערכת מנסה להתחבר מחדש.')}</p>
    </div>`;
  btnSend.disabled = !_waReady;
});

socket.on('send:done', ({ total, sent, failed, aborted }) => {
  sendProgressFill.style.width = '100%';
  sendProgressLabel.textContent = `${total} / ${total}`;

  if (aborted) {
    // Keep send:aborted detail if already shown; otherwise fall back.
    if (!sendSummary.querySelector('.warn-text')) {
      sendSummary.innerHTML = `
        <div class="summary-box">
          <p class="warn-text">השליחה הופסקה — החיבור לוואטסאפ לא אושר. נשלחו ${sent} מתוך ${total}. בדקו בוואטסאפ ואז שלחו שוב את שנכשלו.</p>
        </div>`;
    } else {
      sendSummary.querySelector('.summary-box')?.insertAdjacentHTML(
        'beforeend',
        `<p class="status-text">נשלחו ${sent} מתוך ${total} לפני העצירה.</p>`
      );
    }
    btnSend.disabled = !_waReady;
    return;
  }

  const failNote = failed > 0
    ? ` &nbsp;·&nbsp; <span class="warn-text">${failed} נכשלו</span>`
    : '';
  sendSummary.innerHTML = `
    <div class="summary-box">
      <p>הושלם &nbsp;·&nbsp; <strong>${sent}</strong> נשלחו${failNote}</p>
    </div>`;

  if (failedChatIds.length > 0) unlockStep(sendRetryFooter);
  btnSend.disabled = !_waReady;
});

// ── Retry failed ──────────────────────────────────────────────────────────────

btnRetryFailed.addEventListener('click', () => {
  if (failedChatIds.length === 0) return;

  const retryIds = new Set(failedChatIds);
  failedChatIds  = [];
  selectedKeys.clear();

  groupsList.querySelectorAll('.contact-checkbox').forEach((cb) => {
    const checked = retryIds.has(cb.dataset.chatid);
    cb.checked = checked;
    if (checked) selectedKeys.add(cb.dataset.selkey);
  });
  allGroups.forEach((g) => syncGroupCheckbox(g));
  updateSelectionUI();
  updateComposeHeader();

  lockStep(stepStatus);
  stepCompose.scrollIntoView({ behavior: 'smooth' });
});
