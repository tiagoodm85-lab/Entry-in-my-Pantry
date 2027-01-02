# Entry in my Pantry

Lista de compras e controle de despensa **100% offline** (PWA, sem login, sem
servidor, sem analytics). Fluxo principal: **Lista → Carrinho → Despensa**,
com histórico de preço por mercado, alerta de estoque mínimo, backup/restauração
em JSON e scanner de recibo opcional com a chave do próprio usuário
(BYOK — Bring Your Own Key).

> Nomes por mercado: **Entry in my Pantry** (Canadá), **Tio do Estoque**
> (Brasil) e **Pantry** nos demais países. É o mesmo app, com
> tradução/localização PT-BR ⇄ EN.

## Como rodar localmente

Não há build nem dependências. Sirva a pasta com qualquer servidor estático:

```bash
python3 -m http.server 8000
# abra http://localhost:8000
```

Abrir o `index.html` direto do disco (`file://`) também mostra a interface,
mas service worker e instalação como PWA exigem `http://localhost` ou HTTPS.

## Como testar

Testes lógicos automatizados (Node, sem dependências):

```bash
node tests/run-tests.js
```

Eles cobrem: backup malformado não apaga dados, replace válido substitui,
merge não regride versão, mercados vão e voltam no backup, backup legado
(`collections`) importa, URLs do scanner bem formadas, paridade de chaves
PT/EN, trava de duplo toque (idempotência) e troca/persistência de idioma.

Checagem de sintaxe e JSON:

```bash
for f in *.js; do node --check "$f"; done
python3 -m json.tool manifest.json > /dev/null
python3 -m json.tool support-kb.json > /dev/null
```

Smoke test manual: sirva a pasta (acima), abra no navegador/celular, adicione
um item, toque em "Comprei!", finalize a compra e confira o item na Despensa.
Depois exporte um backup JSON e importe de volta nos modos mesclar/substituir.

## Estrutura de arquivos

| Arquivo | Papel |
|---|---|
| `index.html` | Estrutura das telas (Lista, Despensa), modais e registro do service worker |
| `style.css` | Estilos mobile-first |
| `script.js` | Controlador principal: lista, carrinho, despensa, mercados, backup (UI), scanner (UI) |
| `db-indexeddb.js` | Persistência local (IndexedDB): itens, tombstones, export/import atômico |
| `backup-restore.js` | Validação completa e restauração de backup JSON (itens + mercados, legado incluído) |
| `i18n.js` | Dicionário PT-BR/EN, detecção por `navigator.language`, persistência da escolha |
| `paywall.js` | Freemium: limite de 60 itens gratuitos, desbloqueio único e camada de billing (Play Billing no nativo; simulação rotulada na web de teste) |
| `scanner-camera.js` | Scanner de recibo Gemini Vision (BYOK, extra do desbloqueio) |
| `nfce.js` | Leitura de cupom NFC-e Brasil via QR/chave + consulta SEFAZ (grátis no básico) |
| `support-widget.js` + `support-kb.json` | Ajuda/FAQ offline bilíngue |
| `manifest.json` + `sw.js` | PWA instalável e cache offline (subir a versão do cache a cada alteração) |
| `tests/run-tests.js` | Testes lógicos automatizados (não faz parte do app) |

## Estado e decisões importantes

- **Offline-first de verdade:** os dados vivem no IndexedDB do aparelho.
  Limpar os dados do navegador ou trocar de origem/aparelho apaga tudo —
  por isso o backup JSON (itens + mercados) é a rede de segurança, e o app
  lembra de exportar de tempos em tempos.
- **Backup seguro:** o arquivo é validado inteiro (schema, tipos, limites)
  antes de qualquer escrita; "Substituir" roda numa única transação
  (falha = nada muda); "Mesclar" nunca sobrescreve um item mais novo com
  um backup velho. Backups antigos (formato `collections`) ainda importam.
- **Excluir item** usa tombstone (`is_deleted`): some de todas as telas,
  mas o registro marcado impede que backups antigos o ressuscitem.
- **Scanner confere e manda pra despensa:** lê o recibo (itens, quantidades
  e preços), mostra uma conferência editável (ajustar nome/qtd./preço,
  remover item, informar o mercado) e, ao confirmar, guarda na despensa
  somando o estoque, casando com o catálogo e criando o que faltar, com
  trava contra duplo toque e aviso se o mesmo recibo já foi importado.
  A chave Gemini (BYOK) fica só no aparelho e é enviada no header
  `x-goog-api-key`, nunca na URL.
- **Idioma:** botão EN/PT no cabeçalho, troca imediata e persistida; na
  primeira abertura segue o idioma do navegador.

- **Modelo comercial (decisão do dono, 2026-12-31, após pesquisa de
  mercado):** download grátis + desbloqueio único (teste CA$ 4,99; en-US/USD
  suportado com rótulo de teste US$ 4,99, preços BR/US localizados manualmente). Grátis para sempre: lista ilimitada, até 60 itens
  de catálogo e backup/exportação/importação/exclusão sempre grátis. No
  Brasil, a leitura de cupom NFC-e pelo QR Code (consulta à SEFAZ de PR, PE,
  RJ, RS e SP, sem chave de API) também é grátis no plano básico; o
  desbloqueio libera itens ilimitados + histórico/preços + foto do recibo
  com IA BYOK (o extra pago — nunca cobramos pela leitura NFC-e). Ao bater no limite só
  não adiciona item novo — nunca somente-leitura. Na web de teste o
  desbloqueio é simulação rotulada, sem cobrança; no app Android a cobrança
  é via Google Play Billing.

## Copyright

© 2026 Tiago Oliveira de Moraes — todos os direitos reservados. Código fechado, sem licença de uso: nenhum direito de uso, cópia, modificação ou distribuição é concedido.
