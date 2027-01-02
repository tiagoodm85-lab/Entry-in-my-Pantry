/**
 * @fileoverview Freemium entitlement + billing layer (hybrid model approved
 * 2026-12-31 after market research).
 *
 * Free forever: unlimited shopping list, up to 60 catalog items, and
 * backup/export/import/delete always free. In Brazil, NFC-e QR receipt
 * reading is also FREE in the basic plan (decision 2027-01-01: never charge
 * for what the local competitor gives away). One-time unlock (test price
 * CA$ 4.99, localized manually per market) removes the catalog limit and
 * enables history/prices plus the BYOK photo receipt scanner. Hitting the limit only blocks adding a
 * NEW catalog item — existing data is never read-only or held hostage.
 *
 * Billing: on native (Capacitor) it calls the PantryBilling plugin over
 * Google Play Billing; no real charge happens until that plugin is enabled
 * in the store build. On the web test build, purchase is a clearly labelled
 * simulation so the flow (and the scanner) can be validated end to end.
 */
(function (global) {
  "use strict";

  var FREE_CATALOG_LIMIT = 60;
  var WARN_THRESHOLD = Math.ceil(FREE_CATALOG_LIMIT * 0.8); // 48
  var PRODUCT_ID = "pantry_unlock_full";
  var PRICE_LABEL = "CA$ 4.99";
  // Display label per market. Final localized prices are set in Google Play
  // per country; these labels mirror the decided price until then (US full
  // price US$ 9.99 decided 2027-01-01, with a cheaper launch promotion to
  // be defined; shown as US$ 9.99 test label). Brazil launch price
  // R$ 9,90 decided 2027-01-01 (full price planned R$ 14,90).
  var PRICE_LABELS = { "pt-BR": "R$ 9,90", "en": "CA$ 4.99", "en-US": "US$ 9.99", "fr-CA": "4,99 $" };
  function getPriceLabel(lang) {
    var key = lang || (global.I18N && global.I18N.getLang ? global.I18N.getLang() : "en");
    return PRICE_LABELS[key] || PRICE_LABEL;
  }
  var ENTITLEMENT_KEY = "tio_do_estoque_unlock_v1";
  var OFFER_FLAGS_KEY = "tio_do_estoque_offer_flags_v1";

  function storageOrDefault(storage) {
    if (storage) return storage;
    try { return global.localStorage; } catch (_e) { return null; }
  }

  function readJson(storage, key, fallback) {
    var store = storageOrDefault(storage);
    if (!store) return fallback;
    try {
      var raw = store.getItem(key);
      var parsed = raw ? JSON.parse(raw) : null;
      return parsed && typeof parsed === "object" ? parsed : fallback;
    } catch (_e) { return fallback; }
  }

  function writeJson(storage, key, value) {
    var store = storageOrDefault(storage);
    if (!store) return false;
    try { store.setItem(key, JSON.stringify(value)); return true; }
    catch (_e) { return false; }
  }

  function getEntitlement(storage) {
    var ent = readJson(storage, ENTITLEMENT_KEY, null);
    if (ent && ent.unlocked === true) return ent;
    return { unlocked: false };
  }

  function isUnlocked(storage) {
    return getEntitlement(storage).unlocked === true;
  }

  function setUnlocked(source, storage) {
    var ent = { unlocked: true, source: source || "unknown", at: Date.now() };
    writeJson(storage, ENTITLEMENT_KEY, ent);
    return ent;
  }

  /** New catalog items are the only thing the free tier limits. */
  function canAddNewCatalogItem(catalogCount, unlocked) {
    if (unlocked) return true;
    return Number(catalogCount || 0) < FREE_CATALOG_LIMIT;
  }

  function remainingFreeSlots(catalogCount, unlocked) {
    if (unlocked) return Infinity;
    return Math.max(0, FREE_CATALOG_LIMIT - Number(catalogCount || 0));
  }

  /**
   * Which dismissible offer (if any) should show now.
   * Stages: "first" (first session), "warn80" (>=80% of limit),
   * "limit" (at/over limit). Each stage shows at most once until dismissed
   * flag is recorded; the limit stage may re-show on a blocked attempt.
   */
  function offerStage(catalogCount, unlocked, flags) {
    if (unlocked) return null;
    var count = Number(catalogCount || 0);
    var seen = flags || {};
    if (count >= FREE_CATALOG_LIMIT) return "limit";
    if (count >= WARN_THRESHOLD && !seen.warn80) return "warn80";
    if (!seen.first) return "first";
    return null;
  }

  function getOfferFlags(storage) {
    return readJson(storage, OFFER_FLAGS_KEY, {});
  }

  function markOfferSeen(stage, storage) {
    if (!stage) return getOfferFlags(storage);
    var flags = getOfferFlags(storage);
    flags[stage] = Date.now();
    writeJson(storage, OFFER_FLAGS_KEY, flags);
    return flags;
  }

  function isNative() {
    var cap = global.Capacitor;
    return Boolean(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
  }

  function nativePlugin() {
    var cap = global.Capacitor;
    return (cap && cap.Plugins && cap.Plugins.PantryBilling) || null;
  }

  /**
   * Billing service stub: real Play Billing on native when the plugin is
   * present/enabled; labelled simulation on web; explicit unavailable
   * result on native without the plugin (never a fake unlock there).
   */
  var BillingService = {
    productId: PRODUCT_ID,
    get priceLabel() { return getPriceLabel(); },
    getPriceLabel: getPriceLabel,
    isNative: isNative,
    isSimulation: function () { return !isNative(); },

    purchase: function (storage) {
      if (isUnlocked(storage)) {
        return Promise.resolve({ ok: true, alreadyOwned: true, simulated: false });
      }
      if (isNative()) {
        var plugin = nativePlugin();
        if (!plugin || typeof plugin.purchase !== "function") {
          return Promise.resolve({ ok: false, reason: "billing_unavailable" });
        }
        return plugin.purchase({ productId: PRODUCT_ID }).then(function (res) {
          if (res && (res.owned === true || res.purchased === true)) {
            setUnlocked("google-play", storage);
            return { ok: true, simulated: false };
          }
          return { ok: false, reason: (res && res.reason) || "not_purchased" };
        }).catch(function (err) {
          return { ok: false, reason: "billing_error", error: String(err && err.message || err) };
        });
      }
      // Web/Pages test build: simulation only, labelled as such in the UI.
      setUnlocked("dev-simulation", storage);
      return Promise.resolve({ ok: true, simulated: true });
    },

    restore: function (storage) {
      if (isNative()) {
        var plugin = nativePlugin();
        if (!plugin || typeof plugin.restore !== "function") {
          return Promise.resolve({ ok: false, reason: "billing_unavailable" });
        }
        return plugin.restore({ productId: PRODUCT_ID }).then(function (res) {
          if (res && res.owned === true) {
            setUnlocked("google-play-restore", storage);
            return { ok: true, restored: true };
          }
          return { ok: false, reason: "nothing_to_restore" };
        }).catch(function (err) {
          return { ok: false, reason: "billing_error", error: String(err && err.message || err) };
        });
      }
      if (isUnlocked(storage)) return Promise.resolve({ ok: true, restored: true, simulated: true });
      return Promise.resolve({ ok: false, reason: "nothing_to_restore", simulated: true });
    },

    /** Refresh entitlement from the store on native; no-op on web. */
    refresh: function (storage) {
      if (!isNative()) return Promise.resolve(getEntitlement(storage));
      var plugin = nativePlugin();
      if (!plugin || typeof plugin.getEntitlement !== "function") {
        return Promise.resolve(getEntitlement(storage));
      }
      return plugin.getEntitlement({ productId: PRODUCT_ID }).then(function (res) {
        if (res && res.owned === true) return setUnlocked("google-play", storage);
        return getEntitlement(storage);
      }).catch(function () { return getEntitlement(storage); });
    }
  };

  var api = {
    FREE_CATALOG_LIMIT: FREE_CATALOG_LIMIT,
    WARN_THRESHOLD: WARN_THRESHOLD,
    PRODUCT_ID: PRODUCT_ID,
    PRICE_LABEL: PRICE_LABEL,
    getPriceLabel: getPriceLabel,
    ENTITLEMENT_KEY: ENTITLEMENT_KEY,
    OFFER_FLAGS_KEY: OFFER_FLAGS_KEY,
    getEntitlement: getEntitlement,
    isUnlocked: isUnlocked,
    setUnlocked: setUnlocked,
    canAddNewCatalogItem: canAddNewCatalogItem,
    remainingFreeSlots: remainingFreeSlots,
    offerStage: offerStage,
    getOfferFlags: getOfferFlags,
    markOfferSeen: markOfferSeen,
    BillingService: BillingService
  };

  global.PantryPaywall = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
