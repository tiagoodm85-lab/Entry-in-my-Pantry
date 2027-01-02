/**
 * @fileoverview Self-contained trilingual (PT-BR / EN / FR-CA) FAQ & Support Widget
 * for Entry in my Pantry PWA.
 *
 * @architecture
 * - Zero external dependencies; pure Vanilla JS (ES6) + injected scoped CSS.
 * - Loads FAQ content from `./support-kb.json` (cached offline by sw.js).
 * - Syncs with the interface LANGUAGE via `window.I18N` / `pantry:langchange` (market is separate).
 * - Provides instant accent-insensitive keyword search and accordion answers.
 */

(function (global) {
  "use strict";

  const KB_URL = "./support-kb.json";
  let kbData = null;
  let isOpen = false;
  let currentQuery = "";

  const UI_STRINGS = {
    "pt-BR": {
      fabAria: "Abrir ajuda e perguntas frequentes",
      title: "Ajuda & FAQ",
      closeAria: "Fechar ajuda",
      searchPlaceholder: "Buscar dúvida (ex.: offline, recibo, estoque)...",
      empty: "Nenhuma pergunta encontrada para essa busca.",
      loadError: "Não foi possível carregar as perguntas frequentes."
    },
    en: {
      fabAria: "Open help and frequently asked questions",
      title: "Help & FAQ",
      closeAria: "Close help",
      searchPlaceholder: "Search help (e.g., offline, receipt, stock)...",
      empty: "No matching questions found.",
      loadError: "Could not load frequently asked questions."
    },
    "fr-CA": {
      fabAria: "Ouvrir l’aide et la foire aux questions",
      title: "Aide et FAQ",
      closeAria: "Fermer l’aide",
      searchPlaceholder: "Rechercher (ex. : hors ligne, facture, garde-manger)...",
      empty: "Aucune question trouvée pour cette recherche.",
      loadError: "Impossible de charger la foire aux questions."
    }
  };

  function getLangKey() {
    const raw = global.I18N && typeof global.I18N.getLanguage === "function"
      ? global.I18N.getLanguage()
      : "pt";
    if (raw === "en") return "en";
    if (raw === "fr") return "fr-CA";
    return "pt-BR";
  }

  function getFaqLangField() {
    const key = getLangKey();
    return key === "en" ? "en" : (key === "fr-CA" ? "fr" : "pt");
  }

  function getStrings() {
    return UI_STRINGS[getLangKey()];
  }

  function normalizeText(str) {
    return String(str || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim();
  }

  function injectStyles() {
    if (document.getElementById("pantry-support-styles")) return;
    const style = document.createElement("style");
    style.id = "pantry-support-styles";
    style.textContent = `
      .sw-fab {
        position: fixed;
        right: 16px;
        bottom: 84px;
        z-index: 950;
        width: 48px;
        height: 48px;
        border-radius: 999px;
        border: none;
        background: #0f766e;
        color: #ffffff;
        font-size: 1.25rem;
        font-weight: 700;
        box-shadow: 0 4px 12px rgba(15, 118, 110, 0.35);
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .sw-fab.sw-hidden-by-modal { display: none; }
      .sw-fab:active {
        transform: scale(0.95);
      }
      .sw-overlay {
        position: fixed;
        inset: 0;
        z-index: 960;
        background: rgba(15, 23, 42, 0.45);
        display: flex;
        align-items: flex-end;
        justify-content: center;
      }
      .sw-overlay.sw-hidden {
        display: none;
      }
      .sw-panel {
        width: 100%;
        max-width: 520px;
        max-height: 82vh;
        background: #ffffff;
        color: #0f172a;
        border-radius: 16px 16px 0 0;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        box-shadow: 0 -8px 24px rgba(0, 0, 0, 0.18);
      }
      .sw-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 14px 16px;
        border-bottom: 1px solid #e2e8f0;
      }
      .sw-title {
        margin: 0;
        font-size: 1.05rem;
        font-weight: 700;
        color: #0f766e;
      }
      .sw-close {
        background: transparent;
        border: none;
        font-size: 1.2rem;
        color: #475569;
        cursor: pointer;
        min-width: 36px;
        min-height: 36px;
      }
      .sw-search-wrap {
        padding: 12px 16px 8px;
      }
      .sw-search {
        width: 100%;
        box-sizing: border-box;
        padding: 10px 12px;
        font-size: 16px;
        border: 1px solid #cbd5e1;
        border-radius: 10px;
        outline: none;
      }
      .sw-search:focus {
        border-color: #0f766e;
      }
      .sw-list {
        list-style: none;
        margin: 0;
        padding: 8px 16px 20px;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .sw-item {
        border: 1px solid #e2e8f0;
        border-radius: 10px;
        overflow: hidden;
      }
      .sw-q {
        width: 100%;
        text-align: left;
        background: #f8fafc;
        border: none;
        padding: 12px;
        font-size: 0.95rem;
        font-weight: 600;
        color: #0f172a;
        cursor: pointer;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
      }
      .sw-a {
        padding: 0 12px 12px;
        font-size: 0.9rem;
        line-height: 1.45;
        color: #334155;
        background: #ffffff;
        display: none;
      }
      .sw-item.sw-expanded .sw-a {
        display: block;
      }
      .sw-empty {
        text-align: center;
        color: #64748b;
        font-size: 0.9rem;
        padding: 16px 8px;
      }
    `;
    document.head.appendChild(style);
  }

  function createElements() {
    if (document.getElementById("swFab")) return;

    const fab = document.createElement("button");
    fab.type = "button";
    fab.id = "swFab";
    fab.className = "sw-fab";
    fab.textContent = "?";
    fab.setAttribute("aria-label", "Ajuda / Help / Aide");
    // Never cover modal controls (e.g. checkout qty +): hide FAB while any
    // app modal (.modal-overlay without .hidden) is open.
    const syncFabWithModals = () => {
      const modalOpen = Array.from(document.querySelectorAll(".modal-overlay"))
        .some((el) => !el.classList.contains("hidden"));
      fab.classList.toggle("sw-hidden-by-modal", modalOpen);
    };
    new MutationObserver(syncFabWithModals).observe(document.body, {
      attributes: true, attributeFilter: ["class"], subtree: true,
    });
    syncFabWithModals();

    const overlay = document.createElement("div");
    overlay.id = "swOverlay";
    overlay.className = "sw-overlay sw-hidden";
    overlay.innerHTML = `
      <div class="sw-panel" role="dialog" aria-modal="true" aria-labelledby="swTitle">
        <div class="sw-header">
          <h3 id="swTitle" class="sw-title"></h3>
          <button type="button" id="swCloseBtn" class="sw-close">✕</button>
        </div>
        <div class="sw-search-wrap">
          <input type="search" id="swSearchInput" class="sw-search" autocomplete="off">
        </div>
        <ul id="swFaqList" class="sw-list"></ul>
      </div>
    `;

    document.body.appendChild(fab);
    document.body.appendChild(overlay);

    fab.addEventListener("click", () => toggleWidget(true));
    overlay.querySelector("#swCloseBtn").addEventListener("click", () => toggleWidget(false));
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) toggleWidget(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && isOpen) toggleWidget(false);
    });

    const searchInput = overlay.querySelector("#swSearchInput");
    searchInput.addEventListener("input", (e) => {
      currentQuery = e.target.value || "";
      renderFaqs();
    });
  }

  function updateStaticLabels() {
    const s = getStrings();
    const fab = document.getElementById("swFab");
    const title = document.getElementById("swTitle");
    const closeBtn = document.getElementById("swCloseBtn");
    const searchInput = document.getElementById("swSearchInput");

    if (fab) fab.setAttribute("aria-label", s.fabAria);
    if (title) title.textContent = s.title;
    if (closeBtn) closeBtn.setAttribute("aria-label", s.closeAria);
    if (searchInput) searchInput.setAttribute("placeholder", s.searchPlaceholder);
  }

  function renderFaqs() {
    const list = document.getElementById("swFaqList");
    if (!list) return;

    const s = getStrings();
    list.innerHTML = "";

    if (!kbData || !Array.isArray(kbData.faqs)) {
      const li = document.createElement("li");
      li.className = "sw-empty";
      li.textContent = s.loadError;
      list.appendChild(li);
      return;
    }

    const langField = getFaqLangField();
    const qNorm = normalizeText(currentQuery);

    const market = global.I18N && typeof global.I18N.getMarket === "function"
      ? global.I18N.getMarket() : "ca";
    const filtered = kbData.faqs.filter((item) => {
      // Market-specific FAQ (e.g. NFC-e/Pix = Brazil only) never shows
      // outside its market, whatever the interface language.
      if (Array.isArray(item.markets) && !item.markets.includes(market)) return false;
      const entry = item[langField] || item.en || item.pt;
      if (!entry) return false;
      if (!qNorm) return true;
      const haystack = [
        entry.question,
        entry.answer,
        Array.isArray(entry.keywords) ? entry.keywords.join(" ") : ""
      ].map(normalizeText).join(" ");
      return haystack.includes(qNorm);
    });

    if (filtered.length === 0) {
      const li = document.createElement("li");
      li.className = "sw-empty";
      li.textContent = s.empty;
      list.appendChild(li);
      return;
    }

    filtered.forEach((item) => {
      const entry = item[langField] || item.en || item.pt;
      const li = document.createElement("li");
      li.className = "sw-item";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sw-q";
      btn.setAttribute("aria-expanded", "false");
      const qSpan = document.createElement("span");
      qSpan.textContent = entry.question;
      const chevron = document.createElement("span");
      chevron.setAttribute("aria-hidden", "true");
      chevron.textContent = "▾";
      btn.appendChild(qSpan);
      btn.appendChild(chevron);

      const ans = document.createElement("div");
      ans.className = "sw-a";
      ans.textContent = entry.answer;

      btn.addEventListener("click", () => {
        const expanded = li.classList.toggle("sw-expanded");
        btn.setAttribute("aria-expanded", String(expanded));
      });

      li.appendChild(btn);
      li.appendChild(ans);
      list.appendChild(li);
    });
  }

  async function loadKnowledgeBase() {
    if (kbData) return kbData;
    try {
      const res = await fetch(KB_URL);
      if (!res.ok) throw new Error("HTTP " + res.status);
      kbData = await res.json();
    } catch (err) {
      console.warn("[SupportWidget] Failed to load support-kb.json:", err);
      kbData = null;
    }
    return kbData;
  }

  async function toggleWidget(openState) {
    const overlay = document.getElementById("swOverlay");
    if (!overlay) return;
    isOpen = Boolean(openState);
    overlay.classList.toggle("sw-hidden", !isOpen);
    if (isOpen) {
      updateStaticLabels();
      await loadKnowledgeBase();
      renderFaqs();
      const searchInput = document.getElementById("swSearchInput");
      if (searchInput) searchInput.focus();
    }
  }

  function init() {
    injectStyles();
    createElements();
    updateStaticLabels();
  }

  global.addEventListener("pantry:langchange", () => {
    updateStaticLabels();
    if (isOpen) renderFaqs();
  });
  global.addEventListener("pantry:marketchange", () => {
    if (isOpen) renderFaqs();
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  global.SupportWidget = {
    open: () => toggleWidget(true),
    close: () => toggleWidget(false)
  };
})(window);