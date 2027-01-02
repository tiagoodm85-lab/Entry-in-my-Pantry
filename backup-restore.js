/**
 * @fileoverview Portable JSON backup and restore module for Tio do Estoque / Entry in my Pantry.
 * @architecture Schema-validated JSON export (items + markets) and merge/replace
 * import for local IndexedDB pantry items. The WHOLE file is validated (schema,
 * types, size/count limits) before anything touches the database, so a malformed
 * file can never wipe existing data. 'Replace' runs clear+rewrite inside a single
 * IndexedDB transaction (see applyBackupItems in db-indexeddb.js): on failure the
 * transaction aborts and previous data stays intact. 'Merge' never overwrites a
 * newer stored item with an older backup entry (updated_at, then version).
 * Legacy backups (Firestore-era `collections`, or items without markets) are
 * still accepted on import.
 */

const BACKUP_SCHEMA_VERSION = "1.3.0";
const BACKUP_APP_ID = "tio_do_estoque";
const BACKUP_MARKETS_STORAGE_KEY = "tio_do_estoque_markets";

// Import safety limits (generous for a household pantry, hostile to abuse).
const BACKUP_MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const BACKUP_MAX_ITEMS = 10000;
const BACKUP_MAX_MARKETS = 1000;
const BACKUP_MAX_NAME_LENGTH = 200;
const BACKUP_MAX_ID_LENGTH = 200;
const BACKUP_MAX_MARKET_LENGTH = 100;
const BACKUP_MAX_STRING_LENGTH = 5000;
const BACKUP_MAX_NUMBER = 1e9;
const BACKUP_KNOWN_APP_IDS = ["tio_do_estoque", "entry-in-my-pantry", "entry_in_my_pantry", "compra-e-despensa"];
const BACKUP_VALID_LIST_STATUSES = ["inactive", "pending", "in_cart", "awaiting_storage"];
const BACKUP_NUMERIC_FIELDS = [
    "current_qty", "min_qty", "quantidadeAtual", "quantidadeMinima",
    "last_unit_price", "precoPago", "precoCarrinho", "ultimoPreco",
    "ultimoPrecoUnitario", "melhorPreco", "melhorPrecoPromo", "melhorPrecoNormal",
    "melhorUnitPromo", "melhorUnitNormal", "ultimaMedidaQtd", "unidadesCompradas"
];
const BACKUP_BOOLEAN_FIELDS = ["is_deleted", "is_promo", "soNaPromo", "ultimaCompraEmPromo", "free_active", "free_archived"];

/**
 * Builds a bilingual (PT/EN) validation error so the message is clear
 * regardless of the active UI language.
 */
function backupValidationError(pt, en) {
    const err = new Error(`Backup inválido: ${pt} / Invalid backup: ${en}`);
    err.code = "BACKUP_INVALID";
    return err;
}

