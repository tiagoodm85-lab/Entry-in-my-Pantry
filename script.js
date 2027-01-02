/**
 * @fileoverview Main application controller for Tio do Estoque / Entry in my Pantry PWA.
 * @architecture Coordinates shopping list, cart state, price history autocomplete,
 * dismissible suggestion state, product renaming/merging, flat Pantry management in "Unidades",
 * collapsible "Zerados (X)" drawer, backstage minimum threshold configuration, alphabetical
 * sorting (A-Z) across all lists, BYOK receipt scanner with editable review that imports into the pantry, local-first IndexedDB persistence, and JSON backup export/import.
 */

// =================================================================
// INDEXEDDB LOCAL-FIRST CONSTANTS (v1.2.0)
// =================================================================
const DEFAULT_PANTRY_LOCATION = 'despensa';
const DEFAULT_UNIT_LABEL = 'Unidades';
const MARKETS_STORAGE_KEY = 'tio_do_estoque_markets';
const LAST_BACKUP_AT_KEY = 'tio_do_estoque_last_backup_at';
const LAST_BACKUP_REMINDER_KEY = 'tio_do_estoque_last_backup_reminder_at';
const FIRST_SEEN_AT_KEY = 'tio_do_estoque_first_seen_at';
const FREE_LIMIT_APPLIED_KEY = 'tio_do_estoque_free_limit_applied';
// Backup reminder policy (conservative): at most once every 30 days, only
// when there is data and no export in the last 30 days; brand-new users get
// a 7-day grace period before the first reminder.
const BACKUP_REMINDER_INTERVAL_MS = 30 * 24 * 60 * 60 * 1000;
const BACKUP_REMINDER_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

/** i18n lookup with PT fallback key echo when the module is unavailable. */
const tr = (key, vars) => (window.I18N && typeof window.I18N.t === 'function'
  ? window.I18N.t(key, vars)
  : key);

/** Stored unit label is legacy PT ('Unidades'); display follows UI language. */
const displayUnitLabel = (label) => {
  const raw = (label || DEFAULT_UNIT_LABEL).toString().trim();
  return (raw === 'Unidades' || raw === 'Units') ? tr('units_default') : raw;
};

// Double-tap / double-submit guard: concurrent calls with the same key run once.
const inFlightActions = new Set();
const runOnce = async (key, fn) => {
  if (inFlightActions.has(key)) return false;
  inFlightActions.add(key);
  try {
    await fn();
    return true;
  } finally {
    inFlightActions.delete(key);
  }
};
// Small public surface (also used by automated tests for the guard).
window.PantryApp = { runOnce };

// =================================================================
// IN-MEMORY APPLICATION STATE
// =================================================================
const catalogCache = new Map();
const activeListNames = new Set();
const dismissedSuggestionNames = new Set();

let currentPendingDocs = [];
let currentCartDocs = [];
let currentInventoryDocs = [];
let selectedUnit = 'un';
let activeTab = 'lista';
let isZeroStockDrawerExpanded = false;

// =================================================================
// DOM ELEMENT REFERENCES
// =================================================================
const mainScreenTitle = document.getElementById('mainScreenTitle');
const listaView = document.getElementById('listaView');
const despensaView = document.getElementById('despensaView');
const tabListaBtn = document.getElementById('tabListaBtn');
const tabDespensaBtn = document.getElementById('tabDespensaBtn');
const langToggleBtn = document.getElementById('langToggleBtn');
const marketSelect = document.getElementById('marketSelect');
const pantryListUI = document.getElementById('pantryList');
const pantryCountBadge = document.getElementById('pantryCountBadge');
const zeroStockSection = document.getElementById('zeroStockSection');
const toggleZeroStockBtn = document.getElementById('toggleZeroStockBtn');
const zeroStockCountUI = document.getElementById('zeroStockCount');
const zeroStockListUI = document.getElementById('zeroStockList');

const itemNameInput = document.getElementById('itemNameInput');
const clearSearchBtn = document.getElementById('clearSearchBtn');
const autocompleteDropdown = document.getElementById('autocompleteDropdown');
const newItemAction = document.getElementById('newItemAction');
const newItemPromoOnly = document.getElementById('newItemPromoOnly');
const addNewButton = document.getElementById('addNewButton');

const shoppingListUI = document.getElementById('shoppingList');
const pendingCountUI = document.getElementById('pendingCount');
const cartSection = document.getElementById('cartSection');
const cartListUI = document.getElementById('cartList');
const cartCountUI = document.getElementById('cartCount');
const finishShoppingBtn = document.getElementById('finishShoppingBtn');

// Purchase Modal Elements
const buyModal = document.getElementById('buyModal');
const closeModalBtn = document.getElementById('closeModalBtn');
const cancelModalBtn = document.getElementById('cancelModalBtn');
const buyForm = document.getElementById('buyForm');
const modalProductTitle = document.getElementById('modalProductTitle');
const modalItemId = document.getElementById('modalItemId');
const modalItemName = document.getElementById('modalItemName');
const modalPriceInput = document.getElementById('modalPriceInput');
const modalMeasureQty = document.getElementById('modalMeasureQty');
const unitPills = document.querySelectorAll('.unit-pill');
const unitPreviewHint = document.getElementById('unitPreviewHint');
const modalMarketSelect = document.getElementById('modalMarketSelect');
const modalNewMarketInput = document.getElementById('modalNewMarketInput');
const modalIsPromo = document.getElementById('modalIsPromo');
const modalSoNaPromo = document.getElementById('modalSoNaPromo');

// Product Rename / Merge Modal Elements
const editNameModal = document.getElementById('editNameModal');
const closeEditModalBtn = document.getElementById('closeEditModalBtn');
const cancelEditModalBtn = document.getElementById('cancelEditModalBtn');
const editNameForm = document.getElementById('editNameForm');
const editOldNameInput = document.getElementById('editOldName');
const editListDocIdInput = document.getElementById('editListDocId');
const editNewNameInput = document.getElementById('editNewNameInput');
const editMergeHint = document.getElementById('editMergeHint');

// Backup & Restore Elements
const exportBackupBtn = document.getElementById('exportBackupBtn');
const importBackupBtn = document.getElementById('importBackupBtn');
const importBackupFileInput = document.getElementById('importBackupFileInput');
const backupRestoreMode = document.getElementById('backupRestoreMode');
const backupStatusText = document.getElementById('backupStatusText');

// =================================================================
// FREEMIUM PAYWALL (hybrid: 60 free ACTIVE items in every market,
// Brazil-market NFC-e QR reading free in the basic plan; unlock = every item
// free + history/prices + BYOK photo; backup/export/import/delete always
// free. Extras over the limit stay visible in catalog/history but blocked
// for the list until the user archives/deletes actives or unlocks.)
// =================================================================
const pw = () => window.PantryPaywall || null;
const isUnlocked = () => Boolean(pw() && pw().isUnlocked());
const freeLimit = () => (pw() && pw().getFreeLimit ? pw().getFreeLimit() : 60);
const catalogItems = () => Array.from(catalogCache.values());
const isItemUsable = (item) => Boolean(item && !item.is_deleted
  && (isUnlocked() || item.free_active !== false));
const activeCatalogItems = () => catalogItems().filter((it) => isItemUsable(it));
const blockedCatalogItems = () => (isUnlocked() ? []
  : catalogItems().filter((it) => !it.is_deleted && it.free_active === false));
// The 60 limit counts distinct NORMALIZED NAMES, never ids.
const activeCount = () => (pw() && pw().countActiveItems
  ? pw().countActiveItems(catalogItems(), isUnlocked())
  : activeCatalogItems().length);
const blockedCount = () => (pw() && pw().countBlockedItems
  ? pw().countBlockedItems(catalogItems(), isUnlocked())
  : blockedCatalogItems().length);
let currentOfferStage = null;

const setPaywallStatus = (msg, isError = false) => {
  const el = document.getElementById('paywallStatus');
  if (!el) return;
  el.textContent = msg || '';
  el.style.color = isError ? '#b91c1c' : '#0f766e';
  el.classList.toggle('hidden', !msg);
};

const renderPaywallTexts = () => {
  if (!pw()) return;
  const limit = freeLimit();
  const price = pw().getPriceLabel ? pw().getPriceLabel() : pw().PRICE_LABEL;
  const body = document.getElementById('paywallBody');
  const isBr = window.I18N && window.I18N.isBrazilMarket && window.I18N.isBrazilMarket();
  if (body) body.textContent = tr(isBr ? 'paywall_body_br' : 'paywall_body', { limit });
  const byokNote = document.querySelector("[data-i18n='paywall_byok_note']");
  if (byokNote) byokNote.textContent = tr(isBr ? 'paywall_byok_note_br' : 'paywall_byok_note');
  [3.49, 5.99, 8.49].forEach((value, i) => {
    const el = document.getElementById(`paywallDemoItem${i + 1}`);
    if (el) el.textContent = tr(`paywall_demo_item${i + 1}`, { price: money(value) });
  });
  const priceEl = document.getElementById('paywallPrice');
  if (priceEl) priceEl.textContent = tr('paywall_price', { price });
  // Market note (decision 2027-01-02): US launch promo / Brazil Pix.
  // Follows the MARKET, translated in the interface language.
  const marketNote = document.getElementById('paywallMarketNote');
  if (marketNote) {
    const market = window.I18N && window.I18N.getMarket ? window.I18N.getMarket() : '';
    const noteKey = market === 'us' ? 'paywall_market_note_us'
      : market === 'br' ? 'paywall_market_note_br' : '';
    marketNote.textContent = noteKey ? tr(noteKey) : '';
    marketNote.classList.toggle('hidden', !noteKey);
  }
  const unlockBtn = document.getElementById('paywallUnlockBtn');
  if (unlockBtn) {
    unlockBtn.textContent = pw().BillingService.isSimulation()
      ? tr('paywall_unlock_btn_sim')
      : tr('paywall_unlock_btn', { price });
  }
  const simNote = document.getElementById('paywallSimulationNote');
  if (simNote) simNote.classList.toggle('hidden', !pw().BillingService.isSimulation());
  const scanBtn = document.getElementById('scanReceiptBtn');
  if (scanBtn) scanBtn.textContent = isUnlocked() ? tr('scan_receipt_btn') : tr('paywall_scanner_locked');
};

const openPaywall = () => {
  renderPaywallTexts();
  setPaywallStatus('');
  const modal = document.getElementById('paywallModal');
  if (modal) modal.classList.remove('hidden');
};

const closePaywall = () => {
  const modal = document.getElementById('paywallModal');
  if (modal) modal.classList.add('hidden');
};

/** Dismissible offer banner: first session, 80% of limit, at limit. */
const maybeShowPaywallOffer = () => {
  const banner = document.getElementById('paywallOfferBanner');
  if (!banner || !pw()) return;
  const stage = pw().offerStage(activeCount(), isUnlocked(), pw().getOfferFlags(), blockedCount());
  currentOfferStage = stage;
  if (!stage) {
    banner.classList.add('hidden');
    return;
  }
  const text = document.getElementById('paywallOfferText');
  if (text) {
    const isBr = window.I18N && window.I18N.isBrazilMarket && window.I18N.isBrazilMarket();
    const key = stage === 'limit' ? 'paywall_offer_limit'
      : stage === 'warn80' ? 'paywall_offer_warn80'
      : (isBr ? 'paywall_offer_first_br' : 'paywall_offer_first');
    text.textContent = tr(key, { count: activeCount(), limit: freeLimit() });
  }
  banner.classList.remove('hidden');
};

/**
 * Gate for creating a NEW catalog item: only ACTIVE items count against
 * the per-market free limit. Backup/export/import/delete never pass here.
 */
const guardNewCatalogItem = (existing) => {
  if (existing || !pw()) return true;
  if (pw().canAddNewCatalogItem(activeCount(), isUnlocked())) return true;
  maybeShowPaywallOffer();
  openPaywall();
  return false;
};

/** All catalog copies of the same product (normalized name, any id). */
const duplicateGroupOf = (item) => {
  if (!item) return [];
  const key = stripAccents(item.nome || item.name || '');
  return catalogItems().filter((it) => !it.is_deleted
    && stripAccents(it.nome || it.name || '') === key);
};

/** Blocked extras stay visible; using one needs a free slot or unlock. */
const ensureItemUsable = async (item) => {
  if (!item || isItemUsable(item)) return true;
  const group = duplicateGroupOf(item);
  if (group.some((it) => isItemUsable(it))
      || (pw() && pw().canAddNewCatalogItem(activeCount(), false))) {
    for (const copy of (group.length ? group : [item])) {
      await upsertItem({ id: copy.id, free_active: true, free_archived: false });
    }
    await reloadAppData();
    return true;
  }
  alert(tr('item_blocked_alert', { name: capitalize(normalizeStr(item.nome || item.name)) }));
  maybeShowPaywallOffer();
  openPaywall();
  return false;
};

/** Archive an active item: frees a slot, keeps catalog/history/backup. */
const archiveCatalogItem = async (item) => {
  if (!item || !item.id) return;
  await runOnce(`archive:${item.id}`, async () => {
    const group = duplicateGroupOf(item);
    for (const copy of (group.length ? group : [item])) {
      if (copy.id === item.id) continue;
      await upsertItem({ id: copy.id, free_active: false, free_archived: true });
    }
    await upsertItem({
      id: item.id,
      free_active: false,
      free_archived: true,
      list_status: parseNonNegativeInt(item.current_qty, 0) > 0 ? 'awaiting_storage' : 'inactive',
      cartUndoSnapshot: null,
      precoCarrinho: null,
      mercadoCarrinho: ''
    });
    await reloadAppData();
    handleSearchInput();
  });
};

/** Activate a blocked item into a free slot chosen by the user. */
const activateCatalogItem = async (item) => {
  if (!item || !item.id) return;
  const group = duplicateGroupOf(item);
  const alreadyCounted = group.some((it) => isItemUsable(it));
  if (!isUnlocked() && !alreadyCounted && pw() && !pw().canAddNewCatalogItem(activeCount(), false)) {
    alert(tr('item_blocked_alert', { name: capitalize(normalizeStr(item.nome || item.name)) }));
    openPaywall();
    return;
  }
  await runOnce(`activate:${item.id}`, async () => {
    for (const copy of (group.length ? group : [item])) {
      await upsertItem({ id: copy.id, free_active: true, free_archived: false });
    }
    await reloadAppData();
    handleSearchInput();
  });
};

const afterUnlockChanged = async () => {
  renderPaywallTexts();
  maybeShowPaywallOffer();
  await reloadAppData();
};

