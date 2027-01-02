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
const BACKUP_KNOWN_APP_IDS = ["tio_do_estoque", "entry-in-my-pantry", "entry_in_my_pantry"];
const BACKUP_VALID_LIST_STATUSES = ["inactive", "pending", "in_cart", "awaiting_storage"];
const BACKUP_NUMERIC_FIELDS = [
    "current_qty", "min_qty", "quantidadeAtual", "quantidadeMinima",
    "last_unit_price", "precoPago", "precoCarrinho", "ultimoPreco",
    "ultimoPrecoUnitario", "melhorPreco", "melhorPrecoPromo", "melhorPrecoNormal",
    "melhorUnitPromo", "melhorUnitNormal", "ultimaMedidaQtd", "unidadesCompradas"
];
const BACKUP_BOOLEAN_FIELDS = ["is_deleted", "is_promo", "soNaPromo", "ultimaCompraEmPromo"];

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
    const lang = (typeof window !== "undefined" && window.I18N && window.I18N.getLang)
        ? window.I18N.getLang() : "pt-BR";
    return lang === "pt-BR" ? "tio-do-estoque" : "entry-in-my-pantry";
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
function assertSafeBackupValue(value, depth) {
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
        if (!Number.isFinite(value) || Math.abs(value) > BACKUP_MAX_NUMBER * 1000) {
            throw backupValidationError("número inválido no arquivo.", "invalid number in file.");
        }
        return;
    }
    if (Array.isArray(value)) {
        if (value.length > BACKUP_MAX_ITEMS) {
            throw backupValidationError("lista grande demais no arquivo.", "list too large in file.");
        }
        value.forEach((entry) => assertSafeBackupValue(entry, depth + 1));
        return;
    }
    if (value && typeof value === "object") {
        Object.keys(value).forEach((key) => {
            if (key === "__proto__" || key === "constructor" || key === "prototype") {
                throw backupValidationError("chave não permitida no arquivo.", "disallowed key in file.");
            }
            assertSafeBackupValue(value[key], depth + 1);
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

/**
 * Converts legacy Firestore-era `collections` backups into current items.
 * Legacy entries carry no reliable timestamp, so updated_at stays 0: in merge
 * mode they only fill gaps and never overwrite newer local data.
 */
function convertLegacyCollections(collections) {
    const byId = new Map();
    Object.keys(collections).forEach((col) => {
        const arr = collections[col];
        if (!Array.isArray(arr)) {
            throw backupValidationError(`coleção legada "${col}" inválida.`, `legacy collection "${col}" is invalid.`);
        }
        if (arr.length > BACKUP_MAX_ITEMS) {
            throw backupValidationError("backup grande demais.", "backup too large.");
        }
        arr.forEach((doc, index) => {
            if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
                throw backupValidationError(`item legado ${index + 1} inválido.`, `legacy item ${index + 1} is invalid.`);
            }
            const converted = validateBackupItem({
                id: typeof doc.id === "string" && doc.id ? doc.id : `legacy_${col}_${index}`,
                name: doc.nome || doc.name,
                current_qty: Number(doc.quantidadeAtual !== undefined ? doc.quantidadeAtual : (doc.current_qty || 0)),
                min_qty: Number(doc.quantidadeMinima !== undefined ? doc.quantidadeMinima : (doc.min_qty || 0)),
                list_status: col === "lista_atual" ? "pending" : (col === "estoque" ? "awaiting_storage" : "inactive"),
                last_unit_price: Number(doc.precoPago !== undefined ? doc.precoPago : (doc.last_unit_price || 0)),
                price_unit_ref: doc.unidade || doc.price_unit_ref || "un",
                updated_at: Number(doc.updated_at) || 0,
                version: Number.isInteger(doc.version) ? doc.version : 0,
                is_deleted: Boolean(doc.is_deleted),
                soNaPromo: Boolean(doc.soNaPromo)
            }, index);
            const previous = byId.get(converted.id);
            if (previous) {
                converted.current_qty = Math.max(previous.current_qty, converted.current_qty);
                converted.min_qty = Math.max(previous.min_qty, converted.min_qty);
                if (previous.list_status === "pending") converted.list_status = "pending";
            }
            byId.set(converted.id, converted);
        });
    });
    return Array.from(byId.values());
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
    if (payload.app !== undefined && !BACKUP_KNOWN_APP_IDS.includes(payload.app)) {
        throw backupValidationError("este arquivo não é um backup deste app.", "this file is not a backup of this app.");
    }
    let items;
    let legacy = false;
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
        items = convertLegacyCollections(payload.collections);
    } else {
        throw backupValidationError("lista de itens não encontrada no arquivo.", "item list not found in the file.");
    }
    const markets = validateBackupMarkets(payload.markets);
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
async function restorePortableBackupPayload(payload, mode = "merge") {
    const restoreMode = mode === "replace" ? "replace" : "merge";
    const validated = payload && Array.isArray(payload.items) && payload.legacy !== undefined && Array.isArray(payload.markets)
        ? validateBackupPayload({ app: BACKUP_APP_ID, items: payload.items, markets: payload.markets })
        : validateBackupPayload(payload);
    if (typeof applyBackupItems !== "function") {
        throw new Error("IndexedDB restore function is not available.");
    }
    let previousMarketsRaw = null;
    try { previousMarketsRaw = localStorage.getItem(BACKUP_MARKETS_STORAGE_KEY); } catch (_err) { /* ignore */ }

    const result = await applyBackupItems(validated.items, restoreMode);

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

    return {
        restoredCount: result.appliedCount,
        skippedCount: result.skippedCount,
        marketsCount,
        mode: restoreMode
    };
}