function formatBackupDateStamp(dateObj = new Date()) {
    const year = dateObj.getFullYear();
    const month = String(dateObj.getMonth() + 1).padStart(2, "0");
    const day = String(dateObj.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function readStoredMarketsForBackup() {
    try {
        const raw = localStorage.getItem(BACKUP_MARKETS_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.filter((m) => typeof m === "string" && m.trim()) : [];
    } catch (_err) {
        return [];
    }
}

/**
 * Builds a portable JSON backup payload, including markets from localStorage.
 */
async function buildPortableBackupPayload() {
    if (typeof exportAllData !== "function") {
        throw new Error("IndexedDB export function is not available.");
    }
    const payload = await exportAllData();
    payload.app = BACKUP_APP_ID;
    payload.version = BACKUP_SCHEMA_VERSION;
    payload.markets = readStoredMarketsForBackup();
    return payload;
}

function backupFileBaseName() {
    // File identity follows the MARKET, not the interface language.
    const market = (typeof window !== "undefined" && window.I18N && window.I18N.getMarket)
        ? window.I18N.getMarket() : "br";
    return market === "br" ? "tio-do-estoque" : "entry-in-my-pantry";
}

function downloadBackupJsonFile(payload) {
    const filename = `${backupFileBaseName()}-backup-${formatBackupDateStamp()}.json`;
    const serialized = JSON.stringify(payload, null, 2);
    const blob = new Blob([serialized], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return filename;
}

/**
 * Deep-checks unknown/extra fields for dangerous keys and absurd sizes,
 * so imported JSON cannot smuggle prototype pollution or bloat.
 */
function assertSafeBackupValue(value, depth, key) {
    if (depth > 6) {
        throw backupValidationError("estrutura aninhada demais.", "structure nested too deeply.");
    }
    if (typeof value === "string") {
        if (value.length > BACKUP_MAX_STRING_LENGTH) {
            throw backupValidationError("texto longo demais no arquivo.", "text value too long in file.");
        }
        return;
    }
    if (typeof value === "number") {
        const cap = (key === "updated_at" || key === "dataUltimaCompra" || key === "timestamp" || key === "atualizadoEm")
            ? 1e15 : BACKUP_MAX_NUMBER * 1000; // epoch-ms timestamps are legitimately large
        if (!Number.isFinite(value) || Math.abs(value) > cap) {
            throw backupValidationError("número inválido no arquivo.", "invalid number in file.");
        }
        return;
    }
    if (Array.isArray(value)) {
        if (value.length > BACKUP_MAX_ITEMS) {
            throw backupValidationError("lista grande demais no arquivo.", "list too large in file.");
        }
        value.forEach((entry) => assertSafeBackupValue(entry, depth + 1, key));
        return;
    }
    if (value && typeof value === "object") {
        Object.keys(value).forEach((key) => {
            if (key === "__proto__" || key === "constructor" || key === "prototype") {
                throw backupValidationError("chave não permitida no arquivo.", "disallowed key in file.");
            }
            assertSafeBackupValue(value[key], depth + 1, key);
        });
    }
}

/**
 * Validates and normalizes one backup item. Throws on any malformed field;
 * unknown extra fields are preserved (forward compatibility) after the
 * deep safety check.
 */
function validateBackupItem(raw, index) {
    const where = `item ${index + 1}`;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
        throw backupValidationError(`${where} não é um objeto.`, `${where} is not an object.`);
    }
    assertSafeBackupValue(raw, 0);
    const id = raw.id;
    if (typeof id !== "string" || !id.trim() || id.length > BACKUP_MAX_ID_LENGTH) {
        throw backupValidationError(`${where} sem identificador válido.`, `${where} has no valid id.`);
    }
    const name = typeof raw.name === "string" ? raw.name : raw.nome;
    if (typeof name !== "string" || !name.trim() || name.length > BACKUP_MAX_NAME_LENGTH) {
        throw backupValidationError(`${where} sem nome válido.`, `${where} has no valid name.`);
    }
    if (raw.list_status !== undefined && !BACKUP_VALID_LIST_STATUSES.includes(raw.list_status)) {
        throw backupValidationError(`${where} com status inválido.`, `${where} has an invalid status.`);
    }
    BACKUP_NUMERIC_FIELDS.forEach((field) => {
        const v = raw[field];
        if (v !== undefined && v !== null && (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > BACKUP_MAX_NUMBER)) {
            throw backupValidationError(`${where} com valor numérico inválido (${field}).`, `${where} has an invalid numeric value (${field}).`);
        }
    });
    BACKUP_BOOLEAN_FIELDS.forEach((field) => {
        const v = raw[field];
        if (v !== undefined && typeof v !== "boolean") {
            throw backupValidationError(`${where} com valor inválido (${field}).`, `${where} has an invalid value (${field}).`);
        }
    });
    if (raw.version !== undefined && (!Number.isInteger(raw.version) || raw.version < 0)) {
        throw backupValidationError(`${where} com versão inválida.`, `${where} has an invalid version.`);
    }
    if (raw.updated_at !== undefined && (typeof raw.updated_at !== "number" || !Number.isFinite(raw.updated_at) || raw.updated_at < 0)) {
        throw backupValidationError(`${where} com data de atualização inválida.`, `${where} has an invalid updated_at.`);
    }
    const item = { ...raw };
    item.id = id;
    item.name = name.trim();
    item.normalized_name = typeof normalizeName === "function"
        ? normalizeName(item.name)
        : item.name.toLowerCase().trim();
    item.current_qty = Number(raw.current_qty !== undefined ? raw.current_qty : (raw.quantidadeAtual || 0));
    item.min_qty = Number(raw.min_qty !== undefined ? raw.min_qty : (raw.quantidadeMinima || 0));
    item.list_status = raw.list_status || "inactive";
    item.last_unit_price = Number(raw.last_unit_price !== undefined ? raw.last_unit_price : (raw.precoPago || 0));
    item.price_unit_ref = typeof raw.price_unit_ref === "string" && raw.price_unit_ref ? raw.price_unit_ref : "un";
    item.updated_at = Number(raw.updated_at) || 0;
    item.version = Number.isInteger(raw.version) ? raw.version : 0;
    item.is_deleted = Boolean(raw.is_deleted);
    // is_promo = "was on sale in the last purchase"; soNaPromo = "only buy on
    // sale" preference. Independent flags; neither implies the other.
    item.is_promo = Boolean(raw.is_promo);
    item.soNaPromo = Boolean(raw.soNaPromo);
    return item;
}

/** Accent/case-insensitive name key: "Café" and "cafe" are one product. */
function backupNormalizeName(name) {
    return String(name || "")
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .toLowerCase().replace(/\s+/g, " ").trim();
}

/** Deterministic id for a legacy product: same name, same id, every import. */
function legacyItemId(normalizedName) {
    let hash = 5381;
    for (let i = 0; i < normalizedName.length; i++) {
        hash = ((hash << 5) + hash + normalizedName.charCodeAt(i)) >>> 0;
    }
    const slug = normalizedName.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
    return `legacy_${slug || "item"}_${hash.toString(16)}`;
}

function legacyTimestampMs(value) {
    if (value === null || value === undefined) return 0;
    if (typeof value === "number" && Number.isFinite(value)) return value > 0 ? value : 0;
    if (typeof value === "string") {
        const ms = Date.parse(value);
        return Number.isFinite(ms) && ms > 0 ? ms : 0;
    }
    if (typeof value === "object" && Number.isFinite(value.seconds)) return value.seconds * 1000;
    return 0;
}

const BACKUP_LEGACY_MARKET_FIELDS = ["ultimoMercado", "melhorMercadoPromo", "melhorMercadoNormal", "mercadoCarrinho", "mercado"];
const BACKUP_STATUS_PRIORITY = { inactive: 0, awaiting_storage: 1, pending: 2, in_cart: 3 };

/**
 * Converts a Lista de Compras backup (`collections`: estoque, lista_atual,
 * produtos, mercados) into Pantry items + markets, faithfully:
 * - `mercados` become the markets list, never phantom catalog items;
 * - the same product in estoque/lista_atual/produtos becomes ONE item
 *   (deduplicated by accent-insensitive normalized name, deterministic id);
 * - price history (ultimoPreco/melhorPreco/dataUltimaCompra), local,
 *   tipoContagem/medidas and cart state (noCarrinho/precoCarrinho) survive;
 * - a nameless entry rejects the WHOLE file before anything is written.
 * @returns {{items: Array<Object>, markets: Array<string>}}
 */
function convertLegacyCollections(collections) {
    const byName = new Map();
    const markets = [];
    const marketKeys = new Set();
    const addMarket = (raw) => {
        const name = typeof raw === "string" ? raw.trim() : "";
        if (name && name.length <= BACKUP_MAX_MARKET_LENGTH && !marketKeys.has(name.toLowerCase())) {
            marketKeys.add(name.toLowerCase());
            markets.push(name);
        }
    };
    let total = 0;
    // Fixed order: history first, then stock, then list/cart state wins.
    const order = ["produtos", "estoque", "lista_atual", "mercados"];
    const names = [...order.filter((c) => c in collections),
        ...Object.keys(collections).filter((c) => !order.includes(c))];
    names.forEach((col) => {
        const arr = collections[col];
        if (!Array.isArray(arr)) {
            throw backupValidationError(`coleção legada "${col}" inválida.`, `legacy collection "${col}" is invalid.`);
        }
        total += arr.length;
        if (total > BACKUP_MAX_ITEMS) {
            throw backupValidationError("backup grande demais.", "backup too large.");
        }
        arr.forEach((doc, index) => {
            if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
                throw backupValidationError(`item legado ${index + 1} inválido.`, `legacy item ${index + 1} is invalid.`);
            }
            assertSafeBackupValue(doc, 0);
            const rawName = doc.nome || doc.name;
            if (typeof rawName !== "string" || !rawName.trim()) {
                throw backupValidationError(
                    `item legado ${index + 1} sem nome na coleção "${col}".`,
                    `legacy item ${index + 1} has no name in collection "${col}".`);
            }
            if (col === "mercados") { addMarket(rawName); return; }
            BACKUP_LEGACY_MARKET_FIELDS.forEach((f) => addMarket(doc[f]));
            const key = backupNormalizeName(rawName);
            const prev = byName.get(key) || {};
            // Preserve every legacy field; drop nulls (Infinity best prices
            // export as null) so they never erase a known value.
            const merged = { ...prev };
            Object.keys(doc).forEach((field) => {
                if (field === "id" || doc[field] === null || doc[field] === undefined) return;
                merged[field] = doc[field];
            });
            merged.nome = prev.nome || rawName.trim();
            merged.quantidadeAtual = Math.max(Number(prev.quantidadeAtual) || 0, Number(doc.quantidadeAtual ?? doc.current_qty) || 0);
            merged.quantidadeMinima = Math.max(Number(prev.quantidadeMinima) || 0, Number(doc.quantidadeMinima ?? doc.min_qty) || 0);
            const status = col === "lista_atual"
                ? (doc.noCarrinho ? "in_cart" : "pending")
                : (BACKUP_VALID_LIST_STATUSES.includes(doc.list_status) ? doc.list_status : "inactive");
            merged.list_status = (BACKUP_STATUS_PRIORITY[status] >= BACKUP_STATUS_PRIORITY[prev.list_status || "inactive"])
                ? status : prev.list_status;
            merged.updated_at = Math.max(
                Number(prev.updated_at) || 0,
                legacyTimestampMs(doc.updated_at), legacyTimestampMs(doc.dataUltimaCompra),
                legacyTimestampMs(doc.atualizadoEm), legacyTimestampMs(doc.timestamp));
            merged.version = Math.max(Number(prev.version) || 0, Number.isInteger(doc.version) ? doc.version : 0);
            merged.is_deleted = Boolean(prev.is_deleted || doc.is_deleted);
            merged.soNaPromo = Boolean(prev.soNaPromo || doc.soNaPromo);
            merged.is_promo = Boolean(doc.ultimaCompraEmPromo ?? doc.is_promo ?? prev.is_promo);
            byName.set(key, merged);
        });
    });
    const items = Array.from(byName.entries()).map(([key, doc], index) => validateBackupItem({
        ...doc,
        id: legacyItemId(key),
        name: doc.nome,
        current_qty: doc.quantidadeAtual,
        min_qty: doc.quantidadeMinima,
        list_status: doc.list_status || "inactive",
        last_unit_price: Number(doc.ultimoPrecoUnitario ?? doc.precoPago ?? doc.ultimoPreco ?? doc.last_unit_price) || 0,
        price_unit_ref: doc.ultimaMedidaUnidade || doc.unidade || doc.price_unit_ref || "un",
        updated_at: doc.updated_at || 0,
        version: doc.version || 0
    }, index));
    return { items, markets };
}

function validateBackupMarkets(raw) {
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw)) {
        throw backupValidationError("lista de mercados inválida.", "invalid markets list.");
    }
    if (raw.length > BACKUP_MAX_MARKETS) {
        throw backupValidationError("mercados demais no arquivo.", "too many markets in file.");
    }
    const seen = new Set();
    const markets = [];
    raw.forEach((entry) => {
        const name = typeof entry === "string"
            ? entry.trim()
            : (entry && typeof entry === "object" ? String(entry.name || entry.nome || "").trim() : "");
        if (!name || name.length > BACKUP_MAX_MARKET_LENGTH) {
            throw backupValidationError("mercado com nome inválido no arquivo.", "market with invalid name in file.");
        }
        const key = name.toLowerCase();
        if (!seen.has(key)) {
            seen.add(key);
            markets.push(name);
        }
    });
    return markets;
}