const bindPaywallUi = () => {
  const banner = document.getElementById('paywallOfferBanner');
  const cta = document.getElementById('paywallOfferCta');
  const dismiss = document.getElementById('paywallOfferDismiss');
  if (cta && !cta.dataset.bound) {
    cta.dataset.bound = 'true';
    cta.addEventListener('click', () => {
      if (pw() && currentOfferStage) pw().markOfferSeen(currentOfferStage);
      if (banner) banner.classList.add('hidden');
      openPaywall();
    });
  }
  if (dismiss && !dismiss.dataset.bound) {
    dismiss.dataset.bound = 'true';
    dismiss.addEventListener('click', () => {
      if (pw() && currentOfferStage) pw().markOfferSeen(currentOfferStage);
      if (banner) banner.classList.add('hidden');
    });
  }
  const closeBtn = document.getElementById('closePaywallBtn');
  const laterBtn = document.getElementById('paywallLaterBtn');
  [closeBtn, laterBtn].forEach((btn) => {
    if (btn && !btn.dataset.bound) {
      btn.dataset.bound = 'true';
      btn.addEventListener('click', closePaywall);
    }
  });
  const unlockBtn = document.getElementById('paywallUnlockBtn');
  if (unlockBtn && !unlockBtn.dataset.bound) {
    unlockBtn.dataset.bound = 'true';
    unlockBtn.addEventListener('click', async () => {
      if (!pw()) return;
      unlockBtn.disabled = true;
      try {
        const res = await pw().BillingService.purchase();
        if (res && res.ok) {
          setPaywallStatus(tr(res.simulated ? 'paywall_unlocked_sim' : 'paywall_unlocked_ok'));
          await afterUnlockChanged();
          setTimeout(closePaywall, 900);
        } else {
          setPaywallStatus(tr('paywall_billing_unavailable'), true);
        }
      } finally {
        unlockBtn.disabled = false;
      }
    });
  }
  const restoreBtn = document.getElementById('paywallRestoreBtn');
  if (restoreBtn && !restoreBtn.dataset.bound) {
    restoreBtn.dataset.bound = 'true';
    restoreBtn.addEventListener('click', async () => {
      if (!pw()) return;
      restoreBtn.disabled = true;
      try {
        const res = await pw().BillingService.restore();
        if (res && res.ok) {
          setPaywallStatus(tr('paywall_restore_ok'));
          await afterUnlockChanged();
          setTimeout(closePaywall, 900);
        } else if (res && res.reason === 'billing_unavailable') {
          setPaywallStatus(tr('paywall_billing_unavailable'), true);
        } else {
          setPaywallStatus(tr('paywall_restore_none'), true);
        }
      } finally {
        restoreBtn.disabled = false;
      }
    });
  }
};
bindPaywallUi();

// =================================================================
// NORMALIZATION, SORTING & UNIT PRICE UTILITIES
// =================================================================
const normalizeStr = (str) => (str || '').toString().trim().toLowerCase();

const stripAccents = (str) => {
  return normalizeStr(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
};

/**
 * Deterministic accent-insensitive alphabetical comparator (A–Z).
 * @param {Object} a - Item with `nome` or `name`.
 * @param {Object} b - Item with `nome` or `name`.
 * @returns {number}
 */
const compareItemsAlphabetically = (a, b) => {
  const nameA = (a && (a.nome || a.name)) || '';
  const nameB = (b && (b.nome || b.name)) || '';
  return String(nameA).localeCompare(String(nameB), (window.I18N && window.I18N.getLanguageLocale ? window.I18N.getLanguageLocale() : 'pt-BR'), { sensitivity: 'base' });
};

const capitalize = (str) => {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
};

/**
 * Escapes user-controlled text before interpolation into innerHTML templates.
 * Item and market names can come from imported backups, so they must never
 * be parsed as markup (stored XSS could reach the BYOK key in localStorage).
 */
const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const parseNonNegativeInt = (value, fallback = 0) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.trunc(parsed));
};

const calculateNormalizedUnit = (price, qty, unit) => {
  const p = parseFloat(price) || 0;
  const q = parseFloat(qty) || 1;
  if (p <= 0 || q <= 0) return { unitPrice: 0, baseLabel: unit };

  if (unit === 'g') {
    return { unitPrice: (p / q) * 100, baseLabel: '100g' };
  }
  if (unit === 'kg') {
    return { unitPrice: p / (q * 10), baseLabel: '100g' };
  }
  if (unit === 'ml') {
    return { unitPrice: (p / q) * 100, baseLabel: '100ml' };
  }
  if (unit === 'L') {
    return { unitPrice: p / (q * 10), baseLabel: '100ml' };
  }
  // US imperial units normalize per ounce / fluid ounce.
  if (unit === 'oz') return { unitPrice: p / q, baseLabel: 'oz' };
  if (unit === 'lb') return { unitPrice: p / (q * 16), baseLabel: 'oz' };
  if (unit === 'floz') return { unitPrice: p / q, baseLabel: 'fl oz' };
  if (unit === 'gal') return { unitPrice: p / (q * 128), baseLabel: 'fl oz' };
  return { unitPrice: p / q, baseLabel: 'un' };
};

const formatDateShort = (timestamp) => {
  if (!timestamp) return '';
  const d = typeof timestamp.toDate === 'function' ? timestamp.toDate() : new Date(timestamp);
  if (Number.isNaN(d.getTime())) return '';
  const locale = window.I18N && window.I18N.getLocale ? window.I18N.getLocale() : 'pt-BR';
  return d.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' });
};

const money = (v) => (window.I18N && window.I18N.formatMoney ? window.I18N.formatMoney(v) : '$' + Number(v || 0).toFixed(2));

const buildPriceSummaryHTML = (product) => {
  if (!product) return escapeHtml(tr('no_price_history'));

  // Detailed price history (best promo/normal, store, date) is the unlock
  // benefit as sold. Free keeps only the last price; stored history data
  // is never deleted and stays in backups.
  if (!isUnlocked()) {
    const hasHistory = Boolean(product.melhorPrecoPromo || product.melhorPrecoNormal
      || product.melhorPreco || product.ultimoPreco);
    if (!hasHistory) return escapeHtml(tr('no_price_registered'));
    const last = product.ultimoPreco
      ? `🕒 <strong>${escapeHtml(tr('price_last_label'))}</strong> ${escapeHtml(money(product.ultimoPreco))}<br>`
      : '';
    return last + escapeHtml(tr('price_history_locked'));
  }

  const parts = [];

  if (product.melhorPrecoPromo && product.melhorPrecoPromo !== Infinity) {
    const unitTxt = product.melhorUnitPromo
      ? ` (${escapeHtml(money(product.melhorUnitPromo))}/${escapeHtml(product.baseLabel || 'un')})`
      : '';
    parts.push(`🏷️ <strong>${escapeHtml(tr('price_promo_label'))}</strong> ${escapeHtml(money(product.melhorPrecoPromo))}${unitTxt} (${escapeHtml(product.melhorMercadoPromo || '')})`);
  }

  if (product.melhorPrecoNormal && product.melhorPrecoNormal !== Infinity) {
    parts.push(`💵 <strong>${escapeHtml(tr('price_normal_label'))}</strong> ${escapeHtml(money(product.melhorPrecoNormal))} (${escapeHtml(product.melhorMercadoNormal || '')})`);
  } else if (product.melhorPreco && product.melhorPreco !== Infinity && parts.length === 0) {
    parts.push(`⭐ <strong>${escapeHtml(tr('price_best_label'))}</strong> ${escapeHtml(money(product.melhorPreco))} (${escapeHtml(product.melhorMercado || '')})`);
  }

  if (product.ultimoPreco) {
    const dt = formatDateShort(product.dataUltimaCompra || product.updated_at);
    const dtTxt = dt ? ` - ${dt}` : '';
    const marketTxt = product.ultimoMercado ? `${escapeHtml(product.ultimoMercado)}${escapeHtml(dtTxt)}` : escapeHtml(dt);
    parts.push(`🕒 <strong>${escapeHtml(tr('price_last_label'))}</strong> ${escapeHtml(money(product.ultimoPreco))}${marketTxt ? ` (${marketTxt})` : ''}`);
  }

  return parts.length > 0 ? parts.join('<br>') : escapeHtml(tr('no_price_registered'));
};

// =================================================================
// LOCAL MARKETS STORAGE (localStorage)
// =================================================================
const getStoredMarkets = () => {
  try {
    const raw = localStorage.getItem(MARKETS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_err) {
    return [];
  }
};

const saveStoredMarket = (marketName) => {
  const clean = (marketName || '').trim();
  if (!clean) return;
  const markets = getStoredMarkets();
  const exists = markets.some((m) => stripAccents(m) === stripAccents(clean));
  if (!exists) {
    markets.push(clean);
    markets.sort((a, b) => a.localeCompare(b, (window.I18N && window.I18N.getLanguageLocale ? window.I18N.getLanguageLocale() : 'pt-BR'), { sensitivity: 'base' }));
    localStorage.setItem(MARKETS_STORAGE_KEY, JSON.stringify(markets));
  }
};

// =================================================================
// TAB NAVIGATION (LISTA & DESPENSA)
// =================================================================
const switchTab = (targetTab) => {
  activeTab = targetTab === 'despensa' ? 'despensa' : 'lista';
  const isPantry = activeTab === 'despensa';

  if (listaView) listaView.classList.toggle('hidden', isPantry);
  if (despensaView) despensaView.classList.toggle('hidden', !isPantry);

  if (tabListaBtn) {
    tabListaBtn.classList.toggle('active', !isPantry);
    tabListaBtn.setAttribute('aria-pressed', String(!isPantry));
  }
  if (tabDespensaBtn) {
    tabDespensaBtn.classList.toggle('active', isPantry);
    tabDespensaBtn.setAttribute('aria-pressed', String(isPantry));
  }

  if (mainScreenTitle) {
    mainScreenTitle.textContent = isPantry ? tr('app_title_header') : tr('list_title_header');
  }

  if (isPantry) {
    renderPantryInventory();
  }
};

if (tabListaBtn) {
  tabListaBtn.addEventListener('click', () => switchTab('lista'));
}

if (tabDespensaBtn) {
  tabDespensaBtn.addEventListener('click', () => switchTab('despensa'));
}

if (toggleZeroStockBtn) {
  toggleZeroStockBtn.addEventListener('click', () => {
    isZeroStockDrawerExpanded = !isZeroStockDrawerExpanded;
    toggleZeroStockBtn.setAttribute('aria-expanded', String(isZeroStockDrawerExpanded));
    if (zeroStockListUI) {
      zeroStockListUI.classList.toggle('hidden', !isZeroStockDrawerExpanded);
    }
  });
}

// =================================================================
// BACKUP & RESTORE (EXPORT / IMPORT JSON)
// =================================================================
const setBackupStatus = (message, isError = false) => {
  if (!backupStatusText) return;
  backupStatusText.classList.remove('hidden');
  backupStatusText.textContent = message;
  backupStatusText.style.color = isError ? '#b91c1c' : '#0f766e';
};

/**
 * Fallback import validation (only used if backup-restore.js failed to
 * load): the WHOLE file is validated before anything is written, with
 * the same limits as the main path. Never import unvalidated entries.
 */
const validateFallbackBackup = (parsed, fileSize) => {
  const invalid = () => { throw new Error(tr('backup_invalid_file')); };
  if (typeof fileSize === 'number' && fileSize > 10 * 1024 * 1024) invalid();
  const payload = Array.isArray(parsed) ? { items: parsed } : parsed;
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.items)) invalid();
  const knownApps = ['tio_do_estoque', 'entry-in-my-pantry', 'entry_in_my_pantry', 'compra-e-despensa'];
  const declaredApp = payload.app !== undefined ? payload.app : payload.appId;
  if (declaredApp !== undefined && !knownApps.includes(declaredApp)) invalid();
  if (payload.items.length > 10000) invalid();
  const numericFields = ['current_qty', 'min_qty', 'quantidadeAtual', 'quantidadeMinima',
    'last_unit_price', 'precoPago', 'precoCarrinho', 'ultimoPreco', 'ultimoPrecoUnitario',
    'melhorPreco', 'melhorPrecoPromo', 'melhorPrecoNormal', 'melhorUnitPromo', 'melhorUnitNormal'];
  const seenIds = new Set();
  const items = payload.items.map((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) invalid();
    const name = typeof entry.name === 'string' ? entry.name : entry.nome;
    if (typeof name !== 'string' || !name.trim() || name.length > 200) invalid();
    if (entry.id !== undefined
        && (typeof entry.id !== 'string' || !entry.id.trim() || entry.id.length > 200)) invalid();
    if (entry.id) {
      if (seenIds.has(entry.id)) invalid();
      seenIds.add(entry.id);
    }
    if (entry.list_status !== undefined
        && !['inactive', 'pending', 'in_cart', 'awaiting_storage'].includes(entry.list_status)) invalid();
    numericFields.forEach((field) => {
      const v = entry[field];
      if (v !== undefined && v !== null
          && (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1e9)) invalid();
    });
    ['is_deleted', 'is_promo', 'soNaPromo', 'free_active', 'free_archived'].forEach((field) => {
      if (entry[field] !== undefined && typeof entry[field] !== 'boolean') invalid();
    });
    Object.keys(entry).forEach((key) => {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') invalid();
      if (typeof entry[key] === 'string' && entry[key].length > 5000) invalid();
    });
    return {
      ...entry,
      name: normalizeStr(name),
      normalized_name: stripAccents(name),
      current_qty: Number(entry.current_qty ?? entry.quantidadeAtual ?? 0),
      min_qty: Number(entry.min_qty ?? entry.quantidadeMinima ?? 0),
      list_status: entry.list_status || 'inactive',
      last_unit_price: Number(entry.last_unit_price ?? entry.precoPago ?? 0),
      is_deleted: Boolean(entry.is_deleted)
    };
  });
  let markets = [];
  if (payload.markets !== undefined) {
    if (!Array.isArray(payload.markets) || payload.markets.length > 1000) invalid();
    markets = payload.markets.map((m) => {
      const name = typeof m === 'string' ? m.trim() : '';
      if (!name || name.length > 100) invalid();
      return name;
    });
  }
  const preferences = {};
  if (payload.preferences !== undefined) {
    if (!payload.preferences || typeof payload.preferences !== 'object'
        || Array.isArray(payload.preferences)) invalid();
    if (payload.preferences.language !== undefined) {
      if (!['pt', 'en', 'fr'].includes(payload.preferences.language)) invalid();
      preferences.language = payload.preferences.language;
    }
    if (payload.preferences.market !== undefined) {
      if (!['br', 'ca', 'us', 'qc'].includes(payload.preferences.market)) invalid();
      preferences.market = payload.preferences.market;
    }
  }
  return { items, markets, preferences };
};

