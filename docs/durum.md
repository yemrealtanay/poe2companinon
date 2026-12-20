# Proje durumu ve devir notu

> **Bu dosya oturumlar arası hafızadır.** Her oturumun başında oku; anlamlı bir iş bitince (commit/push öncesi) güncelle. Kısa tut: ayrıntı kodda ve commit geçmişinde, burada yalnızca "neredeyiz, neden böyle, sırada ne var".
>
> Son güncelleme: 2026-12-20 (0.3.0: seviye atlama hatırlatması, craft koçu ilk sürüm, performans düzeltmesi)

## Neredeyiz

| Faz | Durum |
|---|---|
| Faz 0 — veri erişimi, iskelet, ayrıştırıcılar, market istemcileri, Windows CI | ✅ bitti |
| Faz 1 — eşya yakalama, build uyumu, fiyat, Claude Desktop eklentisi, isteğe bağlı yorum | ✅ kod bitti, kullanıcı Windows'ta deniyor |
| Faz 2 — giyili ekipman, oyuncu profili, öneri takibi, build danışmanı, Client.txt tetikleyicileri | ✅ seviye atlama hatırlatması 0.3.0'da; build danışmanı yapay zekayı Claude Desktop'tan alır |
| Faz 3 — craft koçu | 🚧 ilk sürüm (kural tabanlı) 0.3.0'da; gerçek eşyalarla denenip genişletilecek |
| Faz 4 — loot filter, stash tarama | — |

