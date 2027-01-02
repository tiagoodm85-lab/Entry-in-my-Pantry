/**
 * @fileoverview Freemium entitlement + billing layer (hybrid model approved
 * 2026-12-31 after market research).
 *
 * Free forever: unlimited shopping list, up to 60 ACTIVE items at a time,
 * and backup/export/import/delete always free. In the Brazil MARKET, NFC-e
 * QR receipt reading is also FREE in the basic plan (decision 2027-01-01:
 * never charge for what the local competitor gives away). One-time unlock
 * (localized manually per market) frees every item and enables
 * history/prices plus the BYOK photo receipt scanner.
 *
 * Backup loophole closed (2027-01-01): restoring a backup with >60 items
 * keeps EVERY item visible in catalog/history and exportable, but only 60
 * stay active/usable in the list at once (`free_active`). Extras stay
 * visible yet blocked until the user archives/deletes active items to free
 * slots and activates chosen ones, or unlocks (all free instantly).
 * Nothing is deleted and the app is never wholly read-only.
 *
 * Billing: on native (Capacitor) it calls the PantryBilling plugin over
 * Google Play Billing; no real charge happens until that plugin is enabled
 * in the store build. On the web test build, purchase is a clearly labelled
 * simulation so the flow (and the scanner) can be validated end to end.
 */
