/**
 * @fileoverview Quadrilingual market (PT-BR / EN-CA / EN-US / FR-CA) internationalization module for Entry in my Pantry.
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
    const SUPPORTED_LANGS = ["pt-BR", "en", "en-US", "fr-CA"];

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
            price_paid_label: "Valor Pago (R$)",
            package_size_label: "Tamanho / Peso da Embalagem",
            unit_cost_preview: "Custo unitário: {price} / {unit}",
            market_label: "Mercado",
            market_select_placeholder: "-- Selecione o mercado --",
            market_new_option: "+ Cadastrar novo mercado...",
            market_new_placeholder: "Digite o nome do novo mercado...",
            was_promo_label: "🏷️ Estava em promoção",
            only_promo_next_label: "🎯 Comprar só na promo (próximas vezes)",
            save_to_cart_btn: "Salvar no Carrinho",
            checkout_title: "Finalizar Compra",
            checkout_helper: "Confirme quantas Unidades físicas entrarão na despensa. Cupom NFC-e você lê grátis na aba Despensa (QR Code, sem chave); a foto do recibo usa sua própria chave de API (BYOK) e faz parte do desbloqueio.",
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
            backup_limit_skipped: " {count} item(ns) novo(s) não entraram pelo limite gratuito de {limit} itens ao mesclar — use Substituir para restaurar seu backup inteiro ou desbloqueie.",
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
            paywall_title: "Desbloqueie o Tio do Estoque completo",
            paywall_body: "Grátis para sempre: lista ilimitada, até {limit} itens no catálogo, leitura de cupom NFC-e pelo QR Code (sem chave, nos estados automáticos) e backup/exportação sempre grátis. O desbloqueio único — pagamento uma vez só, sem assinatura — libera itens ilimitados, histórico/preços e a foto do recibo com sua chave (BYOK).",
            paywall_price: "Desbloqueio único: {price} (sem assinatura)",
            paywall_byok_note: "A leitura NFC-e é grátis e não usa chave: o app consulta a SEFAZ do estado pelo QR Code do cupom. Só a foto do recibo usa sua própria chave de API do Gemini (BYOK), com eventuais custos da API por sua conta.",
            paywall_unlock_btn: "Desbloquear por {price}",
            paywall_restore_btn: "Restaurar compra",
            paywall_later_btn: "Agora não",
            paywall_demo_title: "Veja como a leitura do cupom funciona (exemplo):",
            paywall_demo_item1: "Leite integral — 2 un. — R$ 3,49",
            paywall_demo_item2: "Arroz branco — 1 un. — R$ 5,99",
            paywall_demo_item3: "Café torrado — 1 un. — R$ 8,49",
            paywall_demo_hint: "Você confere e edita cada linha antes de guardar na despensa.",
            paywall_simulation_note: "Versão de teste na web: o desbloqueio aqui é uma simulação, sem cobrança.",
            paywall_unlocked_ok: "✓ Desbloqueado! Itens ilimitados, histórico/preços e foto do recibo liberados.",
            paywall_unlocked_sim: "✓ Desbloqueio simulado (teste). Itens ilimitados, histórico/preços e foto do recibo liberados neste aparelho.",
            paywall_restore_ok: "✓ Compra restaurada. Desbloqueio ativo.",
            paywall_restore_none: "Nenhuma compra anterior encontrada para restaurar.",
            paywall_billing_unavailable: "A compra ainda não está disponível nesta versão. Seus dados e o uso gratuito continuam normalmente.",
            paywall_offer_first: "Você está usando a versão gratuita: lista ilimitada, até {limit} itens no catálogo e leitura de cupom NFC-e grátis. Desbloqueie para itens ilimitados + histórico/preços + foto do recibo.",
            paywall_offer_warn80: "Seu catálogo está em {count} de {limit} itens gratuitos. Desbloqueie para não parar nos {limit}.",
            paywall_offer_limit: "Você chegou aos {limit} itens gratuitos do catálogo. Tudo que já está no app continua seu: lista, estoque, backup e exclusão seguem grátis. Para adicionar itens novos, desbloqueie.",
            paywall_offer_cta: "Ver desbloqueio",
            paywall_dismiss: "Dispensar",
            paywall_scanner_locked: "🔒 Foto do recibo BYOK (desbloqueio)",
            paywall_usage: "{count}/{limit} itens gratuitos",
            nfce_heading: "🧾 Ler cupom NFC-e (grátis)",
            nfce_helper: "Aponte para o QR Code do cupom ou cole a URL/chave de 44 dígitos. O app consulta a SEFAZ do estado (PR, PE, RJ, RS e SP automáticos), sem chave de API e sem custo. Você confere os itens antes de guardar; o CPF do cupom é descartado e nada sai do aparelho além da consulta oficial.",
            nfce_qr_btn: "📷 Ler QR do cupom",
            nfce_stop_btn: "Parar câmera",
            nfce_input_label: "URL do QR Code ou chave de 44 dígitos:",
            nfce_input_placeholder: "Cole aqui a URL do QR ou a chave do cupom",
            nfce_consult_btn: "Consultar cupom",
            nfce_reading: "Consultando a SEFAZ...",
            nfce_read_ok: "✓ Cupom lido: {count} item(ns). Confira abaixo antes de guardar.",
            nfce_err_unsupported: "A leitura automática ainda não cobre {uf}. Por enquanto, confira o cupom no site da SEFAZ do estado ou use a foto do recibo (desbloqueio).",
            nfce_err_manual: "Em {uf} a SEFAZ pede verificação de segurança (captcha) que não automatizamos. Confira o cupom no site oficial ou use a foto do recibo (desbloqueio).",
            nfce_err_cors: "O navegador bloqueou a leitura direta da SEFAZ (CORS). No app Android a leitura é direta; aqui na web, abra a consulta oficial no navegador para conferir ou use a foto do recibo.",
            nfce_err_generic: "Não consegui ler o cupom: {error}",
            nfce_camera_unsupported: "Este navegador não lê QR pela câmera. Cole a URL do QR Code ou a chave de 44 dígitos.",
            nfce_camera_denied: "Câmera não liberada. Cole a URL do QR Code ou a chave de 44 dígitos.",
            receipt_import_partial: "✓ {count} item(ns) guardado(s). {skipped} item(ns) novo(s) ficaram de fora pelo limite gratuito do catálogo — desbloqueie para itens ilimitados."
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
            price_paid_label: "Price Paid (CA$)",
            package_size_label: "Package Size / Weight",
            unit_cost_preview: "Unit cost: {price} / {unit}",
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
            lang_toggle_label: "FR",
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
            lang_toggle_aria: "Switch language to Quebec French",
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
            backup_limit_skipped: " {count} new item(s) were left out by the {limit}-item free limit while merging — use Replace to restore your whole backup, or unlock.",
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
            paywall_demo_item1: "Whole milk — 2 units — CA$3.49",
            paywall_demo_item2: "White rice — 1 unit — CA$5.99",
            paywall_demo_item3: "Roasted coffee — 1 unit — CA$8.49",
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
            paywall_usage: "{count}/{limit} free items",
            nfce_heading: "🧾 Read NFC-e receipt (free, Brazil)",
            nfce_helper: "Point at the receipt QR Code or paste the URL/44-digit key. The app checks the state tax portal (PR, PE, RJ, RS and SP automatic), with no API key and no cost. You review items before saving; the receipt CPF is discarded.",
            nfce_qr_btn: "📷 Scan receipt QR",
            nfce_stop_btn: "Stop camera",
            nfce_input_label: "QR Code URL or 44-digit key:",
            nfce_input_placeholder: "Paste the QR URL or receipt key here",
            nfce_consult_btn: "Check receipt",
            nfce_reading: "Checking the tax portal...",
            nfce_read_ok: "✓ Receipt read: {count} item(s). Review below before saving.",
            nfce_err_unsupported: "Automatic reading does not cover {uf} yet. For now, check the receipt on the state tax site or use the receipt photo (unlock).",
            nfce_err_manual: "In {uf} the tax portal requires a security check (captcha) we do not automate. Check the receipt on the official site or use the receipt photo (unlock).",
            nfce_err_cors: "The browser blocked reading the tax portal directly (CORS). In the Android app reading is direct; here on the web, open the official check in your browser or use the receipt photo.",
            nfce_err_generic: "Could not read the receipt: {error}",
            nfce_camera_unsupported: "This browser cannot scan QR with the camera. Paste the QR Code URL or the 44-digit key.",
            nfce_camera_denied: "Camera not allowed. Paste the QR Code URL or the 44-digit key.",
            receipt_import_partial: "✓ {count} item(s) saved. {skipped} new item(s) were left out by the free catalog limit — unlock for unlimited items."
        },
        "fr-CA": {
            app_title: "Entry in my Pantry",
            app_title_header: "🏠 Entry in my Pantry",
            list_title_header: "🛒 Liste d’épicerie intelligente",
            tab_list: "Liste",
            tab_pantry: "Garde-manger",
            search_placeholder: "Chercher un prix ou ajouter un article (ex. : lait, café)…",
            clear_search_title: "Effacer la recherche",
            promo_only_flag: "🎯 Acheter seulement en aubaine",
            add_new_btn: "+ Ajouter un nouvel article",
            add_named_btn: "+ Ajouter « {name} » à la liste",
            to_buy: "À acheter",
            in_cart: "Dans le panier",
            finish_shopping: "Terminer l’épicerie",
            pantry_heading: "🏠 Garde-manger et stock",
            pantry_helper: "Suivez vos articles par unités et renvoyez-les à votre liste en 1 touche. Seuil minimum ajustable en coulisses.",
            pantry_item_singular: "article",
            pantry_item_plural: "articles",
            zero_stock_label: "📭 En rupture de stock",
            pantry_new_placeholder: "Nouvel article au garde-manger (ex. : lait, riz)…",
            pantry_add_btn: "+ Garde-manger",
            pantry_empty_with_zero: "Aucun article en stock pour le moment. Ouvrez « En rupture de stock » ci-dessous pour renvoyer des articles à votre liste en 1 touche.",
            pantry_empty_all: "Votre garde-manger est encore vide. Ajoutez un article ci-dessus ou terminez une épicerie pour en ajouter.",
            buy_btn: "Acheté !",
            undo_btn: "Annuler",
            in_cart_detail: "Dans le panier",
            dismiss_btn: "Ignorer",
            add_to_list_btn: "+ Liste",
            in_list_btn: "✓ Sur la liste",
            reposition_badge: "⚠️ À racheter",
            min_prefix: "Min.",
            min_label: "Quantité minimale pour l’alerte :",
            save_btn: "Enregistrer",
            cancel_btn: "Annuler",
            modal_buy_title: "Acheté : {name}",
            price_paid_label: "Prix payé ($)",
            package_size_label: "Format / poids de l’emballage",
            unit_cost_preview: "Coût unitaire : {price} / {unit}",
            market_label: "Épicerie",
            market_select_placeholder: "-- Choisissez l’épicerie --",
            market_new_option: "+ Ajouter une nouvelle épicerie…",
            market_new_placeholder: "Entrez le nom de la nouvelle épicerie…",
            was_promo_label: "🏷️ Était en rabais",
            only_promo_next_label: "🎯 Acheter seulement en aubaine (prochaines fois)",
            save_to_cart_btn: "Enregistrer dans le panier",
            checkout_title: "Terminer l’épicerie",
            checkout_helper: "Confirmez combien d’unités physiques entrent dans votre garde-manger, ou numérisez votre facture à la caisse (BYOK — votre propre clé d’API).",
            scan_receipt_btn: "📷 Numériser la facture",
            byok_key_label: "Clé d’API Gemini (enregistrée seulement sur cet appareil) :",
            store_in_pantry_btn: "Ranger au garde-manger",
            edit_name_title: "Corriger le nom du produit",
            new_name_label: "Nouveau nom",
            save_change_btn: "Enregistrer le changement",
            merge_hint: "⚠️ « {name} » existe déjà dans le catalogue ! À l’enregistrement, les historiques de prix seront fusionnés en gardant les prix les plus bas.",
            no_price_history: "Nouvel article. Aucun historique de prix.",
            no_price_registered: "Aucun historique de prix enregistré.",
            units_default: "Unités",
            lang_toggle_label: "PT",
            backup_heading: "💾 Sauvegarde et restauration (JSON)",
            backup_helper: "Exportez vos données pour les conserver ou les transférer sur un autre appareil.",
            backup_mode_label: "Mode d’importation :",
            backup_mode_merge: "Fusionner avec les données actuelles",
            backup_mode_replace: "Tout remplacer",
            export_backup_btn: "⬇️ Exporter en JSON",
            import_backup_btn: "⬆️ Importer en JSON",
            backup_export_ok: "✓ Sauvegarde enregistrée : {filename}",
            backup_export_err: "Erreur lors de l’exportation de la sauvegarde : {error}",
            backup_import_ok: "✓ Importation terminée ({count} articles — mode : {mode}).",
            backup_import_err: "Erreur lors de l’importation de la sauvegarde : {error}",
            lang_toggle_aria: "Passer au portugais brésilien",
            close_btn: "Fermer",
            main_nav_aria: "Navigation principale",
            pantry_view_aria: "Garde-manger",
            backup_section_aria: "Sauvegarde et restauration",
            byok_settings_title: "Configurer la clé d’API Gemini (BYOK)",
            price_promo_label: "Aubaine :",
            price_normal_label: "Régulier :",
            price_best_label: "Meilleur :",
            price_last_label: "Dernier :",
            promo_only_badge: "🎯 En aubaine seulement",
            in_list_short: "Sur la liste",
            dismiss_suggestion_title: "Masquer la suggestion",
            edit_name_btn_title: "Corriger le nom dans le catalogue",
            edit_name_short_title: "Corriger le nom",
            remove_from_list_title: "Retirer de la liste",
            delete_item_btn: "🗑️ Supprimer",
            delete_item_title: "Supprimer l’article du catalogue",
            delete_item_aria: "Supprimer {name} du catalogue",
            delete_item_confirm: "Supprimer « {name} » du catalogue ? Il quittera votre liste, votre panier et votre garde-manger. L’enregistrement restera marqué comme supprimé (tombstone) pour ne pas revenir avec d’anciennes synchronisations ou sauvegardes.",
            delete_item_err: "Erreur lors de la suppression de l’article du catalogue.",
            decrease_qty_aria: "Diminuer la quantité de {name}",
            increase_qty_aria: "Augmenter la quantité de {name}",
            decrease_units_aria: "Diminuer les unités de {name}",
            increase_units_aria: "Augmenter les unités de {name}",
            add_one_unit_aria: "Ajouter 1 unité de {name} au stock",
            min_adjust_title: "Ajuster la quantité minimale en coulisses",
            min_value_label: "Min. : {qty}",
            initial_qty_aria: "Quantité initiale en unités",
            onboarding_list_title: "Commence en 3 étapes",
            onboarding_list_body: "1) Cherchez ou ajoutez un article ci-dessus. 2) À l’épicerie, touchez « Acheté ! » et notez le prix et l’épicerie. 3) Terminez votre épicerie pour ranger les unités au garde-manger.",
            list_empty_hint: "Votre liste est vide. Cherchez un article ci-dessus pour l’ajouter de nouveau.",
            backup_generating: "Génération du fichier de sauvegarde…",
            backup_importing: "Importation de la sauvegarde…",
            backup_replace_confirm: "Le mode Remplacer efface vos articles et épiceries actuels et restaure la sauvegarde (le fichier est entièrement validé avant tout effacement). Voulez-vous continuer ?",
            backup_mode_replace_short: "remplacer",
            backup_mode_merge_short: "fusionner",
            backup_restored_status: "✓ Sauvegarde restaurée ({count} articles appliqués, {skipped} ignorés car déjà plus récents, mode : {mode}).",
            backup_limit_skipped: " {count} nouvel(s) article(s) écarté(s) par la limite gratuite de {limit} articles en fusion — utilisez Tout remplacer pour restaurer toute votre sauvegarde, ou débloquez.",
            backup_reminder: "💾 Ça fait un bout que vous n’avez pas exporté de sauvegarde. Exportez un fichier JSON pour ne pas perdre vos données si vous changez d’appareil.",
            backup_invalid_file: "Fichier de sauvegarde invalide.",
            err_pantry_name_required: "Entrez le nom de l’article à ajouter au garde-manger.",
            err_pantry_save: "Erreur lors de l’enregistrement de l’article au garde-manger.",
            err_min_save: "Erreur lors de l’enregistrement de la quantité minimale.",
            err_stock_update: "Erreur lors de la mise à jour de la quantité au garde-manger.",
            err_send_to_list: "Erreur lors de l’envoi de l’article à la liste d’épicerie.",
            err_add_to_list: "Erreur lors de l’ajout de l’article à la liste.",
            err_store_pantry: "Erreur lors du rangement des articles au garde-manger.",
            err_rename_save: "Erreur lors de l’enregistrement du nouveau nom.",
            err_price_invalid: "Entrez un prix valide.",
            err_measure_invalid: "Entrez le format / poids de l’emballage.",
            err_market_name_required: "Entrez le nom de la nouvelle épicerie.",
            err_purchase_save: "Erreur lors de l’enregistrement de l’achat.",
            scanner_module_missing: "Module de numérisation non chargé.",
            scanner_module_not_found: "Module de numérisation introuvable.",
            scanner_key_saved: "✓ Clé d’API Gemini enregistrée sur cet appareil.",
            scanner_key_removed: "Clé d’API retirée de cet appareil.",
            scanner_key_configure_first: "Configurez votre clé d’API Gemini dans le panneau ci-dessus avant de numériser.",
            scanner_reading: "Lecture de la facture avec Gemini Vision…",
            scanner_read_ok: "✓ Facture lue ({count} articles trouvés). Vérifiez et confirmez ci-dessous pour ranger au garde-manger.",
            scanner_read_err: "Erreur lors de la lecture de la facture : {error}",
            scanner_read_failed: "échec de la lecture.",
            receipt_check_title: "Vérification de la facture :",
            receipt_group_matched: "✅ Sur la facture et la liste (concordance)",
            receipt_group_extra: "➕ Sur la facture, pas sur la liste (en plus)",
            receipt_group_missing: "⚠️ Sur la liste, pas sur la facture (manquant)",
            receipt_group_empty: "Aucun article",
            receipt_review_title: "Vérifiez les articles de la facture avant de les ranger :",
            receipt_review_hint: "Ajustez le nom, la quantité et le prix, ou retirez ce que vous ne voulez pas. À la confirmation, tout ira au garde-manger et s’ajoutera au stock.",
            receipt_market_label: "Épicerie",
            receipt_name_label: "Nom",
            receipt_qty_label: "Qté",
            receipt_price_label: "Prix unit.",
            receipt_remove_item: "Retirer l’article de l’importation",
            receipt_import_btn: "Confirmer et ranger au garde-manger",
            receipt_importing: "Rangement au garde-manger…",
            receipt_import_ok: "✓ {count} article(s) rangé(s) au garde-manger.",
            receipt_import_empty: "Aucun article à importer. Ajustez la vérification ou numérisez de nouveau.",
            receipt_import_dup: "Cette facture a déjà été importée. L’importer de nouveau ajouterait le stock une autre fois. Continuer quand même ?",
            receipt_import_err: "Erreur lors du rangement des articles de la facture. Rien n’a été importé ; réessayez.",
            receipt_new_badge: "nouveau",
            receipt_matched_badge: "déjà au catalogue",
            paywall_title: "Débloquez le Pantry complet",
            paywall_body: "Gratuit pour toujours : liste d’épicerie illimitée, jusqu’à {limit} articles au catalogue et sauvegarde/exportation toujours gratuites. Le déblocage unique rend les articles illimités et active la numérisation de factures.",
            paywall_price: "Déblocage unique : {price} (sans abonnement)",
            paywall_byok_note: "La numérisation utilise votre propre clé d’API Gemini (BYOK) : la photo de la facture est envoyée au fournisseur que vous configurez, et les coûts éventuels de l’API sont à votre charge.",
            paywall_unlock_btn: "Débloquer pour {price}",
            paywall_restore_btn: "Restaurer l’achat",
            paywall_later_btn: "Pas maintenant",
            paywall_demo_title: "Vois comment fonctionne la numérisation (exemple) :",
            paywall_demo_item1: "Lait entier — 2 unités — 3,49 $",
            paywall_demo_item2: "Riz blanc — 1 unité — 5,99 $",
            paywall_demo_item3: "Café torréfié — 1 unité — 8,49 $",
            paywall_demo_hint: "Vous vérifiez et modifiez chaque ligne avant de la ranger au garde-manger.",
            paywall_simulation_note: "Version d’essai sur le Web : le déblocage ici est une simulation, sans frais.",
            paywall_unlocked_ok: "✓ Débloqué ! Articles illimités et numérisation activés.",
            paywall_unlocked_sim: "✓ Déblocage simulé (essai). Articles illimités et numérisation activés sur cet appareil.",
            paywall_restore_ok: "✓ Achat restauré. Déblocage actif.",
            paywall_restore_none: "Aucun achat précédent trouvé à restaurer.",
            paywall_billing_unavailable: "L’achat n’est pas encore disponible dans cette version. Vos données et l’utilisation gratuite continuent normalement.",
            paywall_offer_first: "Vous utilisez la version gratuite : liste illimitée et jusqu’à {limit} articles au catalogue. Débloquez pour des articles illimités + la numérisation de factures.",
            paywall_offer_warn80: "Votre catalogue est à {count} articles gratuits sur {limit}. Débloquez pour ne pas vous arrêter à {limit}.",
            paywall_offer_limit: "Vous avez atteint les {limit} articles gratuits du catalogue. Tout ce qui est déjà dans l’app reste à vous : liste, stock, sauvegarde et suppression restent gratuits. Pour ajouter de nouveaux articles, débloquez.",
            paywall_offer_cta: "Voir le déblocage",
            paywall_dismiss: "Ignorer",
            paywall_scanner_locked: "🔒 Numérisation de facture (déblocage)",
            paywall_usage: "{count}/{limit} articles gratuits",
            nfce_heading: "🧾 Lire le reçu NFC-e (gratuit, Brésil)",
            nfce_helper: "Pointez vers le code QR du reçu ou collez l'URL/la clé de 44 chiffres. L'application consulte le portail fiscal de l'État (PR, PE, RJ, RS et SP automatiques), sans clé API et sans coût. Vous vérifiez les articles avant de les enregistrer; le CPF du reçu est écarté.",
            nfce_qr_btn: "📷 Balayer le code QR du reçu",
            nfce_stop_btn: "Arrêter la caméra",
            nfce_input_label: "URL du code QR ou clé de 44 chiffres :",
            nfce_input_placeholder: "Collez ici l'URL du code QR ou la clé du reçu",
            nfce_consult_btn: "Consulter le reçu",
            nfce_reading: "Consultation du portail fiscal...",
            nfce_read_ok: "✓ Reçu lu : {count} article(s). Vérifiez ci-dessous avant d'enregistrer.",
            nfce_err_unsupported: "La lecture automatique ne couvre pas encore {uf}. Pour l'instant, vérifiez le reçu sur le site fiscal de l'État ou utilisez la photo du reçu (déblocage).",
            nfce_err_manual: "Dans {uf}, le portail fiscal demande une vérification de sécurité (captcha) que nous n'automatisons pas. Vérifiez le reçu sur le site officiel ou utilisez la photo du reçu (déblocage).",
            nfce_err_cors: "Le navigateur a bloqué la lecture directe du portail fiscal (CORS). Dans l'application Android, la lecture est directe; ici sur le Web, ouvrez la consultation officielle dans votre navigateur ou utilisez la photo du reçu.",
            nfce_err_generic: "Impossible de lire le reçu : {error}",
            nfce_camera_unsupported: "Ce navigateur ne balaye pas les codes QR avec la caméra. Collez l'URL du code QR ou la clé de 44 chiffres.",
            nfce_camera_denied: "Caméra non autorisée. Collez l'URL du code QR ou la clé de 44 chiffres.",
            receipt_import_partial: "✓ {count} article(s) enregistré(s). {skipped} nouvel(s) article(s) laissé(s) de côté par la limite gratuite du catalogue — débloquez pour des articles illimités."
        }
    };

    // EN-US shares the English strings; only market-specific labels differ
    // (currency wording in the price field and the paywall demo prices).
    TRANSLATIONS["en-US"] = Object.assign({}, TRANSLATIONS.en, {
        price_paid_label: "Price Paid (US$)",
        paywall_demo_item1: "Whole milk — 2 units — $3.49",
        paywall_demo_item2: "White rice — 1 unit — $5.99",
        paywall_demo_item3: "Roasted coffee — 1 unit — $8.49"
    });

    // =========================================================================
    // LANGUAGE DETECTION & PERSISTENCE
    // =========================================================================

    /**
     * Resolves the active language/market from the user's saved choice, or
     * the device/browser locale on first launch (pt* -> Brazil/BRL + NFC-e,
     * fr* -> Quebec/CAD, en-US -> US/USD, other English -> Canada/CAD).
     * The app NEVER uses GPS/location to decide the market: features follow
     * the chosen language, so switching language manually (header button)
     * also switches market features — e.g. a Brazilian abroad picks PT-BR
     * and gets NFC-e reading; currency follows the same choice.
     * @returns {"pt-BR" | "en" | "en-US" | "fr-CA"}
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
        const nav = navLang.toLowerCase();
        if (nav.startsWith("pt")) return "pt-BR";
        if (nav.startsWith("fr")) return "fr-CA";
        if (nav === "en-us" || nav.startsWith("en-us-")) return "en-US";
        return "en";
    }

    /**
     * Persists the selected language and updates `<html lang>` + static DOM nodes.
     * @param {"pt-BR" | "en" | "en-US" | "fr-CA"} lang - Target language code.
     * @returns {"pt-BR" | "en" | "en-US" | "fr-CA"} Applied language code.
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
     * Cycles PT-BR -> EN -> FR-CA -> PT-BR.
     * @returns {"pt-BR" | "en" | "en-US" | "fr-CA"} Newly active language code.
     */
    function toggleLang() {
        // Cycle PT -> English (US market stays en-US/USD, others en/CAD) -> FR-CA.
        const nav = ((global.navigator && global.navigator.language) || "").toLowerCase();
        const english = (getLang() === "en-US" || nav.startsWith("en-us")) ? "en-US" : "en";
        const order = ["pt-BR", english, "fr-CA"];
        const idx = order.indexOf(getLang());
        return setLang(order[(idx + 1) % order.length]);
    }


    // Market identity: locale + currency per language (CA: CAD, US: USD, BR: BRL).
    const LOCALE_BY_LANG = { "pt-BR": "pt-BR", "en": "en-CA", "en-US": "en-US", "fr-CA": "fr-CA" };
    const CURRENCY_BY_LANG = { "pt-BR": "BRL", "en": "CAD", "en-US": "USD", "fr-CA": "CAD" };

    function getLocale(lang) {
        return LOCALE_BY_LANG[lang || getLang()] || "en-CA";
    }

    function getCurrency(lang) {
        return CURRENCY_BY_LANG[lang || getLang()] || "CAD";
    }

    /** Formats a price in the active market currency (R$ / CA$ / US$ / 4,99 $). */
    function formatMoney(value, lang) {
        const n = Number(value);
        try {
            return new Intl.NumberFormat(getLocale(lang), {
                style: "currency", currency: getCurrency(lang)
            }).format(Number.isFinite(n) ? n : 0);
        } catch (_err) {
            return (Number.isFinite(n) ? n : 0).toFixed(2);
        }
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
        getLocale,
        getCurrency,
        formatMoney,
        t,
        applyTranslations
    };
})(window);