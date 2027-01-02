/**
 * @fileoverview Leitura de cupom NFC-e (Brasil) sem chave de API — decisão
 * 2027-01-01. O QR Code do DANFE NFC-e (modelo 65) contém a URL de consulta
 * pública da SEFAZ do estado + a chave de acesso de 44 dígitos; os itens já
 * vêm estruturados no HTML oficial, então não há IA nem BYOK neste caminho.
 *
 * Escopo v1: estados automáticos PR, PE, RJ, RS e SP (mesmos do concorrente
 * pesquisado). DF/MG exigem captcha humano e os demais estados caem para
 * orientação manual/foto BYOK — nunca quebramos captcha nem coletamos em
 * massa: é o usuário consultando o próprio cupom, uma vez por compra.
 *
 * Privacidade: o CPF do consumidor, quando presente na página (HTML, XML
 * ou mascarado), é removido antes do parsing e nunca é retornado nem
 * salvo. A chave de acesso só é usada para a consulta; o fingerprint
 * anti-duplicidade local é um HASH da chave, nunca a chave em claro.
 *
 * Transporte: no Android (Capacitor) usa HTTP nativo (CapacitorHttp), sem
 * CORS e sem servidor nosso. Na web/Pages o fetch direto pode esbarrar em
 * CORS da SEFAZ — nesse caso retornamos erro tipado para a UI explicar.
 */
