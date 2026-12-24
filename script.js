/**
 * @fileoverview Main application controller for Tio do Estoque / Entry in my Pantry PWA.
 * @architecture Coordinates shopping list, cart state, price history autocomplete,
 * dismissible suggestion state (re-accessible via autocomplete search), product renaming/merging,
 * flat Pantry management in "Units" (no location filter chips in MVP), hiding zero-stock
 * items from the main active list while exposing a collapsible "Out of Stock (X)" drawer for 1-tap
 * list re-addition, backstage minimum threshold configuration, batch unit confirmation with
 * optional BYOK receipt OCR scanning, bilingual i18n (PT-BR / EN), and local-first IndexedDB persistence.
 */

// =================================================================
// INDEXEDDB LOCAL-FIRST CONSTANTS (v1.2.0)
// =================================================================
const DEFAULT_PANTRY_LOCATION = 'despensa';
const MARKETS_STORAGE_KEY = 'tio_do_estoque_markets';

// Safe i18n helper (falls back to key if i18n.js is unavailable)
const tr = (key, vars) => (window.I18N ? window.I18N.t(key, vars) : key);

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
const langToggleBtn = document.getElementById('langToggleBtn');
const listaView = document.getElementById('listaView');
const despensaView = document.getElementById('despensaView');
const tabListaBtn = document.getElementById('tabListaBtn');
const tabDespensaBtn = document.getElementById('tabDespensaBtn');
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

// BYOK Receipt Scanner Elements (inside Checkout Modal)
const scanReceiptBtn = document.getElementById('scanReceiptBtn');
const toggleByokKeyBtn = document.getElementById('toggleByokKeyBtn');
const receiptFileInput = document.getElementById('receiptFileInput');
const byokKeyPanel = document.getElementById('byokKeyPanel');
const byokApiKeyInput = document.getElementById('byokApiKeyInput');
const saveByokKeyBtn = document.getElementById('saveByokKeyBtn');
const receiptScannerStatus = document.getElementById('receiptScannerStatus');

// =================================================================
// NORMALIZATION & UNIT PRICE UTILITIES
// =================================================================
const normalizeStr = (str) => (str || '').toString().trim().toLowerCase();

const stripAccents = (str) => {
    return normalizeStr(str)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ');
};

const capitalize = (str) => {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
};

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
    return { unitPrice: p / q, baseLabel: 'un' };
};

const formatDateShort = (timestamp) => {
    if (!timestamp) return '';
    const d = typeof timestamp.toDate === 'function' ? timestamp.toDate() : new Date(timestamp);
    if (Number.isNaN(d.getTime())) return '';
    const locale = window.I18N ? window.I18N.getLang() : 'pt-BR';
    return d.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' });
};

const buildPriceSummaryHTML = (product) => {
    if (!product) return tr('no_price_history');

    const parts = [];
    const isEn = window.I18N && window.I18N.getLang() === 'en';

    if (product.melhorPrecoPromo && product.melhorPrecoPromo !== Infinity) {
        const unitTxt = product.melhorUnitPromo
            ? ` ($${Number(product.melhorUnitPromo).toFixed(2)}/${product.baseLabel || 'un'})`
            : '';
        parts.push(`🏷️ <strong>${isEn ? 'Sale' : 'Promo'}:</strong> $${Number(product.melhorPrecoPromo).toFixed(2)}${unitTxt} (${product.melhorMercadoPromo || ''})`);
    }

    if (product.melhorPrecoNormal && product.melhorPrecoNormal !== Infinity) {
        parts.push(`💵 <strong>Normal:</strong> $${Number(product.melhorPrecoNormal).toFixed(2)} (${product.melhorMercadoNormal || ''})`);
    } else if (product.melhorPreco && product.melhorPreco !== Infinity && parts.length === 0) {
        parts.push(`⭐ <strong>${isEn ? 'Best' : 'Melhor'}:</strong> $${Number(product.melhorPreco).toFixed(2)} (${product.melhorMercado || ''})`);
    }

    if (product.ultimoPreco) {
        const dt = formatDateShort(product.dataUltimaCompra || product.updated_at);
        const dtTxt = dt ? ` - ${dt}` : '';
        const marketTxt = product.ultimoMercado ? `${product.ultimoMercado}${dtTxt}` : dt;
        parts.push(`🕒 <strong>${isEn ? 'Last' : 'Último'}:</strong> $${Number(product.ultimoPreco).toFixed(2)}${marketTxt ? ` (${marketTxt})` : ''}`);
    }

    return parts.length > 0 ? parts.join('<br>') : tr('no_price_registered');
};