if (exportBackupBtn) {
  exportBackupBtn.addEventListener('click', async () => {
    exportBackupBtn.disabled = true;
    setBackupStatus(tr('backup_generating'));

    try {
      if (typeof buildPortableBackupPayload === 'function' && typeof downloadBackupJsonFile === 'function') {
        const payload = await buildPortableBackupPayload();
        const filename = downloadBackupJsonFile(payload);
        try { localStorage.setItem(LAST_BACKUP_AT_KEY, String(Date.now())); } catch (_e) { /* ignore */ }
        setBackupStatus(tr('backup_export_ok', { filename }));
      } else {
        await openDatabase();
        const allItems = await getAllItems();
        const payload = {
          app: 'entry-in-my-pantry',
          version: '1.2',
          exported_at: new Date().toISOString(),
          items: allItems,
          markets: getStoredMarkets(),
          preferences: {
            language: window.I18N && window.I18N.getLanguage ? window.I18N.getLanguage() : undefined,
            market: window.I18N && window.I18N.getMarket ? window.I18N.getMarket() : undefined
          },
          importedReceiptFingerprints: getImportedReceiptFingerprints()
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const dateStamp = new Date().toISOString().slice(0, 10);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${window.I18N && window.I18N.getMarket && window.I18N.getMarket() === 'br' ? 'tio-do-estoque' : 'entry-in-my-pantry'}-backup-${dateStamp}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        try { localStorage.setItem(LAST_BACKUP_AT_KEY, String(Date.now())); } catch (_e) { /* ignore */ }
        setBackupStatus(tr('backup_export_ok', { filename: `${allItems.length} ${tr(allItems.length === 1 ? 'pantry_item_singular' : 'pantry_item_plural')}` }));
      }
    } catch (error) {
      console.error('[Backup] Erro ao exportar backup:', error);
      setBackupStatus(tr('backup_export_err', { error: error?.message || '' }), true);
    } finally {
      exportBackupBtn.disabled = false;
    }
  });
}

if (importBackupBtn && importBackupFileInput) {
  importBackupBtn.addEventListener('click', () => {
    importBackupFileInput.value = '';
    importBackupFileInput.click();
  });

  importBackupFileInput.addEventListener('change', async (event) => {
    const file = event.target?.files?.[0];
    if (!file) return;

    const mode = backupRestoreMode?.value === 'replace' ? 'replace' : 'merge';
    if (mode === 'replace') {
      const confirmed = window.confirm(tr('backup_replace_confirm'));
      if (!confirmed) {
        importBackupFileInput.value = '';
        return;
      }
    }

    importBackupBtn.disabled = true;
    setBackupStatus(tr('backup_importing'));

    try {
      if (typeof parseAndValidateBackupFile === 'function' && typeof restorePortableBackupPayload === 'function') {
        const parsed = await parseAndValidateBackupFile(file);
        const result = await restorePortableBackupPayload(parsed, mode);
        if (result.preferences && window.I18N) {
          if (result.preferences.market) window.I18N.setMarket(result.preferences.market);
          if (result.preferences.language) window.I18N.setLang(result.preferences.language);
        }
        setBackupStatus(tr('backup_restored_status', { count: result.restoredCount, skipped: result.skippedCount || 0, mode: tr(mode === 'replace' ? 'backup_mode_replace_short' : 'backup_mode_merge_short') })
          + (result.blockedByLimit ? tr('backup_limit_blocked', { count: result.blockedByLimit, limit: freeLimit() }) : '')
          + (result.blockedCount ? tr('backup_active_blocked_status', { active: result.activeCount, blocked: result.blockedCount, limit: freeLimit() }) : ''));
      } else {
        // Fallback (backup module missing): validate everything first,
        // then apply through the same transactional path and free-limit
        // assignment. Nothing unvalidated ever reaches the database.
        const text = await file.text();
        const validated = validateFallbackBackup(JSON.parse(text), file.size);
        await openDatabase();
        let itemsToApply = validated.items;
        if (mode === 'merge' && typeof getAllItems === 'function' && pw()) {
          const existing = await getAllItems();
          const combined = pw().assignFreeActive(
            [...existing, ...validated.items], isUnlocked(), freeLimit());
          itemsToApply = combined.slice(existing.length);
        } else if (pw()) {
          itemsToApply = pw().assignFreeActive(validated.items, isUnlocked(), freeLimit());
        }
        let importedCount;
        if (typeof applyBackupItems === 'function') {
          importedCount = (await applyBackupItems(itemsToApply, mode)).appliedCount;
        } else if (mode === 'replace') {
          throw new Error(tr('backup_invalid_file'));
        } else {
          importedCount = 0;
          for (const entry of itemsToApply) {
            await upsertItem(entry);
            importedCount += 1;
          }
        }
        validated.markets.forEach((m) => saveStoredMarket(m));
        if (window.I18N) {
          if (validated.preferences.market) window.I18N.setMarket(validated.preferences.market);
          if (validated.preferences.language) window.I18N.setLang(validated.preferences.language);
        }
        setBackupStatus(tr('backup_restored_status', { count: importedCount, skipped: 0, mode: tr(mode === 'replace' ? 'backup_mode_replace_short' : 'backup_mode_merge_short') }));
      }

      await reloadAppData();
    } catch (error) {
      console.error('[Backup] Erro ao importar backup:', error);
      setBackupStatus(tr('backup_import_err', { error: error?.message || tr('backup_invalid_file') }), true);
    } finally {
      importBackupBtn.disabled = false;
      importBackupFileInput.value = '';
    }
  });
}

// =================================================================
// PANTRY & STOCK LIFECYCLE (IndexedDB)
// =================================================================
const findCatalogItemByName = (normName) => {
  const targetNoAccents = stripAccents(normName);
  if (!targetNoAccents) return undefined;
  const matches = catalogItems().filter((item) => !item.is_deleted
    && stripAccents(item.nome || item.name || '') === targetNoAccents);
  matches.sort((a, b) => (Number(!isItemUsable(a)) - Number(!isItemUsable(b)))
    || (Number(b.current_qty || 0) - Number(a.current_qty || 0)));
  return matches[0];
};

const isAlreadyInShoppingList = (normName) => {
  const targetNoAccents = stripAccents(normName);
  if (!targetNoAccents) return false;
  for (const activeName of activeListNames) {
    if (stripAccents(activeName) === targetNoAccents) {
      return true;
    }
  }
  return false;
};

const createPantryItemDirect = async (payload) => {
  const normName = normalizeStr(payload.nome);
  if (!normName) {
    alert(tr('err_pantry_name_required'));
    return;
  }

  const existing = findCatalogItemByName(normName);
  if (existing && !(await ensureItemUsable(existing))) return false;
  if (!guardNewCatalogItem(existing)) return false;
  const qtyToAdd = parseNonNegativeInt(payload.quantidadeAtual, 1);
  // Quick-add does not ask for a minimum: never wipe a configured threshold.
  const minQty = payload.quantidadeMinima === undefined || payload.quantidadeMinima === null
    ? parseNonNegativeInt(existing?.min_qty ?? existing?.quantidadeMinima, 0)
    : parseNonNegativeInt(payload.quantidadeMinima, 0);
  const location = (payload.local || DEFAULT_PANTRY_LOCATION).toString().trim().toLowerCase() || DEFAULT_PANTRY_LOCATION;
  const unitType = (payload.tipoContagem || DEFAULT_UNIT_LABEL).trim() || DEFAULT_UNIT_LABEL;

  try {
    if (existing) {
      const nextQty = parseNonNegativeInt(existing.current_qty, 0) + qtyToAdd;
      await upsertItem({
        ...existing,
        id: existing.id,
        name: normName,
        current_qty: nextQty,
        min_qty: minQty,
        local: location,
        tipoContagem: unitType,
        list_status: existing.list_status === 'inactive' ? 'awaiting_storage' : existing.list_status,
        free_active: true,
        is_deleted: false
      });
    } else {
      await upsertItem({
        name: normName,
        free_active: true,
        current_qty: qtyToAdd,
        min_qty: minQty,
        local: location,
        tipoContagem: unitType,
        list_status: 'awaiting_storage',
        is_deleted: false
      });
    }
    await reloadAppData();
    return true;
  } catch (error) {
    console.error('Erro ao cadastrar item direto na despensa:', error);
    alert(tr('err_pantry_save'));
    return false;
  }
};

const updatePantryMinThreshold = async (itemId, nextMinQty) => {
  if (!itemId) return;
  const target = catalogItems().find((it) => it.id === itemId);
  if (target && !(await ensureItemUsable(target))) return;
  const minQty = parseNonNegativeInt(nextMinQty, 0);

  try {
    await upsertItem({
      id: itemId,
      min_qty: minQty
    });
    await reloadAppData();
  } catch (error) {
    console.error('Erro ao atualizar quantidade mínima:', error);
    alert(tr('err_min_save'));
  }
};

const adjustPantryStock = async (itemId, currentQty, delta) => {
  if (!itemId) return;
  const target = catalogItems().find((it) => it.id === itemId);
  if (target && !(await ensureItemUsable(target))) return;
  const safeCurrent = parseNonNegativeInt(currentQty, 0);
  const nextQty = Math.max(0, safeCurrent + Math.trunc(delta));

  try {
    await upsertItem({
      id: itemId,
      current_qty: nextQty
    });
    await reloadAppData();
  } catch (error) {
    console.error('Erro ao atualizar saldo da despensa:', error);
    alert(tr('err_stock_update'));
  }
};

const sendPantryItemToList = async (stockItem) => {
  const normName = normalizeStr(stockItem.nome || stockItem.name);
  if (!normName || isAlreadyInShoppingList(normName)) {
    return;
  }
  if (!(await ensureItemUsable(stockItem))) return;

  try {
    await upsertItem({
      id: stockItem.id,
      name: normName,
      list_status: 'pending',
      free_active: true,
      tipoContagem: stockItem.tipoContagem || DEFAULT_UNIT_LABEL,
      is_deleted: false
    });
    await reloadAppData();
  } catch (error) {
    console.error('Erro ao enviar item da despensa para a lista:', error);
    alert(tr('err_send_to_list'));
  }
};

/**
 * Deletes an item from the catalog via tombstone (is_deleted): it disappears
 * from list/cart/pantry/search, but the record remains so old backups/syncs
 * cannot resurrect it silently. This is the safest deletion path available
 * in the current architecture; there is no hard-delete.
 */
const deleteCatalogItem = async (item) => {
  if (!item || !item.id) return;
  const displayName = capitalize(normalizeStr(item.nome || item.name));
  if (!window.confirm(tr('delete_item_confirm', { name: displayName }))) return;
  await runOnce(`delete:${item.id}`, async () => {
    try {
      // Definitive catalog/history deletion: tombstone EVERY copy of the
      // same normalized name so duplicates cannot keep it alive or count
      // against the free active limit (deleting an active frees its slot).
      const group = duplicateGroupOf(item);
      for (const copy of (group.length ? group : [item])) {
        await deleteItemLogical(copy.id);
      }
      await reloadAppData();
      handleSearchInput();
    } catch (error) {
      console.error('Erro ao excluir item do catálogo:', error);
      alert(tr('delete_item_err'));
    }
  });
};

/** Last purchase snapshot usable for one-tap rebuy, or null. */
const lastPurchaseOf = (item) => {
  if (!item) return null;
  const price = Number(item.ultimoPreco);
  const measure = Number(item.ultimaMedidaQtd);
  if (!(price > 0) || !(measure > 0)) return null;
  return {
    price,
    market: (item.ultimoMercado || '').trim(),
    measure,
    unit: item.ultimaMedidaUnidade || 'un',
    isPromo: Boolean(item.ultimaCompraEmPromo)
  };
};

/**
 * Recurring quick buy (decision 2027-01-02): an item bought before goes
 * straight to the cart with the last price/market/measure, no form. If
 * price or market changed, the user edits via undo + "Comprei!" (modal
 * opens pre-filled) or at checkout. No history -> pre-filled modal.
 */
const quickBuyItem = async (item) => {
  if (!item || !item.id) return;
  const normName = normalizeStr(item.nome || item.name);
  const last = lastPurchaseOf(item);
  if (!last) { openBuyModal(item.id, normName); return; }
  if (!(await ensureItemUsable(item))) return;
  await runOnce(`quickbuy:${item.id}`, async () => {
    try {
      const { unitPrice, baseLabel } = calculateNormalizedUnit(last.price, last.measure, last.unit);
      await upsertItem({
        ...item,
        id: item.id,
        name: normName,
        free_active: true,
        is_deleted: false,
        list_status: 'in_cart',
        cartUndoSnapshot: {
          ultimoPreco: item.ultimoPreco ?? null,
          ultimoPrecoUnitario: item.ultimoPrecoUnitario ?? null,
          ultimoMercado: item.ultimoMercado ?? '',
          dataUltimaCompra: item.dataUltimaCompra ?? null,
          ultimaCompraEmPromo: Boolean(item.ultimaCompraEmPromo),
          last_unit_price: Number(item.last_unit_price) || 0,
          price_unit_ref: item.price_unit_ref || 'un',
          baseLabel: item.baseLabel || item.price_unit_ref || 'un',
          ultimaMedidaQtd: item.ultimaMedidaQtd ?? null,
          ultimaMedidaUnidade: item.ultimaMedidaUnidade || 'un',
          melhorPrecoPromo: item.melhorPrecoPromo ?? null,
          melhorUnitPromo: item.melhorUnitPromo ?? null,
          melhorMercadoPromo: item.melhorMercadoPromo ?? '',
          melhorPrecoNormal: item.melhorPrecoNormal ?? null,
          melhorUnitNormal: item.melhorUnitNormal ?? null,
          melhorMercadoNormal: item.melhorMercadoNormal ?? '',
          soNaPromo: Boolean(item.soNaPromo),
          is_promo: Boolean(item.is_promo)
        },
        precoCarrinho: last.price,
        mercadoCarrinho: last.market,
        last_unit_price: unitPrice,
        price_unit_ref: baseLabel,
        ultimoPreco: last.price,
        ultimoPrecoUnitario: unitPrice,
        ultimoMercado: last.market,
        ultimaCompraEmPromo: last.isPromo,
        dataUltimaCompra: Date.now(),
        ultimaMedidaQtd: last.measure,
        ultimaMedidaUnidade: last.unit,
        baseLabel,
        is_promo: last.isPromo
      });
      await reloadAppData();
      handleSearchInput();
    } catch (error) {
      console.error('Erro na compra rápida:', error);
      alert(tr('err_purchase_save'));
    }
  });
};

const createActivePantryCard = (item) => {
  const normName = normalizeStr(item.nome);
  const qty = parseNonNegativeInt(item.quantidadeAtual, 0);
  const minQty = parseNonNegativeInt(item.quantidadeMinima, 0);
  const unitLabel = item.tipoContagem || DEFAULT_UNIT_LABEL;
  const isLowStock = minQty > 0 && qty <= minQty;
  const alreadyInList = isAlreadyInShoppingList(normName);

  const li = document.createElement('li');
  li.className = `shopping-item ${isLowStock ? 'promo-alert' : ''}`;
  li.innerHTML = `
    <div class="item-top-row">
      <div>
        <span class="item-name">${escapeHtml(capitalize(normName))}</span>
        ${isLowStock ? `<span class="badge-promo-only">${escapeHtml(tr('reposition_badge'))}</span>` : ''}
      </div>
    </div>
    <div class="price-hint">
      <strong>${qty}</strong> ${escapeHtml(displayUnitLabel(unitLabel))}
    </div>
    <div class="pantry-card-actions">
      <div class="pantry-stepper">
        <button type="button" class="secondary-btn pantry-step-btn" data-delta="-1" ${qty <= 0 ? 'disabled' : ''} aria-label="${escapeHtml(tr('decrease_qty_aria', { name: capitalize(normName) }))}">−</button>
        <span class="pantry-qty-display">${qty}</span>
        <button type="button" class="secondary-btn pantry-step-btn" data-delta="1" aria-label="${escapeHtml(tr('increase_qty_aria', { name: capitalize(normName) }))}">+</button>
      </div>
      <div class="pantry-right-actions">
        <button type="button" class="secondary-btn pantry-min-toggle-btn" title="${escapeHtml(tr('min_adjust_title'))}">${escapeHtml(tr('min_value_label', { qty: minQty }))}</button>
        <button type="button" class="suggestion-add-btn pantry-to-list-btn" ${alreadyInList ? 'disabled' : ''}>
          ${escapeHtml(alreadyInList ? tr('in_list_btn') : tr('add_to_list_btn'))}
        </button>
        ${isUnlocked() ? '' : `<button type="button" class="secondary-btn pantry-archive-btn" title="${escapeHtml(tr('archive_item_title'))}">${escapeHtml(tr('archive_item_btn'))}</button>`}
        ${lastPurchaseOf(item) ? `<button type="button" class="suggestion-add-btn pantry-quickbuy-btn" title="${escapeHtml(tr('buy_again_title'))}">${escapeHtml(tr('buy_again_btn'))}</button>` : ''}
        <button type="button" class="secondary-btn pantry-delete-btn" title="${escapeHtml(tr('delete_item_title'))}" aria-label="${escapeHtml(tr('delete_item_aria', { name: capitalize(normName) }))}">${escapeHtml(tr('delete_item_btn'))}</button>
      </div>
    </div>
    <div class="pantry-backstage-row hidden">
      <label class="pantry-backstage-label">
        ${escapeHtml(tr('min_label'))}
        <input type="number" class="pantry-min-input" min="0" step="1" value="${minQty}">
      </label>
      <button type="button" class="secondary-btn pantry-save-min-btn">${escapeHtml(tr('save_btn'))}</button>
    </div>
  `;

  li.querySelectorAll('.pantry-step-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const delta = parseInt(btn.dataset.delta, 10) || 0;
      adjustPantryStock(item.id, qty, delta);
    });
  });

  const minToggleBtn = li.querySelector('.pantry-min-toggle-btn');
  const backstageRow = li.querySelector('.pantry-backstage-row');
  const minInput = li.querySelector('.pantry-min-input');
  const saveMinBtn = li.querySelector('.pantry-save-min-btn');

  if (minToggleBtn && backstageRow) {
    minToggleBtn.addEventListener('click', () => {
      backstageRow.classList.toggle('hidden');
      if (!backstageRow.classList.contains('hidden') && minInput) {
        minInput.focus();
      }
    });
  }

  if (saveMinBtn && minInput) {
    saveMinBtn.addEventListener('click', async () => {
      await updatePantryMinThreshold(item.id, minInput.value);
      if (backstageRow) backstageRow.classList.add('hidden');
    });
  }

  const addToListBtn = li.querySelector('.pantry-to-list-btn');
  if (addToListBtn && !alreadyInList) {
    addToListBtn.addEventListener('click', () => sendPantryItemToList(item));
  }

  const archiveBtn = li.querySelector('.pantry-archive-btn');
  if (archiveBtn) {
    archiveBtn.addEventListener('click', () => archiveCatalogItem(item));
  }
  const deleteBtn = li.querySelector('.pantry-delete-btn');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', () => deleteCatalogItem(item));
  }
  const quickBtn = li.querySelector('.pantry-quickbuy-btn');
  if (quickBtn) quickBtn.addEventListener('click', () => quickBuyItem(item));

  return li;
};

