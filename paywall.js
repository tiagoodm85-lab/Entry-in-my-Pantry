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
 * in the store build. On the web, purchase is a TEST-ONLY simulation (see
 * LAUNCH_CONFIG.webTestSimulationEnabled) so the flow can be validated end
 * to end before launch; it is not a purchase and grants no entitlement
 * once the flag is turned off for launch. Entitlement refresh revokes a
 * local unlock when the store reports it absent/refunded.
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
  // LAUNCH CHECKLIST (auditoria 2027-01-02): the web unlock is a TEST-ONLY
  // simulation, never a purchase. Before the public launch / charging for
  // real, set webTestSimulationEnabled to false in the shipped build: the
  // web purchase then returns billing_unavailable, the simulation note and
  // button label disappear, and any leftover "dev-simulation" entitlement
  // stops being honoured (getEntitlement) and is revoked on refresh.
  var LAUNCH_CONFIG = { webTestSimulationEnabled: true };
  function webSimulationEnabled() {
    return LAUNCH_CONFIG.webTestSimulationEnabled === true;
  }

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
    if (ent && ent.unlocked === true) {
      if (ent.source === "dev-simulation" && !webSimulationEnabled()) {
        return { unlocked: false, revoked: true, reason: "simulation_disabled" };
      }
      return ent;
    }
    return { unlocked: false };
  }

  /** Revokes the local unlock (refund / entitlement absent / simulation off). Data is never touched. */
  function revokeUnlocked(reason, storage) {
    var ent = { unlocked: false, revoked: true, reason: reason || "revoked", at: Date.now() };
    writeJson(storage, ENTITLEMENT_KEY, ent);
    return ent;
  }

  function isUnlocked(storage) {
    return getEntitlement(storage).unlocked === true;
  }

  function setUnlocked(source, storage) {
    var ent = { unlocked: true, source: source || "unknown", at: Date.now() };
    writeJson(storage, ENTITLEMENT_KEY, ent);
    return ent;
  }

  /**
   * Identity of a catalog item for the free limit is its NORMALIZED NAME
   * (accent/case/extra-space insensitive), never its id: duplicates with
   * different ids/codes are the same product and count once.
   */
  function normalizeItemName(item) {
    var raw = item && (item.normalized_name || item.name || item.nome);
    var key = String(raw || "")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .toLowerCase().replace(/\s+/g, " ").trim();
    return key || ("id:" + String((item && item.id) || ""));
  }
  /** Only ACTIVE items count against the free limit (by normalized name). */
  function isItemActive(item, unlocked) {
    if (!item || item.is_deleted) return false;
    if (unlocked) return true;
    return item.free_active !== false;
  }
  function countActiveItems(items, unlocked) {
    var seen = {};
    (items || []).forEach(function (it) {
      if (isItemActive(it, unlocked)) seen[normalizeItemName(it)] = true;
    });
    return Object.keys(seen).length;
  }
  function countBlockedItems(items, unlocked) {
    if (unlocked) return 0;
    var active = {};
    var blocked = {};
    (items || []).forEach(function (it) {
      if (!it || it.is_deleted) return;
      if (it.free_active === false) blocked[normalizeItemName(it)] = true;
      else active[normalizeItemName(it)] = true;
    });
    return Object.keys(blocked).filter(function (k) { return !active[k]; }).length;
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
   * Assigns free_active flags so at most `limit` distinct products (by normalized name) are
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
    var groups = [];
    var byKey = {};
    list.forEach(function (it, idx) {
      if (it.is_deleted) { it.free_active = false; return; }
      var key = normalizeItemName(it);
      if (!byKey[key]) { byKey[key] = { key: key, items: [], idx: idx }; groups.push(byKey[key]); }
      byKey[key].items.push(it);
    });
    var score = function (it) {
      return (it.free_active === true ? 16 : 0)
        + (it.list_status === "pending" || it.list_status === "in_cart" ? 8 : 0)
        + (Number(it.current_qty) > 0 ? 4 : 0)
        + (Number(it.min_qty) > 0 ? 2 : 0);
    };
    groups.forEach(function (g) {
      g.score = Math.max.apply(null, g.items.map(score));
      g.updated = Math.max.apply(null, g.items.map(function (it) { return Number(it.updated_at) || 0; }));
      g.explicitlyBlocked = g.items.every(function (it) { return it.free_active === false; });
      g.archived = g.explicitlyBlocked
        && g.items.every(function (it) { return Boolean(it.free_archived); });
    });
    var ranked = groups.slice().sort(function (a, b) {
      var d = b.score - a.score;
      if (d) return d;
      d = b.updated - a.updated;
      return d || (a.idx - b.idx);
    });
    var slots = cap;
    var promoteBlocked = Boolean(options && options.promoteBlocked);
    ranked.forEach(function (g) {
      if (g.explicitlyBlocked && (g.archived || !promoteBlocked)) {
        g.items.forEach(function (it) { it.free_active = false; });
        return;
      }
      var active = slots > 0;
      if (active) slots--;
      g.items.forEach(function (it) {
        it.free_active = active;
        if (active) it.free_archived = false;
      });
    });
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
   * Billing layer: real Play Billing on native when the plugin is
   * present/enabled; TEST-ONLY labelled simulation on web while
   * LAUNCH_CONFIG.webTestSimulationEnabled is on; explicit unavailable
   * result otherwise (never a fake unlock). Refresh is the revocation
   * path: when the store answers that the entitlement is absent or was
   * refunded/revoked, the local unlock is removed (data untouched).
   * A missing plugin or a transport error keeps the current state, so
   * going offline never locks a paying user out.
   */
  var BillingService = {
    productId: PRODUCT_ID,
    get priceLabel() { return getPriceLabel(); },
    getPriceLabel: getPriceLabel,
    isNative: isNative,
    isSimulation: function () { return !isNative() && webSimulationEnabled(); },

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
      if (!webSimulationEnabled()) {
        return Promise.resolve({ ok: false, reason: "billing_unavailable", simulated: false });
      }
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
          if (isUnlocked(storage)) {
            revokeUnlocked(res && (res.refunded || res.revoked) ? "refunded" : "entitlement_absent", storage);
          }
          return { ok: false, reason: "nothing_to_restore" };
        }).catch(function (err) {
          return { ok: false, reason: "billing_error", error: String(err && err.message || err) };
        });
      }
      if (!webSimulationEnabled()) {
        if (getEntitlement(storage).reason === "simulation_disabled") {
          revokeUnlocked("simulation_disabled", storage);
        }
        return Promise.resolve({ ok: false, reason: "billing_unavailable", simulated: false });
      }
      if (isUnlocked(storage)) return Promise.resolve({ ok: true, restored: true, simulated: true });
      return Promise.resolve({ ok: false, reason: "nothing_to_restore", simulated: true });
    },

    refresh: function (storage) {
      if (!isNative()) {
        var ent = readJson(storage, ENTITLEMENT_KEY, null);
        if (ent && ent.unlocked === true && ent.source === "dev-simulation"
            && !webSimulationEnabled()) {
          return Promise.resolve(revokeUnlocked("simulation_disabled", storage));
        }
        return Promise.resolve(getEntitlement(storage));
      }
      var plugin = nativePlugin();
      if (!plugin || typeof plugin.getEntitlement !== "function") {
        return Promise.resolve(getEntitlement(storage));
      }
      return plugin.getEntitlement({ productId: PRODUCT_ID }).then(function (res) {
        if (res && res.owned === true && !res.refunded && !res.revoked) {
          return setUnlocked("google-play", storage);
        }
        if (isUnlocked(storage)) {
          return revokeUnlocked(
            res && (res.refunded || res.revoked) ? "refunded" : "entitlement_absent",
            storage);
        }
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
    LAUNCH_CONFIG: LAUNCH_CONFIG,
    webSimulationEnabled: webSimulationEnabled,
    getEntitlement: getEntitlement,
    isUnlocked: isUnlocked,
    setUnlocked: setUnlocked,
    revokeUnlocked: revokeUnlocked,
    normalizeItemName: normalizeItemName,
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
