/**
 * @fileoverview Bilingual (PT-BR / EN) internationalization module for Entry in my Pantry.
 * @architecture Pure Vanilla JS global (`window.I18N`) with zero build steps. Persists the
 * active language in `localStorage` under `tio_do_estoque_lang`, translates static DOM
 * nodes via `data-i18n` / `data-i18n-placeholder` / `data-i18n-title`, and exposes a `t()`
 * helper for dynamic strings rendered by `script.js` and `support-widget.js`.
 */
(function (global) {
    "use strict";

    // =========================================================================
    // CONSTANTS & TRANSLATION DICTIONARY
    // =========================================================================
    const STORAGE_KEY_LANG = "tio_do_estoque_lang";
    const SUPPORTED_LANGS = ["pt-BR", "en"];

    const TRANSLATIONS = {
        "pt-BR": {
            app_title: "Tio do Estoque",
            app_title_header: "🏠 Tio do Estoque",
            list_title_header: "🛒 Lista Inteligente",
            tab_list: "Lista",
            tab_pantry: "Despensa",
            search_placeholder: "Buscar preço ou adicionar item (ex: leite, café)...",
            clear_search_title: "Limpar busca",
            promo_only_flag: "🎯 Comprar só na promo",
            add_new_btn: "+ Adicionar Novo Item",
            add_named_btn: '+ Adicionar "{name}" à lista',
            to_buy: "Para Comprar",
            in_cart: "No Carrinho",
            finish_shopping: "Finalizar Compra",
            pantry_heading: "🏠 Despensa & Estoque",
            pantry_helper: "Controle por Unidades e envie para a lista em 1 toque. Limite mínimo ajustável nos bastidores.",
            pantry_item_singular: "item",
            pantry_item_plural: "itens",
            zero_stock_label: "📭 Zerados",
            pantry_new_placeholder: "Novo item na despensa (ex: leite, arroz)...",
            pantry_add_btn: "+ Despensa",
            pantry_empty_with_zero: 'Nenhum item com saldo ativo no momento. Abra "Zerados" abaixo para enviar itens à lista em 1 toque.',
            pantry_empty_all: "Nenhum item na despensa ainda. Cadastre acima ou finalize uma compra para adicionar.",
            buy_btn: "Comprei!",
            undo_btn: "Desfazer",
            in_cart_detail: "No carrinho",
            dismiss_btn: "Dispensar",
            add_to_list_btn: "+ Lista",
            in_list_btn: "✓ Na lista",
            reposition_badge: "⚠️ Repor",
            min_prefix: "Mín",
            min_label: "Qtd. mínima para sinalizar:",
            save_btn: "Salvar",
            cancel_btn: "Cancelar",
            modal_buy_title: "Comprei: {name}",
            price_paid_label: "Valor Pago ($)",
            package_size_label: "Tamanho / Peso da Embalagem",
            unit_cost_preview: "Custo unitário: ${price} / {unit}",
            market_label: "Mercado",
            market_select_placeholder: "-- Selecione o mercado --",
            market_new_option: "+ Cadastrar novo mercado...",
            market_new_placeholder: "Digite o nome do novo mercado...",
            was_promo_label: "🏷️ Estava em promoção",
            only_promo_next_label: "🎯 Comprar só na promo (próximas vezes)",
            save_to_cart_btn: "Salvar no Carrinho",
            checkout_title: "Finalizar Compra",
            checkout_helper: "Confirme quantas Unidades físicas entrarão na despensa ou use o scanner de recibo (BYOK — sua própria chave de API).",
            scan_receipt_btn: "📷 Escanear Recibo",
            byok_key_label: "Chave API Gemini (salva só neste aparelho):",
            store_in_pantry_btn: "Guardar na Despensa",
            edit_name_title: "Corrigir Nome do Produto",
            new_name_label: "Novo Nome",
            save_change_btn: "Salvar Alteração",
            merge_hint: '⚠️ "{name}" já existe no catálogo! Ao salvar, os históricos de preço serão unificados mantendo os menores valores.',
            no_price_history: "Novo item. Sem histórico de preço.",
            no_price_registered: "Sem histórico de preço registrado.",
            units_default: "Unidades",
            lang_toggle_label: "EN",
            backup_heading: "💾 Backup & Restauração (JSON)",
            backup_helper: "Exporte seus dados para guardar ou transferir para outro aparelho.",
            backup_mode_label: "Modo de importação:",
            backup_mode_merge: "Mesclar com dados atuais",
            backup_mode_replace: "Substituir tudo",
            export_backup_btn: "⬇️ Exportar JSON",
            import_backup_btn: "⬆️ Importar JSON",
            backup_export_ok: "✓ Backup salvo: {filename}",
            backup_export_err: "Erro ao exportar backup: {error}",
            backup_import_ok: "✓ Importação concluída ({count} itens — modo: {mode}).",
            backup_import_err: "Erro ao importar backup: {error}"
        },
        en: {
            app_title: "Entry in my Pantry",
            app_title_header: "🏠 Entry in my Pantry",
            list_title_header: "🛒 Smart List",
            tab_list: "List",
            tab_pantry: "Pantry",
            search_placeholder: "Check price or add item (e.g. milk, coffee)...",
            clear_search_title: "Clear search",
            promo_only_flag: "🎯 Buy on sale only",
            add_new_btn: "+ Add New Item",
            add_named_btn: '+ Add "{name}" to list',
            to_buy: "To Buy",
            in_cart: "In Cart",
            finish_shopping: "Finish Shopping",
            pantry_heading: "🏠 Pantry & Stock",
            pantry_helper: "Track by Units and send back to your list in 1 tap. Minimum threshold editable backstage.",
            pantry_item_singular: "item",
            pantry_item_plural: "items",
            zero_stock_label: "📭 Out of Stock",
            pantry_new_placeholder: "New pantry item (e.g. milk, rice)...",
            pantry_add_btn: "+ Pantry",
            pantry_empty_with_zero: 'No active items in stock. Open "Out of Stock" below to re-add items in 1 tap.',
            pantry_empty_all: "Your pantry is empty. Add an item above or finish a shopping trip.",
            buy_btn: "Got it!",
            undo_btn: "Undo",
            in_cart_detail: "In cart",
            dismiss_btn: "Dismiss",
            add_to_list_btn: "+ List",
            in_list_btn: "✓ On list",
            reposition_badge: "⚠️ Restock",
            min_prefix: "Min",
            min_label: "Minimum stock alert:",
            save_btn: "Save",
            cancel_btn: "Cancel",
            modal_buy_title: "Bought: {name}",
            price_paid_label: "Price Paid ($)",
            package_size_label: "Package Size / Weight",
            unit_cost_preview: "Unit cost: ${price} / {unit}",
            market_label: "Store",
            market_select_placeholder: "-- Select store --",
            market_new_option: "+ Add new store...",
            market_new_placeholder: "Enter new store name...",
            was_promo_label: "🏷️ On sale",
            only_promo_next_label: "🎯 Buy on sale only (next trips)",
            save_to_cart_btn: "Save to Cart",
            checkout_title: "Finish Shopping",
            checkout_helper: "Confirm how many physical Units enter your pantry or use the receipt scanner (BYOK — Bring Your Own Key).",
            scan_receipt_btn: "📷 Scan Receipt",
            byok_key_label: "Gemini API Key (stored only on this device):",
            store_in_pantry_btn: "Store in Pantry",
            edit_name_title: "Rename Product",
            new_name_label: "New Name",
            save_change_btn: "Save Changes",
            merge_hint: '⚠️ "{name}" already exists! Saving will merge price histories keeping the lowest values.',
            no_price_history: "New item. No price history yet.",
            no_price_registered: "No price history recorded.",
            units_default: "Units",
            lang_toggle_label: "PT",
            backup_heading: "💾 Backup & Restore (JSON)",
            backup_helper: "Export your data to save it or transfer it to another device.",
            backup_mode_label: "Import mode:",
            backup_mode_merge: "Merge with current data",
            backup_mode_replace: "Replace everything",
            export_backup_btn: "⬇️ Export JSON",
            import_backup_btn: "⬆️ Import JSON",
            backup_export_ok: "✓ Backup saved: {filename}",
            backup_export_err: "Failed to export backup: {error}",
            backup_import_ok: "✓ Import complete ({count} items — mode: {mode}).",
            backup_import_err: "Failed to import backup: {error}"
        }
    };

    // =========================================================================
    // LANGUAGE DETECTION & PERSISTENCE
    // =========================================================================

    /**
     * Resolves the active language from localStorage or browser locale.
     * Why: defaults to Portuguese for pt* locales and English everywhere else.
     * @returns {"pt-BR" | "en"}
     */
    function getLang() {
        try {
            const saved = global.localStorage.getItem(STORAGE_KEY_LANG);
            if (saved && SUPPORTED_LANGS.includes(saved)) {
                return saved;
            }
        } catch (_err) {
            // Ignore storage access errors in restricted modes.
        }
        const navLang = (global.navigator && global.navigator.language) || "en";
        return navLang.toLowerCase().startsWith("pt") ? "pt-BR" : "en";
    }

    /**
     * Persists the selected language and updates `<html lang>` + static DOM nodes.
     * @param {"pt-BR" | "en"} lang - Target language code.
     * @returns {"pt-BR" | "en"} Applied language code.
     */
    function setLang(lang) {
        const next = SUPPORTED_LANGS.includes(lang) ? lang : "en";
        try {
            global.localStorage.setItem(STORAGE_KEY_LANG, next);
        } catch (_err) {
            // Ignore storage access errors.
        }
        if (global.document && global.document.documentElement) {
            global.document.documentElement.lang = next;
        }
        applyTranslations();
        global.dispatchEvent(new CustomEvent("pantry:langchange", { detail: { lang: next } }));
        return next;
    }

    /**
     * Toggles between PT-BR and EN.
     * @returns {"pt-BR" | "en"} Newly active language code.
     */
    function toggleLang() {
        return setLang(getLang() === "pt-BR" ? "en" : "pt-BR");
    }

    /**
     * Looks up a translation key with optional `{placeholder}` interpolation.
     * @param {string} key - Translation dictionary key.
     * @param {Object} [vars] - Interpolation values.
     * @returns {string} Localized text.
     */
    function t(key, vars) {
        const lang = getLang();
        const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
        let text = dict[key] !== undefined ? dict[key] : (TRANSLATIONS.en[key] || key);
        if (vars && typeof vars === "object") {
            Object.keys(vars).forEach((k) => {
                text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(vars[k]));
            });
        }
        return text;
    }

    /**
     * Applies translations to all DOM nodes annotated with `data-i18n*` attributes.
     * @returns {void}
     */
    function applyTranslations() {
        const doc = global.document;
        if (!doc) return;
        doc.title = t("app_title");
        doc.querySelectorAll("[data-i18n]").forEach((el) => {
            el.textContent = t(el.getAttribute("data-i18n"));
        });
        doc.querySelectorAll("[data-i18n-html]").forEach((el) => {
            el.innerHTML = t(el.getAttribute("data-i18n-html"));
        });
        doc.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
            el.setAttribute("placeholder", t(el.getAttribute("data-i18n-placeholder")));
        });
        doc.querySelectorAll("[data-i18n-title]").forEach((el) => {
            el.setAttribute("title", t(el.getAttribute("data-i18n-title")));
        });
    }

    // =========================================================================
    // PUBLIC API EXPORT
    // =========================================================================
    global.I18N = {
        STORAGE_KEY_LANG,
        getLang,
        setLang,
        toggleLang,
        t,
        applyTranslations
    };
})(window);