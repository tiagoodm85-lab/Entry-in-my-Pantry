/**
 * @fileoverview Client-side receipt OCR (Gemini Vision BYOK) and optional barcode
 * scanner module for Tio do Estoque / Entry in my Pantry.
 *
 * @architecture
 * - Pure Vanilla JS (ES5/ES6 browser global `window.ScannerCamera`) with zero build steps.
 * - Compresses receipt photos client-side via HTML5 Canvas before sending to Gemini Vision.
 * - Reads user-supplied API key exclusively from `localStorage` (BYOK — Bring Your Own Key).
 * - Never writes directly to IndexedDB or Firestore; returns normalized staging data to `script.js`
 *   so the user can review and reconcile items before confirming checkout.
 * - Provides optional barcode scanning via native `BarcodeDetector` + Open Food Facts API.
 */

(function (global) {
  "use strict";

  // =========================================================================
  // CONSTANTS & CONFIGURATION
  // =========================================================================

  const STORAGE_KEY_GEMINI = "pantry_byok_gemini_api_key";
  const MAX_IMAGE_WIDTH = 1280;
  const JPEG_QUALITY = 0.75;
  // gemini-2.0-flash was shut down by Google on 2026-06-01 (Gemini API
  // deprecations page); gemini-3.6-flash is the replacement Google names.
  const GEMINI_MODEL = "gemini-3.6-flash";
  const GEMINI_TIMEOUT_MS = 30000;
  const OPEN_FOOD_FACTS_TIMEOUT_MS = 10000;
  const MAX_RECEIPT_FILE_BYTES = 15 * 1024 * 1024; // 15 MB before compression
  const LOW_CONFIDENCE_THRESHOLD = 0.75;

  const VALID_STORAGE_LOCATIONS = ["geladeira", "despensa", "freezer", "fruteira"];
  const VALID_ITEM_TYPES = ["alimento", "bebida", "limpeza", "higiene", "outro"];

  // =========================================================================
  // NORMALIZATION & BYOK KEY MANAGEMENT
  // =========================================================================

  /**
   * Normalizes a product name for accent-insensitive, case-insensitive matching
   * across storage records.
   *
   * @param {string} rawText - Raw product name or receipt label.
   * @returns {string} Normalized alphanumeric string with single spaces.
   */
  function normalizeName(rawText) {
    if (!rawText || typeof rawText !== "string") {
      return "";
    }
    return rawText
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  /**
   * Retrieves the user's BYOK Gemini API key stored locally on this device.
   *
   * @returns {string} API key string, or empty string if not configured.
   */
  function getApiKey() {
    try {
      return (global.localStorage.getItem(STORAGE_KEY_GEMINI) || "").trim();
    } catch (_err) {
      return "";
    }
  }

  /**
   * Persists the user's BYOK Gemini API key exclusively in local device storage.
   *
   * @param {string} apiKey - Google AI Studio API key.
   * @returns {boolean} True when saved successfully, false otherwise.
   */
  function saveApiKey(apiKey) {
    try {
      const cleaned = String(apiKey || "").trim();
      if (!cleaned) {
        global.localStorage.removeItem(STORAGE_KEY_GEMINI);
        return true;
      }
      global.localStorage.setItem(STORAGE_KEY_GEMINI, cleaned);
      return true;
    } catch (_err) {
      return false;
    }
  }

  /**
   * Removes the stored BYOK Gemini API key from this device.
   */
  function clearApiKey() {
    try {
      global.localStorage.removeItem(STORAGE_KEY_GEMINI);
    } catch (_err) {
      // Storage may be unavailable in restricted browsing modes.
    }
  }

  // =========================================================================
  // CLIENT-SIDE IMAGE COMPRESSION (HTML5 CANVAS)
  // =========================================================================

  /**
   * Compresses an image File into a resized JPEG base64 payload (no data-URL prefix).
   * Why: supermarket receipts are often 4–12 MB on mobile; resizing to <= 1280px
   * keeps upload latency low and preserves receipt text legibility.
   *
   * @param {File|Blob} file - Image file selected from camera or gallery.
   * @param {number} [maxWidth=1280] - Maximum width in pixels.
   * @param {number} [quality=0.75] - JPEG compression quality (0.0 to 1.0).
   * @returns {Promise<{base64: string, mimeType: string, width: number, height: number}>}
   * @throws {Error} When the file cannot be decoded as an image.
   */
  function compressImageToBase64(file, maxWidth = MAX_IMAGE_WIDTH, quality = JPEG_QUALITY) {
    return new Promise((resolve, reject) => {
      if (!file) {
        reject(new Error("No image file provided."));
        return;
      }

      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Failed to read image file."));
      reader.onload = (event) => {
        const img = new Image();
        img.onerror = () => reject(new Error("Failed to decode image file."));
        img.onload = () => {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const targetWidth = Math.max(1, Math.round(img.width * scale));
          const targetHeight = Math.max(1, Math.round(img.height * scale));

          const canvas = document.createElement("canvas");
          canvas.width = targetWidth;
          canvas.height = targetHeight;

          const ctx = canvas.getContext("2d");
          if (!ctx) {
            reject(new Error("Canvas 2D context is unavailable."));
            return;
          }

          ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
          const dataUrl = canvas.toDataURL("image/jpeg", quality);
          const base64 = dataUrl.split(",")[1] || "";

          resolve({
            base64,
            mimeType: "image/jpeg",
            width: targetWidth,
            height: targetHeight
          });
        };
        img.src = event.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  // =========================================================================
  // GEMINI VISION RECEIPT EXTRACTION
  // =========================================================================

  /**
   * Builds the extraction prompt enforcing the structured JSON receipt contract.
   *
   * @returns {string} System/user prompt for Gemini Vision.
   */
  function buildReceiptPrompt() {
    return [
      "You are an expert grocery receipt parser for Canadian and Brazilian supermarkets",
      "(e.g., Walmart, No Frills, Food Basics, Sobeys, Costco, Zehrs, Superstore).",
      "Analyze the receipt image and return ONLY valid JSON matching this exact schema:",
      "{",
      '  "mercadoDetectado": "Store name or empty string",',
      '  "dataRecibo": "YYYY-MM-DD or empty string",',
      '  "itens": [',
      "    {",
      '      "textoOriginal": "Exact line printed on receipt",',
      '      "nome": "Clean human-readable product name in Portuguese (e.g., Leite, Queijo, Tomate)",',
      '      "nomeNormalizado": "lowercase ascii normalized name",',
      '      "quantidadeComprada": 1,',
      '      "precoUnitario": null,',
      '      "precoTotal": null,',
      '      "volumePorUnidade": null,',
      '      "unidadeMedida": "",',
      '      "tipoItem": "alimento",',
      '      "localSugerido": "despensa",',
      '      "confianca": 0.9,',
      '      "requerRevisao": false',
      "    }",
      "  ]",
      "}",
      "Rules:",
      "- Exclude taxes (HST/GST), subtotals, totals, payment lines, loyalty points, and discounts.",
      "- Translate cryptic receipt abbreviations (e.g., 'GRT VAL MLK 2%' -> 'Leite').",
      "- quantidadeComprada MUST be a positive whole integer (packages/units bought). Use explicit multipliers (e.g., '2 x', '3 @') when present.",
      "- Extract precoUnitario (price per unit) and precoTotal (line total) as numbers when printed; null when absent. Never invent prices.",
      "- Extract weight/volume (kg, g, lb, L, ml) into volumePorUnidade (number) and unidadeMedida (string) ONLY as reference metadata.",
      "- localSugerido must be one of: geladeira, despensa, freezer, fruteira.",
      "- tipoItem must be one of: alimento, bebida, limpeza, higiene, outro.",
      "- Set requerRevisao to true whenever confianca < 0.75 or when text is blurry/ambiguous.",
      "- Return JSON only, without markdown fences."
    ].join("\n");
  }

  /**
   * Parses and sanitizes the raw JSON text returned by Gemini Vision.
   *
   * @param {string} rawText - Model output string.
   * @returns {{mercadoDetectado: string, dataRecibo: string, itens: Array<Object>}}
   */
  function sanitizeReceiptPayload(rawText) {
    const cleaned = String(rawText || "")
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    const parsed = JSON.parse(cleaned);
    const rawItems = Array.isArray(parsed && parsed.itens) ? parsed.itens : [];

    const itens = rawItems
      .map((item) => {
        const name = String(item && item.nome ? item.nome : "").trim();
        const originalText = String(item && item.textoOriginal ? item.textoOriginal : name).trim();
        const normalized = normalizeName(item && item.nomeNormalizado ? item.nomeNormalizado : name);

        if (!name || !normalized) {
          return null;
        }

        const rawQty = Number(item && item.quantidadeComprada);
        const qty = Number.isFinite(rawQty) && rawQty >= 1 ? Math.round(rawQty) : 1;

        const rawConf = Number(item && item.confianca);
        const confianca = Number.isFinite(rawConf)
          ? Math.min(1, Math.max(0, rawConf))
          : 0.5;

        const rawVol = item && item.volumePorUnidade !== null && item.volumePorUnidade !== ""
          ? Number(item.volumePorUnidade)
          : null;
        const volumePorUnidade = Number.isFinite(rawVol) && rawVol > 0 ? rawVol : null;

        const rawUnitPrice = item && item.precoUnitario !== null && item.precoUnitario !== "" ? Number(item.precoUnitario) : null;
        const rawTotalPrice = item && item.precoTotal !== null && item.precoTotal !== "" ? Number(item.precoTotal) : null;
        let precoUnitario = Number.isFinite(rawUnitPrice) && rawUnitPrice > 0 ? rawUnitPrice : null;
        const precoTotal = Number.isFinite(rawTotalPrice) && rawTotalPrice > 0 ? rawTotalPrice : null;
        if (precoUnitario === null && precoTotal !== null) precoUnitario = precoTotal / qty;

        const localRaw = String(item && item.localSugerido ? item.localSugerido : "despensa").toLowerCase();
        const localSugerido = VALID_STORAGE_LOCATIONS.includes(localRaw) ? localRaw : "despensa";

        const typeRaw = String(item && item.tipoItem ? item.tipoItem : "alimento").toLowerCase();
        const tipoItem = VALID_ITEM_TYPES.includes(typeRaw) ? typeRaw : "alimento";

        return {
          textoOriginal: originalText,
          nome: name,
          nomeNormalizado: normalized,
          quantidadeComprada: qty,
          precoUnitario,
          precoTotal,
          volumePorUnidade,
          unidadeMedida: String(item && item.unidadeMedida ? item.unidadeMedida : "").trim(),
          tipoItem,
          localSugerido,
          confianca,
          requerRevisao: Boolean(item && item.requerRevisao) || confianca < LOW_CONFIDENCE_THRESHOLD
        };
      })
      .filter(Boolean);

    return {
      mercadoDetectado: String(parsed && parsed.mercadoDetectado ? parsed.mercadoDetectado : "").trim(),
      dataRecibo: String(parsed && parsed.dataRecibo ? parsed.dataRecibo : "").trim(),
      itens
    };
  }

  /**
   * Builds the Gemini generateContent endpoint. The API key is sent via the
   * `x-goog-api-key` header, never in the URL (URLs end up in logs/history).
   * @returns {string} Well-formed endpoint URL without credentials.
   */
  function buildGeminiEndpoint() {
    return (
      "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(GEMINI_MODEL) +
      ":generateContent"
    );
  }

  /**
   * Builds the Open Food Facts product lookup URL for a barcode.
   * @param {string} cleanCode - Digits-only barcode.
   * @returns {string} Well-formed URL.
   */
  function buildOpenFoodFactsUrl(cleanCode) {
    return (
      "https://world.openfoodfacts.org/api/v2/product/" +
      encodeURIComponent(cleanCode) +
      ".json?fields=product_name,product_name_pt,brands,quantity"
    );
  }

  /**
   * fetch() with an AbortController timeout so a hung network cannot leave
   * the scanner spinning forever.
   */
  async function fetchWithTimeout(url, options, timeoutMs) {
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      return await fetch(url, controller ? { ...options, signal: controller.signal } : options);
    } catch (err) {
      if (err && err.name === "AbortError") {
        const timeoutErr = new Error("Request timed out after " + Math.round(timeoutMs / 1000) + "s.");
        timeoutErr.code = "REQUEST_TIMEOUT";
        throw timeoutErr;
      }
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  /**
   * Compresses a receipt image and extracts structured items via Gemini Vision (BYOK).
   *
   * @param {File|Blob} file - Receipt image captured by camera or picked from gallery.
   * @param {string} [explicitApiKey] - Optional key override; falls back to `localStorage`.
   * @returns {Promise<{mercadoDetectado: string, dataRecibo: string, itens: Array<Object>}>}
   * @throws {Error} When API key is missing, network fails, or response cannot be parsed.
   */
  async function processReceiptImage(file, explicitApiKey) {
    const apiKey = String(explicitApiKey || getApiKey()).trim();
    if (!apiKey) {
      const error = new Error("BYOK_KEY_MISSING");
      error.code = "BYOK_KEY_MISSING";
      throw error;
    }

    if (file && typeof file.size === "number" && file.size > MAX_RECEIPT_FILE_BYTES) {
      throw new Error("Receipt image is too large (max 15 MB).");
    }
    if (file && file.type && !String(file.type).startsWith("image/")) {
      throw new Error("Receipt file is not an image.");
    }
    const compressed = await compressImageToBase64(file);
    const endpoint = buildGeminiEndpoint();

    const requestBody = {
      contents: [
        {
          parts: [
            { text: buildReceiptPrompt() },
            {
              inline_data: {
                mime_type: compressed.mimeType,
                data: compressed.base64
              }
            }
          ]
        }
      ],
      generationConfig: {
        // No temperature: Gemini 3.x models deprecate sampling parameters.
        responseMimeType: "application/json"
      }
    };

    const response = await fetchWithTimeout(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify(requestBody)
    }, GEMINI_TIMEOUT_MS);

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error("Gemini Vision API error (" + response.status + "): " + errText.slice(0, 160));
    }

    const data = await response.json();
    const candidateText =
      data &&
      data.candidates &&
      data.candidates[0] &&
      data.candidates[0].content &&
      data.candidates[0].content.parts &&
      data.candidates[0].content.parts[0] &&
      data.candidates[0].content.parts[0].text;

    if (!candidateText) {
      throw new Error("Gemini Vision returned an empty response.");
    }

    return sanitizeReceiptPayload(candidateText);
  }

  // =========================================================================
  // CART & INVENTORY MERGE ENGINE (IN-MEMORY RECONCILIATION)
  // =========================================================================

  /**
   * Merges extracted receipt items with the current awaiting queue and stock snapshot
   * in memory without mutating persistent storage.
   *
   * @param {Array<Object>} receiptItems - Items returned by `processReceiptImage`.
   * @param {Array<Object>} awaitingItems - Snapshot docs from cart / awaiting queue.
   * @param {Array<Object>} stockItems - Snapshot docs from pantry inventory.
   * @returns {Array<Object>} Unified staging array ready for visual reconciliation.
   */
  function mergeReceiptWithCart(receiptItems, awaitingItems, stockItems) {
    const safeReceipt = Array.isArray(receiptItems) ? receiptItems : [];
    const safeAwaiting = Array.isArray(awaitingItems) ? awaitingItems : [];
    const safeStock = Array.isArray(stockItems) ? stockItems : [];

    const awaitingByNorm = new Map();
    safeAwaiting.forEach((doc) => {
      const key = normalizeName(doc.nomeNormalizado || doc.nome || doc.name);
      if (key && !awaitingByNorm.has(key)) {
        awaitingByNorm.set(key, doc);
      }
    });

    const stockByNorm = new Map();
    safeStock.forEach((doc) => {
      const key = normalizeName(doc.nomeNormalizado || doc.nome || doc.name);
      if (key && !stockByNorm.has(key)) {
        stockByNorm.set(key, doc);
      }
    });

    const matchedAwaitingKeys = new Set();
    const staging = [];

    safeReceipt.forEach((rec, index) => {
      const key = normalizeName(rec.nomeNormalizado || rec.nome);
      const awaitingDoc = awaitingByNorm.get(key) || null;
      const stockDoc = stockByNorm.get(key) || null;

      if (awaitingDoc) {
        matchedAwaitingKeys.add(key);
      }

      staging.push({
        idTemp: "rec_" + Date.now() + "_" + index,
        nome: rec.nome,
        nomeNormalizado: key,
        textoOriginalRecibo: rec.textoOriginal || "",
        quantidadeComprada: Math.max(1, Math.round(Number(rec.quantidadeComprada) || 1)),
        precoUnitario: Number(rec.precoUnitario) > 0 ? Number(rec.precoUnitario) : null,
        precoTotal: Number(rec.precoTotal) > 0 ? Number(rec.precoTotal) : null,
        volumePorUnidade: rec.volumePorUnidade || (stockDoc ? stockDoc.volumePorUnidade || null : null),
        unidadeMedida: rec.unidadeMedida || (stockDoc ? stockDoc.unidadeMedida || "" : ""),
        localSugerido: (stockDoc && stockDoc.local) || rec.localSugerido || "despensa",
        origem: "recibo_ocr",
        statusBadge: awaitingDoc ? "merged" : "new",
        confianca: typeof rec.confianca === "number" ? rec.confianca : 0.8,
        requerRevisao: Boolean(rec.requerRevisao),
        aguardandoDocId: awaitingDoc ? awaitingDoc.id || null : null,
        estoqueDocId: stockDoc ? stockDoc.id || null : null
      });
    });

    // Preserve cart/list items that were not detected in the receipt photo.
    safeAwaiting.forEach((doc, index) => {
      const key = normalizeName(doc.nomeNormalizado || doc.nome || doc.name);
      if (!key || matchedAwaitingKeys.has(key)) {
        return;
      }

      const stockDoc = stockByNorm.get(key) || null;
      staging.push({
        idTemp: "cart_" + Date.now() + "_" + index,
        nome: doc.nome || doc.name,
        nomeNormalizado: key,
        textoOriginalRecibo: "",
        quantidadeComprada: Math.max(1, Math.round(Number(doc.quantidadeComprada) || 1)),
        volumePorUnidade: stockDoc ? stockDoc.volumePorUnidade || null : null,
        unidadeMedida: stockDoc ? stockDoc.unidadeMedida || "" : "",
        localSugerido: (stockDoc && stockDoc.local) || doc.localSugerido || "despensa",
        origem: "carrinho",
        statusBadge: "cart_only",
        confianca: 1,
        requerRevisao: false,
        aguardandoDocId: doc.id || null,
        estoqueDocId: stockDoc ? stockDoc.id || null : null
      });
    });

    return staging;
  }


  /**
   * Pure import plan: reviewed receipt rows -> stock operations.
   * Removed/invalid rows are skipped; duplicate names aggregate; existing
   * catalog items (accent-insensitive) get stock summed, missing ones created.
   */
  function buildReceiptImportPlan(reviewItems, catalogItems) {
    const catalogByNorm = new Map();
    (Array.isArray(catalogItems) ? catalogItems : []).forEach((doc) => {
      const key = normalizeName(doc && (doc.nomeNormalizado || doc.nome || doc.name));
      if (key && !catalogByNorm.has(key)) catalogByNorm.set(key, doc);
    });
    const grouped = new Map();
    (Array.isArray(reviewItems) ? reviewItems : []).forEach((row) => {
      if (!row || row.removido || row.removed) return;
      const nome = String(row.nome || row.name || "").trim().toLowerCase();
      const key = normalizeName(nome);
      const qty = Math.round(Number(row.quantidadeComprada ?? row.quantidade ?? row.unidades));
      if (!key || !Number.isFinite(qty) || qty <= 0) return;
      const price = Number(row.precoUnitario ?? row.preco);
      const prev = grouped.get(key);
      if (prev) {
        prev.quantidade += qty;
        if (Number.isFinite(price) && price > 0) prev.precoUnitario = price;
      } else {
        grouped.set(key, {
          nome, nomeNormalizado: key, quantidade: qty,
          precoUnitario: Number.isFinite(price) && price > 0 ? price : null,
          localSugerido: row.localSugerido || "despensa"
        });
      }
    });
    return Array.from(grouped.values()).map((row) => {
      const existing = catalogByNorm.get(row.nomeNormalizado) || null;
      const currentQty = existing ? Math.max(0, Math.trunc(Number(existing.current_qty ?? existing.quantidadeAtual) || 0)) : 0;
      return {
        ...row,
        existingId: existing ? existing.id || null : null,
        isNew: !existing,
        currentQty,
        nextQty: currentQty + row.quantidade
      };
    });
  }

  /** Stable fingerprint to warn/block importing the same receipt twice. */
  function receiptFingerprint(payload) {
    const items = (payload && Array.isArray(payload.itens) ? payload.itens : [])
      .map((i) => [normalizeName(i.nome), Math.round(Number(i.quantidadeComprada) || 1),
        Number(i.precoUnitario) > 0 ? Number(i.precoUnitario).toFixed(2) : ""].join(":"))
      .sort().join("|");
    return [normalizeName(payload && payload.mercadoDetectado), String((payload && payload.dataRecibo) || ""), items].join("#");
  }

  // =========================================================================
  // OPTIONAL BARCODE SUPPORT (NATIVE BarcodeDetector + OPEN FOOD FACTS)
  // =========================================================================

  /**
   * Checks whether the current browser supports the native `BarcodeDetector` API.
   *
   * @returns {boolean}
   */
  function isBarcodeSupported() {
    return typeof global.BarcodeDetector === "function";
  }

  /**
   * Detects the first barcode from an image File using the native `BarcodeDetector` API.
   *
   * @param {File|Blob} file - Image containing a barcode (EAN-13, UPC-A, etc.).
   * @returns {Promise<string|null>} Decoded barcode string, or null if none found.
   */
  async function detectBarcodeFromImage(file) {
    if (!isBarcodeSupported()) {
      throw new Error("BARCODE_API_UNSUPPORTED");
    }

    const bitmap = await createImageBitmap(file);
    const detector = new global.BarcodeDetector({
      formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128"]
    });
    const codes = await detector.detect(bitmap);
    if (bitmap.close) {
      bitmap.close();
    }
    return codes && codes.length > 0 ? String(codes[0].rawValue || "").trim() : null;
  }

  /**
   * Looks up product metadata by barcode using the free Open Food Facts API.
   *
   * @param {string} barcode - EAN/UPC barcode string.
   * @returns {Promise<Object|null>} Normalized staging item or null if not found.
   */
  async function lookupBarcodeOpenFoodFacts(barcode) {
    const cleanCode = String(barcode || "").replace(/\D/g, "");
    if (!cleanCode) {
      return null;
    }

    const url = buildOpenFoodFactsUrl(cleanCode);

    const response = await fetchWithTimeout(url, {}, OPEN_FOOD_FACTS_TIMEOUT_MS);
    if (!response.ok) {
      return null;
    }

    const data = await response.json();
    if (!data || data.status !== 1 || !data.product) {
      return null;
    }

    const name = (data.product.product_name_pt || data.product.product_name || "").trim();
    if (!name) {
      return null;
    }

    return {
      textoOriginal: "BARCODE:" + cleanCode,
      nome: name,
      nomeNormalizado: normalizeName(name),
      quantidadeComprada: 1,
      volumePorUnidade: null,
      unidadeMedida: String(data.product.quantity || "").trim(),
      tipoItem: "alimento",
      localSugerido: "despensa",
      confianca: 0.9,
      requerRevisao: false
    };
  }

  // =========================================================================
  // PUBLIC API EXPORT
  // =========================================================================

  global.ScannerCamera = {
    GEMINI_MODEL,
    buildGeminiEndpoint,
    buildOpenFoodFactsUrl,
    normalizeName,
    getApiKey,
    saveApiKey,
    clearApiKey,
    compressImageToBase64,
    processReceiptImage,
    mergeReceiptWithCart,
    buildReceiptImportPlan,
    receiptFingerprint,
    sanitizeReceiptPayload,
    isBarcodeSupported,
    detectBarcodeFromImage,
    lookupBarcodeOpenFoodFacts
  };
})(window);