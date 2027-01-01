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
            backup_import_err: "Erro ao importar backup: {error}",
            lang_toggle_aria: "Alterar idioma para inglês",
            close_btn: "Fechar",
            main_nav_aria: "Navegação principal",
            pantry_view_aria: "Despensa",
            backup_section_aria: "Backup e restauração",
            byok_settings_title: "Configurar chave Gemini API (BYOK)",
            price_promo_label: "Promo:",
            price_normal_label: "Normal:",
            price_best_label: "Melhor:",
            price_last_label: "Último:",
            promo_only_badge: "🎯 Só na promo",
            in_list_short: "Na lista",
            dismiss_suggestion_title: "Ocultar sugestão",
            edit_name_btn_title: "Corrigir nome no catálogo",
            edit_name_short_title: "Corrigir nome",
            remove_from_list_title: "Remover da lista",
            delete_item_btn: "🗑️ Excluir",
            delete_item_title: "Excluir item do catálogo",
            delete_item_aria: "Excluir {name} do catálogo",
            delete_item_confirm: "Excluir \"{name}\" do catálogo? Ele sai da lista, do carrinho e da despensa. O registro fica marcado como excluído (tombstone) para não voltar em sincronizações/backup antigos.",
            delete_item_err: "Erro ao excluir item do catálogo.",
            decrease_qty_aria: "Diminuir quantidade de {name}",
            increase_qty_aria: "Aumentar quantidade de {name}",
            decrease_units_aria: "Diminuir unidades de {name}",
            increase_units_aria: "Aumentar unidades de {name}",
            add_one_unit_aria: "Adicionar 1 unidade de {name} ao estoque",
            min_adjust_title: "Ajustar quantidade mínima nos bastidores",
            min_value_label: "Mín: {qty}",
            initial_qty_aria: "Quantidade inicial em Unidades",
            onboarding_list_title: "Comece em 3 passos",
            onboarding_list_body: "1) Busque ou adicione um item acima. 2) No mercado, toque em \"Comprei!\" e registre preço e mercado. 3) Finalize a compra para guardar as unidades na Despensa.",
            list_empty_hint: "Sua lista está vazia. Busque um item acima para adicioná-lo de novo.",
            backup_generating: "Gerando arquivo de backup...",
            backup_importing: "Importando backup...",
            backup_replace_confirm: "O modo Substituir apaga os itens e mercados atuais e restaura o backup (o arquivo é validado inteiro antes de apagar qualquer coisa). Deseja continuar?",
            backup_mode_replace_short: "substituir",
            backup_mode_merge_short: "mesclar",
            backup_restored_status: "✓ Backup restaurado ({count} itens aplicados, {skipped} ignorados por já estarem mais novos, modo: {mode}).",
            backup_reminder: "💾 Faz tempo que você não exporta um backup. Exporte um JSON para não perder seus dados se trocar de aparelho.",
            backup_invalid_file: "Arquivo de backup inválido.",
            err_pantry_name_required: "Informe o nome do item para cadastrar na despensa.",
            err_pantry_save: "Erro ao salvar item na despensa.",
            err_min_save: "Erro ao salvar quantidade mínima.",
            err_stock_update: "Erro ao atualizar quantidade na despensa.",
            err_send_to_list: "Erro ao enviar item para a lista de compras.",
            err_add_to_list: "Erro ao adicionar item na lista.",
            err_store_pantry: "Erro ao guardar itens na despensa.",
            err_rename_save: "Erro ao salvar a alteração do nome.",
            err_price_invalid: "Informe um valor válido.",
            err_measure_invalid: "Informe o tamanho / peso da embalagem.",
            err_market_name_required: "Digite o nome do novo mercado.",
            err_purchase_save: "Erro ao salvar compra.",
            scanner_module_missing: "Módulo de scanner não carregado.",
            scanner_module_not_found: "Módulo de scanner não encontrado.",
            scanner_key_saved: "✓ Chave API Gemini salva neste aparelho.",
            scanner_key_removed: "Chave API removida deste aparelho.",
            scanner_key_configure_first: "Configure sua chave API Gemini no painel acima antes de escanear.",
            scanner_reading: "Lendo recibo com Gemini Vision...",
            scanner_read_ok: "✓ Recibo lido ({count} itens encontrados). Confira e confirme abaixo para guardar na despensa.",
            scanner_read_err: "Erro ao ler recibo: {error}",
            scanner_read_failed: "falha na leitura.",
            receipt_check_title: "Conferência da nota:",
            receipt_group_matched: "✅ Na nota e na lista (Bateu)",
            receipt_group_extra: "➕ Na nota e fora da lista (Extra)",
            receipt_group_missing: "⚠️ Na lista e fora da nota (Faltou)",
            receipt_group_empty: "Nenhum item",
            receipt_review_title: "Confira os itens do recibo antes de guardar:",
            receipt_review_hint: "Ajuste nome, quantidade e preço, ou remova o que não quiser. Ao confirmar, tudo vai para a despensa somando o estoque.",
            receipt_market_label: "Mercado",
            receipt_name_label: "Nome",
            receipt_qty_label: "Qtd.",
            receipt_price_label: "Preço un.",
            receipt_remove_item: "Remover item da importação",
            receipt_import_btn: "Confirmar e guardar na despensa",
            receipt_importing: "Guardando na despensa...",
            receipt_import_ok: "✓ {count} item(ns) guardado(s) na despensa.",
            receipt_import_empty: "Nenhum item para importar. Ajuste a conferência ou escaneie de novo.",
            receipt_import_dup: "Este recibo já foi importado. Importar de novo somaria o estoque outra vez. Continuar mesmo assim?",
            receipt_import_err: "Erro ao guardar os itens do recibo. Nada foi importado; tente de novo.",
            receipt_new_badge: "novo",
            receipt_matched_badge: "já no catálogo",
            paywall_title: "Desbloqueie o Pantry completo",
            paywall_body: "Grátis para sempre: lista ilimitada, até {limit} itens no catálogo e backup/exportação sempre grátis. O desbloqueio único libera itens ilimitados e o scanner de recibo.",
            paywall_price: "Desbloqueio único: {price} (sem assinatura)",
            paywall_byok_note: "O scanner usa sua própria chave de API do Gemini (BYOK): a foto do recibo é enviada ao provedor que você configurar, e eventuais custos da API são seus.",
            paywall_unlock_btn: "Desbloquear por {price}",
            paywall_restore_btn: "Restaurar compra",
            paywall_later_btn: "Agora não",
            paywall_demo_title: "Veja como o scanner funciona (exemplo):",
            paywall_demo_item1: "Leite integral — 2 un. — $3.49",
            paywall_demo_item2: "Arroz branco — 1 un. — $5.99",
            paywall_demo_item3: "Café torrado — 1 un. — $8.49",
            paywall_demo_hint: "Você confere e edita cada linha antes de guardar na despensa.",
            paywall_simulation_note: "Versão de teste na web: o desbloqueio aqui é uma simulação, sem cobrança.",
            paywall_unlocked_ok: "✓ Desbloqueado! Itens ilimitados e scanner liberados.",
            paywall_unlocked_sim: "✓ Desbloqueio simulado (teste). Itens ilimitados e scanner liberados neste aparelho.",
            paywall_restore_ok: "✓ Compra restaurada. Desbloqueio ativo.",
            paywall_restore_none: "Nenhuma compra anterior encontrada para restaurar.",
            paywall_billing_unavailable: "A compra ainda não está disponível nesta versão. Seus dados e o uso gratuito continuam normalmente.",
            paywall_offer_first: "Você está usando a versão gratuita: lista ilimitada e até {limit} itens no catálogo. Desbloqueie para itens ilimitados + scanner de recibo.",
            paywall_offer_warn80: "Seu catálogo está em {count} de {limit} itens gratuitos. Desbloqueie para não parar nos {limit}.",
            paywall_offer_limit: "Você chegou aos {limit} itens gratuitos do catálogo. Tudo que já está no app continua seu: lista, estoque, backup e exclusão seguem grátis. Para adicionar itens novos, desbloqueie.",
            paywall_offer_cta: "Ver desbloqueio",
            paywall_dismiss: "Dispensar",
            paywall_scanner_locked: "🔒 Scanner de recibo (desbloqueio)",
            paywall_usage: "{count}/{limit} itens gratuitos"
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
            backup_import_err: "Failed to import backup: {error}",
            lang_toggle_aria: "Switch language to Portuguese",
            close_btn: "Close",
            main_nav_aria: "Main navigation",
            pantry_view_aria: "Pantry",
            backup_section_aria: "Backup and restore",
            byok_settings_title: "Configure Gemini API key (BYOK)",
            price_promo_label: "Sale:",
            price_normal_label: "Regular:",
            price_best_label: "Best:",
            price_last_label: "Last:",
            promo_only_badge: "🎯 Sale only",
            in_list_short: "On list",
            dismiss_suggestion_title: "Hide suggestion",
            edit_name_btn_title: "Fix name in catalog",
            edit_name_short_title: "Fix name",
            remove_from_list_title: "Remove from list",
            delete_item_btn: "🗑️ Delete",
            delete_item_title: "Delete item from catalog",
            delete_item_aria: "Delete {name} from catalog",
            delete_item_confirm: "Delete \"{name}\" from the catalog? It will leave your list, cart and pantry. The record stays marked as deleted (tombstone) so it does not come back from old syncs/backups.",
            delete_item_err: "Failed to delete item from catalog.",
            decrease_qty_aria: "Decrease quantity of {name}",
            increase_qty_aria: "Increase quantity of {name}",
            decrease_units_aria: "Decrease units of {name}",
            increase_units_aria: "Increase units of {name}",
            add_one_unit_aria: "Add 1 unit of {name} to stock",
            min_adjust_title: "Adjust minimum quantity backstage",
            min_value_label: "Min: {qty}",
            initial_qty_aria: "Initial quantity in Units",
            onboarding_list_title: "Get started in 3 steps",
            onboarding_list_body: "1) Search or add an item above. 2) At the store, tap \"Got it!\" and record price and store. 3) Finish shopping to store the units in your Pantry.",
            list_empty_hint: "Your list is empty. Search for an item above to add it again.",
            backup_generating: "Generating backup file...",
            backup_importing: "Importing backup...",
            backup_replace_confirm: "Replace mode deletes your current items and stores and restores the backup (the file is fully validated before anything is deleted). Continue?",
            backup_mode_replace_short: "replace",
            backup_mode_merge_short: "merge",
            backup_restored_status: "✓ Backup restored ({count} items applied, {skipped} skipped because current data is newer, mode: {mode}).",
            backup_reminder: "💾 It has been a while since your last backup export. Export a JSON backup so you do not lose your data if you switch devices.",
            backup_invalid_file: "Invalid backup file.",
            err_pantry_name_required: "Enter the item name to add it to the pantry.",
            err_pantry_save: "Failed to save item to the pantry.",
            err_min_save: "Failed to save minimum quantity.",
            err_stock_update: "Failed to update pantry quantity.",
            err_send_to_list: "Failed to send item to the shopping list.",
            err_add_to_list: "Failed to add item to the list.",
            err_store_pantry: "Failed to store items in the pantry.",
            err_rename_save: "Failed to save the name change.",
            err_price_invalid: "Enter a valid price.",
            err_measure_invalid: "Enter the package size / weight.",
            err_market_name_required: "Enter the new store name.",
            err_purchase_save: "Failed to save purchase.",
            scanner_module_missing: "Scanner module not loaded.",
            scanner_module_not_found: "Scanner module not found.",
            scanner_key_saved: "✓ Gemini API key saved on this device.",
            scanner_key_removed: "API key removed from this device.",
            scanner_key_configure_first: "Configure your Gemini API key in the panel above before scanning.",
            scanner_reading: "Reading receipt with Gemini Vision...",
            scanner_read_ok: "✓ Receipt read ({count} items found). Review and confirm below to store in the pantry.",
            scanner_read_err: "Failed to read receipt: {error}",
            scanner_read_failed: "reading failed.",
            receipt_check_title: "Receipt review:",
            receipt_group_matched: "✅ On receipt and list (Matched)",
            receipt_group_extra: "➕ On receipt, not on list (Extra)",
            receipt_group_missing: "⚠️ On list, not on receipt (Missing)",
            receipt_group_empty: "No items",
            receipt_review_title: "Review the receipt items before storing:",
            receipt_review_hint: "Adjust name, quantity and price, or remove anything you don't want. On confirm, everything goes to the pantry adding to stock.",
            receipt_market_label: "Store",
            receipt_name_label: "Name",
            receipt_qty_label: "Qty.",
            receipt_price_label: "Unit price",
            receipt_remove_item: "Remove item from import",
            receipt_import_btn: "Confirm and store in pantry",
            receipt_importing: "Storing in pantry...",
            receipt_import_ok: "✓ {count} item(s) stored in the pantry.",
            receipt_import_empty: "No items to import. Adjust the review or scan again.",
            receipt_import_dup: "This receipt was already imported. Importing again would add stock twice. Continue anyway?",
            receipt_import_err: "Failed to store receipt items. Nothing was imported; try again.",
            receipt_new_badge: "new",
            receipt_matched_badge: "already in catalog",
            paywall_title: "Unlock the full Pantry",
            paywall_body: "Free forever: unlimited shopping list, up to {limit} catalog items, and backup/export always free. The one-time unlock removes the item limit and enables the receipt scanner.",
            paywall_price: "One-time unlock: {price} (no subscription)",
            paywall_byok_note: "The scanner uses your own Gemini API key (BYOK): the receipt photo is sent to the provider you configure, and any API costs are yours.",
            paywall_unlock_btn: "Unlock for {price}",
            paywall_restore_btn: "Restore purchase",
            paywall_later_btn: "Not now",
            paywall_demo_title: "See how the scanner works (sample):",
            paywall_demo_item1: "Whole milk — 2 units — $3.49",
            paywall_demo_item2: "White rice — 1 unit — $5.99",
            paywall_demo_item3: "Roasted coffee — 1 unit — $8.49",
            paywall_demo_hint: "You review and edit every line before storing it in your pantry.",
            paywall_simulation_note: "Web test build: unlocking here is a simulation, with no charge.",
            paywall_unlocked_ok: "✓ Unlocked! Unlimited items and scanner enabled.",
            paywall_unlocked_sim: "✓ Simulated unlock (test). Unlimited items and scanner enabled on this device.",
            paywall_restore_ok: "✓ Purchase restored. Unlock is active.",
            paywall_restore_none: "No previous purchase found to restore.",
            paywall_billing_unavailable: "Purchasing is not available in this build yet. Your data and free usage keep working as usual.",
            paywall_offer_first: "You are on the free version: unlimited list and up to {limit} catalog items. Unlock for unlimited items + receipt scanner.",
            paywall_offer_warn80: "Your catalog is at {count} of {limit} free items. Unlock so you do not stop at {limit}.",
            paywall_offer_limit: "You reached the {limit} free catalog items. Everything already in the app stays yours: list, stock, backup and delete remain free. To add new items, unlock.",
            paywall_offer_cta: "See unlock",
            paywall_dismiss: "Dismiss",
            paywall_scanner_locked: "🔒 Receipt scanner (unlock)",
            paywall_usage: "{count}/{limit} free items"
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
        if (doc.documentElement) doc.documentElement.lang = getLang();
        doc.title = t("app_title");
        const langBtn = doc.getElementById("langToggleBtn");
        if (langBtn) {
            langBtn.textContent = t("lang_toggle_label");
            langBtn.setAttribute("aria-label", t("lang_toggle_aria"));
        }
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
        doc.querySelectorAll("[data-i18n-aria-label]").forEach((el) => {
            el.setAttribute("aria-label", t(el.getAttribute("data-i18n-aria-label")));
        });
    }

    // =========================================================================
    // PUBLIC API EXPORT
    // =========================================================================
    global.I18N = {
        TRANSLATIONS,
        STORAGE_KEY_LANG,
        getLang,
        setLang,
        toggleLang,
        t,
        applyTranslations
    };
})(window);