// =================================================================
// BILINGUAL (I18N) SYNC
// =================================================================
const syncLanguageUI = () => {
    if (window.I18N) {
        window.I18N.applyTranslations();
        if (langToggleBtn) {
            langToggleBtn.textContent = tr('lang_toggle_label');
        }
    }
    if (mainScreenTitle) {
        mainScreenTitle.textContent = activeTab === 'despensa'
            ? tr('app_title_header')
            : tr('list_title_header');
    }
    renderShoppingAndCart();
    renderPantryInventory();
    if (autocompleteDropdown && !autocompleteDropdown.classList.contains('hidden')) {
        handleSearchInput();
    }
};

if (langToggleBtn) {
    langToggleBtn.addEventListener('click', () => {
        if (window.I18N) {
            window.I18N.toggleLang();
        }
    });
}

window.addEventListener('pantry:langchange', () => {
    syncLanguageUI();
});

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
        markets.sort((a, b) => a.localeCompare(b));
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
// PANTRY & STOCK LIFECYCLE (IndexedDB)
// =================================================================
const findCatalogItemByName = (normName) => {
    const targetNoAccents = stripAccents(normName);
    if (!targetNoAccents) return undefined;
    for (const [key, item] of catalogCache.entries()) {
        if (stripAccents(key) === targetNoAccents) {
            return item;
        }
    }
    return undefined;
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
    if (!normName) return;

    const existing = findCatalogItemByName(normName);
    const qtyToAdd = parseNonNegativeInt(payload.quantidadeAtual, 1);
    const minQty = parseNonNegativeInt(payload.quantidadeMinima, 0);
    const location = (payload.local || DEFAULT_PANTRY_LOCATION).toString().trim().toLowerCase() || DEFAULT_PANTRY_LOCATION;
    const unitType = (payload.tipoContagem || tr('units_default')).trim() || tr('units_default');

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
                is_deleted: false
            });
        } else {
            await upsertItem({
                name: normName,
                current_qty: qtyToAdd,
                min_qty: minQty,
                local: location,
                tipoContagem: unitType,
                list_status: 'awaiting_storage',
                is_deleted: false
            });
        }
        await reloadAppData();
    } catch (error) {
        console.error('Error adding pantry item:', error);
    }
};

const updatePantryMinThreshold = async (itemId, nextMinQty) => {
    if (!itemId) return;
    const minQty = parseNonNegativeInt(nextMinQty, 0);
    try {
        await upsertItem({ id: itemId, min_qty: minQty });
        await reloadAppData();
    } catch (error) {
        console.error('Error updating minimum quantity:', error);
    }
};

const adjustPantryStock = async (itemId, currentQty, delta) => {
    if (!itemId) return;
    const safeCurrent = parseNonNegativeInt(currentQty, 0);
    const nextQty = Math.max(0, safeCurrent + Math.trunc(delta));
    try {
        await upsertItem({ id: itemId, current_qty: nextQty });
        await reloadAppData();
    } catch (error) {
        console.error('Error updating pantry stock:', error);
    }
};

const sendPantryItemToList = async (stockItem) => {
    const normName = normalizeStr(stockItem.nome || stockItem.name);
    if (!normName || isAlreadyInShoppingList(normName)) return;

    try {
        await upsertItem({
            id: stockItem.id,
            name: normName,
            list_status: 'pending',
            tipoContagem: stockItem.tipoContagem || tr('units_default'),
            is_deleted: false
        });
        await reloadAppData();
    } catch (error) {
        console.error('Error sending pantry item to list:', error);
    }
};