/**
 * Validates the ENTIRE backup payload and returns a normalized copy.
 * Nothing is written anywhere by this function: validate first, then restore.
 * @returns {{items: Array<Object>, markets: Array<string>, legacy: boolean}}
 */
function validateBackupPayload(payload) {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw backupValidationError("o arquivo não contém um backup válido.", "the file does not contain a valid backup.");
    }
    const declaredApp = payload.app !== undefined ? payload.app : payload.appId;
    if (declaredApp !== undefined && !BACKUP_KNOWN_APP_IDS.includes(declaredApp)) {
        throw backupValidationError("este arquivo não é um backup deste app.", "this file is not a backup of this app.");
    }
    let items;
    let legacy = false;
    let legacyMarkets = [];
    if (Array.isArray(payload.items)) {
        if (payload.items.length > BACKUP_MAX_ITEMS) {
            throw backupValidationError("itens demais no arquivo.", "too many items in file.");
        }
        items = payload.items.map((raw, index) => validateBackupItem(raw, index));
        const seenIds = new Set();
        items.forEach((item) => {
            if (seenIds.has(item.id)) {
                throw backupValidationError("há itens duplicados no arquivo.", "there are duplicate items in the file.");
            }
            seenIds.add(item.id);
        });
    } else if (payload.collections && typeof payload.collections === "object" && !Array.isArray(payload.collections)) {
        legacy = true;
        const converted = convertLegacyCollections(payload.collections);
        items = converted.items;
        legacyMarkets = converted.markets;
    } else {
        throw backupValidationError("lista de itens não encontrada no arquivo.", "item list not found in the file.");
    }
    const markets = validateBackupMarkets([...(Array.isArray(payload.markets) ? payload.markets : []), ...legacyMarkets]);
    return { items, markets, legacy };
}

