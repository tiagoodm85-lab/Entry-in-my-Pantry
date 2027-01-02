/**
 * Logical tests for Entry in my Pantry (Node, zero dependencies).
 * Run: node tests/run-tests.js
 * Loads the real browser modules in a vm with a minimal fake IndexedDB /
 * localStorage / FileReader, so backup, i18n and scanner logic under test
 * is the shipped code, not a copy.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const assert = require("assert");

const ROOT = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(ROOT, f), "utf8");

let passed = 0;
let failed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log("  ok -", name);
  } catch (err) {
    failed++;
    console.error("  FAIL -", name, "\n   ", err && err.message);
  }
}

// ---------------------------------------------------------------- fakes
function makeLocalStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    _map: map
  };
}

function makeFakeIndexedDB() {
  const stores = new Map(); // storeName -> Map(id -> item)
  function storeApi(tx, storeName) {
    if (!stores.has(storeName)) stores.set(storeName, new Map());
    const data = stores.get(storeName);
    const request = (work) => {
      const req = { result: undefined, error: null, onsuccess: null, onerror: null };
      tx._enqueue(() => {
        try {
          req.result = work();
          if (req.onsuccess) req.onsuccess({ target: req });
        } catch (err) {
          req.error = err;
          if (req.onerror) req.onerror({ target: req });
          if (tx.onerror) tx.onerror({ target: tx });
        }
      });
      return req;
    };
    return {
      createIndex: () => {},
      get: (id) => request(() => {
        const v = data.get(id);
        return v ? JSON.parse(JSON.stringify(v)) : undefined;
      }),
      getAll: () => request(() => Array.from(data.values()).map((v) => JSON.parse(JSON.stringify(v)))),
      put: (item) => request(() => { data.set(item.id, JSON.parse(JSON.stringify(item))); return item.id; }),
      clear: () => request(() => { data.clear(); return undefined; })
    };
  }
  const db = {
    objectStoreNames: { contains: (n) => stores.has(n) },
    createObjectStore: (n) => { stores.set(n, new Map()); return storeApi({ _enqueue: (fn) => fn() }, n); },
    transaction: (storeName) => {
      const tx = {
        error: null, oncomplete: null, onerror: null, onabort: null,
        _pending: 0, _done: false,
        _enqueue(fn) {
          tx._pending++;
          queueMicrotask(() => {
            fn();
            tx._pending--;
            queueMicrotask(() => {
              if (tx._pending === 0 && !tx._done) {
                tx._done = true;
                if (tx.oncomplete) tx.oncomplete();
              }
            });
          });
        },
        objectStore: (n) => storeApi(tx, n)
      };
      return tx;
    }
  };
  return {
    open: () => {
      const req = { result: db, error: null, onsuccess: null, onerror: null, onupgradeneeded: null };
      queueMicrotask(() => {
        if (!stores.has("pantry_items") && req.onupgradeneeded) {
          req.onupgradeneeded({ target: req });
        }
        if (req.onsuccess) req.onsuccess({ target: req });
      });
      return req;
    },
    _stores: stores
  };
}

class FakeFileReader {
  readAsText(file) {
    this.result = file._text;
    queueMicrotask(() => { if (this.onload) this.onload(); });
  }
}

function makeContext({ lang = "pt-BR", storage = makeLocalStorage() } = {}) {
  const listeners = {};
  const ctx = {
    console, URL, URLSearchParams, AbortController,
    setTimeout, clearTimeout, queueMicrotask,
    localStorage: storage,
    indexedDB: makeFakeIndexedDB(),
    FileReader: FakeFileReader,
    CustomEvent: class { constructor(type, opts) { this.type = type; this.detail = opts && opts.detail; } },
    navigator: { language: lang },
    document: {
      title: "",
      documentElement: { lang: "" },
      getElementById: () => null,
      querySelectorAll: () => []
    },
    fetch: async () => { throw new Error("network disabled in tests"); }
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.addEventListener = (type, fn) => { (listeners[type] = listeners[type] || []).push(fn); };
  ctx.dispatchEvent = (ev) => { (listeners[ev.type] || []).forEach((fn) => fn(ev)); return true; };
  vm.createContext(ctx);
  return ctx;
}

function load(ctx, file) {
  vm.runInContext(read(file), ctx, { filename: file });
}

const item = (over = {}) => ({
  id: "item_1", name: "leite", current_qty: 2, min_qty: 1,
  list_status: "awaiting_storage", last_unit_price: 1.5, price_unit_ref: "un",
  updated_at: 1000, version: 3, is_deleted: false, ...over
});

(async () => {
  console.log("backup / restore");
  const ctx = makeContext();
  load(ctx, "db-indexeddb.js");
  load(ctx, "backup-restore.js");

  await test("seed data via replace", async () => {
    const r = await ctx.restorePortableBackupPayload(
      { app: "tio_do_estoque", items: [item()], markets: ["No Frills"] }, "replace");
    assert.strictEqual(r.restoredCount, 1);
    const all = await ctx.getAllItems();
    assert.strictEqual(all.length, 1);
    assert.strictEqual(all[0].name, "leite");
  });

  await test("malformed backup (replace) does not erase data", async () => {
    const badPayloads = [
      { items: "not-an-array" },
      { items: [{ name: "sem id" }] },
      { items: [item({ id: "x" }), item({ id: "x" })] }, // duplicate ids
      { items: [item({ list_status: "bogus" })] },
      { items: [item({ current_qty: "dois" })] },
      { items: [item({ current_qty: -1 })] },
      { app: "outro_app", items: [item()] },
      JSON.parse('{"items":[{"id":"a","name":"b","__proto__":{"polluted":true}}]}'),
      null, [], "texto", {}
    ];
    for (const bad of badPayloads) {
      await assert.rejects(
        () => ctx.restorePortableBackupPayload(bad, "replace"),
        /Backup inválido:.*Invalid backup:/,
        "expected bilingual validation error for " + JSON.stringify(bad));
      const all = await ctx.getAllItems();
      assert.strictEqual(all.length, 1, "data must stay intact");
      assert.strictEqual(all[0].name, "leite");
    }
    assert.strictEqual({}.polluted, undefined, "no prototype pollution");
  });

  await test("valid replace substitutes everything (items + markets)", async () => {
    const r = await ctx.restorePortableBackupPayload(
      { items: [item({ id: "item_2", name: "arroz", updated_at: 500 })], markets: ["Costco"] },
      "replace");
    assert.strictEqual(r.restoredCount, 1);
    const all = await ctx.getAllItems();
    assert.strictEqual(JSON.stringify(all.map((i) => i.name)), JSON.stringify(["arroz"]));
    assert.deepStrictEqual(JSON.parse(ctx.localStorage.getItem("tio_do_estoque_markets")), ["Costco"]);
  });

  await test("merge never regresses newer data; newer backup wins", async () => {
    // stored: arroz updated_at=500 v3. Older backup must be skipped.
    let r = await ctx.restorePortableBackupPayload(
      { items: [item({ id: "item_2", name: "arroz velho", updated_at: 100, version: 99 })] }, "merge");
    assert.strictEqual(r.restoredCount, 0);
    assert.strictEqual(r.skippedCount, 1);
    assert.strictEqual((await ctx.getAllItems())[0].name, "arroz");
    // Same updated_at, higher version wins; equal version is a no-op (idempotent).
    r = await ctx.restorePortableBackupPayload(
      { items: [item({ id: "item_2", name: "arroz novo", updated_at: 500, version: 4 })] }, "merge");
    assert.strictEqual(r.restoredCount, 1);
    r = await ctx.restorePortableBackupPayload(
      { items: [item({ id: "item_2", name: "arroz novo", updated_at: 500, version: 4 })] }, "merge");
    assert.strictEqual(r.restoredCount, 0);
    assert.strictEqual((await ctx.getAllItems())[0].name, "arroz novo");
  });

  await test("markets round-trip through export/import", async () => {
    ctx.localStorage.setItem("tio_do_estoque_markets", JSON.stringify(["No Frills", "Costco"]));
    const payload = await ctx.buildPortableBackupPayload();
    assert.strictEqual(JSON.stringify(payload.markets), JSON.stringify(["No Frills", "Costco"]));
    assert.ok(payload.items.length >= 1);
    const ctx2 = makeContext();
    load(ctx2, "db-indexeddb.js");
    load(ctx2, "backup-restore.js");
    await ctx2.restorePortableBackupPayload(payload, "replace");
    assert.deepStrictEqual(
      JSON.parse(ctx2.localStorage.getItem("tio_do_estoque_markets")),
      ["No Frills", "Costco"]);
    assert.strictEqual((await ctx2.getAllItems()).length, payload.items.length);
  });

  await test("legacy collections backup imports and does not overwrite newer", async () => {
    const legacy = {
      collections: {
        estoque: [{ id: "item_2", nome: "arroz novo", quantidadeAtual: 9, quantidadeMinima: 2 }],
        lista_atual: [{ id: "legacy_cafe", nome: "café", quantidadeAtual: 0 }]
      }
    };
    const r = await ctx.restorePortableBackupPayload(legacy, "merge");
    assert.strictEqual(r.restoredCount, 1, "only the new legacy item applies");
    const all = await ctx.getAllItems();
    const arroz = all.find((i) => i.name === "arroz novo");
    assert.ok(arroz, "newer local data preserved, no duplicate by name");
    const cafe = all.find((i) => i.name === "café");
    assert.strictEqual(cafe.list_status, "pending");
  });

  await test("old backup without markets field still imports (merge keeps markets)", async () => {
    const before = ctx.localStorage.getItem("tio_do_estoque_markets");
    await ctx.restorePortableBackupPayload(
      { app: "tio_do_estoque", version: "1.2.0", items: [item({ id: "item_9", name: "feijão", updated_at: 2000 })] },
      "merge");
    assert.strictEqual(ctx.localStorage.getItem("tio_do_estoque_markets"), before);
  });

  await test("parseAndValidateBackupFile rejects bad JSON and oversized file", async () => {
    await assert.rejects(
      () => ctx.parseAndValidateBackupFile({ size: 10, _text: "{oops" }),
      /Backup inválido/);
    await assert.rejects(
      () => ctx.parseAndValidateBackupFile({ size: 11 * 1024 * 1024, _text: "{}" }),
      /grande demais/);
    const ok = await ctx.parseAndValidateBackupFile({
      size: 100,
      _text: JSON.stringify({ items: [item({ id: "z", name: "sal" })], markets: ["Metro"] })
    });
    assert.strictEqual(ok.items[0].name, "sal");
    assert.strictEqual(JSON.stringify(ok.markets), JSON.stringify(["Metro"]));
  });

  await test("is_promo does not imply soNaPromo on import", async () => {
    const v = ctx.validateBackupPayload({ items: [item({ is_promo: true, soNaPromo: false })] });
    assert.strictEqual(v.items[0].is_promo, true);
    assert.strictEqual(v.items[0].soNaPromo, false);
  });


  await test("Lista backup converts faithfully: markets, dedupe, history, cart", async () => {
    const lista = {
      appId: "compra-e-despensa", schemaVersion: "1.0.0",
      collections: {
        mercados: [{ id: "m1", nome: "Mercado Central" }, { id: "m2", nome: "Atacadão" }],
        produtos: [{ nome: "café", ultimoPreco: 18.9, ultimoPrecoUnitario: 37.8, ultimoMercado: "Atacadão",
          melhorPrecoNormal: 16.5, melhorUnitNormal: 33, melhorMercadoNormal: "Mercado Central",
          melhorPrecoPromo: null, melhorUnitPromo: null, dataUltimaCompra: "2026-12-20T12:00:00.000Z",
          ultimaCompraEmPromo: true, soNaPromo: true, ultimaMedidaQtd: 500, ultimaMedidaUnidade: "g" }],
        estoque: [{ nome: "Café", quantidadeAtual: 3, quantidadeMinima: 1, local: "despensa", tipoContagem: "Pacotes" },
                  { nome: "arroz", quantidadeAtual: 2, quantidadeMinima: 1, local: "armario", tipoContagem: "Unidades" }],
        lista_atual: [{ nome: "cafe", noCarrinho: true, precoCarrinho: 17.5, mercadoCarrinho: "Mercado Central", tipoContagem: "Pacotes" },
                      { nome: "leite", noCarrinho: false, precoCarrinho: 0 }]
      }
    };
    const v = ctx.validateBackupPayload(lista);
    assert.strictEqual(v.legacy, true);
    assert.strictEqual(v.items.length, 3, "cafe deduped across 3 collections; markets are not items");
    assert.deepStrictEqual(JSON.parse(JSON.stringify(v.markets)).sort(), ["Atacadão", "Mercado Central"]);
    const cafe = v.items.find((i) => i.normalized_name.includes("caf"));
    assert.strictEqual(cafe.current_qty, 3); assert.strictEqual(cafe.min_qty, 1);
    assert.strictEqual(cafe.list_status, "in_cart", "cart state preserved");
    assert.strictEqual(cafe.precoCarrinho, 17.5);
    assert.strictEqual(cafe.ultimoPreco, 18.9); assert.strictEqual(cafe.melhorPrecoNormal, 16.5);
    assert.strictEqual(cafe.dataUltimaCompra, "2026-12-20T12:00:00.000Z");
    assert.strictEqual(cafe.local, "despensa"); assert.strictEqual(cafe.tipoContagem, "Pacotes");
    assert.strictEqual(cafe.soNaPromo, true); assert.strictEqual(cafe.is_promo, true);
    assert.strictEqual(cafe.last_unit_price, 37.8);
    const again = ctx.validateBackupPayload(lista);
    assert.strictEqual(again.items.find((i) => i.normalized_name.includes("caf")).id, cafe.id, "deterministic id");
    // Nameless legacy entry rejects the whole file.
    assert.throws(() => ctx.validateBackupPayload({ collections: { estoque: [{ quantidadeAtual: 1 }] } }), /Backup inválido/);
  });

  await test("replace >100: all visible, only 60 active; merge keeps extras blocked, never discards", async () => {
    const mk = (n, prefix) => Array.from({ length: n }, (_, i) => item({
      id: prefix + i, name: prefix + " item " + i, updated_at: 5000 + i }));
    const big = { app: "tio_do_estoque", version: "1.3.0", items: mk(120, "bulk"), markets: [] };
    const r1 = await ctx.restorePortableBackupPayload(big, "replace", { unlocked: false });
    assert.strictEqual(r1.restoredCount, 120, "replace restores whole backup over the limit");
    assert.strictEqual(r1.activeCount, 60, "only 60 active/usable in the list");
    assert.strictEqual(r1.blockedCount, 60, "extras visible but blocked, nothing deleted");
    const restored = await ctx.getAllItems();
    assert.strictEqual(restored.length, 120);
    assert.strictEqual(restored.filter((i) => i.free_active !== false).length, 60);
    assert.strictEqual(restored.filter((i) => i.free_active === false).length, 60);
    // Export stays faithful: blocked items and flags round-trip.
    const exported = await ctx.buildPortableBackupPayload();
    assert.strictEqual(exported.items.length, 120);
    assert.strictEqual(exported.items.filter((i) => i.free_active === false).length, 60);
    // Merge with 50 brand-new names over the limit: all KEPT as visible
    // blocked items (auditoria 2027-01-02), usable count stays 60.
    const r2 = await ctx.restorePortableBackupPayload(
      { app: "tio_do_estoque", items: mk(50, "extra"), markets: [] }, "merge", { unlocked: false });
    assert.strictEqual(r2.skippedByLimit, 0, "merge discards nothing by limit");
    assert.strictEqual(r2.blockedByLimit, 50, "extras kept blocked");
    assert.strictEqual(r2.activeCount, 60);
    assert.strictEqual((await ctx.getAllItems()).length, 170);
    assert.strictEqual((await ctx.getAllItems()).filter((i) => i.free_active === false).length, 110);
    // Updating existing items by merge still works over the limit.
    const upd = mk(5, "bulk").map((it) => ({ ...it, current_qty: 9, updated_at: 99999 }));
    const r3 = await ctx.restorePortableBackupPayload(
      { app: "tio_do_estoque", items: upd, markets: [] }, "merge", { unlocked: false });
    assert.strictEqual(r3.restoredCount, 5); assert.strictEqual(r3.skippedByLimit, 0);
    assert.strictEqual(r3.activeCount, 60); assert.strictEqual(r3.blockedCount, 110);
    // Merging a friend's paid backup over blocked items cannot activate them.
    const blockedOnes = (await ctx.getAllItems()).filter((i) => i.free_active === false).slice(0, 3)
      .map((i) => ({ ...i, free_active: true, current_qty: 7, updated_at: 999999 }));
    const r3b = await ctx.restorePortableBackupPayload(
      { app: "tio_do_estoque", items: blockedOnes, markets: [] }, "merge", { unlocked: false });
    assert.strictEqual(r3b.activeCount, 60, "merge cannot activate blocked items");
    assert.strictEqual(r3b.blockedCount, 110);
    // From 55 items, merge admits exactly 5 new names, repeated merge admits 0 more.
    await ctx.restorePortableBackupPayload(
      { app: "tio_do_estoque", items: mk(55, "base"), markets: [] }, "replace", { unlocked: false });
    const r4 = await ctx.restorePortableBackupPayload(
      { app: "tio_do_estoque", items: mk(20, "novo"), markets: [] }, "merge", { unlocked: false });
    assert.strictEqual(r4.blockedByLimit, 15, "5 enter active, 15 kept blocked");
    assert.strictEqual(r4.activeCount, 60); assert.strictEqual(r4.blockedCount, 15);
    assert.strictEqual((await ctx.getAllItems()).length, 75);
    const r5 = await ctx.restorePortableBackupPayload(
      { app: "tio_do_estoque", items: mk(20, "outro"), markets: [] }, "merge", { unlocked: false });
    assert.strictEqual(r5.blockedByLimit, 20, "repeated merges stay capped, extras kept blocked");
    assert.strictEqual(r5.activeCount, 60);
    // Unlocked merge has no cap; invalid file erases nothing.
    const r6 = await ctx.restorePortableBackupPayload(
      { app: "tio_do_estoque", items: mk(20, "livre"), markets: [] }, "merge", { unlocked: true });
    assert.strictEqual(r6.blockedByLimit, 0);
    const beforeCount = (await ctx.getAllItems()).length;
    await assert.rejects(
      () => ctx.restorePortableBackupPayload({ collections: { estoque: [{ nome: 42 }] } }, "replace", { unlocked: false }),
      /Backup inválido/);
    assert.strictEqual((await ctx.getAllItems()).length, beforeCount, "invalid file erases nothing");
  });

  console.log("scanner URLs");
  const sctx = makeContext();
  load(sctx, "scanner-camera.js");
  await test("Gemini endpoint is well-formed, no markdown, no key in URL", async () => {
    const url = sctx.ScannerCamera.buildGeminiEndpoint();
    assert.ok(url.startsWith("https://generativelanguage.googleapis.com/v1beta/models/"));
    assert.ok(url.endsWith(":generateContent"));
    assert.ok(!url.includes("[") && !url.includes("](") && !url.includes("key="));
    assert.strictEqual(new URL(url).protocol, "https:");
  });
  await test("scanner source sends key via header with timeout, retired model gone", async () => {
    const src = read("scanner-camera.js");
    assert.ok(src.includes('"x-goog-api-key"'));
    assert.ok(!src.includes("?key="));
    assert.ok(!src.includes("](http"), "no markdown URLs");
    assert.ok(!src.includes('"gemini-2.0-flash"'), "retired model not used");
    assert.ok(src.includes("AbortController"), "fetch timeout present");
  });

  console.log("i18n");
  await test("PT/EN/FR-CA dictionaries have identical key sets", async () => {
    const ictx = makeContext();
    load(ictx, "i18n.js");
    const pt = Object.keys(ictx.I18N.TRANSLATIONS["pt-BR"]).sort();
    const en = Object.keys(ictx.I18N.TRANSLATIONS.en).sort();
    const fr = Object.keys(ictx.I18N.TRANSLATIONS["fr-CA"]).sort();
    assert.deepStrictEqual(pt, en);
    assert.deepStrictEqual(pt, fr);
    assert.ok(pt.length > 100, "dictionary grew with the string sweep: " + pt.length);
  });
  await test("language and market are separate; legacy saved value migrates", async () => {
    // First launch suggestion from device locale (both settings).
    let ictx = makeContext({ lang: "en-CA" });
    load(ictx, "i18n.js");
    assert.strictEqual(ictx.I18N.getLanguage(), "en");
    assert.strictEqual(ictx.I18N.getMarket(), "ca");
    assert.strictEqual(ictx.I18N.getLang(), "en");
    assert.strictEqual(ictx.I18N.t("buy_btn"), "Got it!");
    // Tiago case: Portuguese interface, Canada market (CA$, no NFC-e).
    ictx.I18N.setLang("pt");
    assert.strictEqual(ictx.I18N.getLanguage(), "pt");
    assert.strictEqual(ictx.I18N.getMarket(), "ca", "language change must not move market");
    assert.strictEqual(ictx.I18N.getCurrency(), "CAD");
    assert.strictEqual(ictx.I18N.isBrazilMarket(), false);
    assert.strictEqual(ictx.I18N.t("buy_btn"), "Comprei!");
    assert.strictEqual(ictx.I18N.t("app_title"), "Entry in my Pantry");
    // Market change alone: Brazil features/price identity, language stays PT.
    ictx.I18N.setMarket("br");
    assert.strictEqual(ictx.I18N.getLanguage(), "pt");
    assert.strictEqual(ictx.I18N.getCurrency(), "BRL");
    assert.strictEqual(ictx.I18N.isBrazilMarket(), true);
    assert.strictEqual(ictx.I18N.t("app_title"), "Tio do Estoque");
    // English interface + Brazil market; French interface + US market.
    ictx.I18N.setLang("en");
    assert.strictEqual(ictx.I18N.getMarket(), "br");
    ictx.I18N.setMarket("us"); ictx.I18N.setLang("fr");
    assert.strictEqual(ictx.I18N.getLanguage(), "fr");
    assert.strictEqual(ictx.I18N.getMarket(), "us");
    assert.strictEqual(ictx.I18N.getCurrency(), "USD");
    assert.strictEqual(ictx.I18N.formatMoney(4.99), "$4.99");
    // Toggle cycles language only.
    ictx.I18N.toggleLang();
    assert.strictEqual(ictx.I18N.getLanguage(), "pt");
    assert.strictEqual(ictx.I18N.getMarket(), "us");
    // Quebec market formats fr-CA/CAD whatever the language.
    ictx.I18N.setMarket("qc");
    assert.strictEqual(ictx.I18N.getLocale(), "fr-CA");
    assert.ok(ictx.I18N.formatMoney(4.99).includes("4,99"));
    assert.strictEqual(ictx.I18N.getCurrency("br"), "BRL");
    assert.ok(ictx.I18N.formatMoney(4.99, "br").includes("R$"));
    // Legacy migration: saved pt-BR seeds pt+br; en-US seeds en+us.
    const legacyPt = makeLocalStorage(); legacyPt.setItem("tio_do_estoque_lang", "pt-BR");
    const lctx = makeContext({ lang: "en-CA", storage: legacyPt }); load(lctx, "i18n.js");
    assert.strictEqual(lctx.I18N.getLanguage(), "pt");
    assert.strictEqual(lctx.I18N.getMarket(), "br");
    const legacyUs = makeLocalStorage(); legacyUs.setItem("tio_do_estoque_lang", "en-US");
    const uctx = makeContext({ lang: "pt-BR", storage: legacyUs }); load(uctx, "i18n.js");
    assert.strictEqual(uctx.I18N.getLanguage(), "en");
    assert.strictEqual(uctx.I18N.getMarket(), "us");
    // Device suggestions: fr-CA -> fr+qc; en-US -> en+us; pt-BR -> pt+br.
    for (const [nav, language, market] of [["fr-CA", "fr", "qc"], ["en-US", "en", "us"], ["pt-BR", "pt", "br"]]) {
      const c = makeContext({ lang: nav }); load(c, "i18n.js");
      assert.strictEqual(c.I18N.getLanguage(), language, nav);
      assert.strictEqual(c.I18N.getMarket(), market, nav);
    }
    // Paywall price + free limit follow MARKET, not language.
    const pctx = makeContext({ lang: "en-CA" });
    load(pctx, "i18n.js"); load(pctx, "paywall.js");
    pctx.I18N.setLang("pt");
    assert.strictEqual(pctx.PantryPaywall.getPriceLabel(), "CA$ 4.99", "PT language in Canada pays CA$");
    assert.strictEqual(pctx.PantryPaywall.getPriceLabel("br"), "R$ 9,90");
    assert.strictEqual(pctx.PantryPaywall.getPriceLabel("us"), "US$ 9.99");
    assert.strictEqual(pctx.PantryPaywall.getPriceLabel("qc"), "4,99 $");
    assert.deepStrictEqual(
      JSON.parse(JSON.stringify(pctx.PantryPaywall.FREE_LIMITS_BY_MARKET)),
      { br: 60, ca: 60, us: 60, qc: 60 });
    assert.strictEqual(pctx.PantryPaywall.getFreeLimit("ca"), 60);
    // Decision 2027-01-02: 60 active items in EVERY market; US launch
    // promo US$ 6.99/4 weeks under the full US$ 9.99 (no fake anchor);
    // Brazil paywall note says Pix, one time only, no subscription.
    for (const m of ["br", "ca", "us", "qc"]) {
      assert.strictEqual(pctx.PantryPaywall.getFreeLimit(m), 60, m + " limit 60");
    }
    assert.deepStrictEqual(
      JSON.parse(JSON.stringify(pctx.PantryPaywall.US_LAUNCH_PROMO)),
      { priceLabel: "US$ 6.99", weeks: 4, fullPriceLabel: "US$ 9.99" });
    const ectx = makeContext({ lang: "en-US" }); load(ectx, "i18n.js");
    assert.ok(ectx.I18N.t("paywall_market_note_us").includes("US$6.99"));
    assert.ok(ectx.I18N.t("paywall_market_note_us").includes("4 weeks"));
    assert.ok(ectx.I18N.t("paywall_market_note_us").includes("US$9.99"));
    const bctx = makeContext({ lang: "pt-BR" }); load(bctx, "i18n.js");
    assert.strictEqual(bctx.I18N.t("paywall_market_note_br"),
      "Pagamento no Brasil: Pix, uma vez só, sem assinatura.");
    assert.ok(read("index.html").includes('id="paywallMarketNote"'));
    assert.ok(read("script.js").includes("paywall_market_note_us"));
    assert.ok(read("script.js").includes("paywall_market_note_br"));
    const kb2 = JSON.parse(read("support-kb.json"));
    const refundFaq = kb2.faqs.find((f) => f.id === "reembolso-pix-brasil");
    assert.ok(refundFaq, "faq reembolso/pix");
    assert.ok(refundFaq.pt.answer.includes("Pix, uma vez só, sem assinatura"));
    assert.ok(refundFaq.pt.answer.includes("7 dias"));
    assert.ok(refundFaq.pt.answer.includes("CDC"));
    // Changing the per-market number is enough — rule unchanged.
    pctx.PantryPaywall.FREE_LIMITS_BY_MARKET.br = 100;
    assert.strictEqual(pctx.PantryPaywall.getFreeLimit("br"), 100);
    assert.strictEqual(pctx.PantryPaywall.remainingFreeSlots(60, false, "br"), 40);
    assert.strictEqual(pctx.PantryPaywall.canAddNewCatalogItem(60, false, "ca"), false);
    const scannerSrc = read("scanner-camera.js");
    assert.ok(scannerSrc.includes("sales tax"), "US sales tax excluded");
    assert.ok(scannerSrc.includes("bottle/container deposits"), "deposits excluded");
    assert.ok(scannerSrc.includes("Kroger"), "US chains in prompt");
    assert.ok(read("index.html").includes('data-unit="lb"'), "lb pill");
    assert.ok(read("script.js").includes("unit === 'gal'"), "gal normalization");
    assert.ok(read("index.html").includes('id="marketSelect"'), "market selector separate from language");
    assert.ok(read("script.js").includes("isBrazilMarket"), "NFC-e visibility by market");
  });

  console.log("double-tap guard (extracted from script.js)");
  await test("runOnce executes concurrent calls only once", async () => {
    const src = read("script.js");
    const match = src.match(/const inFlightActions[\s\S]*?\n\};/);
    assert.ok(match, "runOnce block found in script.js");
    const gctx = makeContext();
    vm.runInContext(match[0] + "\nglobalThis.__runOnce = runOnce;", gctx);
    let stock = 0;
    const checkout = () => gctx.__runOnce("checkout", async () => {
      await new Promise((r) => setTimeout(r, 20));
      stock += 1;
    });
    const results = await Promise.all([checkout(), checkout(), checkout()]);
    assert.strictEqual(stock, 1, "double-tap must not duplicate stock");
    assert.deepStrictEqual(results.filter(Boolean).length, 1);
    await checkout(); // after finishing, a new checkout is allowed again
    assert.strictEqual(stock, 2);
  });


  console.log("receipt import plan (scanner confere e manda pra despensa)");
  await test("import plan sums stock, matches catalog accent-insensitively, creates missing", async () => {
    const sctx = makeContext();
    load(sctx, "scanner-camera.js");
    const catalog = [{ id: "a1", nome: "leite", current_qty: 2 }, { id: "b2", nome: "açúcar", current_qty: 1 }];
    const plan = sctx.ScannerCamera.buildReceiptImportPlan([
      { nome: "Leite", quantidadeComprada: 3, precoUnitario: 4.5 },
      { nome: "Acucar", quantidadeComprada: 1 },
      { nome: "Café", quantidadeComprada: 2, precoUnitario: 9.99 }
    ], catalog);
    assert.strictEqual(plan.length, 3);
    const leite = plan.find((o) => o.nomeNormalizado === "leite");
    assert.strictEqual(leite.existingId, "a1"); assert.strictEqual(leite.nextQty, 5);
    assert.strictEqual(leite.precoUnitario, 4.5); assert.strictEqual(leite.isNew, false);
    const acucar = plan.find((o) => o.nomeNormalizado === "acucar");
    assert.strictEqual(acucar.existingId, "b2"); assert.strictEqual(acucar.nextQty, 2);
    const cafe = plan.find((o) => o.nomeNormalizado === "cafe");
    assert.strictEqual(cafe.isNew, true); assert.strictEqual(cafe.nextQty, 2);
  });
  await test("removed/invalid review rows never enter; duplicates aggregate", async () => {
    const sctx = makeContext();
    load(sctx, "scanner-camera.js");
    const plan = sctx.ScannerCamera.buildReceiptImportPlan([
      { nome: "leite", quantidadeComprada: 1 },
      { nome: "leite", quantidadeComprada: 2 },
      { nome: "queijo", quantidadeComprada: 1, removido: true },
      { nome: "pão", quantidadeComprada: 0 },
      { nome: "", quantidadeComprada: 1 }
    ], []);
    assert.strictEqual(plan.length, 1);
    assert.strictEqual(plan[0].quantidade, 3);
  });
  await test("sanitize keeps prices, derives unit from total, fingerprint stable", async () => {
    const sctx = makeContext();
    load(sctx, "scanner-camera.js");
    const payload = sctx.ScannerCamera.sanitizeReceiptPayload(JSON.stringify({
      mercadoDetectado: "No Frills", dataRecibo: "2026-12-31",
      itens: [
        { nome: "Leite", quantidadeComprada: 2, precoTotal: 9.0 },
        { nome: "Café", quantidadeComprada: 1, precoUnitario: 9.99, precoTotal: 9.99 },
        { nome: "Arroz", quantidadeComprada: 1 }
      ]
    }));
    assert.strictEqual(payload.itens[0].precoUnitario, 4.5);
    assert.strictEqual(payload.itens[1].precoUnitario, 9.99);
    assert.strictEqual(payload.itens[2].precoUnitario, null);
    const fp1 = sctx.ScannerCamera.receiptFingerprint(payload);
    const fp2 = sctx.ScannerCamera.receiptFingerprint(JSON.parse(JSON.stringify(payload)));
    assert.strictEqual(fp1, fp2);
    assert.ok(/^receipt:hash:v1:[0-9a-f]{32}$/.test(fp1), "fingerprint hashed, no plain contents");
  });
  await test("double import guard: runOnce receipt-import runs once concurrently", async () => {
    const src = read("script.js");
    assert.ok(src.includes("runOnce('receipt-import'"), "import uses runOnce guard");
    assert.ok(src.includes("receiptReviewState.imported"), "imported flag present");
    assert.ok(src.includes("IMPORTED_RECEIPTS_KEY"), "fingerprint memory present");
  });


  console.log("paywall / freemium hybrid");
  await test("free limit: 60 catalog items, 61st blocked, unlocked unlimited", async () => {
    const pctx = makeContext();
    load(pctx, "paywall.js");
    const pw = pctx.PantryPaywall;
    assert.strictEqual(pw.FREE_CATALOG_LIMIT, 60);
    assert.strictEqual(pw.canAddNewCatalogItem(59, false), true);
    assert.strictEqual(pw.canAddNewCatalogItem(60, false), false);
    assert.strictEqual(pw.canAddNewCatalogItem(500, true), true);
    assert.strictEqual(pw.remainingFreeSlots(60, false), 0);
  });
  await test("offer stages: first, 80% warn, limit; dismissed flags respected", async () => {
    const pctx = makeContext();
    load(pctx, "paywall.js");
    const pw = pctx.PantryPaywall;
    assert.strictEqual(pw.offerStage(0, false, {}), "first");
    assert.strictEqual(pw.offerStage(10, false, { first: 1 }), null);
    assert.strictEqual(pw.offerStage(48, false, { first: 1 }), "warn80");
    assert.strictEqual(pw.offerStage(48, false, { first: 1, warn80: 1 }), null);
    assert.strictEqual(pw.offerStage(60, false, { first: 1, warn80: 1 }), "limit");
    assert.strictEqual(pw.offerStage(60, true, {}), null);
  });
  await test("web purchase is labelled simulation and persists entitlement", async () => {
    const storage = makeLocalStorage();
    const pctx = makeContext({ storage });
    load(pctx, "paywall.js");
    const pw = pctx.PantryPaywall;
    assert.strictEqual(pw.isUnlocked(storage), false);
    assert.strictEqual(pw.BillingService.isSimulation(), true);
    const res = await pw.BillingService.purchase(storage);
    assert.strictEqual(res.ok, true); assert.strictEqual(res.simulated, true);
    assert.strictEqual(pw.isUnlocked(storage), true);
    const again = await pw.BillingService.purchase(storage);
    assert.strictEqual(again.alreadyOwned, true);
    const restored = await pw.BillingService.restore(storage);
    assert.strictEqual(restored.ok, true);
  });
  await test("native without billing plugin never fake-unlocks", async () => {
    const storage = makeLocalStorage();
    const pctx = makeContext({ storage });
    pctx.Capacitor = { isNativePlatform: () => true, Plugins: {} };
    load(pctx, "paywall.js");
    const pw = pctx.PantryPaywall;
    const res = await pw.BillingService.purchase(storage);
    assert.strictEqual(res.ok, false);
    assert.strictEqual(res.reason, "billing_unavailable");
    assert.strictEqual(pw.isUnlocked(storage), false);
  });
  await test("native plugin purchase/restore unlock via Play Billing stub", async () => {
    const storage = makeLocalStorage();
    const pctx = makeContext({ storage });
    pctx.Capacitor = { isNativePlatform: () => true, Plugins: {
      PantryBilling: {
        purchase: async ({ productId }) => ({ owned: productId === "pantry_unlock_full" }),
        restore: async () => ({ owned: true })
      } } };
    load(pctx, "paywall.js");
    const pw = pctx.PantryPaywall;
    const res = await pw.BillingService.purchase(storage);
    assert.strictEqual(res.ok, true); assert.strictEqual(res.simulated, false);
    assert.strictEqual(pw.getEntitlement(storage).source, "google-play");
  });
  await test("active/blocked assignment: user choice preserved, unlock frees all", async () => {
    const pctx = makeContext(); load(pctx, "paywall.js");
    const pw = pctx.PantryPaywall;
    const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: "i" + i, name: "item " + i, updated_at: i }));
    const assigned = pw.assignFreeActive(mk(100), false, 60);
    assert.strictEqual(pw.countActiveItems(assigned, false), 60);
    assert.strictEqual(pw.countBlockedItems(assigned, false), 40);
    // Archive one active + activate a chosen blocked: exactly the choice.
    const archived = assigned.find((i) => i.free_active === true);
    archived.free_active = false; archived.free_archived = true;
    const chosen = assigned.find((i) => i.free_active === false && i.id !== archived.id);
    chosen.free_active = true;
    const again = pw.assignFreeActive(assigned, false, 60);
    assert.strictEqual(again.find((i) => i.id === archived.id).free_active, false, "archived never auto-promoted");
    assert.strictEqual(again.find((i) => i.id === chosen.id).free_active, true);
    assert.strictEqual(pw.countActiveItems(again, false), 60);
    // Unlock: everything usable instantly, no data rewrite needed.
    assert.strictEqual(pw.countActiveItems(again, true), 100);
    assert.strictEqual(pw.countBlockedItems(again, true), 0);
    assert.strictEqual(pw.offerStage(60, false, { first: 1 }, 40), "limit");
    // Raising a market limit promotes limit-blocked items, never archived.
    const raised = pw.assignFreeActive(again, false, 100, { promoteBlocked: true });
    assert.strictEqual(raised.find((i) => i.id === archived.id).free_active, false);
    assert.strictEqual(pw.countActiveItems(raised, false), 99);
  });
  await test("guard only on new catalog items; scanner locked; backup untouched", async () => {
    const src = read("script.js");
    assert.ok(src.includes("guardNewCatalogItem(existing)"), "creation paths guarded");
    assert.ok(src.includes("if (!isUnlocked()) { openPaywall(); return; }"), "scanner locked behind unlock");
    const backupSection = src.slice(src.indexOf("BACKUP & RESTORE (EXPORT / IMPORT JSON)"), src.indexOf("PANTRY & STOCK LIFECYCLE"));
    assert.ok(!backupSection.includes("guardNewCatalogItem"), "backup/export/import never gated");
    assert.ok(read("index.html").includes('id="paywallModal"'), "paywall modal present");
    assert.ok(read("sw.js").includes("./paywall.js"), "paywall cached offline");
  });


  console.log("nfce brasil (leitura gratis, sem chave)");
  const NFCE_KEYS = {
    SP: "35260112345678000190650010000001231123456789",
    PR: "41260112345678000190650010000001231123456786",
    RS: "43260112345678000190650010000001231123456780",
    RJ: "33260112345678000190650010000001231123456784",
    PE: "26260112345678000190650010000001231123456780",
    DF: "53260112345678000190650010000001231123456787",
    MG: "31260112345678000190650010000001231123456780"
  };
  const danfeItem = (nome, qtd, un, vlUnit, total) =>
    `<tr><td><span class="txtTit">${nome}</span><span class="RCod">(Codigo: 123)</span>` +
    `<span class="Rqtd"><strong>Qtde.:</strong>${qtd}</span>` +
    `<span class="RUN"><strong>UN:</strong> ${un}</span>` +
    `<span class="RvlUnit"><strong>Vl. Unit.:</strong> ${vlUnit}</span></td>` +
    `<td class="valor">${total}</td></tr>`;
  const NFCE_FIXTURES = {
    SP: `<html><body><div class="txtTopo">MERCADO BOM PRECO LTDA</div><table>` +
      danfeItem("LEITE INTEGRAL 1L", "2", "UN", "3,49", "6,98") +
      danfeItem("ARROZ BRANCO 5KG", "1", "UN", "24,90", "24,90") +
      `</table><div>CPF do consumidor: 123.456.789-09</div></body></html>`,
    PR: `<html><body><span class="txtTopo">SUPERMERCADO PARANA</span><table>` +
      danfeItem("CAFE TORRADO 500G", "1", "UN", "18,99", "18,99") + `</table></body></html>`,
    RS: `<html><body><div class="txtTopo">MERCADO GAUCHO</div><table>` +
      danfeItem("BANANA PRATA", "0,500", "KG", "6,00", "3,00") + `</table></body></html>`,
    RJ: `<html><body><div class="txtTopo">MERCADO CARIOCA</div><table>` +
      danfeItem("FEIJAO PRETO 1KG", "3", "UN", "7,50", "22,50") + `</table></body></html>`,
    PE: `<html><body><div class="txtTopo">MERCADO RECIFE</div><table>` +
      danfeItem("ACUCAR CRISTAL 1KG", "2", "UN", "4,29", "8,58") + `</table></body></html>`
  };
  await test("access key validates DV/modelo/UF and rejects tampering", async () => {
    const nctx = makeContext(); load(nctx, "nfce.js");
    const info = nctx.NfceReader.parseAccessKey(NFCE_KEYS.SP);
    assert.strictEqual(info.uf, "SP"); assert.strictEqual(info.modelo, "65");
    const spaced = NFCE_KEYS.SP.replace(/(\d{4})/g, "$1 ").trim();
    assert.strictEqual(nctx.NfceReader.parseAccessKey(spaced).chave, NFCE_KEYS.SP);
    assert.throws(() => nctx.NfceReader.parseAccessKey(NFCE_KEYS.SP.slice(0, 43) + "0"),
      (e) => e.code === "invalid_key");
    assert.throws(() => nctx.NfceReader.parseAccessKey("123"), (e) => e.code === "invalid_key");
  });
  await test("QR payload: official URL kept, untrusted host and DF/MG refused", async () => {
    const nctx = makeContext(); load(nctx, "nfce.js");
    const url = "https://www.nfce.fazenda.sp.gov.br/qrcode?p=" + NFCE_KEYS.SP + "|2|1|1|ABC123";
    const parsed = nctx.NfceReader.parseQrPayload(url);
    assert.strictEqual(parsed.uf, "SP"); assert.ok(parsed.urlConsulta.includes("ABC123"));
    assert.throws(() => nctx.NfceReader.parseQrPayload(
      "https://evil.example.com/qrcode?p=" + NFCE_KEYS.SP + "|2|1|1|ABC"),
      (e) => e.code === "untrusted_host");
    assert.throws(() => nctx.NfceReader.parseQrPayload(NFCE_KEYS.DF), (e) => e.code === "manual_uf");
    assert.throws(() => nctx.NfceReader.parseQrPayload(NFCE_KEYS.MG), (e) => e.code === "manual_uf");
    const byKey = nctx.NfceReader.parseQrPayload(NFCE_KEYS.PR);
    assert.ok(byKey.urlConsulta.includes("fazenda.pr.gov.br"));
    assert.throws(() => nctx.NfceReader.parseQrPayload(
      "https://www.nfce.fazenda.sp.gov.br/qrcode?p=" + NFCE_KEYS.SP + "|2|2|1|ABC"),
      (e) => e.code === "homologacao");
  });
  await test("parsers extract items for SP/PR/RS/RJ/PE fixtures; CPF discarded", async () => {
    const nctx = makeContext(); load(nctx, "nfce.js");
    for (const uf of ["SP", "PR", "RS", "RJ", "PE"]) {
      const r = nctx.NfceReader.parseConsultaHtml(NFCE_FIXTURES[uf], uf);
      assert.ok(r.itens.length >= 1, uf + " items");
      assert.ok(r.mercadoDetectado.length >= 3, uf + " mercado");
      assert.ok(!JSON.stringify(r).includes("123.456.789"), uf + " cpf leaked");
      assert.ok(!JSON.stringify(r).includes("12345678909"), uf + " cpf digits leaked");
    }
    const sp = nctx.NfceReader.parseConsultaHtml(NFCE_FIXTURES.SP, "SP");
    assert.strictEqual(sp.itens[0].nome, "leite integral 1l");
    assert.strictEqual(sp.itens[0].quantidadeComprada, 2);
    assert.strictEqual(sp.itens[0].precoUnitario, 3.49);
    const rs = nctx.NfceReader.parseConsultaHtml(NFCE_FIXTURES.RS, "RS");
    assert.strictEqual(rs.itens[0].quantidadeComprada, 1); // 0,5 kg -> 1 unidade
    assert.strictEqual(rs.itens[0].precoUnitario, 3.00);    // valor total pago
  });
  await test("consultarCupom end-to-end with fake transport; fingerprint hashed", async () => {
    const nctx = makeContext(); load(nctx, "nfce.js");
    const res = await nctx.NfceReader.consultarCupom(NFCE_KEYS.SP, {
      fetchImpl: async () => ({ ok: true, status: 200, text: async () => NFCE_FIXTURES.SP })
    });
    assert.strictEqual(res.itens.length, 2);
    assert.ok(/^nfce:hash:v1:[0-9a-f]{32}$/.test(res.fingerprint), "fingerprint is a hash");
    assert.ok(!res.fingerprint.includes(NFCE_KEYS.SP), "clear access key never in fingerprint");
    assert.strictEqual(res.fingerprint, nctx.NfceReader.fingerprintForChave(NFCE_KEYS.SP));
    await assert.rejects(
      nctx.NfceReader.consultarCupom(NFCE_KEYS.SP, {
        fetchImpl: async () => { throw new TypeError("Failed to fetch"); }
      }), (e) => e.code === "cors_or_network");
    await assert.rejects(
      nctx.NfceReader.consultarCupom(NFCE_KEYS.SP, {
        fetchImpl: async () => ({ ok: true, status: 200,
          text: async () => "<html>Verificacao de seguranca captcha</html>" })
      }), (e) => e.code === "captcha");
  });
  await test("NFC-e free in basic plan; photo BYOK is the unlock extra (pt-BR copy)", async () => {
    const src = read("script.js");
    const nfceSection = src.slice(src.indexOf("NFC-E READER"), src.indexOf("CHECKOUT MODAL"));
    assert.ok(!nfceSection.includes("isUnlocked()"), "NFC-e never gated by unlock");
    assert.ok(src.includes("remainingFreeSlots"), "free import respects catalog limit");
    const ictx = makeContext({ lang: "pt-BR" }); load(ictx, "i18n.js");
    assert.ok(ictx.I18N.t("nfce_heading").includes("grátis"));
    assert.ok(ictx.I18N.t("paywall_body_br", { limit: 60 }).includes("NFC-e"));
    assert.ok(ictx.I18N.t("paywall_body_br", { limit: 60 }).includes("grátis"));
    assert.ok(ictx.I18N.t("paywall_body_br", { limit: 60 }).includes("bloqueados"));
    assert.ok(!ictx.I18N.t("paywall_body", { limit: 60 }).includes("NFC-e"),
      "generic body (non-Brazil market) must not promise NFC-e");
    assert.ok(ictx.I18N.t("paywall_byok_note_br").includes("grátis"));
    assert.ok(read("index.html").includes('id="nfcePanel"'), "nfce panel present");
    assert.ok(read("sw.js").includes("./nfce.js"), "nfce cached offline");
    const kb = JSON.parse(read("support-kb.json"));
    assert.ok(kb.faqs.some((f) => f.id === "nfce-gratis"), "faq nfce gratis");
  });

  console.log("auditoria 2027-01-02 (codigo)");
  await test("web simulation is test-only: launch flag off revokes and blocks purchase", async () => {
    const storage = makeLocalStorage();
    const pctx = makeContext({ storage }); load(pctx, "paywall.js");
    const pw = pctx.PantryPaywall;
    assert.strictEqual(pw.LAUNCH_CONFIG.webTestSimulationEnabled, true);
    const sim = await pw.BillingService.purchase(storage);
    assert.strictEqual(sim.simulated, true);
    assert.strictEqual(pw.isUnlocked(storage), true);
    pw.LAUNCH_CONFIG.webTestSimulationEnabled = false;
    assert.strictEqual(pw.BillingService.isSimulation(), false);
    assert.strictEqual(pw.isUnlocked(storage), false, "simulated unlock not honoured after launch flag off");
    const refreshed = await pw.BillingService.refresh(storage);
    assert.strictEqual(refreshed.unlocked, false);
    assert.strictEqual(refreshed.reason, "simulation_disabled");
    const buy = await pw.BillingService.purchase(storage);
    assert.strictEqual(buy.ok, false); assert.strictEqual(buy.reason, "billing_unavailable");
    assert.strictEqual(pw.isUnlocked(storage), false);
    const ictx = makeContext({ lang: "pt-BR" }); load(ictx, "i18n.js");
    assert.ok(ictx.I18N.t("paywall_simulation_note").includes("TESTE APENAS"));
    assert.ok(ictx.I18N.t("paywall_unlock_btn_sim").includes("teste"));
    assert.ok(read("script.js").includes("paywall_unlock_btn_sim"));
  });
  await test("refresh revokes unlock on refund/absent entitlement; error keeps it", async () => {
    const storage = makeLocalStorage();
    const pctx = makeContext({ storage });
    let answer = { owned: true };
    pctx.Capacitor = { isNativePlatform: () => true, Plugins: {
      PantryBilling: { getEntitlement: async () => answer } } };
    load(pctx, "paywall.js");
    const pw = pctx.PantryPaywall;
    pw.setUnlocked("google-play", storage);
    answer = { owned: false, refunded: true };
    let ent = await pw.BillingService.refresh(storage);
    assert.strictEqual(ent.unlocked, false); assert.strictEqual(ent.reason, "refunded");
    assert.strictEqual(pw.isUnlocked(storage), false);
    pw.setUnlocked("google-play", storage);
    answer = { owned: false };
    ent = await pw.BillingService.refresh(storage);
    assert.strictEqual(ent.unlocked, false); assert.strictEqual(ent.reason, "entitlement_absent");
    pw.setUnlocked("google-play", storage);
    pctx.Capacitor.Plugins.PantryBilling.getEntitlement = async () => { throw new Error("offline"); };
    ent = await pw.BillingService.refresh(storage);
    assert.strictEqual(ent.unlocked, true, "transport error never locks a paying user out");
    answer = { owned: true };
    pctx.Capacitor.Plugins.PantryBilling.getEntitlement = async () => answer;
    ent = await pw.BillingService.refresh(storage);
    assert.strictEqual(ent.unlocked, true);
  });
  await test("duplicates by normalized name count once and share active/blocked state", async () => {
    const pctx = makeContext(); load(pctx, "paywall.js");
    const pw = pctx.PantryPaywall;
    const items = [
      { id: "a1", name: "Café Torrado", free_active: true, updated_at: 3 },
      { id: "b2", name: "cafe  torrado", free_active: false, updated_at: 2 },
      { id: "c3", name: "CAFE TORRADO", updated_at: 1 },
      { id: "d4", name: "arroz", free_active: false, free_archived: true, updated_at: 4 }
    ];
    assert.strictEqual(pw.countActiveItems(items, false), 1, "3 copies of cafe = 1 slot");
    assert.strictEqual(pw.countBlockedItems(items, false), 1, "only arroz blocked as a product");
    const assigned = pw.assignFreeActive(items, false, 60);
    assert.ok(assigned.filter((i) => i.id !== "d4").every((i) => i.free_active === true),
      "duplicates share the active state, none hidden blocked");
    assert.strictEqual(assigned.find((i) => i.id === "d4").free_active, false, "archived stays archived");
    // 61 distinct products + duplicates of the first: still 60 active products.
    const many = Array.from({ length: 61 }, (_, i) => ({ id: "m" + i, name: "prod " + i, updated_at: i }));
    many.push({ id: "dup1", name: "Prod 60", updated_at: 999 });
    many.push({ id: "dup2", name: "prod  60", updated_at: 998 });
    const capped = pw.assignFreeActive(many, false, 60);
    assert.strictEqual(pw.countActiveItems(capped, false), 60);
    assert.strictEqual(pw.countBlockedItems(capped, false), 1);
    const dupStates = capped.filter((i) => pw.normalizeItemName(i) === "prod 60")
      .map((i) => i.free_active);
    assert.ok(dupStates.every((v) => v === dupStates[0]), "duplicate copies share state");
    assert.ok(read("script.js").includes("catalogCache.set(item.id || normName, enriched)"),
      "catalog cache keyed by id: duplicates visible");
  });
  await test("merge keeps duplicate copies visible; backup carries language/market/fingerprints hashed", async () => {
    const bctx = makeContext({ lang: "pt-BR" });
    load(bctx, "i18n.js"); load(bctx, "paywall.js");
    load(bctx, "db-indexeddb.js"); load(bctx, "backup-restore.js");
    bctx.I18N.setLang("pt"); bctx.I18N.setMarket("ca");
    bctx.localStorage.setItem("tio_do_estoque_imported_receipts",
      JSON.stringify(["nfce:" + "3".repeat(44), "plain receipt contents"]));
    await bctx.restorePortableBackupPayload({ app: "tio_do_estoque", items: [
      item({ id: "x1", name: "Café", updated_at: 10 }),
      item({ id: "x2", name: "cafe", updated_at: 11 }),
      item({ id: "x3", name: "arroz", updated_at: 12 })
    ], markets: [] }, "replace", { unlocked: false });
    const payload = await bctx.buildPortableBackupPayload();
    assert.deepStrictEqual(JSON.parse(JSON.stringify(payload.preferences)),
      { language: "pt", market: "ca" });
    assert.strictEqual(payload.importedReceiptFingerprints.length, 2);
    assert.ok(payload.importedReceiptFingerprints.every((f) => /^(nfce|receipt):hash:v1:[0-9a-f]{32}$/.test(f)),
      "fingerprints exported hashed only");
    assert.ok(!JSON.stringify(payload).includes("3".repeat(44)), "clear key never exported");
    assert.strictEqual(payload.items.length, 3, "duplicates exported, none hidden");
    // Restore into a fresh device: preferences + fingerprints + duplicates.
    const cctx = makeContext({ lang: "en-CA" });
    load(cctx, "db-indexeddb.js"); load(cctx, "backup-restore.js");
    const r = await cctx.restorePortableBackupPayload(payload, "merge", { unlocked: false });
    assert.strictEqual(r.activeCount, 2, "cafe (2 copies) + arroz = 2 products");
    assert.strictEqual((await cctx.getAllItems()).length, 3, "both cafe copies kept visible");
    assert.strictEqual(cctx.localStorage.getItem("tio_do_estoque_lang"), "pt");
    assert.strictEqual(cctx.localStorage.getItem("tio_do_estoque_market"), "ca");
    const prints = JSON.parse(cctx.localStorage.getItem("tio_do_estoque_imported_receipts"));
    assert.deepStrictEqual(prints, JSON.parse(JSON.stringify(payload.importedReceiptFingerprints)));
    assert.throws(() => cctx.validateBackupPayload(
      { items: [item()], preferences: { language: "xx" } }), /Backup inválido/);
    assert.throws(() => cctx.validateBackupPayload(
      { items: [item()], importedReceiptFingerprints: [42] }), /Backup inválido/);
  });
  await test("detailed price history behind unlock; last price free; data preserved", async () => {
    const src = read("script.js");
    const fn = src.slice(src.indexOf("const buildPriceSummaryHTML"),
      src.indexOf("// =================================================================\n// LOCAL MARKETS"));
    assert.ok(fn.includes("price_history_locked"), "detailed history gated in the summary");
    assert.ok(fn.includes("if (!isUnlocked())"), "gate checks unlock");
    assert.ok(fn.includes("price_last_label"), "last price stays visible free");
    const ictx = makeContext({ lang: "pt-BR" }); load(ictx, "i18n.js");
    assert.ok(ictx.I18N.t("paywall_body", { limit: 60 }).includes("histórico detalhado de preços"));
    assert.ok(!ictx.I18N.t("paywall_offer_first", { limit: 60 }).includes("NFC-e"),
      "generic offer (non-Brazil market) must not promise NFC-e");
    assert.ok(ictx.I18N.t("paywall_offer_first_br", { limit: 60 }).includes("mercado Brasil"));
    assert.ok(src.includes("paywall_offer_first_br"), "offer copy follows market");
  });
  await test("FAQ fr-CA complete 11/11; NFC-e copy qualified by Brazil market", async () => {
    const kb = JSON.parse(read("support-kb.json"));
    assert.strictEqual(kb.faqs.length, 11);
    for (const faq of kb.faqs) {
      for (const lang of ["pt", "en", "fr"]) {
        assert.ok(faq[lang] && faq[lang].question && faq[lang].answer,
          faq.id + " missing " + lang);
      }
    }
    const nfce = kb.faqs.find((f) => f.id === "nfce-gratis");
    assert.ok(nfce.pt.answer.includes("mercado Brasil"));
    assert.ok(nfce.fr.answer.includes("marché du Brésil"));
  });
  await test("CPF scrub covers XML, masked, attributes and labelled forms", async () => {
    const nctx = makeContext(); load(nctx, "nfce.js");
    const scrub = nctx.NfceReader.scrubCpf;
    const cases = [
      "<dest><CPF>12345678909</CPF><xNome>Fulano</xNome></dest>",
      "<CPF>123.456.789-09</CPF>",
      "CPF do consumidor: ***.456.789-**",
      "CPF: 123.***.***-09",
      '<consumidor cpf="12345678909">x</consumidor>',
      "<span>CPF</span><span>12345678909</span>",
      "consumidor 12345678909 fim"
    ];
    for (const c of cases) {
      const out = scrub(c);
      assert.ok(!out.includes("12345678909"), c);
      assert.ok(!out.includes("123.456.789"), c);
      assert.ok(!out.includes("456.789"), c);
    }
    const xml = "<nfe><dest><CPF>12345678909</CPF></dest><det><prod><xProd>LEITE</xProd>" +
      "<qCom>2</qCom><uCom>UN</uCom><vUnCom>3.49</vUnCom><vProd>6.98</vProd></prod></det></nfe>";
    const parsed = nctx.NfceReader.parseConsultaHtml(xml, "SP");
    assert.strictEqual(parsed.itens.length, 1);
    assert.ok(!JSON.stringify(parsed).includes("12345678909"));
  });
  await test("scanner gate in the function itself, fail closed when locked", async () => {
    const sctx = makeContext(); load(sctx, "paywall.js"); load(sctx, "scanner-camera.js");
    await assert.rejects(
      () => sctx.ScannerCamera.processReceiptImage({ size: 10, type: "image/jpeg" }, "key"),
      (e) => e.code === "PAYWALL_LOCKED");
    const noPaywall = makeContext(); load(noPaywall, "scanner-camera.js");
    await assert.rejects(
      () => noPaywall.ScannerCamera.processReceiptImage({ size: 10, type: "image/jpeg" }, "key"),
      (e) => e.code === "PAYWALL_LOCKED");
    // Hash algorithm identical across modules.
    const nctx = makeContext(); load(nctx, "nfce.js");
    const bctx = makeContext(); load(bctx, "backup-restore.js");
    assert.strictEqual(nctx.NfceReader.hashString("abc"), sctx.ScannerCamera.hashString("abc"));
    assert.strictEqual(bctx.normalizeBackupFingerprint("nfce:" + "3".repeat(44)),
      nctx.NfceReader.fingerprintForChave("3".repeat(44)));
  });
  await test("fallback import validates the whole file before writing", async () => {
    const src = read("script.js");
    assert.ok(src.includes("validateFallbackBackup"), "fallback validator present");
    const start = src.indexOf("const validateFallbackBackup");
    const end = src.indexOf("\n};", start) + 3;
    const fnSrc = src.slice(start, end);
    const fctx = makeContext();
    fctx.tr = (k) => k;
    fctx.normalizeStr = (v) => String(v || "").trim().toLowerCase();
    fctx.stripAccents = (v) => String(v || "").normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    vm.runInContext(fnSrc + "\nthis.validateFallbackBackup = validateFallbackBackup;", fctx);
    const ok = fctx.validateFallbackBackup(
      { app: "tio_do_estoque", items: [{ id: "1", name: "Leite", current_qty: 2 }],
        markets: ["Metro"], preferences: { language: "pt", market: "br" } }, 100);
    assert.strictEqual(ok.items[0].name, "leite");
    assert.strictEqual(ok.preferences.market, "br");
    for (const bad of [
      { items: [{ name: "x", current_qty: -1 }] },
      { items: [{ name: 42 }] },
      { items: [{ id: "1", name: "a" }, { id: "1", name: "b" }] },
      { app: "outro-app", items: [] },
      { items: [{ name: "a", list_status: "bogus" }] },
      { items: "nope" }
    ]) {
      assert.throws(() => fctx.validateFallbackBackup(bad, 100), /backup_invalid_file/);
    }
    assert.throws(() => fctx.validateFallbackBackup({ items: [] }, 11 * 1024 * 1024),
      /backup_invalid_file/);
  });

  console.log("static checks");
  await test("sw cache bumped to v22; viewport allows zoom; no secrets in code", async () => {
    assert.ok(read("sw.js").includes("entry-in-my-pantry-offline-v22"));
    assert.ok(!read("index.html").includes("user-scalable=no"));
    for (const f of ["script.js", "scanner-camera.js", "backup-restore.js", "db-indexeddb.js", "i18n.js", "paywall.js", "nfce.js"]) {
      assert.ok(!/AIza[0-9A-Za-z_-]{10,}/.test(read(f)), f + " must not contain an API key");
    }
  });

  console.log("recorrente 2027-01-02");
  await test("quick buy + definitive delete wired trilíngue", async () => {
    const src = read("script.js");
    assert.ok(src.includes("const quickBuyItem"));
    assert.ok(src.includes("const lastPurchaseOf"));
    assert.ok(src.includes("quick-buy-button"));
    assert.ok(src.includes("pantry-delete-btn")); assert.ok(!src.includes("delete-catalog-btn"));
    assert.ok(src.includes("duplicateGroupOf(item)"));
    const i18n = read("i18n.js");
    for (const k of ["buy_again_btn", "buy_again_title", "buy_edit_btn"]) {
      assert.strictEqual(i18n.split(k + ":").length - 1, 3, k + " in pt/en/fr");
    }
    assert.ok(i18n.includes("definitivamente do catálogo e do histórico"));
  });

  await test("copy idioma x mercado: NFC-e/Pix/refund BR only, promo US only", async () => {
    const i18n = read("i18n.js");
    // Non-BR banner/body/helper copy never mentions NFC-e, in any language.
    for (const line of i18n.split("\n")) {
      const m = line.match(/^\s*(paywall_offer_first|paywall_body|checkout_helper|paywall_byok_note):\s*"(.*)"/);
      if (m) assert.ok(!/NFC-e|Pix/i.test(m[2]), m[1] + " must not mention NFC-e/Pix: " + m[2]);
    }
    // Market notes exist in all 3 languages and stay market-scoped in script.js.
    for (const k of ["paywall_market_note_us", "paywall_market_note_br"]) {
      assert.strictEqual(i18n.split(k + ":").length - 1, 3, k + " in pt/en/fr");
    }
    const src = read("script.js");
    assert.ok(src.includes("market === 'us' ? 'paywall_market_note_us'"));
    assert.ok(src.includes("market === 'br' ? 'paywall_market_note_br'"));
    assert.ok(src.includes("isBr ? 'paywall_offer_first_br' : 'paywall_offer_first'"));
    // FAQ: Brazil-only entries carry markets:["br"] and the widget filters.
    const kb = JSON.parse(read("support-kb.json"));
    for (const id of ["nfce-gratis", "reembolso-pix-brasil"]) {
      const faq = kb.faqs.find((f) => f.id === id);
      assert.deepStrictEqual(faq.markets, ["br"], id + " Brazil only");
    }
    const widget = read("support-widget.js");
    assert.ok(widget.includes("item.markets.includes(market)"));
    assert.ok(widget.includes("pantry:marketchange"));
    // General FAQ answers carry no unqualified NFC-e/Pix mention.
    for (const faq of kb.faqs) {
      if (Array.isArray(faq.markets)) continue;
      for (const lang of ["pt", "en", "fr"]) {
        const a = (faq[lang] || {}).answer || "";
        if (/NFC-e|Pix/.test(a) && faq.id !== "language-switch") {
          assert.fail(faq.id + "/" + lang + " mentions NFC-e/Pix outside Brazil scope");
        }
      }
    }
  });

  await test("UI 2027-01-02: icon-only ✕ delete actions; FAQ hides over modals; cache v22", async () => {
    const src = read("script.js"); const i18n = read("i18n.js");
    for (const k of ["remove_from_list_btn","remove_from_list_aria","remove_from_list_confirm","delete_catalog_btn_short"])
      assert.strictEqual(i18n.split(k + ":").length - 1, 3, k + " pt/en/fr");
    assert.ok(!src.includes("delete-catalog-btn"), "no catalog delete in list/search"); assert.ok(src.includes("pantry-delete-btn"));
    assert.ok(src.includes("tr('remove_from_list_btn')"));
    assert.ok(src.includes("tr('remove_from_list_confirm'"));
    const w = read("support-widget.js");
    assert.ok(w.includes("sw-hidden-by-modal"));
    assert.ok(w.includes('querySelectorAll(".modal-overlay")'));
    assert.strictEqual((i18n.match(/delete_item_btn: "✕"/g) || []).length, 3, "pantry delete is icon-only ✕ in pt/en/fr");
    assert.ok(!/delete_(?:item_btn|catalog_btn_short): "🗑️/.test(i18n), "no visible delete label/trash in pantry");
    assert.ok(i18n.includes("definitivamente do catálogo e do histórico"));
    assert.ok(read("sw.js").includes("offline-v22"));
  });
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