(function (global) {
  "use strict";

  // Free ACTIVE-item limit is per-MARKET configuration. Decision
  // 2027-01-02 (Tiago): 60 active items in EVERY market (Brazil, Canada,
  // US and Quebec) — no 100-item test. The per-market numbers stay here so
  // a future decision changes one number, not the active/blocked rule.
  var FREE_LIMITS_BY_MARKET = { br: 60, ca: 60, us: 60, qc: 60 };
  var FREE_CATALOG_LIMIT = FREE_LIMITS_BY_MARKET.ca; // Canada default/compat
  function getFreeLimit(market) {
    var key = market || (global.I18N && global.I18N.getMarket ? global.I18N.getMarket() : "ca");
    var legacy = { "pt-BR": "br", en: "ca", "en-US": "us", "fr-CA": "qc" };
    var limit = FREE_LIMITS_BY_MARKET[key] || FREE_LIMITS_BY_MARKET[legacy[key]];
    return Number(limit) > 0 ? Number(limit) : FREE_CATALOG_LIMIT;
  }
  function warnThreshold(market) { return Math.ceil(getFreeLimit(market) * 0.8); }
  var WARN_THRESHOLD = warnThreshold("ca");
  var PRODUCT_ID = "pantry_unlock_full";
  var PRICE_LABEL = "CA$ 4.99";
  // Display label per market. Final localized prices are set in Google Play
  // per country; these labels mirror the decided price until then (US full
  // price US$ 9.99; launch promotion US$ 6.99 for the first 4 weeks decided
  // 2027-01-02 — the paywall shows the full price plus a promotion note,
  // never a fake anchor/strikethrough). Brazil launch price
  // R$ 9,90 decided 2027-01-01 (full price planned R$ 14,90).
  // Price follows the MARKET (br/ca/us/qc), never the interface language.
  // Legacy language codes are still accepted as arguments for old callers.
  var PRICE_LABELS = { br: "R$ 9,90", ca: "CA$ 4.99", us: "US$ 9.99", qc: "4,99 $",
    "pt-BR": "R$ 9,90", en: "CA$ 4.99", "en-US": "US$ 9.99", "fr-CA": "4,99 $" };
  // US launch promotion (decision 2027-01-02): US$ 6.99 for 4 weeks, then
  // the full US$ 9.99. Configured in Google Play at launch; the note in the
  // paywall (i18n paywall_market_note_us) mirrors it until then.
  var US_LAUNCH_PROMO = { priceLabel: "US$ 6.99", weeks: 4, fullPriceLabel: "US$ 9.99" };
  function getPriceLabel(market) {
    var key = market || (global.I18N && global.I18N.getMarket ? global.I18N.getMarket() : "ca");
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

  /** Only ACTIVE items count against the free limit. */
  function isItemActive(item, unlocked) {
    if (!item || item.is_deleted) return false;
    if (unlocked) return true;
    return item.free_active !== false;
  }
  function countActiveItems(items, unlocked) {
    return (items || []).filter(function (it) { return isItemActive(it, unlocked); }).length;
  }
  function countBlockedItems(items, unlocked) {
    if (unlocked) return 0;
    return (items || []).filter(function (it) {
      return it && !it.is_deleted && it.free_active === false;
    }).length;
  }
  function canAddNewCatalogItem(activeCount, unlocked, market) {
    if (unlocked) return true;
    return Number(activeCount || 0) < getFreeLimit(market);
  }
  function remainingFreeSlots(activeCount, unlocked, market) {
    if (unlocked) return Infinity;
    return Math.max(0, getFreeLimit(market) - Number(activeCount || 0));
  }
  /**
   * Assigns free_active flags so at most `limit` non-deleted items are
   * active. Priority: explicitly active first, then pending/in-cart, stock,
   * minimum configured, most recently updated, then input order — so a
   * restored shopping list keeps working. Extras keep every field and stay
   * visible; only usability in the list is blocked. Pure: returns copies.
   */
  function assignFreeActive(items, unlocked, limit, options) {
    var cap = Number(limit) > 0 ? Number(limit) : getFreeLimit();
    var list = (items || []).map(function (it) { return Object.assign({}, it); });
    if (unlocked) {
      list.forEach(function (it) {
        if (!it.is_deleted) { it.free_active = true; it.free_archived = false; }
      });
      return list;
    }
    var ranked = list.map(function (it, idx) { return { it: it, idx: idx }; })
      .filter(function (x) { return !x.it.is_deleted; })
      .sort(function (a, b) {
        var score = function (it) {
          return (it.free_active === true ? 16 : 0)
            + (it.list_status === "pending" || it.list_status === "in_cart" ? 8 : 0)
            + (Number(it.current_qty) > 0 ? 4 : 0)
            + (Number(it.min_qty) > 0 ? 2 : 0);
        };
        var d = score(b.it) - score(a.it);
        if (d) return d;
        d = (Number(b.it.updated_at) || 0) - (Number(a.it.updated_at) || 0);
        return d || (a.idx - b.idx);
      });
    // Explicitly blocked/archived items are never auto-promoted: the user
    // chooses which items use the free slots. Unflagged items (legacy data
    // or a backup without flags) fill the remaining slots by priority.
    var slots = cap;
    var promoteBlocked = Boolean(options && options.promoteBlocked);
    ranked.forEach(function (x) {
      if (x.it.free_active === false && (x.it.free_archived || !promoteBlocked)) return;
      x.it.free_active = slots > 0;
      if (x.it.free_active) x.it.free_archived = false;
      if (slots > 0) slots--;
    });
    list.forEach(function (it) { if (it.is_deleted) it.free_active = false; });
    return list;
  }

  /**
   * Which dismissible offer (if any) should show now.
   * Stages: "first" (first session), "warn80" (>=80% of limit),
   * "limit" (at/over limit, or blocked extras exist). Each stage shows at
   * most once until dismissed; the limit stage may re-show on a blocked try.
   */
  function offerStage(activeCount, unlocked, flags, blockedCount) {
    if (unlocked) return null;
    var count = Number(activeCount || 0);
    if (Number(blockedCount || 0) > 0) return "limit";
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
    FREE_LIMITS_BY_MARKET: FREE_LIMITS_BY_MARKET,
    getFreeLimit: getFreeLimit,
    WARN_THRESHOLD: WARN_THRESHOLD,
    PRODUCT_ID: PRODUCT_ID,
    PRICE_LABEL: PRICE_LABEL,
    getPriceLabel: getPriceLabel,
    US_LAUNCH_PROMO: US_LAUNCH_PROMO,
    ENTITLEMENT_KEY: ENTITLEMENT_KEY,
    OFFER_FLAGS_KEY: OFFER_FLAGS_KEY,
    getEntitlement: getEntitlement,
    isUnlocked: isUnlocked,
    setUnlocked: setUnlocked,
    canAddNewCatalogItem: canAddNewCatalogItem,
    remainingFreeSlots: remainingFreeSlots,
    isItemActive: isItemActive,
    countActiveItems: countActiveItems,
    countBlockedItems: countBlockedItems,
    assignFreeActive: assignFreeActive,
    offerStage: offerStage,
    getOfferFlags: getOfferFlags,
    markOfferSeen: markOfferSeen,
    BillingService: BillingService
  };

  global.PantryPaywall = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