/**
 * Validates and parses a JSON backup file. Size is checked before reading
 * and the full schema is validated before resolving, so a bad file is
 * rejected before any data is touched.
 */
function parseAndValidateBackupFile(file) {
    return new Promise((resolve, reject) => {
        if (!file) {
            reject(backupValidationError("nenhum arquivo selecionado.", "no file selected."));
            return;
        }
        if (typeof file.size === "number" && file.size > BACKUP_MAX_FILE_BYTES) {
            reject(backupValidationError("arquivo grande demais (máx. 10 MB).", "file too large (max 10 MB)."));
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            try {
                const parsed = JSON.parse(String(reader.result || ""));
                resolve(validateBackupPayload(parsed));
            } catch (err) {
                if (err && err.code === "BACKUP_INVALID") {
                    reject(err);
                } else {
                    reject(backupValidationError(
                        "não foi possível ler o arquivo JSON. Verifique se o conteúdo é válido.",
                        "could not read the JSON file. Check that its contents are valid."
                    ));
                }
            }
        };
        reader.onerror = () => {
            reject(backupValidationError(
                "falha ao ler o arquivo de backup no navegador.",
                "failed to read the backup file in the browser."
            ));
        };
        reader.readAsText(file, "utf-8");
    });
}

/**
 * Restores backup data using 'merge' or 'replace' mode. The payload is
 * (re-)validated in full BEFORE any write; items are applied in a single
 * transaction; markets (localStorage) are written only after items succeed,
 * with best-effort rollback of the previous market list on failure.
 * @returns {Promise<{restoredCount: number, skippedCount: number, marketsCount: number, mode: string}>}
 */