const createZeroStockCard = (item) => {
  const normName = normalizeStr(item.nome);
  const unitLabel = item.tipoContagem || DEFAULT_UNIT_LABEL;
  const alreadyInList = isAlreadyInShoppingList(normName);

  const li = document.createElement('li');
  li.className = 'shopping-item zero-stock-item';
  li.innerHTML = `
    <div class="pantry-card-actions">
      <div>
        <div class="item-name">${escapeHtml(capitalize(normName))}</div>
        <div class="price-hint">0 ${escapeHtml(displayUnitLabel(unitLabel))}</div>
      </div>
      <div class="pantry-right-actions">
        <button type="button" class="secondary-btn pantry-step-btn zero-inc-btn" aria-label="${escapeHtml(tr('add_one_unit_aria', { name: capitalize(normName) }))}">+</button>
        <button type="button" class="suggestion-add-btn pantry-to-list-btn" ${alreadyInList ? 'disabled' : ''}>
          ${escapeHtml(alreadyInList ? tr('in_list_btn') : tr('add_to_list_btn'))}
        </button>
        ${isUnlocked() ? '' : `<button type="button" class="secondary-btn pantry-archive-btn" title="${escapeHtml(tr('archive_item_title'))}">${escapeHtml(tr('archive_item_btn'))}</button>`}
        ${lastPurchaseOf(item) ? `<button type="button" class="suggestion-add-btn pantry-quickbuy-btn" title="${escapeHtml(tr('buy_again_title'))}">${escapeHtml(tr('buy_again_btn'))}</button>` : ''}
        <button type="button" class="secondary-btn pantry-delete-btn" title="${escapeHtml(tr('delete_item_title'))}" aria-label="${escapeHtml(tr('delete_item_aria', { name: capitalize(normName) }))}">${escapeHtml(tr('delete_item_btn'))}</button>
      </div>
    </div>
  `;

  const incBtn = li.querySelector('.zero-inc-btn');
  if (incBtn) {
    incBtn.addEventListener('click', () => adjustPantryStock(item.id, 0, 1));
  }

  const addToListBtn = li.querySelector('.pantry-to-list-btn');
  if (addToListBtn && !alreadyInList) {
    addToListBtn.addEventListener('click', () => sendPantryItemToList(item));
  }

  const archiveBtn = li.querySelector('.pantry-archive-btn');
  if (archiveBtn) {
    archiveBtn.addEventListener('click', () => archiveCatalogItem(item));
  }
  const deleteBtn = li.querySelector('.pantry-delete-btn');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', () => deleteCatalogItem(item));
  }
  const quickBtn = li.querySelector('.pantry-quickbuy-btn');
  if (quickBtn) quickBtn.addEventListener('click', () => quickBuyItem(item));

  return li;
};

const createBlockedItemCard = (item) => {
  const normName = normalizeStr(item.nome || item.name);
  const qty = parseNonNegativeInt(item.current_qty ?? item.quantidadeAtual, 0);
  const li = document.createElement('li');
  li.className = 'shopping-item blocked-item';
  li.innerHTML = `
    <div class="item-top-row">
      <div>
        <span class="item-name">${escapeHtml(capitalize(normName))}</span>
        <span class="badge-promo-only">${escapeHtml(tr('blocked_item_badge'))}</span>
      </div>
    </div>
    <div class="price-hint"><strong>${qty}</strong> ${escapeHtml(displayUnitLabel(item.tipoContagem || DEFAULT_UNIT_LABEL))}</div>
    <div class="price-hint">${buildPriceSummaryHTML(item)}</div>
    <div class="pantry-card-actions">
      <span></span>
      <div class="pantry-right-actions">
        <button type="button" class="suggestion-add-btn blocked-activate-btn" title="${escapeHtml(tr('activate_item_title'))}">${escapeHtml(tr('activate_item_btn'))}</button>
        <button type="button" class="secondary-btn pantry-delete-btn" title="${escapeHtml(tr('delete_item_title'))}" aria-label="${escapeHtml(tr('delete_item_aria', { name: capitalize(normName) }))}">${escapeHtml(tr('delete_item_btn'))}</button>
      </div>
    </div>
  `;
  li.querySelector('.blocked-activate-btn').addEventListener('click', () => activateCatalogItem(item));
  li.querySelector('.pantry-delete-btn').addEventListener('click', () => deleteCatalogItem(item));
  return li;
};

const renderBlockedItems = () => {
  const section = document.getElementById('blockedItemsSection');
  const list = document.getElementById('blockedItemsList');
  const heading = document.getElementById('blockedItemsHeading');
  if (!section || !list) return;
  const blocked = blockedCatalogItems().slice().sort(compareItemsAlphabetically);
  section.classList.toggle('hidden', blocked.length === 0);
  if (heading) heading.textContent = tr('blocked_items_heading', { count: blocked.length });
  list.innerHTML = '';
  blocked.forEach((item) => list.appendChild(createBlockedItemCard(item)));
};

const renderPantryInventory = () => {
  if (!pantryListUI) return;

  const activeStockItems = currentInventoryDocs.filter(
    (item) => parseNonNegativeInt(item.quantidadeAtual, 0) > 0
  );
  const zeroStockItems = currentInventoryDocs.filter(
    (item) => parseNonNegativeInt(item.quantidadeAtual, 0) === 0
  );

  if (pantryCountBadge) {
    pantryCountBadge.textContent = `${activeStockItems.length} ${tr(activeStockItems.length === 1 ? 'pantry_item_singular' : 'pantry_item_plural')}`;
  }

  if (zeroStockCountUI) {
    zeroStockCountUI.textContent = String(zeroStockItems.length);
  }

  if (zeroStockSection) {
    zeroStockSection.classList.toggle('hidden', zeroStockItems.length === 0);
  }

  if (toggleZeroStockBtn) {
    toggleZeroStockBtn.setAttribute('aria-expanded', String(isZeroStockDrawerExpanded));
  }

  if (zeroStockListUI) {
    zeroStockListUI.innerHTML = '';
    zeroStockListUI.classList.toggle('hidden', !isZeroStockDrawerExpanded || zeroStockItems.length === 0);
    zeroStockItems.forEach((item) => {
      zeroStockListUI.appendChild(createZeroStockCard(item));
    });
  }

  pantryListUI.innerHTML = '';

  const quickAddCard = document.createElement('li');
  quickAddCard.className = 'shopping-item pantry-quick-add';
  quickAddCard.innerHTML = `
    <div class="pantry-quick-add-row">
      <input
        type="text"
        id="pantryNewItemName"
        class="pantry-inline-input"
        placeholder="${escapeHtml(tr('pantry_new_placeholder'))}"
        autocomplete="off"
      >
      <input
        type="number"
        id="pantryNewItemQty"
        class="pantry-inline-qty"
        min="0"
        step="1"
        value="1"
        aria-label="${escapeHtml(tr('initial_qty_aria'))}"
      >
      <button type="button" id="pantryQuickAddBtn" class="suggestion-add-btn">${escapeHtml(tr('pantry_add_btn'))}</button>
    </div>
  `;

  const quickAddBtn = quickAddCard.querySelector('#pantryQuickAddBtn');
  const quickNameInput = quickAddCard.querySelector('#pantryNewItemName');
  const quickQtyInput = quickAddCard.querySelector('#pantryNewItemQty');

  const submitQuickAdd = async () => {
    const rawName = quickNameInput.value;
    if (!rawName.trim()) {
      quickNameInput.focus();
      return;
    }
    const added = await createPantryItemDirect({
      nome: rawName,
      quantidadeAtual: quickQtyInput.value,
      // quantidadeMinima omitted on purpose: keep any configured minimum.
      local: DEFAULT_PANTRY_LOCATION,
      tipoContagem: DEFAULT_UNIT_LABEL
    });
    if (added) {
      quickNameInput.value = '';
      quickQtyInput.value = '1';
    }
  };

  if (quickAddBtn) quickAddBtn.addEventListener('click', submitQuickAdd);
  if (quickNameInput) {
    quickNameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submitQuickAdd();
      }
    });
  }

  pantryListUI.appendChild(quickAddCard);

  if (activeStockItems.length === 0) {
    const emptyLi = document.createElement('li');
    emptyLi.className = 'pantry-empty-state';
    emptyLi.textContent = zeroStockItems.length > 0
      ? tr('pantry_empty_with_zero')
      : tr('pantry_empty_all');
    pantryListUI.appendChild(emptyLi);
  } else {
    activeStockItems.forEach((item) => {
      pantryListUI.appendChild(createActivePantryCard(item));
    });
  }
  renderBlockedItems();
};

