/**
 * @fileoverview Language + market internationalization for Entry in my Pantry.
 * @architecture Pure Vanilla JS global (`window.I18N`) with zero build steps.
 * LANGUAGE (pt/en/fr) only translates the interface. MARKET (br/ca/us/qc)
 * separately defines currency, unlock price, date/number formats and features
 * (NFC-e only in the Brazil market). Both are suggested from the device locale
 * on first launch, then persisted and changed independently. Legacy saved
 * values (pt-BR/en/en-US/fr-CA) migrate smoothly to the pair.
 */
(function (global) {
    "use strict";

    // =========================================================================
    // CONSTANTS & TRANSLATION DICTIONARY
    // =========================================================================
    const STORAGE_KEY_LANG = "tio_do_estoque_lang";
    const STORAGE_KEY_MARKET = "tio_do_estoque_market";
    const SUPPORTED_LANGS = ["pt-BR", "en", "fr-CA"];
    const SUPPORTED_LANGUAGES = ["pt", "en", "fr"];
    const SUPPORTED_MARKETS = ["br", "ca", "us", "qc"];
    const LANG_CODE_BY_LANGUAGE = { pt: "pt-BR", en: "en", fr: "fr-CA" };
    const LANGUAGE_BY_LANG_CODE = { "pt-BR": "pt", en: "en", "en-US": "en", "fr-CA": "fr" };
    const MARKET_BY_LEGACY_LANG = { "pt-BR": "br", en: "ca", "en-US": "us", "fr-CA": "qc" };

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
            buy_again_btn: "↻ Comprar de novo",
            buy_again_title: "Envia direto pro carrinho com o último preço e mercado, sem preencher nada",
            buy_edit_btn: "Comprei! (editar preço/mercado)",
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
            price_paid_label: "Valor pago",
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
            checkout_helper: "Confirme quantas Unidades físicas entrarão na despensa ou use a foto do recibo com sua própria chave de API (BYOK), que faz parte do desbloqueio.",
            checkout_helper_br: "Confirme quantas Unidades físicas entrarão na despensa. Cupom NFC-e você lê grátis na aba Despensa (QR Code, sem chave); a foto do recibo usa sua própria chave de API (BYOK) e faz parte do desbloqueio.",
            scan_receipt_btn: "📷 Escanear Recibo",
            byok_key_label: "Chave API Gemini (salva só neste aparelho):",
            store_in_pantry_btn: "Guardar na Despensa",
            edit_name_title: "Corrigir Nome do Produto",
            new_name_label: "Novo Nome",
            save_change_btn: "Salvar Alteração",
            merge_hint: '⚠️ "{name}" já existe no catálogo! Ao salvar, os históricos de preço serão unificados mantendo os menores valores.',
            no_price_history: "Novo item. Sem histórico de preço.",
            no_price_registered: "Sem histórico de preço registrado.",
            price_history_locked: "🔒 Histórico detalhado de preços no desbloqueio (seus dados continuam salvos)",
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
            remove_from_list_title: "Remover da lista (mantém histórico)",
            remove_from_list_btn: "✕ Lista",
            remove_from_list_aria: "Remover {name} da lista, mantendo o histórico",
            remove_from_list_confirm: "Remover \"{name}\" da lista? Ele continua no catálogo e no histórico.",
            delete_catalog_btn_short: "🗑️ Catálogo",
            delete_item_btn: "🗑️ Excluir",
            delete_item_title: "Excluir item do catálogo",
            delete_item_aria: "Excluir {name} do catálogo",
            delete_item_confirm: "Excluir \"{name}\" definitivamente do catálogo e do histórico? Ele sai da lista, do carrinho e da despensa, libera vaga no limite de ativos e não volta em backup antigo (tombstone).",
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
            backup_limit_skipped: " {count} item(ns) novo(s) entraram visíveis, mas bloqueados, porque os {limit} itens ativos gratuitos já estão em uso.",
            backup_limit_blocked: " {count} item(ns) novo(s) entraram visíveis, mas bloqueados para a lista, porque os {limit} itens ativos gratuitos já estão em uso. Nada foi descartado: arquive/exclua ativos ou desbloqueie para usar.",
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
            paywall_body: "Grátis para sempre: lista ilimitada, até {limit} itens ativos de uma vez e backup/exportação sempre grátis. Se um backup tiver mais itens, todos ficam visíveis no catálogo/histórico, mas só {limit} podem ser usados na lista; os excedentes ficam bloqueados até você arquivar/excluir ativos ou desbloquear. O desbloqueio único — pagamento uma vez só, sem assinatura — libera todos os itens, o histórico detalhado de preços e a foto do recibo com sua chave (BYOK).",
            paywall_body_br: "Grátis para sempre: lista ilimitada, até {limit} itens ativos de uma vez, leitura de cupom NFC-e pelo QR Code (sem chave, nos estados automáticos) e backup/exportação sempre grátis. Se um backup tiver mais itens, todos ficam visíveis no catálogo/histórico, mas só {limit} podem ser usados na lista; os excedentes ficam bloqueados até você arquivar/excluir ativos ou desbloquear. O desbloqueio único — pagamento uma vez só, sem assinatura — libera todos os itens, o histórico detalhado de preços e a foto do recibo com sua chave (BYOK).",
            paywall_price: "Desbloqueio único: {price} (sem assinatura)",
    paywall_market_note_us: "Promoção de lançamento nos EUA: US$ 6,99 nas primeiras 4 semanas; depois, o preço cheio é US$ 9,99.",
    paywall_market_note_br: "Pagamento no Brasil: Pix, uma vez só, sem assinatura.",
            paywall_byok_note: "A foto do recibo usa sua própria chave de API do Gemini (BYOK), com eventuais custos da API por sua conta.",
            paywall_byok_note_br: "A leitura NFC-e é grátis e não usa chave: o app consulta a SEFAZ do estado pelo QR Code do cupom. Só a foto do recibo usa sua própria chave de API do Gemini (BYOK), com eventuais custos da API por sua conta.",
            paywall_unlock_btn: "Desbloquear por {price}",
            paywall_unlock_btn_sim: "Simular desbloqueio (teste, sem cobrança)",
            paywall_restore_btn: "Restaurar compra",
            paywall_later_btn: "Agora não",
            paywall_demo_title: "Veja como a leitura do cupom funciona (exemplo):",
            paywall_demo_item1: "Leite integral — 2 un. — {price}",
            paywall_demo_item2: "Arroz branco — 1 un. — {price}",
            paywall_demo_item3: "Café torrado — 1 un. — {price}",
            paywall_demo_hint: "Você confere e edita cada linha antes de guardar na despensa.",
            paywall_simulation_note: "TESTE APENAS (web): este desbloqueio é uma simulação para validar o app, sem cobrança e sem compra de verdade. Ele será desligado no lançamento e não vale como desbloqueio pago.",
            paywall_unlocked_ok: "✓ Desbloqueado! Itens ilimitados, histórico detalhado de preços e foto do recibo liberados.",
            paywall_unlocked_sim: "✓ Desbloqueio simulado (TESTE APENAS, sem cobrança). Itens ilimitados, histórico detalhado de preços e foto do recibo liberados neste aparelho.",
            paywall_restore_ok: "✓ Compra restaurada. Desbloqueio ativo.",
            paywall_restore_none: "Nenhuma compra anterior encontrada para restaurar.",
            paywall_billing_unavailable: "A compra ainda não está disponível nesta versão. Seus dados e o uso gratuito continuam normalmente.",
            paywall_offer_first: "Você está usando a versão gratuita: lista ilimitada e até {limit} itens ativos. Desbloqueie para itens ilimitados + histórico detalhado de preços + foto do recibo.",
            paywall_offer_first_br: "Você está usando a versão gratuita: lista ilimitada, até {limit} itens ativos e leitura de cupom NFC-e grátis no mercado Brasil. Desbloqueie para itens ilimitados + histórico detalhado de preços + foto do recibo.",
            paywall_offer_warn80: "Seu catálogo está em {count} de {limit} itens gratuitos. Desbloqueie para não parar nos {limit}.",
            paywall_offer_limit: "Você está usando os {limit} itens ativos gratuitos. Itens excedentes continuam visíveis no catálogo/histórico, mas bloqueados para a lista até você arquivar/excluir ativos ou desbloquear. Backup e exclusão seguem grátis.",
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
            receipt_import_partial: "✓ {count} item(ns) guardado(s). {skipped} item(ns) ficaram de fora porque os itens ativos gratuitos já estão em uso — arquive/exclua ativos, ative os que você quer usar ou desbloqueie.",
            settings_language_label: "Idioma",
            settings_market_label: "País/mercado",
            market_option_br: "Brasil",
            market_option_ca: "Canadá",
            market_option_us: "Estados Unidos",
            market_option_qc: "Quebec (francês)",
            active_item_badge: "Ativo",
            blocked_item_badge: "Bloqueado no grátis",
            blocked_items_heading: "🔒 Itens visíveis, mas bloqueados no grátis ({count})",
            blocked_items_helper: "Eles continuam no catálogo e no histórico, e entram no backup. Para usar um deles na lista, arquive ou exclua um item ativo para liberar vaga — ou desbloqueie para liberar todos.",
            archive_item_btn: "Arquivar",
            activate_item_btn: "Ativar",
            activate_item_title: "Usar uma vaga gratuita neste item",
            archive_item_title: "Arquivar para liberar uma vaga gratuita",
            blocked_item_action: "🔒 Bloqueado",
            item_blocked_alert: "\"{name}\" está visível no catálogo/histórico, mas bloqueado no plano grátis. Arquive ou exclua um item ativo para liberar vaga e ative este item, ou desbloqueie para liberar todos.",
            backup_active_blocked_status: " {active} item(ns) ficaram ativos e {blocked} visíveis, mas bloqueados para a lista no plano grátis (limite de {limit} ativos de uma vez).",
            paywall_usage_active: "{count}/{limit} itens ativos gratuitos"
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
            buy_again_btn: "↻ Buy again",
            buy_again_title: "Sends straight to the cart with the last price and store, no form to fill",
            buy_edit_btn: "Got it! (edit price/store)",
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
            price_paid_label: "Price paid",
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
            checkout_helper: "Confirm how many physical Units enter your pantry or use the receipt photo scanner with your own API key (BYOK), part of the unlock.",
            checkout_helper_br: "Confirm how many physical Units enter your pantry. In the Brazil market, NFC-e QR receipt reading is free in the Pantry tab (no key); the receipt photo uses your own API key (BYOK) and is part of the unlock.",
            scan_receipt_btn: "📷 Scan Receipt",
            byok_key_label: "Gemini API Key (stored only on this device):",
            store_in_pantry_btn: "Store in Pantry",
            edit_name_title: "Rename Product",
            new_name_label: "New Name",
            save_change_btn: "Save Changes",
            merge_hint: '⚠️ "{name}" already exists! Saving will merge price histories keeping the lowest values.',
            no_price_history: "New item. No price history yet.",
            no_price_registered: "No price history recorded.",
            price_history_locked: "🔒 Detailed price history with the unlock (your data stays saved)",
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
            remove_from_list_title: "Remove from list (keeps history)",
            remove_from_list_btn: "✕ List",
            remove_from_list_aria: "Remove {name} from list, keeping history",
            remove_from_list_confirm: "Remove \"{name}\" from the list? It stays in the catalog and history.",
            delete_catalog_btn_short: "🗑️ Catalog",
            delete_item_btn: "🗑️ Delete",
            delete_item_title: "Delete item from catalog",
            delete_item_aria: "Delete {name} from catalog",
            delete_item_confirm: "Permanently delete \"{name}\" from the catalog and history? It leaves your list, cart and pantry, frees an active-item slot, and will not come back from old backups (tombstone).",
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
            backup_limit_skipped: " {count} new item(s) were kept visible but blocked because all {limit} free active items are already in use.",
            backup_limit_blocked: " {count} new item(s) were kept visible but blocked from the list because all {limit} free active items are already in use. Nothing was discarded: archive/delete active items or unlock to use them.",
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
            paywall_body: "Free forever: unlimited shopping list, up to {limit} active items at a time, and backup/export always free. If a backup has more items, they all stay visible in the catalog/history, but only {limit} can be used in the list until you archive/delete active items or unlock. The one-time unlock frees every item and enables detailed price history plus the receipt photo scanner with your own key (BYOK).",
            paywall_body_br: "Free forever: unlimited shopping list, up to {limit} active items at a time, free NFC-e QR receipt reading in the Brazil market (no key, in automatic states), and backup/export always free. If a backup has more items, they all stay visible in the catalog/history, but only {limit} can be used in the list until you archive/delete active items or unlock. The one-time unlock frees every item and enables detailed price history plus the receipt photo scanner with your own key (BYOK).",
            paywall_price: "One-time unlock: {price} (no subscription)",
    paywall_market_note_us: "US launch promotion: US$6.99 for the first 4 weeks; then the full price is US$9.99.",
    paywall_market_note_br: "Paying in Brazil: Pix, one time only, no subscription.",
            paywall_byok_note: "The receipt photo uses your own Gemini API key (BYOK): the photo is sent to the provider you configure, and any API costs are yours.",
            paywall_byok_note_br: "NFC-e reading is free and uses no key: the app checks the state tax portal from the receipt QR Code. Only the receipt photo uses your own Gemini API key (BYOK), and any API costs are yours.",
            paywall_unlock_btn: "Unlock for {price}",
            paywall_unlock_btn_sim: "Simulate unlock (test, no charge)",
            paywall_restore_btn: "Restore purchase",
            paywall_later_btn: "Not now",
            paywall_demo_title: "See how the scanner works (sample):",
            paywall_demo_item1: "Whole milk — 2 units — {price}",
            paywall_demo_item2: "White rice — 1 unit — {price}",
            paywall_demo_item3: "Roasted coffee — 1 unit — {price}",
            paywall_demo_hint: "You review and edit every line before storing it in your pantry.",
            paywall_simulation_note: "TEST ONLY (web): this unlock is a simulation to validate the app, with no charge and no real purchase. It will be turned off at launch and does not count as a paid unlock.",
            paywall_unlocked_ok: "✓ Unlocked! Unlimited items, detailed price history and scanner enabled.",
            paywall_unlocked_sim: "✓ Simulated unlock (TEST ONLY, no charge). Unlimited items, detailed price history and scanner enabled on this device for testing.",
            paywall_restore_ok: "✓ Purchase restored. Unlock is active.",
            paywall_restore_none: "No previous purchase found to restore.",
            paywall_billing_unavailable: "Purchasing is not available in this build yet. Your data and free usage keep working as usual.",
            paywall_offer_first: "You are on the free version: unlimited list and up to {limit} active items. Unlock for unlimited items + detailed price history + receipt scanner.",
            paywall_offer_first_br: "You are on the free version: unlimited list, up to {limit} active items and free NFC-e receipt reading in the Brazil market. Unlock for unlimited items + detailed price history + receipt scanner.",
            paywall_offer_warn80: "Your catalog is at {count} of {limit} free items. Unlock so you do not stop at {limit}.",
            paywall_offer_limit: "You are using all {limit} free active items. Extra items stay visible in the catalog/history but blocked from the list until you archive/delete active items or unlock. Backup and delete remain free.",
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
            receipt_import_partial: "✓ {count} item(s) saved. {skipped} item(s) were left out because the free active items are already in use — archive/delete active items, activate the ones you want, or unlock.",
            settings_language_label: "Language",
            settings_market_label: "Country/market",
            market_option_br: "Brazil",
            market_option_ca: "Canada",
            market_option_us: "United States",
            market_option_qc: "Quebec (French)",
            active_item_badge: "Active",
            blocked_item_badge: "Blocked on free plan",
            blocked_items_heading: "🔒 Visible items blocked on the free plan ({count})",
            blocked_items_helper: "They stay in your catalog and history, and are included in backups. To use one in the list, archive or delete an active item to free a slot — or unlock to free them all.",
            archive_item_btn: "Archive",
            activate_item_btn: "Activate",
            activate_item_title: "Use a free slot for this item",
            archive_item_title: "Archive to free a free-plan slot",
            blocked_item_action: "🔒 Blocked",
            item_blocked_alert: "\"{name}\" is visible in your catalog/history but blocked on the free plan. Archive or delete an active item to free a slot and activate this item, or unlock to free them all.",
            backup_active_blocked_status: " {active} item(s) stayed active and {blocked} are visible but blocked from the list on the free plan (limit of {limit} active at a time).",
            paywall_usage_active: "{count}/{limit} free active items"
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
            buy_again_btn: "↻ Acheter de nouveau",
            buy_again_title: "Envoie directement au panier avec le dernier prix et le dernier marché, sans rien remplir",
            buy_edit_btn: "Acheté ! (modifier prix/marché)",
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
            price_paid_label: "Prix payé",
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
            checkout_helper: "Confirmez combien d’unités physiques entrent dans votre garde-manger, ou numérisez la photo de votre facture avec votre propre clé d’API (BYOK), incluse dans le déblocage.",
            checkout_helper_br: "Confirmez combien d’unités physiques entrent dans votre garde-manger. Au marché du Brésil, la lecture du reçu NFC-e par code QR est gratuite dans l’onglet Garde-manger (sans clé) ; la photo de la facture utilise votre propre clé d’API (BYOK) et fait partie du déblocage.",
            scan_receipt_btn: "📷 Numériser la facture",
            byok_key_label: "Clé d’API Gemini (enregistrée seulement sur cet appareil) :",
            store_in_pantry_btn: "Ranger au garde-manger",
            edit_name_title: "Corriger le nom du produit",
            new_name_label: "Nouveau nom",
            save_change_btn: "Enregistrer le changement",
            merge_hint: "⚠️ « {name} » existe déjà dans le catalogue ! À l’enregistrement, les historiques de prix seront fusionnés en gardant les prix les plus bas.",
            no_price_history: "Nouvel article. Aucun historique de prix.",
            no_price_registered: "Aucun historique de prix enregistré.",
            price_history_locked: "🔒 Historique détaillé des prix avec le déblocage (vos données restent enregistrées)",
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
            remove_from_list_title: "Retirer de la liste (garde l’historique)",
            remove_from_list_btn: "✕ Liste",
            remove_from_list_aria: "Retirer {name} de la liste, en gardant l’historique",
            remove_from_list_confirm: "Retirer « {name} » de la liste ? Il reste dans le catalogue et l’historique.",
            delete_catalog_btn_short: "🗑️ Catalogue",
            delete_item_btn: "🗑️ Supprimer",
            delete_item_title: "Supprimer l’article du catalogue",
            delete_item_aria: "Supprimer {name} du catalogue",
            delete_item_confirm: "Supprimer définitivement « {name} » du catalogue et de l’historique ? Il quittera votre liste, votre panier et votre garde-manger, libérera une place d’article actif et ne reviendra pas avec d’anciennes sauvegardes (tombstone).",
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
            backup_limit_skipped: " {count} nouvel(s) article(s) gardé(s) visible(s) mais bloqué(s), car les {limit} articles actifs gratuits sont déjà utilisés.",
            backup_limit_blocked: " {count} nouvel(s) article(s) gardé(s) visible(s) mais bloqué(s) pour la liste, car les {limit} articles actifs gratuits sont déjà utilisés. Rien n’a été écarté : archivez/supprimez des articles actifs ou débloquez pour les utiliser.",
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
            paywall_body: "Gratuit pour toujours : liste d’épicerie illimitée, jusqu’à {limit} articles actifs à la fois et sauvegarde/exportation toujours gratuites. Si une sauvegarde contient plus d’articles, ils restent tous visibles au catalogue/historique, mais seulement {limit} peuvent être utilisés dans la liste jusqu’à ce que vous archiviez/supprimiez des articles actifs ou débloquiez. Le déblocage unique libère tous les articles et active l’historique détaillé des prix ainsi que la photo de facture avec votre propre clé (BYOK).",
            paywall_body_br: "Gratuit pour toujours : liste d’épicerie illimitée, jusqu’à {limit} articles actifs à la fois, lecture gratuite du reçu NFC-e par code QR au marché du Brésil (sans clé, dans les États automatiques) et sauvegarde/exportation toujours gratuites. Si une sauvegarde contient plus d’articles, ils restent tous visibles au catalogue/historique, mais seulement {limit} peuvent être utilisés dans la liste jusqu’à ce que vous archiviez/supprimiez des articles actifs ou débloquiez. Le déblocage unique libère tous les articles et active l’historique détaillé des prix ainsi que la photo de facture avec votre propre clé (BYOK).",
            paywall_price: "Déblocage unique : {price} (sans abonnement)",
    paywall_market_note_us: "Promotion de lancement aux États-Unis : 6,99 $ US pendant les 4 premières semaines; ensuite, le prix régulier est de 9,99 $ US.",
    paywall_market_note_br: "Paiement au Brésil : Pix, une seule fois, sans abonnement.",
            paywall_byok_note: "La photo de la facture utilise votre propre clé d’API Gemini (BYOK) : la photo est envoyée au fournisseur que vous configurez, et les coûts éventuels de l’API sont à votre charge.",
            paywall_byok_note_br: "La lecture NFC-e est gratuite et sans clé : l’application consulte le portail fiscal de l’État à partir du code QR du reçu. Seule la photo de la facture utilise votre propre clé d’API Gemini (BYOK), et les coûts éventuels de l’API sont à votre charge.",
            paywall_unlock_btn: "Débloquer pour {price}",
            paywall_unlock_btn_sim: "Simuler le déblocage (essai, sans frais)",
            paywall_restore_btn: "Restaurer l’achat",
            paywall_later_btn: "Pas maintenant",
            paywall_demo_title: "Vois comment fonctionne la numérisation (exemple) :",
            paywall_demo_item1: "Lait entier — 2 unités — {price}",
            paywall_demo_item2: "Riz blanc — 1 unité — {price}",
            paywall_demo_item3: "Café torréfié — 1 unité — {price}",
            paywall_demo_hint: "Vous vérifiez et modifiez chaque ligne avant de la ranger au garde-manger.",
            paywall_simulation_note: "ESSAI SEULEMENT (Web) : ce déblocage est une simulation pour valider l’application, sans frais et sans achat réel. Il sera désactivé au lancement et ne vaut pas comme déblocage payé.",
            paywall_unlocked_ok: "✓ Débloqué ! Articles illimités, historique détaillé des prix et numérisation activés.",
            paywall_unlocked_sim: "✓ Déblocage simulé (ESSAI SEULEMENT, sans frais). Articles illimités, historique détaillé des prix et numérisation activés sur cet appareil pour l’essai.",
            paywall_restore_ok: "✓ Achat restauré. Déblocage actif.",
            paywall_restore_none: "Aucun achat précédent trouvé à restaurer.",
            paywall_billing_unavailable: "L’achat n’est pas encore disponible dans cette version. Vos données et l’utilisation gratuite continuent normalement.",
            paywall_offer_first: "Vous utilisez la version gratuite : liste illimitée et jusqu’à {limit} articles actifs. Débloquez pour des articles illimités + l’historique détaillé des prix + la numérisation de factures.",
            paywall_offer_first_br: "Vous utilisez la version gratuite : liste illimitée, jusqu’à {limit} articles actifs et lecture gratuite du reçu NFC-e au marché du Brésil. Débloquez pour des articles illimités + l’historique détaillé des prix + la numérisation de factures.",
            paywall_offer_warn80: "Votre catalogue est à {count} articles gratuits sur {limit}. Débloquez pour ne pas vous arrêter à {limit}.",
            paywall_offer_limit: "Vous utilisez les {limit} articles actifs gratuits. Les articles en trop restent visibles au catalogue/historique, mais bloqués pour la liste jusqu’à ce que vous archiviez/supprimiez des articles actifs ou débloquiez. Sauvegarde et suppression restent gratuites.",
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
            receipt_import_partial: "✓ {count} article(s) enregistré(s). {skipped} article(s) laissé(s) de côté, car les articles actifs gratuits sont déjà utilisés — archivez/supprimez des articles actifs, activez ceux que vous voulez ou débloquez.",
            settings_language_label: "Langue",
            settings_market_label: "Pays/marché",
            market_option_br: "Brésil",
            market_option_ca: "Canada",
            market_option_us: "États-Unis",
            market_option_qc: "Québec (français)",
            active_item_badge: "Actif",
            blocked_item_badge: "Bloqué dans le plan gratuit",
            blocked_items_heading: "🔒 Articles visibles, mais bloqués dans le plan gratuit ({count})",
            blocked_items_helper: "Ils restent dans votre catalogue et votre historique, et sont inclus dans la sauvegarde. Pour en utiliser un dans la liste, archivez ou supprimez un article actif pour libérer une place — ou débloquez pour tous les libérer.",
            archive_item_btn: "Archiver",
            activate_item_btn: "Activer",
            activate_item_title: "Utiliser une place gratuite pour cet article",
            archive_item_title: "Archiver pour libérer une place gratuite",
            blocked_item_action: "🔒 Bloqué",
            item_blocked_alert: "« {name} » est visible dans votre catalogue/historique, mais bloqué dans le plan gratuit. Archivez ou supprimez un article actif pour libérer une place et activer cet article, ou débloquez pour tous les libérer.",
            backup_active_blocked_status: " {active} article(s) sont restés actifs et {blocked} sont visibles, mais bloqués pour la liste dans le plan gratuit (limite de {limit} actifs à la fois).",
            paywall_usage_active: "{count}/{limit} articles actifs gratuits"
        }
    };

    // =========================================================================
    // LANGUAGE + MARKET DETECTION & PERSISTENCE (separate settings)
    // =========================================================================

    function readStored(key) {
        try { return global.localStorage.getItem(key); } catch (_err) { return null; }
    }
    function writeStored(key, value) {
        try { global.localStorage.setItem(key, value); } catch (_err) { /* ignore */ }
    }

    /** Device locale suggestion for BOTH settings on first launch. No GPS. */
    function suggestedFromDevice() {
        const nav = ((global.navigator && global.navigator.language) || "en").toLowerCase();
        if (nav.startsWith("pt")) return { language: "pt", market: "br" };
        if (nav.startsWith("fr")) return { language: "fr", market: "qc" };
        if (nav === "en-us" || nav.startsWith("en-us-")) return { language: "en", market: "us" };
        return { language: "en", market: "ca" };
    }

    /**
     * Resolves the independent language/market pair.
     * Migration: a legacy saved `tio_do_estoque_lang` of pt-BR/en/en-US/fr-CA
     * meant language+market together, so it seeds both new settings once.
     * After that, changing one never changes the other.
     */
    function getSettings() {
        const suggested = suggestedFromDevice();
        const savedLang = readStored(STORAGE_KEY_LANG);
        const savedMarket = readStored(STORAGE_KEY_MARKET);
        let language = null;
        let market = SUPPORTED_MARKETS.includes(savedMarket) ? savedMarket : null;
        if (SUPPORTED_LANGUAGES.includes(savedLang)) {
            language = savedLang;
        } else if (LANGUAGE_BY_LANG_CODE[savedLang]) {
            language = LANGUAGE_BY_LANG_CODE[savedLang];
            if (!market) market = MARKET_BY_LEGACY_LANG[savedLang] || suggested.market;
        }
        return {
            language: language || suggested.language,
            market: market || suggested.market
        };
    }

    /** UI language only: "pt" | "en" | "fr". */
    function getLanguage() { return getSettings().language; }
    /** Country/market only: "br" | "ca" | "us" | "qc". */
    function getMarket() { return getSettings().market; }
    /** Legacy language code for dictionaries/html lang: pt-BR | en | fr-CA. */
    function getLang() { return LANG_CODE_BY_LANGUAGE[getLanguage()]; }

    function persistSettings(settings) {
        writeStored(STORAGE_KEY_LANG, settings.language);
        writeStored(STORAGE_KEY_MARKET, settings.market);
    }

    /**
     * Changes ONLY the interface language; market/currency/features stay.
     * Accepts pt/en/fr or legacy pt-BR/en/en-US/fr-CA codes.
     */
    function setLang(lang) {
        const language = SUPPORTED_LANGUAGES.includes(lang)
            ? lang : (LANGUAGE_BY_LANG_CODE[lang] || "en");
        const settings = getSettings();
        settings.language = language;
        persistSettings(settings);
        if (global.document && global.document.documentElement) {
            global.document.documentElement.lang = getLang();
        }
        applyTranslations();
        global.dispatchEvent(new CustomEvent("pantry:langchange", {
            detail: { lang: getLang(), language, market: settings.market }
        }));
        return getLang();
    }
    const setLanguage = setLang;

    /** Changes ONLY country/market; interface language stays. */
    function setMarket(market) {
        const next = SUPPORTED_MARKETS.includes(market) ? market : "ca";
        const settings = getSettings();
        settings.market = next;
        persistSettings(settings);
        applyTranslations();
        global.dispatchEvent(new CustomEvent("pantry:marketchange", {
            detail: { lang: getLang(), language: settings.language, market: next }
        }));
        return next;
    }

    /** Cycles interface language PT -> EN -> FR -> PT. Market untouched. */
    function toggleLang() {
        const order = ["pt", "en", "fr"];
        const idx = order.indexOf(getLanguage());
        return setLang(order[(idx + 1) % order.length]);
    }

    // Market identity: formatting locale + currency per MARKET, never language.
    const LOCALE_BY_MARKET = { br: "pt-BR", ca: "en-CA", us: "en-US", qc: "fr-CA" };
    const CURRENCY_BY_MARKET = { br: "BRL", ca: "CAD", us: "USD", qc: "CAD" };
    const LANGUAGE_LOCALE = { pt: "pt-BR", en: "en-CA", fr: "fr-CA" };

    function normalizeMarketArg(value) {
        if (!value) return getMarket();
        if (SUPPORTED_MARKETS.includes(value)) return value;
        return MARKET_BY_LEGACY_LANG[value] || getMarket();
    }
    /** Date/number formatting locale follows the market. */
    function getLocale(market) {
        return LOCALE_BY_MARKET[normalizeMarketArg(market)] || "en-CA";
    }
    /** Sorting locale follows the interface language. */
    function getLanguageLocale() {
        return LANGUAGE_LOCALE[getLanguage()] || "en-CA";
    }
    function getCurrency(market) {
        return CURRENCY_BY_MARKET[normalizeMarketArg(market)] || "CAD";
    }
    /** Formats a price in the market currency (R$ / CA$ / US$ / 4,99 $). */
    function formatMoney(value, market) {
        const n = Number(value);
        try {
            return new Intl.NumberFormat(getLocale(market), {
                style: "currency", currency: getCurrency(market)
            }).format(Number.isFinite(n) ? n : 0);
        } catch (_err) {
            return (Number.isFinite(n) ? n : 0).toFixed(2);
        }
    }
    function isBrazilMarket() { return getMarket() === "br"; }

    /**
     * Looks up a translation key with optional `{placeholder}` interpolation.
     * App identity follows the MARKET (Tio do Estoque in Brazil, Entry in my
     * Pantry elsewhere), whatever the interface language.
     */
    function t(key, vars) {
        const lang = getLang();
        const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
        let text = dict[key] !== undefined ? dict[key] : (TRANSLATIONS.en[key] || key);
        if (key === "app_title") {
            text = getMarket() === "br" ? "Tio do Estoque" : "Entry in my Pantry";
        } else if (key === "app_title_header") {
            text = "🏠 " + (getMarket() === "br" ? "Tio do Estoque" : "Entry in my Pantry");
        } else if (key === "paywall_title" && getLanguage() === "pt") {
            text = getMarket() === "br"
                ? "Desbloqueie o Tio do Estoque completo"
                : "Desbloqueie o Entry in my Pantry completo";
        }
        if (vars && typeof vars === "object") {
            Object.keys(vars).forEach((k) => {
                text = text.replace(new RegExp(`\\{${k}\\}`, "g"), String(vars[k]));
            });
        }
        return text;
    }

    /** Applies translations + market-aware labels to static DOM nodes. */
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
        const marketSelect = doc.getElementById("marketSelect");
        if (marketSelect) marketSelect.value = getMarket();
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
        // Price field label carries the MARKET currency, in the UI language.
        const priceLabel = doc.querySelector ? doc.querySelector('label[for="modalPriceInput"]') : null;
        if (priceLabel) priceLabel.textContent = `${t("price_paid_label")} (${getCurrency()})`;
        // Brazil-only copy (NFC-e) follows the market, not the language.
        const br = isBrazilMarket();
        const checkoutHelper = doc.querySelector ? doc.querySelector(".checkout-helper") : null;
        if (checkoutHelper) checkoutHelper.textContent = t(br ? "checkout_helper_br" : "checkout_helper");
        const byokNote = doc.querySelector ? doc.querySelector("[data-i18n='paywall_byok_note']") : null;
        if (byokNote) byokNote.textContent = t(br ? "paywall_byok_note_br" : "paywall_byok_note");
    }

    // =========================================================================
    // PUBLIC API EXPORT
    // =========================================================================
    global.I18N = {
        TRANSLATIONS,
        STORAGE_KEY_LANG,
        STORAGE_KEY_MARKET,
        SUPPORTED_LANGUAGES,
        SUPPORTED_MARKETS,
        getSettings,
        getLanguage,
        getMarket,
        getLang,
        setLang,
        setLanguage,
        setMarket,
        toggleLang,
        getLocale,
        getLanguageLocale,
        getCurrency,
        formatMoney,
        isBrazilMarket,
        t,
        applyTranslations
    };
})(window);