(function (global) {
  "use strict";

  var UF_BY_CODE = {
    "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA", "16": "AP",
    "17": "TO", "21": "MA", "22": "PI", "23": "CE", "24": "RN", "25": "PB",
    "26": "PE", "27": "AL", "28": "SE", "29": "BA", "31": "MG", "32": "ES",
    "33": "RJ", "35": "SP", "41": "PR", "42": "SC", "43": "RS", "50": "MS",
    "51": "MT", "52": "GO", "53": "DF"
  };

  // Estados com consulta automática nesta versão.
  var SUPPORTED_UFS = ["PR", "PE", "RJ", "RS", "SP"];
  // Estados conhecidos por exigir verificação humana (captcha) na consulta.
  var MANUAL_UFS = ["DF", "MG"];

  // Hosts oficiais aceitos para buscar a URL vinda do QR (nunca buscamos
  // URL arbitrária colada pelo usuário).
  var ALLOWED_HOSTS = {
    SP: ["nfce.fazenda.sp.gov.br", "www.nfce.fazenda.sp.gov.br"],
    PR: ["fazenda.pr.gov.br", "www.fazenda.pr.gov.br"],
    RS: ["sefaz.rs.gov.br", "www.sefaz.rs.gov.br"],
    RJ: ["consultadfe.fazenda.rj.gov.br", "fazenda.rj.gov.br", "www.fazenda.rj.gov.br"],
    PE: ["nfce.sefaz.pe.gov.br"]
  };

  // Consulta a partir só da chave (sem o hash do QR): formato QR v3 online
  // (NT 2025.001, p=<chave>|3|<ambiente>). Estados ainda no v2 podem recusar
  // sem hash — a UI orienta colar a URL do QR nesse caso.
  var CONSULTA_TEMPLATES = {
    SP: "https://www.nfce.fazenda.sp.gov.br/qrcode?p={chave}|3|1",
    PR: "https://www.fazenda.pr.gov.br/nfce/qrcode?p={chave}|3|1",
    RS: "https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx?p={chave}|3|1",
    RJ: "https://consultadfe.fazenda.rj.gov.br/consultaNFCe/QRCode?p={chave}|3|1",
    PE: "https://nfce.sefaz.pe.gov.br/nfce/consulta?p={chave}|3|1"
  };

  function nfceError(code, message) {
    var err = new Error(message || code);
    err.code = code;
    return err;
  }

  /** Dígito verificador da chave de acesso (módulo 11, pesos 2–9). */
  function accessKeyCheckDigit(first43) {
    var sum = 0;
    var weight = 2;
    for (var i = first43.length - 1; i >= 0; i--) {
      sum += Number(first43[i]) * weight;
      weight = weight === 9 ? 2 : weight + 1;
    }
    var rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  }

  /**
   * Valida e decompõe a chave de acesso de 44 dígitos.
   * @returns {{chave:string, uf:string, ufCodigo:string, anoMes:string,
   *   cnpj:string, modelo:string, serie:string, numero:string}}
   */
  function parseAccessKey(raw) {
    var digits = String(raw || "").replace(/\D/g, "");
    if (digits.length !== 44) {
      throw nfceError("invalid_key", "A chave de acesso precisa ter 44 dígitos.");
    }
    var ufCodigo = digits.slice(0, 2);
    var uf = UF_BY_CODE[ufCodigo];
    if (!uf) throw nfceError("invalid_key", "Código de estado inválido na chave.");
    var modelo = digits.slice(20, 22);
    if (modelo !== "65") {
      throw nfceError("invalid_model",
        "Esta chave é do modelo " + modelo + ", não de cupom NFC-e (modelo 65).");
    }
    var mes = Number(digits.slice(4, 6));
    if (mes < 1 || mes > 12) throw nfceError("invalid_key", "Mês inválido na chave.");
    if (accessKeyCheckDigit(digits.slice(0, 43)) !== Number(digits[43])) {
      throw nfceError("invalid_key", "Dígito verificador da chave não confere.");
    }
    return {
      chave: digits,
      uf: uf,
      ufCodigo: ufCodigo,
      anoMes: digits.slice(2, 6),
      cnpj: digits.slice(6, 20),
      modelo: modelo,
      serie: digits.slice(22, 25),
      numero: digits.slice(25, 34)
    };
  }

  function isSupportedUf(uf) { return SUPPORTED_UFS.indexOf(uf) !== -1; }
  function isManualUf(uf) { return MANUAL_UFS.indexOf(uf) !== -1; }

  function buildConsultaUrl(chave) {
    var info = parseAccessKey(chave);
    var template = CONSULTA_TEMPLATES[info.uf];
    if (!template) {
      throw nfceError(isManualUf(info.uf) ? "manual_uf" : "unsupported_uf",
        "Consulta automática ainda não disponível para " + info.uf + ".");
    }
    return template.replace("{chave}", info.chave);
  }

  /**
   * Interpreta o que o usuário leu/colou: URL do QR Code, chave solta ou
   * chave com espaços. Retorna a URL oficial a consultar (só hosts da
   * allowlist) ou lança erro tipado.
   */
  function parseQrPayload(input) {
    var text = String(input || "").trim();
    if (!text) throw nfceError("empty_input", "Cole a URL do QR Code ou a chave de 44 dígitos.");

    if (/^https?:\/\//i.test(text)) {
      var url;
      try { url = new URL(text); } catch (_e) {
        throw nfceError("invalid_url", "URL do QR Code inválida.");
      }
      var p = url.searchParams.get("p") || "";
      var chaveRaw = p.split("|")[0] || url.searchParams.get("chNFe") ||
        url.searchParams.get("chave") || "";
      if (!/^\d{44}$/.test(chaveRaw.replace(/\D/g, "")) || chaveRaw.replace(/\D/g, "").length !== 44) {
        // Última tentativa: 44 dígitos em qualquer parte da URL.
        var found = text.replace(/[^\d]/g, " ").match(/\d{44}/);
        if (!found) throw nfceError("invalid_url", "Não achei a chave de acesso nesta URL.");
        chaveRaw = found[0];
      }
      var info = parseAccessKey(chaveRaw);
      var parts = p.split("|");
      // tpAmb é o 3º parâmetro nas versões 2 e 3 do QR (1=produção).
      if (parts.length >= 3 && parts[2] === "2") {
        throw nfceError("homologacao", "Este cupom é de homologação (teste), não de compra real.");
      }
      if (!isSupportedUf(info.uf)) {
        throw nfceError(isManualUf(info.uf) ? "manual_uf" : "unsupported_uf",
          "Consulta automática ainda não disponível para " + info.uf + ".");
      }
      var hosts = ALLOWED_HOSTS[info.uf] || [];
      if (hosts.indexOf(url.hostname.toLowerCase()) === -1) {
        throw nfceError("untrusted_host",
          "A URL não é do site oficial da SEFAZ de " + info.uf + "; por segurança não vou abri-la.");
      }
      // Normaliza para https mantendo caminho e parâmetros do QR (com hash).
      url.protocol = "https:";
      return { chave: info.chave, uf: info.uf, urlConsulta: url.toString(), origem: "qr-url" };
    }

    var info2 = parseAccessKey(text);
    if (!isSupportedUf(info2.uf)) {
      throw nfceError(isManualUf(info2.uf) ? "manual_uf" : "unsupported_uf",
        "Consulta automática ainda não disponível para " + info2.uf + ".");
    }
    return {
      chave: info2.chave, uf: info2.uf,
      urlConsulta: buildConsultaUrl(info2.chave), origem: "chave"
    };
  }

  // ---------------------------------------------------------------- parsing

  function decodeEntities(s) {
    return String(s || "")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/&quot;/gi, '"')
      .replace(/&#0?39;|&apos;/gi, "'")
      .replace(/&#(\d+);/g, function (_m, n) { return String.fromCharCode(Number(n)); });
  }

  function stripTags(html) {
    return decodeEntities(String(html || "").replace(/<[^>]*>/g, " "))
      .replace(/\s+/g, " ").trim();
  }

  /**
   * Remove CPF antes de qualquer parsing/salvamento: formatado, só
   * dígitos rotulado, mascarado, em XML (<CPF>, <dest>) e atributos.
   */
  function scrubCpf(html) {
    return String(html || "")
      .replace(/<dest\b[^>]*>[\s\S]*?<\/dest>/gi, "<dest>[removido]</dest>")
      .replace(/<(?:\w+:)?cpf\b[^>]*>[\s\S]*?<\/(?:\w+:)?cpf>/gi, "<CPF>[cpf removido]</CPF>")
      .replace(/\bcpf\s*=\s*"[^"]*"/gi, 'cpf="[cpf removido]"')
      .replace(/\bcpf\s*=\s*'[^']*'/gi, "cpf='[cpf removido]'")
      .replace(/[\d*]{3}\.[\d*]{3}\.[\d*]{3}-[\d*]{2}/g, "[cpf removido]")
      .replace(/\*{3,}[\d*.-]*\d[\d*.-]*/g, "[cpf removido]")
      .replace(/\b\d{3}[.\s]\d{3}[.\s]\d{3}[-\s]\d{2}\b/g, "[cpf removido]")
      .replace(/(CPF(?:\s+do\s+consumidor)?(?:\s|<[^>]*>|:)*)[\d.*-]{5,}/gi, "$1[cpf removido]")
      .replace(/(consumidor(?:\s|<[^>]*>|:)*)\d{11}\b/gi, "$1[cpf removido]");
  }

  /** Hash determinístico (par cyrb53); mesmo algoritmo de backup/scanner. */
  function hashString(str) {
    var text = String(str || "");
    function hash53(seed) {
      var h1 = 0xdeadbeef ^ seed;
      var h2 = 0x41c6ce57 ^ seed;
      for (var i = 0; i < text.length; i++) {
        var ch = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
      }
      h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
      h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
      return ("0000000" + (h2 >>> 0).toString(16)).slice(-8)
        + ("0000000" + (h1 >>> 0).toString(16)).slice(-8);
    }
    return hash53(0) + hash53(1);
  }

  function fingerprintForChave(chave) {
    return "nfce:hash:v1:" + hashString("nfce:" + String(chave || "").replace(/\D/g, ""));
  }

  /** "1.234,56" | "3,49" | "3.49" -> Number; null se não for número. */
  function parseBrNumber(raw) {
    if (raw === null || raw === undefined) return null;
    var s = String(raw).replace(/[^\d.,-]/g, "").trim();
    if (!s) return null;
    if (s.indexOf(",") !== -1) s = s.replace(/\./g, "").replace(",", ".");
    var n = Number(s);
    return Number.isFinite(n) ? n : null;
  }

  function cleanItemName(raw) {
    return stripTags(raw)
      .replace(/^\(?\s*c[óo]digo\s*:?\s*[\w.-]+\)?\s*/i, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function makeItem(nome, qtdRaw, unidade, precoUnitRaw, precoTotalRaw) {
    var name = cleanItemName(nome);
    if (!name || name.length < 2) return null;
    var qtd = parseBrNumber(qtdRaw);
    var total = parseBrNumber(precoTotalRaw);
    var unit = parseBrNumber(precoUnitRaw);
    if (unit === null && total !== null && qtd) unit = total / qtd;
    if (total === null && unit !== null && qtd) total = unit * qtd;
    // Estoque é em unidades inteiras: item pesado (0,5 kg) entra como
    // 1 unidade pelo valor total pago, sem inventar preço.
    var unidades = Math.max(1, Math.round(qtd || 1));
    var precoUnitario = total !== null && total > 0
      ? Math.round((total / unidades) * 100) / 100
      : (unit !== null && unit > 0 ? unit : null);
    return {
      nome: name,
      quantidadeComprada: unidades,
      quantidadeOriginal: qtd,
      unidadeMedida: stripTags(unidade || "").toUpperCase(),
      precoUnitario: precoUnitario,
      precoTotal: total,
      textoOriginal: stripTags(nome),
      origem: "nfce"
    };
  }

  /** Layout DANFE NFC-e (SP/PR/RS/RJ/PE): spans txtTit/Rqtd/RUN/RvlUnit/valor. */
  function parseDanfeLayout(html) {
    var items = [];
    var blocks = html.split(/class="txtTit"/i).slice(1);
    blocks.forEach(function (block) {
      var nome = (block.match(/^[^>]*>([\s\S]*?)<\//) || [])[1] || "";
      var qtd = (block.match(/Rqtd"[^>]*>[\s\S]*?Qtde\.?:?\s*(?:<\/strong>)?\s*([\d.,]+)/i) || [])[1];
      var un = (block.match(/RUN"[^>]*>[\s\S]*?UN:?\s*(?:<\/strong>)?\s*([A-Za-z]{1,6})/i) || [])[1];
      var vlUnit = (block.match(/RvlUnit"[^>]*>[\s\S]*?Vl\.?\s*Unit\.?:?\s*(?:<\/strong>)?\s*([\d.,]+)/i) || [])[1];
      var total = (block.match(/class="valor"[^>]*>\s*([\d.,]+)/i) || [])[1];
      var item = makeItem(nome, qtd, un, vlUnit, total);
      if (item) items.push(item);
    });
    return items;
  }

  /** XML da nota (quando a consulta devolve XML em vez de HTML). */
  function parseXmlLayout(xml) {
    var items = [];
    var dets = xml.split(/<det[\s>]/i).slice(1);
    dets.forEach(function (det) {
      var pick = function (tag) {
        var m = det.match(new RegExp("<" + tag + ">([\\s\\S]*?)</" + tag + ">", "i"));
        return m ? m[1] : "";
      };
      var item = makeItem(pick("xProd"), pick("qCom"), pick("uCom"),
        pick("vUnCom"), pick("vProd"));
      if (item) items.push(item);
    });
    return items;
  }

  /** Fallback genérico: linhas de tabela com nome + qtd/un + valores. */
  function parseTableLayout(html) {
    var items = [];
    var rows = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    rows.forEach(function (row) {
      var cells = (row.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) || []).map(stripTags);
      if (cells.length < 3) return;
      var text = cells.join(" ");
      if (/descri|produto|item/i.test(cells[0]) && /qtd|quant/i.test(text)) return; // cabeçalho
      var numbers = cells.map(parseBrNumber);
      var numericIdx = numbers.map(function (n, i) { return n !== null && /\d/.test(cells[i]) ? i : -1; })
        .filter(function (i) { return i >= 0; });
      if (numericIdx.length < 2) return;
      var nome = cells.find(function (c) { return /[A-Za-zÀ-ÿ]{3,}/.test(c) && parseBrNumber(c) === null; });
      if (!nome) return;
      var total = numbers[numericIdx[numericIdx.length - 1]];
      var unit = numericIdx.length >= 3 ? numbers[numericIdx[numericIdx.length - 2]] : null;
      var qtd = numbers[numericIdx[0]];
      var item = makeItem(nome, qtd, "", unit, total);
      if (item) items.push(item);
    });
    return items;
  }

  function extractMercado(html) {
    var patterns = [
      /class="txtTopo"[^>]*>([\s\S]*?)<\//i,
      /class="[^"]*razao[^"]*"[^>]*>([\s\S]*?)<\//i,
      /<xNome>([\s\S]*?)<\/xNome>/i
    ];
    for (var i = 0; i < patterns.length; i++) {
      var m = html.match(patterns[i]);
      if (m) {
        var nome = stripTags(m[1]);
        if (nome && nome.length >= 3 && !/secretaria|fazenda|governo/i.test(nome)) return nome;
      }
    }
    return "";
  }

  /**
   * Extrai itens da página de consulta. CPF é descartado antes do parsing.
   * @returns {{itens:Array, mercadoDetectado:string}}
   */
  function parseConsultaHtml(rawHtml, _uf) {
    var html = scrubCpf(String(rawHtml || ""))
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ");
    if (!html.trim()) throw nfceError("empty_response", "A SEFAZ devolveu uma página vazia.");
    var itens = parseDanfeLayout(html);
    if (itens.length === 0) itens = parseXmlLayout(html);
    if (itens.length === 0) itens = parseTableLayout(html);
    if (itens.length === 0) {
      if (/captcha|recaptcha|hcaptcha|verifica[çc][ãa]o de seguran/i.test(html)) {
        throw nfceError("captcha",
          "A SEFAZ pediu verificação de segurança (captcha). Abra a consulta no navegador, resolva por lá, ou use a foto do cupom.");
      }
      if (/cancelad/i.test(html)) {
        throw nfceError("cancelada", "Esta NFC-e consta como cancelada na SEFAZ.");
      }
      throw nfceError("no_items",
        "Não encontrei itens nesta consulta. O cupom pode ter mais de 180 dias ou o layout do estado mudou.");
    }
    return { itens: itens, mercadoDetectado: extractMercado(html) };
  }

  // -------------------------------------------------------------- transporte

  function nativeHttpPlugin() {
    var cap = global.Capacitor;
    if (!cap || typeof cap.isNativePlatform !== "function" || !cap.isNativePlatform()) return null;
    var plugins = cap.Plugins || {};
    return plugins.CapacitorHttp || plugins.Http || null;
  }

  /**
   * Busca a página oficial da consulta. No Android usa HTTP nativo (sem
   * CORS); na web usa fetch e traduz bloqueio CORS/rede em erro tipado.
   * deps.fetchImpl / deps.nativeHttp permitem teste sem rede.
   */
  function fetchConsulta(url, deps) {
    deps = deps || {};
    var native = deps.nativeHttp || nativeHttpPlugin();
    if (native && typeof native.get === "function") {
      return native.get({ url: url, headers: { Accept: "text/html" } }).then(function (res) {
        var status = Number(res && res.status) || 0;
        if (status < 200 || status >= 300) {
          throw nfceError("http_status", "A SEFAZ respondeu HTTP " + status + ".");
        }
        return typeof res.data === "string" ? res.data : JSON.stringify(res.data || "");
      });
    }
    var fetchImpl = deps.fetchImpl || global.fetch;
    if (typeof fetchImpl !== "function") {
      return Promise.reject(nfceError("no_transport", "Sem meio de consultar a SEFAZ neste aparelho."));
    }
    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 20000) : null;
    return fetchImpl(url, {
      method: "GET",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { Accept: "text/html" },
      signal: controller ? controller.signal : undefined
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      if (!res.ok) throw nfceError("http_status", "A SEFAZ respondeu HTTP " + res.status + ".");
      return res.text();
    }).then(function (text) {
      if (text && text.length > 2 * 1024 * 1024) {
        throw nfceError("too_large", "A página da SEFAZ veio grande demais para processar.");
      }
      return text;
    }).catch(function (err) {
      if (timer) clearTimeout(timer);
      if (err && err.code) throw err;
      // TypeError em fetch cross-origin = CORS ou rede; na web é o esperado
      // para vários portais estaduais. No app Android isso não acontece.
      throw nfceError("cors_or_network",
        "Não consegui ler a consulta da SEFAZ a partir do navegador (bloqueio CORS ou rede). " +
        "No app Android a leitura é direta; aqui, abra a consulta no navegador para conferir ou use a foto do cupom.");
    });
  }

  /**
   * Fluxo completo: interpreta QR/chave, consulta a SEFAZ e devolve itens
   * prontos para a tela de conferência existente.
   */
  function consultarCupom(input, deps) {
    var parsed;
    try {
      parsed = parseQrPayload(input);
    } catch (err) {
      return Promise.reject(err);
    }
    return fetchConsulta(parsed.urlConsulta, deps).then(function (html) {
      var result = parseConsultaHtml(html, parsed.uf);
      return {
        chave: parsed.chave,
        uf: parsed.uf,
        origem: parsed.origem,
        itens: result.itens,
        mercadoDetectado: result.mercadoDetectado,
        // Anti-duplicidade exata; só o hash é guardado.
        fingerprint: fingerprintForChave(parsed.chave)
      };
    });
  }

  var api = {
    SUPPORTED_UFS: SUPPORTED_UFS,
    MANUAL_UFS: MANUAL_UFS,
    parseAccessKey: parseAccessKey,
    parseQrPayload: parseQrPayload,
    buildConsultaUrl: buildConsultaUrl,
    parseConsultaHtml: parseConsultaHtml,
    parseBrNumber: parseBrNumber,
    scrubCpf: scrubCpf,
    hashString: hashString,
    fingerprintForChave: fingerprintForChave,
    fetchConsulta: fetchConsulta,
    consultarCupom: consultarCupom,
    isSupportedUf: isSupportedUf,
    isManualUf: isManualUf
  };

  global.NfceReader = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
