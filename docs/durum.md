# Proje durumu ve devir notu

> **Bu dosya oturumlar arası hafızadır.** Her oturumun başında oku; anlamlı bir iş bitince (commit/push öncesi) güncelle. Kısa tut: ayrıntı kodda ve commit geçmişinde, burada yalnızca "neredeyiz, neden böyle, sırada ne var".
>
> Son güncelleme: 2026-12-20 (Faz 1 bitti; çok bölümlü eşya ayrıştırma + fiyat sorgusu düzeltildi, Windows'ta kullanıcı testi sürüyor)

## Neredeyiz

| Faz | Durum |
|---|---|
| Faz 0 — veri erişimi, iskelet, ayrıştırıcılar, market istemcileri, Windows CI | ✅ bitti |
| Faz 1 — eşya yakalama, build uyumu, fiyat, Claude Desktop eklentisi, isteğe bağlı yorum | ✅ kod bitti, kullanıcı Windows'ta deniyor |
| Faz 2 — giyili ekipman, build danışmanı, Client.txt tetikleyicileri | ⏳ sıradaki |
| Faz 3 — craft koçu · Faz 4 — loot filter, stash tarama | — |

- Çalışma branch'i: `claude/gracious-cori-2bnvap` → PR: yemrealtanay/poe2companinon#1 (Faz 0 + Faz 1, açık, merge edilmedi).
- CI her push'ta: ubuntu (lint, typecheck, test, `.mcpb` paketi) + windows (portable, setup). Artifact'lar: `PoE2-Companion-Portable`, `PoE2-Companion-Setup`, `PoE2-Companion-Claude-Desktop-Extension`.

## Kullanıcının verdiği kararlar (değiştirmeden önce sor)

- **Yapay zeka yalnızca istek üzerine.** Varsayılan akış yapay zekasız: eşya yakala → kural tabanlı build uyumu + market fiyatı. "Companion yorumu" sadece kullanıcı isterse.
- **Claude Desktop (MCP) öncelikli.** Türkiye'de kullanıcılar zaten Pro aboneliği ödüyor; ayrıca API kredisi almak zor. API anahtarı (BYOK) ikincil, isteğe bağlı.
- Uygulama içi yorumda varsayılan model `claude-opus-5-5`, effort `medium`; kullanıcı Ayarlar'dan Sonnet 5.5 / Haiku 5.5 seçebilir. Sunucu tarafı fallback (`fallbacks: "default"`) açık.
- **Giyili ekipman görünmeli** (2026-12-20 isteği): asistan "şu an ne giyiyorum"u bilmeli. Bkz. "Sırada".

## Mimari (kısa)

- `src/core/*` saf TypeScript (Electron'suz, test edilebilir): clientlog, buildplanner, item (parser + `fit.ts`), market (ninja, trade2, `itemPrice.ts`, rate limiter), ai (`context.ts` ortak bağlam/talimat, `claude.ts`), bridge (127.0.0.1 köprü + istemci), settings, paths.
- `src/main/controller.ts` uygulama durumunun sahibi; `src/main/index.ts` yalnızca Electron bağlantıları (pencere, tepsi, kısayollar, IPC).
- `src/mcp` Claude Desktop eklentisi: araçlar `oyun_durumu`, `hedef_build`, `son_esya`, `esya_gecmisi`, `fiyat_sorgula`; istem `companion_yorumu`. Veriyi uygulamadan köprüyle alır (`%APPDATA%\PoE2 Companion\bridge.json` içindeki port + token). `scripts/build-mcp.mjs` esbuild + `mcpb pack` ile `out/poe2-companion.mcpb` üretir.
- Yeni MCP aracı eklerken üç yer: `src/mcp/server.ts`, `src/mcp/manifest.ts` (`MCP_TOOLS`), köprü uç noktası (`src/core/bridge/server.ts` + controller `bridgeHandlers`).

## Kullanıcı testlerinden öğrenilenler

- Faz 0 Windows'ta sorunsuz; market verisi geliyor (trade2 ev bağlantısından çalışıyor).
- Claude Desktop eklentisi çalışıyor: Claude karakteri, build'i ve son eşyayı görüp yorumladı.
- **`.mcpb` çift tıklamayla açılmıyor** (Windows "neyle açayım" diyor, Claude listede yok). Doğru kurulum yolu: Claude → Settings → Desktop app → Extensions yanında **Manage** (eski sürümlerde Settings → Extensions) → **Advanced settings** → Extension Developer → **Install Extension…** → `.mcpb` seç. Claude uygulamasının kurulu olduğu klasörü aramaya gerek yok.
- Oyun bazı mod satırlarına `— Unscalable Value` ekliyor; ayrıştırıcı artık bunu bayrak olarak ayırıyor (düzeltildi, `3b61e19`).
- Claude'un kendi logları: `%LOCALAPPDATA%\Claude\logs`.
- **Eşya metni birden fazla mod bölümü içerebilir** (ör. corruption enhancement `20% increased Evasion Rating` kendi bölümünde, asıl prefix/suffix bloğu ondan sonra). Eskiden yalnızca ilk bölüm okunuyordu → uyum "1/5 mod", fiyat sorgusu yalnızca corruption satırıyla 0 sonuç. Şimdi: ana blok = Prefix/Suffix/Unique başlıklı bölümler (Ctrl+Alt+C), yoksa en uzun bölüm; diğerleri `secondaryMods` (arayüzde ayrı renk, fiyat aramasına girmez). Uyum önce ana bloğa bakar.
- **Rare fiyat sorgusu:** yalnızca ana blok; direnç ve life satırları `pseudo` toplamlarıyla (`#% total to Fire Resistance` vb.), min = değerin %80'i; 0 sonuç gelirse bir kez `count` filtresiyle gevşetilmiş arama (filtrelerin ~%60'ı, en az 2), arayüzde "gevşetilmiş arama" notu. Corruption satırı fixture'ı sentetik: gerçek Ctrl+C / Ctrl+Alt+C metniyle doğrulanmalı.

## Sırada

1. **Giyili ekipman + oyuncu bağlamı** (Faz 2'nin ilk işi, birlikte yapılacak).
   - **Oyuncu bağlamı (Companion kullanıcıları için):** karakter başına `userData`'da bir dosya: hedefler (boss / mapping / ekonomi), bütçe, oyun tarzı, giyili ekipman, geçmiş öneriler ve kullanıcının kabul/ret notları. Claude Desktop her yeni sohbette bunu bir araçla okur; bağlam boşsa ilk sohbette "ne hedefliyorsun?" diye sorar ve cevabı bir yazma aracıyla kaydeder. Build önerileri bu hedeflere göre yapılır. Uygulama içi yorum (`reviewInput`) da aynı bağlamı ekler. Dosya kullanıcının bilgisayarında kalır; arayüzde görünür ve düzenlenebilir/silinebilir olmalı.
   - **Giyili ekipman:** resmi API kapalı, bellek okumak yasak → kullanıcı karakter panelinde her eşyada Ctrl+C + kısayol / "Giydiğim olarak kaydet" düğmesi; yüzük ve silah setleri için slot seçimi; karakter başına `userData`'da saklama; overlay'de slot slot "giyili vs hedef"; MCP `ekipmanim` aracı; `son_esya` yorumunda "giyiliye göre daha iyi mi".
2. **"Claude Desktop'a bağla" düğmesi:** çift tıklamaya güvenme. `.mcpb`'yi kalıcı bir yere (ör. İndirilenler) kopyala, klasörü göster ve yukarıdaki "Install Extension…" adımlarını ekranda yaz; Claude Desktop yoksa https://claude.ai/download bağlantısı. Portable sürümde dosya geçici klasörde duruyor.
3. Gerçek pano örnekleri gelince ayrıştırıcıyı doğrula (şu an `fixtures/clipboard-items/synthetic-*`). İstenen: rare silah/zırh, yüzük/kolye, unique, magic, tanımlanmamış, corrupted, currency, gem, waystone, rune/soul core, charm/flask; Ctrl+C ve Ctrl+Alt+C.
4. trade2 arama gövdesini gerçek yanıtla doğrula (bulut IP'si 403 alıyor; kullanıcının testine bağlı). Gerekirse `scripts/record-market.mjs` ile ev bağlantısından kayıt.

## Ortam notları (bulut oturumları için)

- Bulut ortamı `poe2companinon`: poe.ninja ve www.pathofexile.com'a izin var. trade2 buluttan **403** döner; buluttan tekrar deneme (4xx'leri düşük tut).
- Node `fetch` proxy arkasında `NODE_USE_ENV_PROXY=1` ister.
- Uygulamayı bulutta görmek: `npm run build`, sonra xvfb + Playwright `_electron` ile `out/main/index.js`. `POE2_COMPANION_SMOKE=1` verilirse ana süreçte `globalThis.__companionCaptureItem()` eşya kısayolunu taklit eder (önce `clipboard.writeText`). safeStorage headless Linux'ta yok; normal.
- Ağ isteklerinde kişisel veri yok; fixture'larda başka oyuncu adları `OtherPlayer`.