const createActivePantryCard = (item) => {
    const normName = normalizeStr(item.nome);
    const qty = parseNonNegativeInt(item.quantidadeAtual, 0);
    const minQty = parseNonNegativeInt(item.quantidadeMinima, 0);
    const unitLabel = item.tipoContagem || tr('units_default');
    const isLowStock = minQty > 0 && qty <= minQty;
    const alreadyInList = isAlreadyInShoppingList(normName);

    const li = document.createElement('li');
    li.className = `shopping-item ${isLowStock ? 'promo-alert' : ''}`;
    li.innerHTML = `
        <div class="item-top-row">
            <div>
                <span class="item-name">${capitalize(normName)}</span>
                ${isLowStock ? `<span class="badge-promo-only">${tr('reposition_badge')}</span>` : ''}
            </div>
        </div>
        <div class="price-hint">
            <strong>${qty}</strong> ${unitLabel}
        </div>
        <div class="pantry-card-actions">
            <div class="pantry-stepper">
                <button type="button" class="secondary-btn pantry-step-btn" data-delta="-1" ${qty <= 0 ? 'disabled' : ''}>−</button>
                <span class="pantry-qty-display">${qty}</span>
                <button type="button" class="secondary-btn pantry-step-btn" data-delta="1">+</button>
            </div>
            <div class="pantry-right-actions">
                <button type="button" class="secondary-btn pantry-min-toggle-btn">${tr('min_prefix')}: ${minQty}</button>
                <button type="button" class="suggestion-add-btn pantry-to-list-btn" ${alreadyInList ? 'disabled' : ''}>
                    ${alreadyInList ? tr('in_list_btn') : tr('add_to_list_btn')}
                </button>
            </div>
        </div>
        <div class="pantry-backstage-row hidden">
            <label class="pantry-backstage-label">
                ${tr('min_label')}
                <input type="number" class="pantry-min-input" min="0" step="1" value="${minQty}">
            </label>
            <button type="button" class="secondary-btn pantry-save-min-btn">${tr('save_btn')}</button>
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

    return li;
};

const createZeroStockCard = (item) => {
    const normName = normalizeStr(item.nome);
    const unitLabel = item.tipoContagem || tr('units_default');
    const alreadyInList = isAlreadyInShoppingList(normName);

    const li = document.createElement('li');
    li.className = 'shopping-item zero-stock-item';
    li.innerHTML = `
        <div class="pantry-card-actions">
            <div>
                <div class="item-name">${capitalize(normName)}</div>
                <div class="price-hint">0 ${unitLabel}</div>
            </div>
            <div class="pantry-right-actions">
                <button type="button" class="secondary-btn pantry-step-btn zero-inc-btn">+</button>
                <button type="button" class="suggestion-add-btn pantry-to-list-btn" ${alreadyInList ? 'disabled' : ''}>
                    ${alreadyInList ? tr('in_list_btn') : tr('add_to_list_btn')}
                </button>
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

    return li;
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
        const unitWord = activeStockItems.length === 1 ? tr('pantry_item_singular') : tr('pantry_item_plural');
        pantryCountBadge.textContent = `${activeStockItems.length} ${unitWord}`;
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
                placeholder="${tr('pantry_new_placeholder')}"
                autocomplete="off"
            >
            <input
                type="number"
                id="pantryNewItemQty"
                class="pantry-inline-qty"
                min="0"
                step="1"
                value="1"
            >
            <button type="button" id="pantryQuickAddBtn" class="suggestion-add-btn">${tr('pantry_add_btn')}</button>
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
        await createPantryItemDirect({
            nome: rawName,
            quantidadeAtual: quickQtyInput.value,
            quantidadeMinima: 0,
            local: DEFAULT_PANTRY_LOCATION,
            tipoContagem: tr('units_default')
        });
        quickNameInput.value = '';
        quickQtyInput.value = '1';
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
};

// =================================================================
// LOCAL-FIRST DATA LOADING & CACHE SYNCHRONIZATION (IndexedDB)
// =================================================================
const reloadAppData = async () => {
    try {
        await openDatabase();
        const items = await getAllItems();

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
                soNaPromo: Boolean(item.soNaPromo || item.is_promo),
                tipoContagem: item.tipoContagem || tr('units_default'),
                timestamp: item.updated_at || Date.now()
            };

            catalogCache.set(normName, enriched);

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

        inventoryList.sort((a, b) => a.nome.localeCompare(b.nome));
        currentInventoryDocs = inventoryList;

        currentPendingDocs.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
        currentCartDocs.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));

        renderShoppingAndCart();
        renderPantryInventory();

        if (autocompleteDropdown && !autocompleteDropdown.classList.contains('hidden')) {
            handleSearchInput();
        }
    } catch (err) {
        console.error('[EntryInMyPantry] Error loading IndexedDB data:', err);
    }
};