- Çalışma branch'i: `claude/gracious-cori-2bnvap`. PR yemrealtanay/poe2companinon#1 **2026-12-20'de main'e merge edildi**; branch main'e eşitlendi ve çalışma orada sürüyor. Yeni işler main'e ancak kullanıcı isterse açılan yeni bir PR'la gider (PR'ı kendiliğinden açma). Sürümler otomatik yayın sayesinde branch'ten de çıkar; indirme sayfası (`pages.yml`) yalnızca main'den yayımlanır.
- CI her push'ta: ubuntu (lint, typecheck, test, `.mcpb` paketi) + windows (portable, setup). Artifact'lar: `PoE2-Companion-Portable`, `PoE2-Companion-Setup`, `PoE2-Companion-Claude-Desktop-Extension`.
- **Sürümler:** sürüm `package.json`'da, notlar `CHANGELOG.md`'de (Türkçe). **Yayın otomatik** (kullanıcı 2026-12-20'de açıkça istedi: "otomatik yayını kur"): sürüm numarası değişen bir push (`main` ya da PR merge edilene kadar `claude/gracious-cori-2bnvap`) gelince `release.yml` yayımlanmamışsa derler, `vX.Y.Z` etiketini Actions token'ıyla o commit'e koyar ve Release'i oluşturur (bulut oturumu git ile etiket push'layamıyor, 403). Dosya adları sabit (`PoE2-Companion-Setup.exe`, `PoE2-Companion-Portable.exe`, `poe2-companion.mcpb`, + `latest.yml`, `.blockmap`) ki `releases/latest/download/<ad>` linkleri hep çalışsın. Sürüm numarası artırmak = herkese açık yayın ve test eden arkadaşlara güncelleme bildirimi: yarım iş için artırma; artırdığında kullanıcıya söyle. `release.yml` hem main'den hem çalışma branch'inden yayımlar (branch'te çalışırken kullanıcının merge beklemesine gerek kalmasın diye bilinçli olarak bırakıldı).
- **Güncelleme (0.2.1+):** yeni sürüm → Windows bildirimi (sürüm başına bir kez) + overlay şeridi; **Güncelle** indirir ve yeniden başlatır, **Sonra** o sürüm için gizler (renderer localStorage). Setup: electron-updater (GitHub provider, `autoDownload` kapalı). Portable: `src/core/update/download.ts` yeni exe'yi `<exe>.update` olarak indirir, GitHub API'nin asset `digest` (sha256) değeriyle doğrular, yeniden başlarken `<exe>` → `<exe>.old`, `.update` → `<exe>` (çalışan exe Windows'ta yeniden adlandırılabilir), `app.relaunch({execPath})`; sonraki açılışta `.old` silinir. Exe yazılamaz klasördeyse "Elle indir". 0.2.0 portable'ları bunu bilmez (yalnızca link); 0.2.0 Setup'ları 0.2.1'i iki tıkla alır. Denetim `api.github.com/.../releases/latest` (6 saatte bir, ayardan kapatılabilir, Okunanlar'da görünür). Dev modda kapalı. Smoke testte `globalThis.__companionSetUpdate(patch)` şeridi gösterir.
- **İndirme sayfası:** `site/` (tek sayfa, harici font/kütüphane yok; `img/*.webp` gerçek uygulama ekran görüntüleri, karakter adı "Exile" ile değiştirildi; sürüm/boyut/"ile gelenler" GitHub API'den) → `pages.yml` (yalnızca `main`'e push). Repo **public**, yani sürümler ve sayfa arkadaşlara açık. Pages açık (2026-12-20, Source: GitHub Actions); sayfa https://yemrealtanay.github.io/poe2companinon/ yayında. `site/` değişiklikleri main'e merge edilince yayımlanır.

## Kullanıcının verdiği kararlar (değiştirmeden önce sor)

- **Yapay zeka yalnızca istek üzerine.** Varsayılan akış yapay zekasız: eşya yakala → kural tabanlı build uyumu + market fiyatı. "Companion yorumu" sadece kullanıcı isterse.
- **Claude Desktop (MCP) öncelikli.** Türkiye'de kullanıcılar zaten Pro aboneliği ödüyor; ayrıca API kredisi almak zor. API anahtarı (BYOK) ikincil, isteğe bağlı.
- Uygulama içi yorumda varsayılan model `claude-opus-5-5`, effort `medium`; kullanıcı Ayarlar'dan Sonnet 5.5 / Haiku 5.5 seçebilir. Sunucu tarafı fallback (`fallbacks: "default"`) açık.
- **Giyili ekipman görünmeli** (2026-12-20 isteği): asistan "şu an ne giyiyorum"u bilmeli.
- **Test eden arkadaşlar** (2026-12-20): kurulum kolay olmalı (indirme sayfası, sabit linkler), düzgün sürüm numarası ve patch notları.
- **Oyuncu bağlamı** (2026-12-20 isteği): Companion oyuncunun hedefini sormalı, hatırlamalı ve öneriyi ona göre vermeli; verdiği önerileri takip etmeli.

## Mimari (kısa)

- `src/core/*` saf TypeScript (Electron'suz, test edilebilir): clientlog, buildplanner, item (parser + `fit.ts`), market (ninja, trade2, `itemPrice.ts`, rate limiter), ai (`context.ts` ortak bağlam/talimat, `claude.ts`), bridge (127.0.0.1 köprü + istemci), settings, paths.
- `src/main/controller.ts` uygulama durumunun sahibi; `src/main/index.ts` yalnızca Electron bağlantıları (pencere, tepsi, kısayollar, IPC).
- `src/core/profile` oyuncu profili (karakter başına `userData/profiles/<ad>.json`, son karakter `index.json`'da): hedefler/odak/bütçe/oyun tarzı/notlar, giyili ekipman (Ctrl+C metni), öneriler (açık/yapıldı/reddedildi). `context.ts` MCP ve uygulama içi yorum için JSON görünümleri; `src/core/item/compare.ts` "giyili olana göre" kural tabanlı kıyas.
- `src/mcp` Claude Desktop eklentisi: araçlar `oyun_durumu`, `hedef_build`, `son_esya`, `esya_gecmisi`, `fiyat_sorgula`, `oyuncu_profili`, `ekipmanim`, `profil_guncelle`, `oneri_kaydet`, `oneri_guncelle`; istemler `companion_yorumu`, `build_danismani`. Sunucu `instructions` ile Claude'a sohbet başında profili okumasını, boşsa hedefi sormasını söyler. Veriyi uygulamadan köprüyle alır (`%APPDATA%\PoE2 Companion\bridge.json` içindeki port + token). `scripts/build-mcp.mjs` esbuild + `mcpb pack` ile `out/poe2-companion.mcpb` üretir.
- Yeni MCP aracı eklerken üç yer: `src/mcp/server.ts`, `src/mcp/manifest.ts` (`MCP_TOOLS`), köprü uç noktası (`src/core/bridge/server.ts` + controller `bridgeHandlers`).

## Kullanıcı testlerinden öğrenilenler

- Faz 0 Windows'ta sorunsuz; market verisi geliyor (trade2 ev bağlantısından çalışıyor).
- Claude Desktop eklentisi çalışıyor: Claude karakteri, build'i ve son eşyayı görüp yorumladı.
- **`.mcpb` çift tıklamayla açılmıyor** (Windows "neyle açayım" diyor, Claude listede yok). Doğru kurulum yolu: Claude → Settings → Desktop app → Extensions yanında **Manage** (eski sürümlerde Settings → Extensions) → **Advanced settings** → Extension Developer → **Install Extension…** → `.mcpb` seç. Claude uygulamasının kurulu olduğu klasörü aramaya gerek yok.
- Oyun bazı mod satırlarına `— Unscalable Value` ekliyor; ayrıştırıcı artık bunu bayrak olarak ayırıyor (düzeltildi, `3b61e19`).
- Claude'un kendi logları: `%LOCALAPPDATA%\Claude\logs`.
- Overlay çok yer kaplıyordu (2026-12-20): mini mod (▾, tek satır özet), Ayarlar'da genişlik/yükseklik/yazı seçimi, sürüklenen konum hatırlanır. Şeffaf çerçevesiz pencere Windows'ta kenarından boyutlanamadığı için boyut ayardan gelir.
- 0.2.2 (2026-12-20, kullanıcı isteği): mini mod tek şerit (36 px, `COLLAPSED_HEIGHT`; ⠿ sürükleme, #mini başlığın içinde, GGG notu şeridin tooltip'inde). Tıklama geçirgenliği açılınca ⇄ düğmesi de tıklanamıyordu: `forward: true` ile gelen mouseenter/leave'de başlık üzerindeyken `setMouseIgnore(false)` (IPC `overlay:mouse-ignore`, yalnızca click-through açıkken). Kısayol `overlay.clickThroughHotkey` (varsayılan Ctrl+Shift+X). Fare yönlendirme Linux'ta yok; hover davranışı Windows'ta denenmeli.
- "Claude Desktop'a bağla" düğmesi artık "Eklenti dosyasını hazırla": `.mcpb`'yi İndirilenler'e kopyalar, klasörü açar ve kurulum adımlarını overlay'de gösterir.
- **Eşya metni birden fazla mod bölümü içerebilir** (ör. corruption enhancement `20% increased Evasion Rating` kendi bölümünde, asıl prefix/suffix bloğu ondan sonra). Eskiden yalnızca ilk bölüm okunuyordu → uyum "1/5 mod", fiyat sorgusu yalnızca corruption satırıyla 0 sonuç. Şimdi: ana blok = Prefix/Suffix/Unique başlıklı bölümler (Ctrl+Alt+C), yoksa en uzun bölüm; diğerleri `secondaryMods` (arayüzde ayrı renk, fiyat aramasına girmez). Uyum önce ana bloğa bakar.
- **Rare fiyat sorgusu:** yalnızca ana blok; direnç ve life satırları `pseudo` toplamlarıyla (`#% total to Fire Resistance` vb.), min = değerin %80'i; 0 sonuç gelirse bir kez `count` filtresiyle gevşetilmiş arama (filtrelerin ~%60'ı, en az 2), arayüzde "gevşetilmiş arama" notu. Corruption satırı fixture'ı sentetik: gerçek Ctrl+C / Ctrl+Alt+C metniyle doğrulanmalı.

## Sırada

0. **0.3.0 yayınlandı** (2026-12-20, kullanıcı dışarıdayken "onay bekleme, geliştir ve yayına çık" dediği için tek sürümde): seviye atlama hatırlatması (`levelup.ts`, kart + mini rozet, `levelReminders` ayarı), craft koçu ilk sürüm (`src/core/craft/coach.ts`, Eşya sekmesi + `son_esya` içinde `craft`), performans (fiyat kuyruğu `core/market/queue.ts` en yeni önce; ana süreç yayını 50 ms birleştirir, gizliyken göndermez, aynıysa göndermez; arayüz aynı HTML'i yeniden çizmez; `ProfileStore` yazmaları birleştirir; `parseCached`). Linux'ta takılma hiç görülmediği için Windows'taki asıl nedeni doğrulayamadım: ölçüm 17 giyili eşya için 34 → 2 snapshot (336 → 20 KB). Kullanıcı Windows'ta yine takılma görürse sıradaki şüpheli şeffaf pencerenin yeniden çizimi (`setBackgroundThrottling` / donanım hızlandırma); gerçek profil ölçümü iste.
0. **Sürüm sonrası:** kullanıcıya sor/ölç: (a) seviye kartı gerçek log'da çıkıyor mu, (b) craft koçu adımları gerçek eşyalarla mantıklı mı (orb davranışı bilgisi yama ile değişir; `coach.ts` başındaki not), (c) 0.2.0 → 0.2.1 → 0.2.2 → 0.3.0 uygulama içi güncelleme akışı Windows'ta çalıştı mı.
0. **Craft koçu sonraki adımlar:** craft denemelerini oturumda say ("5 Exalted harcadın, bütçen X"), fiyata göre "craft'a değer mi" kararı (eşyanın piyasa değeri vs. tahmini maliyet), Essence/Omen/Desecrate yollarını gerçek eşyalarla doğrulayıp adımlara ekle, MCP'de ayrı `craft_plani` aracı gerekirse.
1. **Kullanıcı testi (Windows):** ekipman kısayolu (Alt+Shift+D) karakter panelinde çalışıyor mu (oyun bu tuşu kullanıyor mu?), yüzük/silah slotları doğru mu, Claude Desktop yeni araçları görüyor mu ve sohbet başında hedef soruyor mu. Eklentinin yeniden kurulması gerekir (yeni `.mcpb`).
2. ✅ Seviye atlama hatırlatması 0.3.0'da yapıldı. Sırada: ölüm sayısı / bölge tetikleyicileri gibi diğer log olayları (kullanıcı isterse).
3. Karakter adı log'da yalnızca level atlama/ölümde geçiyor. İlk kurulumda elle girilebiliyor; daha iyi bir kaynak bulunursa (ör. başka log satırı) ekle.
4. Gerçek pano örnekleri gelince ayrıştırıcıyı ve kıyası doğrula (şu an `fixtures/clipboard-items/synthetic-*`). İstenen: rare silah/zırh, yüzük/kolye, unique, magic, tanımlanmamış, corrupted (enhancement satırlı), currency, gem, waystone, rune/soul core, charm/flask; Ctrl+C ve Ctrl+Alt+C. Özellikle kullanıcının corrupted Corsair Coat'u.
5. trade2 arama gövdesini gerçek yanıtla doğrula (bulut IP'si 403 alıyor; kullanıcının testine bağlı). Gerekirse `scripts/record-market.mjs` ile ev bağlantısından kayıt.
6. Kıyasın bilinen sınırı: statları tek tek sayar, life'ı dirence karşı tartmaz; "daha iyi" kararı hedef build modu sayısına, yoksa artı/eksi sayısına dayanır. Tartıyı Claude yapar (talimatta yazıyor).

## Ortam notları (bulut oturumları için)

- Bulut ortamı `poe2companinon`: poe.ninja ve www.pathofexile.com'a izin var. trade2 buluttan **403** döner; buluttan tekrar deneme (4xx'leri düşük tut).
- Node `fetch` proxy arkasında `NODE_USE_ENV_PROXY=1` ister.
- Uygulamayı bulutta görmek: `npm run build`, sonra xvfb + Playwright `_electron` ile `out/main/index.js`. `POE2_COMPANION_SMOKE=1` verilirse ana süreçte `globalThis.__companionCaptureItem()` eşya kısayolunu taklit eder (önce `clipboard.writeText`). safeStorage headless Linux'ta yok; normal.
- Ağ isteklerinde kişisel veri yok; fixture'larda başka oyuncu adları `OtherPlayer`.