// =================================================================
// LOCAL-FIRST DATA LOADING & CACHE SYNCHRONIZATION (IndexedDB)
// =================================================================
const reloadAppData = async () => {
  try {
    await openDatabase();
    let items = await getAllItems();
    // Legacy over-limit catalogs (pre active/blocked rule): assign flags
    // once and persist only the changes. Explicitly archived/blocked items
    // are never auto-promoted; the user chooses who uses the free slots.
    if (!isUnlocked() && pw() && pw().assignFreeActive) {
      // If a market limit is raised later (e.g. 60 -> 100 test), items
      // blocked only by the old limit are promoted up to the new cap;
      // items the user archived stay archived.
      let previousLimit = 0;
      try { previousLimit = Number(localStorage.getItem(FREE_LIMIT_APPLIED_KEY)) || 0; } catch (_e) { /* ignore */ }
      const normalized = pw().assignFreeActive(items, false, freeLimit(), {
        promoteBlocked: previousLimit > 0 && freeLimit() > previousLimit
      });
      const changed = normalized.filter((it, i) =>
        it.free_active !== items[i].free_active
        || Boolean(it.free_archived) !== Boolean(items[i].free_archived));
      for (const it of changed) {
        await upsertItem({ id: it.id, free_active: it.free_active, free_archived: Boolean(it.free_archived) });
      }
      try { localStorage.setItem(FREE_LIMIT_APPLIED_KEY, String(freeLimit())); } catch (_e) { /* ignore */ }
      if (changed.length) items = await getAllItems();
    }

    catalogCache.clear();
    activeListNames.clear();
    currentPendingDocs = [];
    currentCartDocs = [];

    const inventoryList = [];

    items.forEach((item) => {
      const rawName = item.name || item.nome;
      const normName = normalizeStr(rawName);
      if (!normName) return;

      const enriched = {
        ...item,
        id: item.id,
        name: normName,
        nome: normName,
        current_qty: Number(item.current_qty || 0),
        quantidadeAtual: Number(item.current_qty || 0),
        min_qty: Number(item.min_qty || 0),
        quantidadeMinima: Number(item.min_qty || 0),
        list_status: item.list_status || 'inactive',
        noCarrinho: item.list_status === 'in_cart',
        last_unit_price: Number(item.last_unit_price || 0),
        precoPago: Number(item.last_unit_price || 0),
        price_unit_ref: item.price_unit_ref || 'un',
        unidade: item.price_unit_ref || 'un',
        mercadoCarrinho: item.mercadoCarrinho || item.ultimoMercado || '',
        // is_promo (last purchase was on sale) must NOT imply soNaPromo
        // ('only buy on sale' preference); they are independent flags.
        soNaPromo: Boolean(item.soNaPromo),
        is_promo: Boolean(item.is_promo),
        free_active: item.free_active,
        free_archived: Boolean(item.free_archived),
        tipoContagem: item.tipoContagem || DEFAULT_UNIT_LABEL,
        timestamp: item.updated_at || Date.now()
      };

      // Keyed by id, not name: duplicates stay visible.
      catalogCache.set(item.id || normName, enriched);

      // Blocked extras stay in catalog/history (search + blocked section)
      // but never enter the usable shopping list/cart or pantry stock UI.
      if (!isItemUsable(enriched)) return;
      if (enriched.list_status === 'pending') {
        activeListNames.add(normName);
        currentPendingDocs.push(enriched);
      } else if (enriched.list_status === 'in_cart') {
        activeListNames.add(normName);
        currentCartDocs.push(enriched);
      }

      if (enriched.list_status === 'awaiting_storage' || enriched.current_qty > 0 || enriched.min_qty > 0) {
        inventoryList.push(enriched);
      }
    });

    // Why: Alphabetical sorting (A–Z, accent/case insensitive) improves scanning speed on mobile.
    inventoryList.sort(compareItemsAlphabetically);
    currentInventoryDocs = inventoryList;

    currentPendingDocs.sort(compareItemsAlphabetically);
    currentCartDocs.sort(compareItemsAlphabetically);

    renderShoppingAndCart();
    renderPantryInventory();
    renderPaywallTexts();
    maybeShowPaywallOffer();

    if (autocompleteDropdown && !autocompleteDropdown.classList.contains('hidden')) {
      handleSearchInput();
    }
  } catch (err) {
    console.error('[TioDoEstoque] Erro ao carregar dados do IndexedDB:', err);
  }
};

document.addEventListener('DOMContentLoaded', async () => {
  if (pw()) { try { await pw().BillingService.refresh(); } catch (_e) { /* best effort */ } }
  await reloadAppData();
  ensureCheckoutModalDom();
  maybeShowBackupReminder();
});

// =================================================================
// UNIFIED SEARCH & AUTOCOMPLETE
// =================================================================
const handleSearchInput = () => {
  if (!itemNameInput) return;
  const raw = itemNameInput.value;
  const query = normalizeStr(raw);
  const queryNoAccents = stripAccents(raw);

  if (!queryNoAccents) {
    if (clearSearchBtn) clearSearchBtn.classList.add('hidden');
    if (autocompleteDropdown) autocompleteDropdown.classList.add('hidden');
    if (newItemAction) newItemAction.classList.add('hidden');
    return;
  }

  if (clearSearchBtn) clearSearchBtn.classList.remove('hidden');

  const matches = [];
  catalogCache.forEach((prod) => {
    const keyNoAccents = stripAccents(prod.nome || prod.name || '');
    if (!prod.is_deleted && keyNoAccents.includes(queryNoAccents)
        && !dismissedSuggestionNames.has(keyNoAccents)) {
      matches.push(prod);
    }
  });
  matches.sort(compareItemsAlphabetically);

  if (autocompleteDropdown) {
    autocompleteDropdown.innerHTML = '';
    if (matches.length > 0) {
      autocompleteDropdown.classList.remove('hidden');
      matches.forEach((prod) => {
        const normName = normalizeStr(prod.nome);
        const keyNoAccents = stripAccents(normName);
        const alreadyInList = isAlreadyInShoppingList(normName);
        const promoBadge = prod.soNaPromo ? `<span class="badge-promo-only">${escapeHtml(tr('promo_only_badge'))}</span>` : '';
        const blocked = !isItemUsable(prod);
        const blockedBadge = blocked ? `<span class="badge-promo-only">${escapeHtml(tr('blocked_item_badge'))}</span>` : '';

        const div = document.createElement('div');
        div.className = 'suggestion-item';
        div.innerHTML = `
          <div class="suggestion-info">
            <div class="suggestion-title">${escapeHtml(capitalize(prod.nome))} ${promoBadge} ${blockedBadge}</div>
            <div class="suggestion-prices">${buildPriceSummaryHTML(prod)}</div>
          </div>
          <div class="suggestion-actions">
            <button type="button" class="suggestion-dismiss-btn" title="${escapeHtml(tr('dismiss_suggestion_title'))}">${escapeHtml(tr('dismiss_btn'))}</button>
            <button type="button" class="suggestion-edit-btn" title="${escapeHtml(tr('edit_name_btn_title'))}" aria-label="${escapeHtml(tr('edit_name_btn_title'))}">✏️</button>
            <button type="button" class="suggestion-delete-btn" title="${escapeHtml(tr('delete_item_title'))}" aria-label="${escapeHtml(tr('delete_item_aria', { name: capitalize(normName) }))}">🗑️</button>
            ${isUnlocked() ? '' : (blocked
              ? `<button type="button" class="suggestion-activate-btn" title="${escapeHtml(tr('activate_item_title'))}">${escapeHtml(tr('activate_item_btn'))}</button>`
              : `<button type="button" class="suggestion-archive-btn" title="${escapeHtml(tr('archive_item_title'))}">${escapeHtml(tr('archive_item_btn'))}</button>`)}
            ${lastPurchaseOf(prod) && !blocked ? `<button type="button" class="suggestion-add-btn suggestion-quickbuy-btn" title="${escapeHtml(tr('buy_again_title'))}">${escapeHtml(tr('buy_again_btn'))}</button>` : ''}
            <button type="button" class="suggestion-add-btn" ${alreadyInList || blocked ? 'disabled' : ''}>
              ${escapeHtml(blocked ? tr('blocked_item_action') : (alreadyInList ? tr('in_list_short') : tr('add_to_list_btn')))}
            </button>
          </div>
        `;

        div.querySelector('.suggestion-dismiss-btn').addEventListener('click', () => {
          dismissedSuggestionNames.add(keyNoAccents);
          handleSearchInput();
        });

        div.querySelector('.suggestion-edit-btn').addEventListener('click', () => {
          openEditNameModal(normName, prod.id);
        });

        div.querySelector('.suggestion-delete-btn').addEventListener('click', () => {
          deleteCatalogItem(prod);
        });

        const activateBtn = div.querySelector('.suggestion-activate-btn');
        if (activateBtn) activateBtn.addEventListener('click', () => activateCatalogItem(prod));
        const archiveBtn = div.querySelector('.suggestion-archive-btn');
        if (archiveBtn) archiveBtn.addEventListener('click', () => archiveCatalogItem(prod));
        const quickBtn = div.querySelector('.suggestion-quickbuy-btn');
        if (quickBtn) quickBtn.addEventListener('click', () => quickBuyItem(prod));
        const addBtn = div.querySelector('.suggestion-add-btn');
        if (!alreadyInList && !blocked) {
          addBtn.addEventListener('click', () => addItemToShoppingList(normName));
        }

        autocompleteDropdown.appendChild(div);
      });
    } else {
      autocompleteDropdown.classList.add('hidden');
    }
  }

  let exactExists = Boolean(findCatalogItemByName(query));

  if (newItemAction && addNewButton) {
    if (!exactExists) {
      newItemAction.classList.remove('hidden');
      addNewButton.textContent = tr('add_named_btn', { name: raw.trim() });
    } else {
      newItemAction.classList.add('hidden');
    }
  }
};

if (itemNameInput) {
  itemNameInput.addEventListener('input', () => {
    dismissedSuggestionNames.clear();
    handleSearchInput();
  });
  itemNameInput.addEventListener('keyup', handleSearchInput);
  itemNameInput.addEventListener('focus', () => {
    if (itemNameInput.value.trim()) {
      handleSearchInput();
    }
  });
}

if (clearSearchBtn) {
  clearSearchBtn.addEventListener('click', () => {
    dismissedSuggestionNames.clear();
    itemNameInput.value = '';
    handleSearchInput();
    itemNameInput.focus();
  });
}

const addItemToShoppingList = async (normalizedName, isPromoOnlyFlag = false) => {
  const normName = normalizeStr(normalizedName);
  if (!normName || isAlreadyInShoppingList(normName)) return;

  try {
    const existing = findCatalogItemByName(normName);
    if (existing && !(await ensureItemUsable(existing))) return false;
    if (!guardNewCatalogItem(existing)) return false;

    await upsertItem({
      ...(existing || {}),
      id: existing ? existing.id : undefined,
      name: normName,
      free_active: true,
      list_status: 'pending',
      soNaPromo: existing ? Boolean(existing.soNaPromo || isPromoOnlyFlag) : Boolean(isPromoOnlyFlag),
      // Adding to the list says nothing about the last purchase price:
      // preserve is_promo as-is instead of deriving it from the promo flag.
      is_promo: existing ? Boolean(existing.is_promo) : false,
      tipoContagem: existing?.tipoContagem || DEFAULT_UNIT_LABEL,
      is_deleted: false
    });

    dismissedSuggestionNames.delete(stripAccents(normName));
    itemNameInput.value = '';
    if (newItemPromoOnly) newItemPromoOnly.checked = false;
    await reloadAppData();
    handleSearchInput();
  } catch (error) {
    console.error('Erro ao adicionar item:', error);
    alert(tr('err_add_to_list'));
  }
};

if (addNewButton) {
  addNewButton.addEventListener('click', () => {
    const norm = normalizeStr(itemNameInput.value);
    if (norm) {
      addItemToShoppingList(norm, newItemPromoOnly ? newItemPromoOnly.checked : false);
    }
  });
}

// =================================================================
// SHOPPING LIST & CART RENDERING
// =================================================================
const renderShoppingAndCart = () => {
  if (!shoppingListUI) return;
  shoppingListUI.innerHTML = '';
  if (pendingCountUI) pendingCountUI.textContent = currentPendingDocs.length;

  if (currentPendingDocs.length === 0 && currentCartDocs.length === 0) {
    const emptyLi = document.createElement('li');
    emptyLi.className = 'pantry-empty-state list-empty-state';
    if (catalogCache.size === 0) {
      const title = document.createElement('strong');
      title.textContent = tr('onboarding_list_title');
      const body = document.createElement('div');
      body.textContent = tr('onboarding_list_body');
      emptyLi.appendChild(title);
      emptyLi.appendChild(body);
    } else {
      emptyLi.textContent = tr('list_empty_hint');
    }
    shoppingListUI.appendChild(emptyLi);
  }

  currentPendingDocs.forEach((item) => {
    const normName = normalizeStr(item.nome);
    const prod = catalogItems().find((it) => it.id === item.id) || item;
    const isPromoOnly = prod?.soNaPromo === true;

    const li = document.createElement('li');
    li.className = `shopping-item ${isPromoOnly ? 'promo-alert' : ''}`;

    li.innerHTML = `
      <div class="item-top-row">
        <div>
          <span class="item-name">${escapeHtml(capitalize(item.nome))}</span>
          ${isPromoOnly ? `<span class="badge-promo-only">${escapeHtml(tr('promo_only_badge'))}</span>` : ''}
        </div>
        <div class="item-row-actions">
          <button type="button" class="edit-item-btn" title="${escapeHtml(tr('edit_name_short_title'))}" aria-label="${escapeHtml(tr('edit_name_short_title'))}">✏️</button>
          <button type="button" class="delete-catalog-btn" title="${escapeHtml(tr('delete_item_title'))}" aria-label="${escapeHtml(tr('delete_item_aria', { name: capitalize(item.nome) }))}">${escapeHtml(tr('delete_catalog_btn_short'))}</button>
          <button type="button" class="delete-item-btn" title="${escapeHtml(tr('remove_from_list_title'))}" aria-label="${escapeHtml(tr('remove_from_list_aria', { name: capitalize(item.nome) }))}">${escapeHtml(tr('remove_from_list_btn'))}</button>
        </div>
      </div>
      <div class="price-hint">${buildPriceSummaryHTML(prod)}</div>
      ${lastPurchaseOf(prod) ? `<button type="button" class="buy-button quick-buy-button" title="${escapeHtml(tr('buy_again_title'))}">${escapeHtml(tr('buy_again_btn'))}</button>
      <button type="button" class="secondary-btn edit-buy-button">${escapeHtml(tr('buy_edit_btn'))}</button>`
        : `<button type="button" class="buy-button">${escapeHtml(tr('buy_btn'))}</button>`}
    `;

    li.querySelector('.edit-item-btn').addEventListener('click', () => {
      openEditNameModal(normName, item.id);
    });

    li.querySelector('.delete-item-btn').addEventListener('click', async () => {
      if (!window.confirm(tr('remove_from_list_confirm', { name: capitalize(item.nome) }))) return;
      const nextStatus = item.current_qty > 0 ? 'awaiting_storage' : 'inactive';
      await updateItemStatus(item.id, nextStatus);
      await reloadAppData();
    });

    li.querySelector('.delete-catalog-btn').addEventListener('click', () => deleteCatalogItem(prod));
    const quickBuyBtn = li.querySelector('.quick-buy-button');
    if (quickBuyBtn) {
      quickBuyBtn.addEventListener('click', () => quickBuyItem(prod));
      li.querySelector('.edit-buy-button').addEventListener('click', () => openBuyModal(item.id, normName));
    } else {
      li.querySelector('.buy-button').addEventListener('click', () => openBuyModal(item.id, normName));
    }

    shoppingListUI.appendChild(li);
  });

  if (cartListUI) cartListUI.innerHTML = '';
  if (cartCountUI) cartCountUI.textContent = currentCartDocs.length;

  if (cartSection) {
    if (currentCartDocs.length > 0) {
      cartSection.classList.remove('hidden');
    } else {
      cartSection.classList.add('hidden');
    }
  }

  currentCartDocs.forEach((item) => {
    const marketLabel = item.mercadoCarrinho ? ` • ${escapeHtml(item.mercadoCarrinho)}` : '';

    const li = document.createElement('li');
    li.className = 'cart-item';
    li.innerHTML = `
      <div class="cart-item-info">
        <span class="cart-item-name">${escapeHtml(capitalize(item.nome))}</span>
        <span class="cart-item-detail">${escapeHtml(tr('in_cart_detail'))}${marketLabel}</span>
      </div>
      <button type="button" class="undo-btn">${escapeHtml(tr('undo_btn'))}</button>
    `;

    li.querySelector('.undo-btn').addEventListener('click', async () => {
      await runOnce(`undo:${item.id}`, async () => {
        const snap = item.cartUndoSnapshot && typeof item.cartUndoSnapshot === 'object'
          ? item.cartUndoSnapshot
          : null;
        if (snap) {
          // Undo also rolls back the price/market recorded by "Comprei!".
          await upsertItem({
            id: item.id,
            list_status: 'pending',
            precoCarrinho: null,
            mercadoCarrinho: '',
            cartUndoSnapshot: null,
            ultimoPreco: snap.ultimoPreco ?? null,
            ultimoPrecoUnitario: snap.ultimoPrecoUnitario ?? null,
            ultimoMercado: snap.ultimoMercado ?? '',
            dataUltimaCompra: snap.dataUltimaCompra ?? null,
            ultimaCompraEmPromo: Boolean(snap.ultimaCompraEmPromo),
            last_unit_price: Number(snap.last_unit_price) || 0,
            price_unit_ref: snap.price_unit_ref || 'un',
            baseLabel: snap.baseLabel || snap.price_unit_ref || 'un',
            ultimaMedidaQtd: snap.ultimaMedidaQtd ?? null,
            ultimaMedidaUnidade: snap.ultimaMedidaUnidade || 'un',
            melhorPrecoPromo: snap.melhorPrecoPromo ?? null,
            melhorUnitPromo: snap.melhorUnitPromo ?? null,
            melhorMercadoPromo: snap.melhorMercadoPromo ?? '',
            melhorPrecoNormal: snap.melhorPrecoNormal ?? null,
            melhorUnitNormal: snap.melhorUnitNormal ?? null,
            melhorMercadoNormal: snap.melhorMercadoNormal ?? '',
            soNaPromo: Boolean(snap.soNaPromo),
            is_promo: Boolean(snap.is_promo)
          });
        } else {
          await updateItemStatus(item.id, 'pending');
        }
        await reloadAppData();
      });
    });

    if (cartListUI) cartListUI.appendChild(li);
  });
};