async function restorePortableBackupPayload(payload, mode = "merge", options = {}) {
    const restoreMode = mode === "replace" ? "replace" : "merge";
    const validated = payload && Array.isArray(payload.items) && payload.legacy !== undefined && Array.isArray(payload.markets)
        ? validateBackupPayload({ app: BACKUP_APP_ID, items: payload.items, markets: payload.markets })
        : validateBackupPayload(payload);
    if (typeof applyBackupItems !== "function") {
        throw new Error("IndexedDB restore function is not available.");
    }
    let previousMarketsRaw = null;
    try { previousMarketsRaw = localStorage.getItem(BACKUP_MARKETS_STORAGE_KEY); } catch (_err) { /* ignore */ }

    // Anti-burla rule (free limit, closed 2027-01-01): restoring a backup
    // with >60 items keeps EVERY item (visible in catalog/history and in
    // future exports, nothing deleted), but only 60 stay ACTIVE/usable in
    // the list at once. Extras are flagged free_active=false and stay
    // visible yet blocked until the user archives/deletes active items to
    // free slots and activates chosen ones, or unlocks (all free at once).
    // MERGE updates existing items without cap (their active/blocked state
    // is preserved) and admits NEW names only into free active slots, so
    // repeated merges cannot expand usable items past the limit either.
    const paywall = (typeof window !== "undefined" && window.PantryPaywall) || null;
    const unlocked = options.unlocked !== undefined
        ? Boolean(options.unlocked)
        : Boolean(paywall && paywall.isUnlocked());
    const limit = Number(options.freeLimit) > 0
        ? Number(options.freeLimit)
        : (paywall && paywall.getFreeLimit ? paywall.getFreeLimit() : 60);
    const assignActive = (items) => {
        if (paywall && paywall.assignFreeActive) {
            return paywall.assignFreeActive(items, unlocked, limit);
        }
        // Standalone fallback (paywall module absent): same rule, input order.
        let slots = unlocked ? Infinity : limit;
        return items.map((item) => {
            const copy = { ...item };
            if (copy.is_deleted) { copy.free_active = false; return copy; }
            if (copy.free_active === false && !unlocked) return copy;
            copy.free_active = slots > 0;
            if (slots > 0) slots--;
            return copy;
        });
    };
    let itemsToApply = validated.items;
    let skippedByLimit = 0;
    if (restoreMode === "replace") {
        itemsToApply = assignActive(validated.items);
    } else if (typeof getAllItems === "function") {
        const existing = await getAllItems();
        const existingIds = new Set(existing.map((it) => it.id));
        const existingByName = new Map(existing.filter((it) => !it.is_deleted)
            .map((it) => [backupNormalizeName(it.normalized_name || it.name), it]));
        const existingNames = new Set(existingByName.keys());
        // Normalize a legacy over-limit catalog in memory for slot counting;
        // the app persists the same assignment on load.
        const normalizedExisting = assignActive(existing);
        let activeCount = normalizedExisting.filter(
            (it) => !it.is_deleted && it.free_active !== false).length;
        if (unlocked) activeCount = 0;
        itemsToApply = validated.items.filter((item) => {
            const key = backupNormalizeName(item.normalized_name || item.name);
            // Same product under a different id (e.g. Lista import): adopt
            // the stored id so merge compares versions, no duplicate.
            if (!existingIds.has(item.id) && existingByName.has(key)) {
                item.id = existingByName.get(key).id;
            }
            const stored = existing.find((it) => it.id === item.id)
                || existingByName.get(key);
            if (stored || existingNames.has(key)) {
                // Existing item: preserve its active/blocked state; a backup
                // can never activate a blocked item by merging over it.
                if (stored && !unlocked) {
                    const norm = normalizedExisting.find((it) => it.id === stored.id);
                    item.free_active = norm ? norm.free_active !== false : stored.free_active !== false;
                    item.free_archived = Boolean(stored.free_archived);
                } else if (unlocked) {
                    item.free_active = true;
                }
                return true;
            }
            if (unlocked || activeCount < limit) {
                item.free_active = true;
                activeCount++;
                existingNames.add(key);
                return true;
            }
            skippedByLimit++;
            return false;
        });
    }
    const result = await applyBackupItems(itemsToApply, restoreMode);

    let marketsCount = 0;
    try {
        const current = restoreMode === "replace" ? [] : readStoredMarketsForBackup();
        const merged = Array.from(new Set([...current, ...validated.markets]));
        localStorage.setItem(BACKUP_MARKETS_STORAGE_KEY, JSON.stringify(merged));
        marketsCount = merged.length;
    } catch (err) {
        try {
            if (previousMarketsRaw === null) {
                localStorage.removeItem(BACKUP_MARKETS_STORAGE_KEY);
            } else {
                localStorage.setItem(BACKUP_MARKETS_STORAGE_KEY, previousMarketsRaw);
            }
        } catch (_rollbackErr) { /* best effort */ }
        throw err;
    }

    const finalItems = restoreMode === "replace"
        ? itemsToApply
        : (typeof getAllItems === "function" ? await getAllItems() : itemsToApply);
    const activeCount = finalItems.filter(
        (it) => !it.is_deleted && (unlocked || it.free_active !== false)).length;
    const blockedCount = unlocked ? 0 : finalItems.filter(
        (it) => !it.is_deleted && it.free_active === false).length;
    return {
        restoredCount: result.appliedCount,
        skippedCount: result.skippedCount,
        skippedByLimit,
        activeCount,
        blockedCount,
        marketsCount,
        mode: restoreMode
    };
}