document.addEventListener('DOMContentLoaded', async () => {
    syncLanguageUI();
    await reloadAppData();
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
    catalogCache.forEach((prod, key) => {
        const keyNoAccents = stripAccents(key);
        if (keyNoAccents.includes(queryNoAccents) && !dismissedSuggestionNames.has(keyNoAccents)) {
            matches.push(prod);
        }
    });

    if (autocompleteDropdown) {
        autocompleteDropdown.innerHTML = '';
        if (matches.length > 0) {
            autocompleteDropdown.classList.remove('hidden');
            matches.forEach((prod) => {
                const normName = normalizeStr(prod.nome);
                const keyNoAccents = stripAccents(normName);
                const alreadyInList = isAlreadyInShoppingList(normName);
                const promoBadge = prod.soNaPromo ? `<span class="badge-promo-only">${tr('promo_only_flag')}</span>` : '';

                const div = document.createElement('div');
                div.className = 'suggestion-item';
                div.innerHTML = `
                    <div class="suggestion-info">
                        <div class="suggestion-title">${capitalize(prod.nome)} ${promoBadge}</div>
                        <div class="suggestion-prices">${buildPriceSummaryHTML(prod)}</div>
                    </div>
                    <div class="suggestion-actions">
                        <button type="button" class="suggestion-dismiss-btn">${tr('dismiss_btn')}</button>
                        <button type="button" class="suggestion-edit-btn">✏️</button>
                        <button type="button" class="suggestion-add-btn" ${alreadyInList ? 'disabled' : ''}>
                            ${alreadyInList ? tr('in_list_btn') : tr('add_to_list_btn')}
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

                const addBtn = div.querySelector('.suggestion-add-btn');
                if (!alreadyInList) {
                    addBtn.addEventListener('click', () => addItemToShoppingList(normName));
                }

                autocompleteDropdown.appendChild(div);
            });
        } else {
            autocompleteDropdown.classList.add('hidden');
        }
    }

    let exactExists = catalogCache.has(query);
    if (!exactExists) {
        catalogCache.forEach((_, key) => {
            if (stripAccents(key) === queryNoAccents) {
                exactExists = true;
            }
        });
    }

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
        if (itemNameInput.value.trim()) handleSearchInput();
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

        await upsertItem({
            ...(existing || {}),
            id: existing ? existing.id : undefined,
            name: normName,
            list_status: 'pending',
            soNaPromo: existing ? Boolean(existing.soNaPromo || isPromoOnlyFlag) : Boolean(isPromoOnlyFlag),
            is_promo: existing ? Boolean(existing.soNaPromo || isPromoOnlyFlag) : Boolean(isPromoOnlyFlag),
            tipoContagem: existing?.tipoContagem || tr('units_default'),
            is_deleted: false
        });

        dismissedSuggestionNames.delete(stripAccents(normName));
        itemNameInput.value = '';
        if (newItemPromoOnly) newItemPromoOnly.checked = false;
        await reloadAppData();
        handleSearchInput();
    } catch (error) {
        console.error('Error adding item to list:', error);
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

    currentPendingDocs.forEach((item) => {
        const normName = normalizeStr(item.nome);
        const prod = catalogCache.get(normName);
        const isPromoOnly = prod?.soNaPromo === true;

        const li = document.createElement('li');
        li.className = `shopping-item ${isPromoOnly ? 'promo-alert' : ''}`;

        li.innerHTML = `
            <div class="item-top-row">
                <div>
                    <span class="item-name">${capitalize(item.nome)}</span>
                    ${isPromoOnly ? `<span class="badge-promo-only">${tr('promo_only_flag')}</span>` : ''}
                </div>
                <div class="item-row-actions">
                    <button type="button" class="edit-item-btn">✏️</button>
                    <button type="button" class="delete-item-btn">✕</button>
                </div>
            </div>
            <div class="price-hint">${buildPriceSummaryHTML(prod)}</div>
            <button type="button" class="buy-button">${tr('buy_btn')}</button>
        `;

        li.querySelector('.edit-item-btn').addEventListener('click', () => {
            openEditNameModal(normName, item.id);
        });

        li.querySelector('.delete-item-btn').addEventListener('click', async () => {
            const nextStatus = item.current_qty > 0 ? 'awaiting_storage' : 'inactive';
            await updateItemStatus(item.id, nextStatus);
            await reloadAppData();
        });

        li.querySelector('.buy-button').addEventListener('click', () => {
            openBuyModal(item.id, normName);
        });

        shoppingListUI.appendChild(li);
    });

    if (cartListUI) cartListUI.innerHTML = '';
    if (cartCountUI) cartCountUI.textContent = currentCartDocs.length;

    if (cartSection) {
        cartSection.classList.toggle('hidden', currentCartDocs.length === 0);
    }

    currentCartDocs.forEach((item) => {
        const marketLabel = item.mercadoCarrinho ? ` • ${item.mercadoCarrinho}` : '';

        const li = document.createElement('li');
        li.className = 'cart-item';
        li.innerHTML = `
            <div class="cart-item-info">
                <span class="cart-item-name">${capitalize(item.nome)}</span>
                <span class="cart-item-detail">${tr('in_cart_detail')}${marketLabel}</span>
            </div>
            <button type="button" class="undo-btn">${tr('undo_btn')}</button>
        `;

        li.querySelector('.undo-btn').addEventListener('click', async () => {
            await updateItemStatus(item.id, 'pending');
            await reloadAppData();
        });

        if (cartListUI) cartListUI.appendChild(li);
    });
};

// =================================================================
// BYOK RECEIPT SCANNER WIRING
// =================================================================
const setScannerStatus = (message, isError = false) => {
    if (!receiptScannerStatus) return;
    receiptScannerStatus.textContent = message;
    receiptScannerStatus.style.color = isError ? '#b91c1c' : '#0f766e';
    receiptScannerStatus.classList.toggle('hidden', !message);
};

if (toggleByokKeyBtn && byokKeyPanel) {
    toggleByokKeyBtn.addEventListener('click', () => {
        const isHidden = byokKeyPanel.classList.toggle('hidden');
        toggleByokKeyBtn.setAttribute('aria-expanded', String(!isHidden));
        if (!isHidden && byokApiKeyInput && window.ScannerCamera) {
            byokApiKeyInput.value = window.ScannerCamera.getApiKey();
            byokApiKeyInput.focus();
        }
    });
}

if (saveByokKeyBtn && byokApiKeyInput) {
    saveByokKeyBtn.addEventListener('click', () => {
        if (!window.ScannerCamera) return;
        window.ScannerCamera.saveApiKey(byokApiKeyInput.value);
        if (byokKeyPanel) byokKeyPanel.classList.add('hidden');
        setScannerStatus('OK');
    });
}

if (scanReceiptBtn && receiptFileInput) {
    scanReceiptBtn.addEventListener('click', () => {
        if (!window.ScannerCamera || !window.ScannerCamera.getApiKey()) {
            if (byokKeyPanel) byokKeyPanel.classList.remove('hidden');
            setScannerStatus(tr('byok_key_label'), true);
            return;
        }
        receiptFileInput.value = '';
        receiptFileInput.click();
    });

    receiptFileInput.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file || !window.ScannerCamera) return;

        setScannerStatus('...');
        try {
            const result = await window.ScannerCamera.processReceiptImage(file);
            const list = document.getElementById('checkoutItemsList');
            if (list && Array.isArray(result.itens)) {
                result.itens.forEach((recItem) => {
                    const normRec = stripAccents(recItem.nomeNormalizado || recItem.nome);
                    list.querySelectorAll('.checkout-item-row').forEach((row) => {
                        const nameEl = row.querySelector('.checkout-item-name');
                        const inputEl = row.querySelector('.checkout-qty-input');
                        if (nameEl && inputEl && stripAccents(nameEl.textContent) === normRec) {
                            inputEl.value = String(recItem.quantidadeComprada || 1);
                        }
                    });
                });
            }
            setScannerStatus(`✓ ${result.itens.length}`);
        } catch (err) {
            console.error('[Scanner] Receipt OCR failed:', err);
            setScannerStatus(err.message || 'Error', true);
        }
    });
}

// =================================================================
// CHECKOUT MODAL: CONFIRM UNITS PER CART ITEM INTO PANTRY
// =================================================================
const ensureCheckoutModalDom = () => {
    const modal = document.getElementById('checkoutModal');
    if (!modal) return { modal: null, list: null, form: null };

    const list = modal.querySelector('#checkoutItemsList');
    const form = modal.querySelector('#checkoutForm');
    const closeBtn = modal.querySelector('#closeCheckoutModalBtn');
    const cancelBtn = modal.querySelector('#cancelCheckoutModalBtn');

    const closeFn = () => modal.classList.add('hidden');
    if (closeBtn && !closeBtn.dataset.bound) {
        closeBtn.dataset.bound = 'true';
        closeBtn.addEventListener('click', closeFn);
    }
    if (cancelBtn && !cancelBtn.dataset.bound) {
        cancelBtn.dataset.bound = 'true';
        cancelBtn.addEventListener('click', closeFn);
    }

    if (form && !form.dataset.bound) {
        form.dataset.bound = 'true';
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            if (currentCartDocs.length === 0) {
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
                        tipoContagem: cartItem.tipoContagem || tr('units_default')
                    });
                }

                await reloadAppData();
                closeFn();
            } catch (error) {
                console.error('Error finalizing purchase:', error);
            }
        });
    }

    return { modal, list, form };
};

const openCheckoutModal = () => {
    if (currentCartDocs.length === 0) return;

    const { modal, list } = ensureCheckoutModalDom();
    if (!modal || !list) return;

    setScannerStatus('');
    list.innerHTML = '';

    currentCartDocs.forEach((cartItem) => {
        const normName = normalizeStr(cartItem.nome);
        const unitLabel = cartItem.tipoContagem || tr('units_default');
        const defaultUnits = parseNonNegativeInt(cartItem.unidadesCompradas, 1) || 1;

        const li = document.createElement('li');
        li.className = 'checkout-item-row';
        li.innerHTML = `
            <div class="checkout-item-meta">
                <span class="checkout-item-name">${capitalize(normName)}</span>
                <span class="checkout-item-unit">${unitLabel}</span>
            </div>
            <div class="pantry-stepper">
                <button type="button" class="secondary-btn checkout-step-btn" data-delta="-1">−</button>
                <input
                    type="number"
                    class="checkout-qty-input"
                    data-cart-id="${cartItem.id}"
                    min="0"
                    step="1"
                    value="${defaultUnits}"
                    inputmode="numeric"
                    required
                >
                <button type="button" class="secondary-btn checkout-step-btn" data-delta="1">+</button>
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

        const oldNorm = normalizeStr(editOldNameInput.value);
        const newNorm = normalizeStr(editNewNameInput.value);

        if (!newNorm || newNorm === oldNorm) {
            closeEditNameModal();
            return;
        }

        try {
            const oldProd = findCatalogItemByName(oldNorm);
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

                if (oldProd.soNaPromo) mergedData.soNaPromo = true;
                mergedData.current_qty = parseNonNegativeInt(targetProd.current_qty, 0) + parseNonNegativeInt(oldProd.current_qty, 0);
                if (oldProd.list_status === 'pending' || oldProd.list_status === 'in_cart') {
                    mergedData.list_status = oldProd.list_status;
                }

                await upsertItem(mergedData);
                await deleteItemLogical(oldProd.id);
            } else if (oldProd) {
                await upsertItem({ id: oldProd.id, name: newNorm });
            }

            await reloadAppData();
            closeEditNameModal();
        } catch (error) {
            console.error('Error renaming product:', error);
        }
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

    const markets = Array.from(marketsSet).sort((a, b) => a.localeCompare(b));

    modalMarketSelect.innerHTML = `<option value="">${tr('market_select_placeholder')}</option>`;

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
    unitPreviewHint.textContent = tr('unit_cost_preview', {
        price: unitPrice.toFixed(2),
        unit: baseLabel
    });
};

if (modalPriceInput) modalPriceInput.addEventListener('input', updateUnitPreview);
if (modalMeasureQty) modalMeasureQty.addEventListener('input', updateUnitPreview);

const openBuyModal = async (itemId, normName) => {
    await loadMarketsDropdown();

    const prod = catalogCache.get(normName);

    modalItemId.value = itemId;
    modalItemName.value = normName;
    modalProductTitle.textContent = tr('modal_buy_title', { name: capitalize(normName) });
    modalPriceInput.value = '';
    modalNewMarketInput.value = '';
    modalNewMarketInput.classList.add('hidden');
    modalIsPromo.checked = false;
    modalSoNaPromo.checked = prod?.soNaPromo || false;

    const savedQty = prod?.ultimaMedidaQtd || 1;
    const savedUnit = prod?.ultimaMedidaUnidade || 'un';
    modalMeasureQty.value = savedQty;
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

        const itemId = modalItemId.value;
        const normName = normalizeStr(modalItemName.value);
        const pricePaid = parseFloat(modalPriceInput.value);
        const measureQty = parseFloat(modalMeasureQty.value) || 1;
        const isPromo = modalIsPromo.checked;
        const soNaPromo = modalSoNaPromo.checked;

        if (isNaN(pricePaid) || pricePaid <= 0) return;

        let marketName = modalMarketSelect.value;
        if (marketName === '__NEW__') {
            marketName = modalNewMarketInput.value.trim();
            if (!marketName) return;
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
            console.error('Error registering purchase:', error);
        }
    });
}

// Application bootstrap
switchTab('lista');