// =================================================================
// RECEIPT REVIEW & IMPORT (editable check -> pantry, decision 2026-12-31:
// "Scanner confere e manda pra despensa")
// =================================================================
const IMPORTED_RECEIPTS_KEY = 'tio_do_estoque_imported_receipts';
let receiptReviewState = null; // { items, mercado, fingerprint, imported }

/** Fingerprints are stored hashed only; old clear entries migrate on read. */
const normalizeReceiptFingerprint = (fingerprint) => {
  const value = String(fingerprint || '').trim();
  if (!value) return '';
  const clearNfce = value.match(/^nfce:(\d{44})$/);
  if (clearNfce && window.NfceReader && window.NfceReader.fingerprintForChave) {
    return window.NfceReader.fingerprintForChave(clearNfce[1]);
  }
  if (/^(nfce|receipt):hash:v1:[0-9a-f]{16,}$/i.test(value)) return value.toLowerCase();
  if (window.ScannerCamera && window.ScannerCamera.hashString) {
    return 'receipt:hash:v1:' + window.ScannerCamera.hashString(value);
  }
  return value;
};

const getImportedReceiptFingerprints = () => {
  try {
    const parsed = JSON.parse(localStorage.getItem(IMPORTED_RECEIPTS_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    const normalized = Array.from(new Set(
      parsed.map(normalizeReceiptFingerprint).filter(Boolean)));
    if (JSON.stringify(normalized) !== JSON.stringify(parsed)) {
      try { localStorage.setItem(IMPORTED_RECEIPTS_KEY, JSON.stringify(normalized.slice(-50))); }
      catch (_e) { /* best effort migration */ }
    }
    return normalized;
  } catch (_e) { return []; }
};

const rememberImportedReceipt = (fingerprint) => {
  const normalized = normalizeReceiptFingerprint(fingerprint);
  if (!normalized) return;
  try {
    const list = getImportedReceiptFingerprints().filter((f) => f !== normalized);
    list.push(normalized);
    localStorage.setItem(IMPORTED_RECEIPTS_KEY, JSON.stringify(list.slice(-50)));
  } catch (_e) { /* best effort */ }
};

/** Imports reviewed receipt rows into the pantry (sums stock, creates missing). */
const importReceiptToPantry = async (reviewItems, marketName) => {
  const catalog = Array.from(catalogCache.values());
  const fullPlan = window.ScannerCamera.buildReceiptImportPlan(reviewItems, catalog);
  // Free tier (incl. free NFC-e reading in the Brazil market): active
  // matched items always sum stock. New items and blocked matched items
  // need a free ACTIVE slot (per-market limit); the rest is reported as
  // skipped — blocked items stay visible, never silently used.
  let plan = fullPlan;
  let skipped = 0;
  if (!isUnlocked() && pw()) {
    let slots = pw().remainingFreeSlots(activeCount(), false);
    plan = [];
    [...fullPlan].sort((a, b) => Number(a.isNew) - Number(b.isNew)).forEach((op) => {
      const existing = op.existingId ? catalog.find((c) => c.id === op.existingId) : null;
      const needsSlot = op.isNew || (existing && !isItemUsable(existing));
      if (!needsSlot) { plan.push(op); return; }
      if (slots > 0) { slots -= 1; plan.push(op); } else { skipped += 1; }
    });
  }
  if (plan.length === 0) return { count: 0, skipped };
  const cleanMarket = (marketName || '').trim();
  if (cleanMarket) saveStoredMarket(cleanMarket);
  const now = Date.now();
  for (const op of plan) {
    const existing = op.existingId ? catalog.find((c) => c.id === op.existingId) : null;
    const payload = {
      ...(existing || {}),
      id: op.existingId || undefined,
      name: op.nome,
      current_qty: op.nextQty,
      list_status: 'awaiting_storage',
      free_active: true,
      local: (existing && existing.local) || op.localSugerido || DEFAULT_PANTRY_LOCATION,
      tipoContagem: (existing && existing.tipoContagem) || DEFAULT_UNIT_LABEL,
      is_deleted: false,
      cartUndoSnapshot: null,
      precoCarrinho: null,
      mercadoCarrinho: ''
    };
    if (op.precoUnitario) {
      payload.ultimoPreco = op.precoUnitario;
      payload.ultimoPrecoUnitario = op.precoUnitario;
      payload.last_unit_price = op.precoUnitario;
      payload.price_unit_ref = 'un';
      payload.baseLabel = 'un';
      payload.dataUltimaCompra = now;
      if (cleanMarket) payload.ultimoMercado = cleanMarket;
      const bestNormal = existing && Number(existing.melhorUnitNormal) > 0 ? Number(existing.melhorUnitNormal) : Infinity;
      if (op.precoUnitario < bestNormal) {
        payload.melhorPrecoNormal = op.precoUnitario;
        payload.melhorUnitNormal = op.precoUnitario;
        if (cleanMarket) payload.melhorMercadoNormal = cleanMarket;
      }
    } else if (cleanMarket && !payload.ultimoMercado) {
      payload.ultimoMercado = cleanMarket;
    }
    await upsertItem(payload);
  }
  await reloadAppData();
  return { count: plan.length, skipped };
};

const renderReceiptReviewPanel = (containerEl, onDone) => {
  if (!containerEl || !receiptReviewState) return;
  const { items, mercado } = receiptReviewState;
  containerEl.innerHTML = '';

  const title = document.createElement('div');
  title.style.cssText = 'font-size:0.85rem;font-weight:700;color:#334155;margin-top:6px;';
  title.textContent = tr('receipt_review_title');
  containerEl.appendChild(title);

  const hint = document.createElement('div');
  hint.style.cssText = 'font-size:0.8rem;color:#64748b;margin:2px 0 8px;';
  hint.textContent = tr('receipt_review_hint');
  containerEl.appendChild(hint);

  const marketRow = document.createElement('label');
  marketRow.style.cssText = 'display:flex;gap:8px;align-items:center;font-size:0.85rem;margin-bottom:8px;';
  marketRow.textContent = tr('receipt_market_label');
  const marketInput = document.createElement('input');
  marketInput.type = 'text';
  marketInput.className = 'receipt-market-input';
  marketInput.value = mercado || '';
  marketInput.style.cssText = 'flex:1;min-width:0;padding:6px 8px;';
  marketRow.appendChild(marketInput);
  containerEl.appendChild(marketRow);

  const listEl = document.createElement('ul');
  listEl.style.cssText = 'list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:6px;';
  items.forEach((item, idx) => {
    const li = document.createElement('li');
    li.className = 'receipt-review-row';
    li.dataset.index = String(idx);
    li.style.cssText = 'display:flex;gap:6px;align-items:center;';
    const badge = item.estoqueDocId || item.aguardandoDocId ? tr('receipt_matched_badge') : tr('receipt_new_badge');
    li.innerHTML = `
      <input type="text" class="receipt-name-input" value="${escapeHtml(capitalize(item.nome))}" aria-label="${escapeHtml(tr('receipt_name_label'))}" style="flex:1;min-width:0;padding:6px 8px;">
      <input type="number" class="receipt-qty-input" min="0" step="1" inputmode="numeric" value="${escapeHtml(item.quantidadeComprada)}" aria-label="${escapeHtml(tr('receipt_qty_label'))}" style="width:56px;padding:6px;">
      <input type="number" class="receipt-price-input" min="0" step="0.01" inputmode="decimal" value="${item.precoUnitario ? escapeHtml(Number(item.precoUnitario).toFixed(2)) : ''}" placeholder="$" aria-label="${escapeHtml(tr('receipt_price_label'))}" style="width:76px;padding:6px;">
      <span style="font-size:0.72rem;color:#64748b;white-space:nowrap;">${escapeHtml(badge)}</span>
      <button type="button" class="receipt-remove-btn secondary-btn" aria-label="${escapeHtml(tr('receipt_remove_item'))}" title="${escapeHtml(tr('receipt_remove_item'))}">✕</button>
    `;
    li.querySelector('.receipt-remove-btn').addEventListener('click', () => {
      items[idx].removido = true;
      li.remove();
    });
    listEl.appendChild(li);
  });
  containerEl.appendChild(listEl);

  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'button';
  confirmBtn.className = 'confirm-btn receipt-import-btn';
  confirmBtn.style.cssText = 'margin-top:10px;width:100%;';
  confirmBtn.textContent = tr('receipt_import_btn');
  confirmBtn.addEventListener('click', async () => {
    if (!receiptReviewState || receiptReviewState.imported) return;
    // Read edited values back into the review state.
    listEl.querySelectorAll('.receipt-review-row').forEach((row) => {
      const item = items[Number(row.dataset.index)];
      if (!item) return;
      item.nome = normalizeStr(row.querySelector('.receipt-name-input').value);
      item.quantidadeComprada = parseNonNegativeInt(row.querySelector('.receipt-qty-input').value, 0);
      const price = parseFloat(row.querySelector('.receipt-price-input').value);
      item.precoUnitario = Number.isFinite(price) && price > 0 ? price : null;
    });
    const active = items.filter((i) => !i.removido && i.nome && i.quantidadeComprada > 0);
    if (active.length === 0) {
      if (onDone) onDone(tr('receipt_import_empty'), true);
      return;
    }
    const fingerprint = receiptReviewState.fingerprint;
    if (fingerprint && getImportedReceiptFingerprints()
        .includes(normalizeReceiptFingerprint(fingerprint))
        && !window.confirm(tr('receipt_import_dup'))) {
      return;
    }
    confirmBtn.disabled = true;
    confirmBtn.textContent = tr('receipt_importing');
    // runOnce + imported flag: double-tap / double import cannot sum twice.
    const ran = await runOnce('receipt-import', async () => {
      try {
        const result = await importReceiptToPantry(active, marketInput.value);
        const count = result && typeof result === 'object' ? result.count : result;
        const skipped = result && typeof result === 'object' ? result.skipped : 0;
        receiptReviewState.imported = true;
        rememberImportedReceipt(fingerprint);
        containerEl.innerHTML = '';
        containerEl.classList.add('hidden');
        if (onDone) {
          onDone(skipped > 0
            ? tr('receipt_import_partial', { count, skipped })
            : tr('receipt_import_ok', { count }), false, true);
        }
        if (skipped > 0) openPaywall();
      } catch (err) {
        console.error('[Scanner] Erro ao importar recibo:', err);
        confirmBtn.disabled = false;
        confirmBtn.textContent = tr('receipt_import_btn');
        if (onDone) onDone(tr('receipt_import_err'), true);
      }
    });
    if (!ran) {
      confirmBtn.disabled = false;
      confirmBtn.textContent = tr('receipt_import_btn');
    }
  });
  containerEl.appendChild(confirmBtn);
  containerEl.classList.remove('hidden');
};


// =================================================================
// NFC-E READER (mercado Brasil): QR/chave -> SEFAZ -> mesma conferencia do
// scanner. Gratis no basico; visivel pelo MERCADO, em qualquer idioma.
// =================================================================
let nfceStream = null;
let nfceScanTimer = null;

const stopNfceCamera = () => {
  if (nfceScanTimer) { clearInterval(nfceScanTimer); nfceScanTimer = null; }
  if (nfceStream) {
    nfceStream.getTracks().forEach((track) => track.stop());
    nfceStream = null;
  }
  const video = document.getElementById('nfceVideo');
  if (video) { video.srcObject = null; video.classList.add('hidden'); }
  const qrBtn = document.getElementById('nfceQrBtn');
  if (qrBtn) qrBtn.textContent = tr('nfce_qr_btn');
};

const setNfceStatus = (msg, isError = false) => {
  const el = document.getElementById('nfceStatus');
  if (!el) return;
  el.textContent = msg || '';
  el.style.color = isError ? '#b91c1c' : '#0f766e';
  el.classList.toggle('hidden', !msg);
};

const nfceErrorMessage = (err) => {
  const code = err && err.code;
  if (code === 'unsupported_uf') {
    const uf = (String(err.message || '').match(/\b[A-Z]{2}\b/) || [''])[0];
    return tr('nfce_err_unsupported', { uf });
  }
  if (code === 'manual_uf') {
    const uf = (String(err.message || '').match(/\b[A-Z]{2}\b/) || [''])[0];
    return tr('nfce_err_manual', { uf });
  }
  if (code === 'cors_or_network') return tr('nfce_err_cors');
  return tr('nfce_err_generic', { error: (err && err.message) || code || '' });
};

const consultNfce = async (input) => {
  if (!window.NfceReader) { setNfceStatus(tr('scanner_module_missing'), true); return; }
  const consultBtn = document.getElementById('nfceConsultBtn');
  if (consultBtn) consultBtn.disabled = true;
  setNfceStatus(tr('nfce_reading'));
  try {
    const result = await window.NfceReader.consultarCupom(input);
    const staging = window.ScannerCamera.mergeReceiptWithCart(
      result.itens, [], Array.from(catalogCache.values())
    ).filter((st) => st.origem === 'recibo_ocr');
    receiptReviewState = {
      items: staging,
      mercado: result.mercadoDetectado || '',
      fingerprint: result.fingerprint, // hashed NFC-e fingerprint, never the clear key
      imported: false
    };
    const reviewBox = document.getElementById('nfceReviewBox');
    renderReceiptReviewPanel(reviewBox, (msg, isError) => setNfceStatus(msg, isError));
    setNfceStatus(tr('nfce_read_ok', { count: result.itens.length }));
  } catch (err) {
    console.error('[NFC-e] Erro ao consultar cupom:', err);
    setNfceStatus(nfceErrorMessage(err), true);
  } finally {
    if (consultBtn) consultBtn.disabled = false;
  }
};

const startNfceCamera = async () => {
  const video = document.getElementById('nfceVideo');
  const qrBtn = document.getElementById('nfceQrBtn');
  if (nfceStream) { stopNfceCamera(); return; }
  if (!('BarcodeDetector' in window) || !navigator.mediaDevices
      || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    setNfceStatus(tr('nfce_camera_unsupported'), true);
    return;
  }
  try {
    const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    nfceStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment' }, audio: false
    });
    if (video) {
      video.srcObject = nfceStream;
      video.classList.remove('hidden');
      await video.play();
    }
    if (qrBtn) qrBtn.textContent = tr('nfce_stop_btn');
    nfceScanTimer = setInterval(async () => {
      if (!video || video.readyState < 2) return;
      try {
        const codes = await detector.detect(video);
        const raw = codes && codes[0] && codes[0].rawValue;
        if (raw) {
          stopNfceCamera();
          const input = document.getElementById('nfceInput');
          if (input) input.value = raw;
          await consultNfce(raw);
        }
      } catch (_e) { /* frame sem QR: segue tentando */ }
    }, 350);
  } catch (_err) {
    stopNfceCamera();
    setNfceStatus(tr('nfce_camera_denied'), true);
  }
};

const renderNfceVisibility = () => {
  const panel = document.getElementById('nfcePanel');
  if (!panel) return;
  const isBr = window.I18N && window.I18N.isBrazilMarket && window.I18N.isBrazilMarket();
  panel.classList.toggle('hidden', !isBr);
  if (!isBr) stopNfceCamera();
};

const bindNfceUi = () => {
  const qrBtn = document.getElementById('nfceQrBtn');
  if (qrBtn && !qrBtn.dataset.bound) {
    qrBtn.dataset.bound = 'true';
    qrBtn.addEventListener('click', startNfceCamera);
  }
  const consultBtn = document.getElementById('nfceConsultBtn');
  const input = document.getElementById('nfceInput');
  if (consultBtn && !consultBtn.dataset.bound) {
    consultBtn.dataset.bound = 'true';
    consultBtn.addEventListener('click', () => consultNfce(input ? input.value : ''));
  }
  renderNfceVisibility();
};
bindNfceUi();

// =================================================================
// CHECKOUT MODAL: CONFIRM UNITS & BYOK RECEIPT SCANNER
// =================================================================
const ensureCheckoutModalDom = () => {
  const modal = document.getElementById('checkoutModal');
  if (!modal) {
    return { modal: null, list: null, form: null };
  }

  const list = modal.querySelector('#checkoutItemsList');
  const form = modal.querySelector('#checkoutForm');
  const closeBtn = modal.querySelector('#closeCheckoutModalBtn');
  const cancelBtn = modal.querySelector('#cancelCheckoutModalBtn');

  // Scanner & BYOK elements
  const scanReceiptBtn = modal.querySelector('#scanReceiptBtn');
  const toggleByokKeyBtn = modal.querySelector('#toggleByokKeyBtn');
  const byokKeyPanel = modal.querySelector('#byokKeyPanel');
  const byokApiKeyInput = modal.querySelector('#byokApiKeyInput');
  const saveByokKeyBtn = modal.querySelector('#saveByokKeyBtn');
  const receiptFileInput = modal.querySelector('#receiptFileInput');
  const receiptScannerStatus = modal.querySelector('#receiptScannerStatus');

  let reconciliationBox = modal.querySelector('#receiptReconciliationBox');
  if (!reconciliationBox && form) {
    reconciliationBox = document.createElement('div');
    reconciliationBox.id = 'receiptReconciliationBox';
    reconciliationBox.className = 'hidden';
    reconciliationBox.style.marginBottom = '12px';
    form.parentNode.insertBefore(reconciliationBox, form);
  }

  const setScannerStatus = (msg, isError = false) => {
    if (!receiptScannerStatus) return;
    receiptScannerStatus.textContent = msg;
    receiptScannerStatus.style.color = isError ? '#b91c1c' : '#0f766e';
    receiptScannerStatus.classList.remove('hidden');
  };

  const closeFn = () => modal.classList.add('hidden');
  if (closeBtn && !closeBtn.dataset.bound) {
    closeBtn.dataset.bound = 'true';
    closeBtn.addEventListener('click', closeFn);
  }
  if (cancelBtn && !cancelBtn.dataset.bound) {
    cancelBtn.dataset.bound = 'true';
    cancelBtn.addEventListener('click', closeFn);
  }

  if (toggleByokKeyBtn && byokKeyPanel && !toggleByokKeyBtn.dataset.bound) {
    toggleByokKeyBtn.dataset.bound = 'true';
    toggleByokKeyBtn.addEventListener('click', () => {
      if (!isUnlocked()) { openPaywall(); return; }
      const willOpen = byokKeyPanel.classList.contains('hidden');
      byokKeyPanel.classList.toggle('hidden', !willOpen);
      toggleByokKeyBtn.setAttribute('aria-expanded', String(willOpen));
      if (willOpen && byokApiKeyInput && window.ScannerCamera) {
        byokApiKeyInput.value = window.ScannerCamera.getApiKey() || '';
        byokApiKeyInput.focus();
      }
    });
  }

  if (saveByokKeyBtn && byokApiKeyInput && !saveByokKeyBtn.dataset.bound) {
    saveByokKeyBtn.dataset.bound = 'true';
    saveByokKeyBtn.addEventListener('click', () => {
      if (!window.ScannerCamera) {
        setScannerStatus(tr('scanner_module_missing'), true);
        return;
      }
      const key = byokApiKeyInput.value.trim();
      window.ScannerCamera.saveApiKey(key);
      if (key) {
        setScannerStatus(tr('scanner_key_saved'));
        if (byokKeyPanel) byokKeyPanel.classList.add('hidden');
        if (toggleByokKeyBtn) toggleByokKeyBtn.setAttribute('aria-expanded', 'false');
      } else {
        setScannerStatus(tr('scanner_key_removed'));
      }
    });
  }

  if (scanReceiptBtn && receiptFileInput && !scanReceiptBtn.dataset.bound) {
    scanReceiptBtn.dataset.bound = 'true';
    scanReceiptBtn.addEventListener('click', () => {
      if (!isUnlocked()) { openPaywall(); return; }
      if (!window.ScannerCamera) {
        setScannerStatus(tr('scanner_module_not_found'), true);
        return;
      }
      const existingKey = window.ScannerCamera.getApiKey();
      if (!existingKey) {
        if (byokKeyPanel) byokKeyPanel.classList.remove('hidden');
        if (toggleByokKeyBtn) toggleByokKeyBtn.setAttribute('aria-expanded', 'true');
        if (byokApiKeyInput) byokApiKeyInput.focus();
        setScannerStatus(tr('scanner_key_configure_first'), true);
        return;
      }
      receiptFileInput.value = '';
      receiptFileInput.click();
    });
  }

  if (receiptFileInput && !receiptFileInput.dataset.bound) {
    receiptFileInput.dataset.bound = 'true';
    receiptFileInput.addEventListener('change', async (e) => {
      const file = e.target && e.target.files && e.target.files[0];
      if (!file || !window.ScannerCamera) return;

      if (scanReceiptBtn) scanReceiptBtn.disabled = true;
      setScannerStatus(tr('scanner_reading'));

      try {
        const result = await window.ScannerCamera.processReceiptImage(file);
        const receiptItems = Array.isArray(result && result.itens) ? result.itens : [];

        // Compare receipt items against current cart (and pending list if cart is empty).
        const expectedList = currentCartDocs.length > 0 ? currentCartDocs : currentPendingDocs;
        const staging = window.ScannerCamera.mergeReceiptWithCart(
          receiptItems,
          expectedList,
          Array.from(catalogCache.values())
        ).filter((st) => st.origem === 'recibo_ocr');

        receiptReviewState = {
          items: staging,
          mercado: (result && result.mercadoDetectado) || '',
          fingerprint: window.ScannerCamera.receiptFingerprint(result),
          imported: false
        };
        renderReceiptReviewPanel(reconciliationBox, (msg, isError, done) => {
          setScannerStatus(msg, isError);
          if (done) {
            receiptReviewState = null;
            // Imported items left the cart/list: close so checkout rows
            // cannot be submitted again and double-count stock.
            closeFn();
          }
        });

        setScannerStatus(tr('scanner_read_ok', { count: receiptItems.length }));
      } catch (err) {
        console.error('[Scanner] Erro ao processar recibo:', err);
        setScannerStatus(tr('scanner_read_err', { error: err && err.message ? err.message : tr('scanner_read_failed') }), true);
      } finally {
        if (scanReceiptBtn) scanReceiptBtn.disabled = false;
        receiptFileInput.value = '';
      }
    });
  }

  if (form && !form.dataset.bound) {
    form.dataset.bound = 'true';
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      // Idempotency: a double-tap must not add stock twice.
      await runOnce('checkout', async () => {
      const submitBtn = form.querySelector('button[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      if (currentCartDocs.length === 0) {
        if (submitBtn) submitBtn.disabled = false;
        closeFn();
        return;
      }

      const qtyByCartId = new Map();
      if (list) {
        list.querySelectorAll('.checkout-qty-input').forEach((input) => {
          qtyByCartId.set(input.dataset.cartId, parseNonNegativeInt(input.value, 0));
        });
      }

      try {
        for (const cartItem of currentCartDocs) {
          const unitsBought = qtyByCartId.has(cartItem.id)
            ? qtyByCartId.get(cartItem.id)
            : 1;
          const nextStockQty = parseNonNegativeInt(cartItem.current_qty, 0) + unitsBought;

          await upsertItem({
            id: cartItem.id,
            name: normalizeStr(cartItem.nome),
            current_qty: nextStockQty,
            list_status: nextStockQty > 0 ? 'awaiting_storage' : 'inactive',
            tipoContagem: cartItem.tipoContagem || DEFAULT_UNIT_LABEL,
            cartUndoSnapshot: null,
            precoCarrinho: null,
            mercadoCarrinho: ''
          });
        }

        await reloadAppData();
        closeFn();
      } catch (error) {
        console.error('Erro ao efetivar compra e atualizar despensa:', error);
        alert(tr('err_store_pantry'));
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
      });
    });
  }

  return { modal, list, form, reconciliationBox };
};

const openCheckoutModal = () => {
  if (currentCartDocs.length === 0) return;

  const { modal, list, reconciliationBox } = ensureCheckoutModalDom();
  if (!modal || !list) return;

  receiptReviewState = null;
  if (reconciliationBox) {
    reconciliationBox.innerHTML = '';
    reconciliationBox.classList.add('hidden');
  }

  list.innerHTML = '';

  currentCartDocs.forEach((cartItem) => {
    const normName = normalizeStr(cartItem.nome);
    const unitLabel = cartItem.tipoContagem || DEFAULT_UNIT_LABEL;
    const defaultUnits = parseNonNegativeInt(cartItem.unidadesCompradas, 1) || 1;

    const li = document.createElement('li');
    li.className = 'checkout-item-row';
    li.innerHTML = `
      <div class="checkout-item-meta">
        <span class="checkout-item-name">${escapeHtml(capitalize(normName))}</span>
        <span class="checkout-item-unit">${escapeHtml(displayUnitLabel(unitLabel))}</span>
      </div>
      <div class="pantry-stepper">
        <button type="button" class="secondary-btn checkout-step-btn" data-delta="-1" aria-label="${escapeHtml(tr('decrease_units_aria', { name: capitalize(normName) }))}">−</button>
        <input
          type="number"
          class="checkout-qty-input"
          data-cart-id="${escapeHtml(cartItem.id)}"
          min="0"
          step="1"
          value="${defaultUnits}"
          inputmode="numeric"
          required
        >
        <button type="button" class="secondary-btn checkout-step-btn" data-delta="1" aria-label="${escapeHtml(tr('increase_units_aria', { name: capitalize(normName) }))}">+</button>
      </div>
    `;

    const qtyInput = li.querySelector('.checkout-qty-input');
    li.querySelectorAll('.checkout-step-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const delta = parseInt(btn.dataset.delta, 10) || 0;
        const currentVal = parseNonNegativeInt(qtyInput.value, 1);
        qtyInput.value = String(Math.max(0, currentVal + delta));
      });
    });

    list.appendChild(li);
  });

  modal.classList.remove('hidden');
};

if (finishShoppingBtn) {
  finishShoppingBtn.addEventListener('click', openCheckoutModal);
}

// =================================================================
// PRODUCT NAME EDIT & MERGE MODAL
// =================================================================
const openEditNameModal = (oldNormName, listDocId = '') => {
  if (!editNameModal) return;
  editOldNameInput.value = oldNormName;
  editListDocIdInput.value = listDocId;
  editNewNameInput.value = capitalize(oldNormName);
  if (editMergeHint) editMergeHint.classList.add('hidden');
  editNameModal.classList.remove('hidden');
  editNewNameInput.focus();
  editNewNameInput.select();
};

const closeEditNameModal = () => {
  if (editNameModal) editNameModal.classList.add('hidden');
};

if (closeEditModalBtn) closeEditModalBtn.addEventListener('click', closeEditNameModal);
if (cancelEditModalBtn) cancelEditModalBtn.addEventListener('click', closeEditNameModal);

if (editNewNameInput) {
  editNewNameInput.addEventListener('input', () => {
    const oldNorm = normalizeStr(editOldNameInput.value);
    const newNorm = normalizeStr(editNewNameInput.value);

    if (editMergeHint) {
      if (newNorm && newNorm !== oldNorm && findCatalogItemByName(newNorm)) {
        editMergeHint.textContent = tr('merge_hint', { name: capitalize(newNorm) });
        editMergeHint.classList.remove('hidden');
      } else {
        editMergeHint.classList.add('hidden');
      }
    }
  });
}

if (editNameForm) {
  editNameForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    await runOnce('editName', async () => {

    const oldNorm = normalizeStr(editOldNameInput.value);
    const newNorm = normalizeStr(editNewNameInput.value);

    if (!newNorm || newNorm === oldNorm) {
      closeEditNameModal();
      return;
    }

    try {
      const oldProd = catalogItems().find((it) => it.id === editListDocIdInput.value)
        || findCatalogItemByName(oldNorm);
      const targetProd = findCatalogItemByName(newNorm);

      if (oldProd && targetProd && oldProd.id !== targetProd.id) {
        const mergedData = { ...targetProd };

        const oldBestPromo = oldProd.melhorUnitPromo || Infinity;
        const targetBestPromo = targetProd.melhorUnitPromo || Infinity;
        if (oldBestPromo < targetBestPromo) {
          mergedData.melhorPrecoPromo = oldProd.melhorPrecoPromo;
          mergedData.melhorUnitPromo = oldProd.melhorUnitPromo;
          mergedData.melhorMercadoPromo = oldProd.melhorMercadoPromo;
        }

        const oldBestNormal = oldProd.melhorUnitNormal || Infinity;
        const targetBestNormal = targetProd.melhorUnitNormal || Infinity;
        if (oldBestNormal < targetBestNormal) {
          mergedData.melhorPrecoNormal = oldProd.melhorPrecoNormal;
          mergedData.melhorUnitNormal = oldProd.melhorUnitNormal;
          mergedData.melhorMercadoNormal = oldProd.melhorMercadoNormal;
        }

        if (!mergedData.ultimoPreco && oldProd.ultimoPreco) {
          mergedData.ultimoPreco = oldProd.ultimoPreco;
          mergedData.ultimoMercado = oldProd.ultimoMercado;
          mergedData.dataUltimaCompra = oldProd.dataUltimaCompra;
        }

        mergedData.free_active = isUnlocked() || isItemUsable(oldProd) || isItemUsable(targetProd);
        if (oldProd.soNaPromo) mergedData.soNaPromo = true;
        mergedData.is_promo = Boolean(oldProd.is_promo || targetProd.is_promo);
        mergedData.current_qty = parseNonNegativeInt(targetProd.current_qty, 0) + parseNonNegativeInt(oldProd.current_qty, 0);
        if (oldProd.list_status === 'pending' || oldProd.list_status === 'in_cart') {
          mergedData.list_status = oldProd.list_status;
        }

        await upsertItem(mergedData);
        await deleteItemLogical(oldProd.id);
      } else if (oldProd) {
        await upsertItem({
          id: oldProd.id,
          name: newNorm
        });
      }

      await reloadAppData();
      closeEditNameModal();
    } catch (error) {
      console.error('Erro ao renomear produto:', error);
      alert(tr('err_rename_save'));
    }
    });
  });
}

// =================================================================
// PURCHASE MODAL (MARK AS IN CART WITHOUT MUTATING STOCK YET)
// =================================================================
const loadMarketsDropdown = async () => {
  const marketsSet = new Set(getStoredMarkets());
  catalogCache.forEach((item) => {
    if (item.ultimoMercado) marketsSet.add(item.ultimoMercado);
    if (item.melhorMercadoPromo) marketsSet.add(item.melhorMercadoPromo);
    if (item.melhorMercadoNormal) marketsSet.add(item.melhorMercadoNormal);
  });

  const markets = Array.from(marketsSet).sort((a, b) => a.localeCompare(b, (window.I18N && window.I18N.getLanguageLocale ? window.I18N.getLanguageLocale() : 'pt-BR'), { sensitivity: 'base' }));

  modalMarketSelect.innerHTML = '';
  const placeholderOpt = document.createElement('option');
  placeholderOpt.value = '';
  placeholderOpt.textContent = tr('market_select_placeholder');
  modalMarketSelect.appendChild(placeholderOpt);

  markets.forEach((m) => {
    const opt = document.createElement('option');
    opt.value = m;
    opt.textContent = m;
    modalMarketSelect.appendChild(opt);
  });

  const newOpt = document.createElement('option');
  newOpt.value = '__NEW__';
  newOpt.textContent = tr('market_new_option');
  modalMarketSelect.appendChild(newOpt);
};

if (modalMarketSelect) {
  modalMarketSelect.addEventListener('change', () => {
    if (modalMarketSelect.value === '__NEW__') {
      modalNewMarketInput.classList.remove('hidden');
      modalNewMarketInput.required = true;
      modalNewMarketInput.focus();
    } else {
      modalNewMarketInput.classList.add('hidden');
      modalNewMarketInput.required = false;
    }
  });
}

unitPills.forEach((pill) => {
  pill.addEventListener('click', () => {
    unitPills.forEach((p) => p.classList.remove('active'));
    pill.classList.add('active');
    selectedUnit = pill.dataset.unit;
    updateUnitPreview();
  });
});

const updateUnitPreview = () => {
  const { unitPrice, baseLabel } = calculateNormalizedUnit(
    modalPriceInput.value,
    modalMeasureQty.value,
    selectedUnit
  );
  unitPreviewHint.textContent = tr('unit_cost_preview', { price: money(unitPrice), unit: baseLabel });
};

if (modalPriceInput) modalPriceInput.addEventListener('input', updateUnitPreview);
if (modalMeasureQty) modalMeasureQty.addEventListener('input', updateUnitPreview);

const openBuyModal = async (itemId, normName) => {
  await loadMarketsDropdown();

  const prod = catalogItems().find((it) => it.id === itemId)
    || findCatalogItemByName(normName);

  modalItemId.value = itemId;
  modalItemName.value = normName;
  modalProductTitle.textContent = tr('modal_buy_title', { name: capitalize(normName) });
  // Recurring item: pre-fill last price/promo so confirming is one tap;
  // the user only edits if price or market changed.
  const last = lastPurchaseOf(prod);
  modalPriceInput.value = last ? String(last.price) : '';
  modalNewMarketInput.value = '';
  modalNewMarketInput.classList.add('hidden');
  modalIsPromo.checked = last ? last.isPromo : false;
  modalSoNaPromo.checked = prod?.soNaPromo || false;

  // Why: Leave measure empty for new items without history so users explicitly confirm size/weight.
  const hasSavedMeasure = Number(prod?.ultimaMedidaQtd) > 0;
  modalMeasureQty.value = hasSavedMeasure ? String(prod.ultimaMedidaQtd) : '';

  const savedUnit = prod?.ultimaMedidaUnidade || 'un';
  selectedUnit = savedUnit;

  unitPills.forEach((p) => {
    p.classList.toggle('active', p.dataset.unit === savedUnit);
  });

  if (prod?.ultimoMercado) {
    modalMarketSelect.value = prod.ultimoMercado;
  }

  updateUnitPreview();
  buyModal.classList.remove('hidden');
  modalPriceInput.focus();
};

const closeBuyModal = () => {
  if (buyModal) buyModal.classList.add('hidden');
};

if (closeModalBtn) closeModalBtn.addEventListener('click', closeBuyModal);
if (cancelModalBtn) cancelModalBtn.addEventListener('click', closeBuyModal);

if (buyForm) {
  buyForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    await runOnce('buy', async () => {
    const submitBtn = buyForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    try {

    const itemId = modalItemId.value;
    const normName = normalizeStr(modalItemName.value);
    const pricePaid = parseFloat(modalPriceInput.value);
    const measureQty = parseFloat(modalMeasureQty.value);
    const isPromo = modalIsPromo.checked;
    const soNaPromo = modalSoNaPromo.checked;

    if (isNaN(pricePaid) || pricePaid <= 0) {
      alert(tr('err_price_invalid'));
      return;
    }

    if (isNaN(measureQty) || measureQty <= 0) {
      alert(tr('err_measure_invalid'));
      return;
    }

    let marketName = modalMarketSelect.value;
    if (marketName === '__NEW__') {
      marketName = modalNewMarketInput.value.trim();
      if (!marketName) {
        alert(tr('err_market_name_required'));
        return;
      }
      saveStoredMarket(marketName);
    }

    const { unitPrice, baseLabel } = calculateNormalizedUnit(pricePaid, measureQty, selectedUnit);

    try {
      const existingProd = findCatalogItemByName(normName) || {};
      const now = Date.now();

      const updatePayload = {
        ...existingProd,
        id: itemId || existingProd.id,
        name: normName,
        list_status: 'in_cart',
        // Snapshot so "Desfazer" also rolls back the recorded price/market.
        cartUndoSnapshot: {
          ultimoPreco: existingProd.ultimoPreco ?? null,
          ultimoPrecoUnitario: existingProd.ultimoPrecoUnitario ?? null,
          ultimoMercado: existingProd.ultimoMercado ?? '',
          dataUltimaCompra: existingProd.dataUltimaCompra ?? null,
          ultimaCompraEmPromo: Boolean(existingProd.ultimaCompraEmPromo),
          last_unit_price: Number(existingProd.last_unit_price) || 0,
          price_unit_ref: existingProd.price_unit_ref || 'un',
          baseLabel: existingProd.baseLabel || existingProd.price_unit_ref || 'un',
          ultimaMedidaQtd: existingProd.ultimaMedidaQtd ?? null,
          ultimaMedidaUnidade: existingProd.ultimaMedidaUnidade || 'un',
          melhorPrecoPromo: existingProd.melhorPrecoPromo ?? null,
          melhorUnitPromo: existingProd.melhorUnitPromo ?? null,
          melhorMercadoPromo: existingProd.melhorMercadoPromo ?? '',
          melhorPrecoNormal: existingProd.melhorPrecoNormal ?? null,
          melhorUnitNormal: existingProd.melhorUnitNormal ?? null,
          melhorMercadoNormal: existingProd.melhorMercadoNormal ?? '',
          soNaPromo: Boolean(existingProd.soNaPromo),
          is_promo: Boolean(existingProd.is_promo)
        },
        precoCarrinho: pricePaid,
        mercadoCarrinho: marketName,
        last_unit_price: unitPrice,
        price_unit_ref: baseLabel,
        ultimoPreco: pricePaid,
        ultimoPrecoUnitario: unitPrice,
        ultimoMercado: marketName,
        ultimaCompraEmPromo: isPromo,
        dataUltimaCompra: now,
        ultimaMedidaQtd: measureQty,
        ultimaMedidaUnidade: selectedUnit,
        baseLabel: baseLabel,
        soNaPromo: soNaPromo,
        is_promo: isPromo
      };

      if (isPromo) {
        const currentBestPromoUnit = existingProd.melhorUnitPromo || Infinity;
        if (unitPrice < currentBestPromoUnit) {
          updatePayload.melhorPrecoPromo = pricePaid;
          updatePayload.melhorUnitPromo = unitPrice;
          updatePayload.melhorMercadoPromo = marketName;
        }
      } else {
        const currentBestNormalUnit = existingProd.melhorUnitNormal || Infinity;
        if (unitPrice < currentBestNormalUnit) {
          updatePayload.melhorPrecoNormal = pricePaid;
          updatePayload.melhorUnitNormal = unitPrice;
          updatePayload.melhorMercadoNormal = marketName;
        }
      }

      await upsertItem(updatePayload);
      await reloadAppData();
      closeBuyModal();
    } catch (error) {
      console.error('Erro ao registrar compra:', error);
      alert(tr('err_purchase_save'));
    }
    } finally {
      if (submitBtn) submitBtn.disabled = false;
    }
    });
  });
}

// =================================================================
// I18N WIRING, STORAGE PERSISTENCE, BACKUP REMINDER, MODAL A11Y
// =================================================================
const maybeShowBackupReminder = () => {
  try {
    const now = Date.now();
    if (!localStorage.getItem(FIRST_SEEN_AT_KEY)) {
      localStorage.setItem(FIRST_SEEN_AT_KEY, String(now));
    }
    const firstSeen = Number(localStorage.getItem(FIRST_SEEN_AT_KEY)) || now;
    const lastBackup = Number(localStorage.getItem(LAST_BACKUP_AT_KEY)) || 0;
    const lastReminder = Number(localStorage.getItem(LAST_BACKUP_REMINDER_KEY)) || 0;
    const hasData = catalogCache.size > 0;
    const backupStale = lastBackup === 0
      ? (now - firstSeen >= BACKUP_REMINDER_GRACE_MS)
      : (now - lastBackup >= BACKUP_REMINDER_INTERVAL_MS);
    const reminderDue = now - lastReminder >= BACKUP_REMINDER_INTERVAL_MS;
    if (hasData && backupStale && reminderDue) {
      localStorage.setItem(LAST_BACKUP_REMINDER_KEY, String(now));
      setBackupStatus(tr('backup_reminder'));
    }
  } catch (_err) {
    // Reminder is best-effort only.
  }
};

const initI18nAndPersistence = () => {
  if (window.I18N) {
    // Applies saved choice, or navigator.language detection when none saved.
    // Detection alone is not persisted; only an explicit toggle persists.
    window.I18N.applyTranslations();
  }
  if (langToggleBtn && window.I18N) {
    langToggleBtn.addEventListener('click', () => {
      window.I18N.toggleLang(); // language only; market stays
    });
  }
  if (marketSelect && window.I18N) {
    marketSelect.value = window.I18N.getMarket();
    marketSelect.addEventListener('change', () => {
      window.I18N.setMarket(marketSelect.value); // market only; language stays
    });
  }
  const rerenderAfterSettingsChange = () => {
    if (marketSelect && window.I18N) marketSelect.value = window.I18N.getMarket();
    switchTab(activeTab);
    renderShoppingAndCart();
    renderPantryInventory();
    renderPaywallTexts();
    maybeShowPaywallOffer();
    renderNfceVisibility();
    if (itemNameInput && itemNameInput.value.trim()) handleSearchInput();
    if (buyModal && !buyModal.classList.contains('hidden')) {
      loadMarketsDropdown();
      updateUnitPreview();
    }
  };
  window.addEventListener('pantry:langchange', rerenderAfterSettingsChange);
  window.addEventListener('pantry:marketchange', rerenderAfterSettingsChange);
  // Ask the browser to keep local data (best-effort; may be denied silently).
  if (navigator.storage && typeof navigator.storage.persist === 'function') {
    navigator.storage.persist().catch(() => { /* best effort */ });
  }
  switchTab(activeTab);
};
initI18nAndPersistence();

// Esc closes the open modal; Tab is trapped inside it (contained a11y fix).
document.addEventListener('keydown', (e) => {
  const openModal = [buyModal, document.getElementById('checkoutModal'), editNameModal, document.getElementById('paywallModal')]
    .find((m) => m && !m.classList.contains('hidden'));
  if (!openModal) return;
  if (e.key === 'Escape') {
    openModal.classList.add('hidden');
    return;
  }
  if (e.key !== 'Tab') return;
  const focusables = Array.from(openModal.querySelectorAll(
    'button:not([disabled]), input:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
  )).filter((el) => !el.classList.contains('hidden') && el.offsetParent !== null);
  if (focusables.length === 0) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
  }
});
