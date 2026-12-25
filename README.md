# PoE2 Companion

**Early Access · Windows · English (Beta) / Türkçe**

Compare a drop with your build, check asking prices and see what a gear swap would do to your resistances.

### Early Access 0.11.0 · Rewards / Ödüller

Enable local scanning on the Rewards tab. Press F9 over a visible Path of Exile 2 window in Windowed Fullscreen. One set of window thumbnails is requested per press. Only the game image is analysed. No AI, image uploads, disk storage, game input or continuous monitoring. Clear removes the preview and list. Disable scanning or change the shortcut in Settings. A new scan replaces the current list.

Draw a box on the preview to exclude inventory. Check quantities and tiers against the crops. Stack recognition estimates 1–50 and falls back to one. Enter the full Tribute cost per stack to compare Chaos per 1,000 Tribute. For equipment, copy in game with Ctrl+C, press F8, check the price and choose Add to rewards. Gear uses comparable asking prices or a listing median. Prices can be cached. Unpriced items are not ranked.

Ödüller → Yerel taramayı aç. Pencereli tam ekranda imleci eşyalardan çekip F9’a bas. Görüntüde seçim yaparak envanteri dışarıda bırak. Tanınmayan ödülü İngilizce adıyla ekle. Adet ve kademeyi kontrol et. Yığın ücretini Tribute alanına girerek 1.000 Tribute başına Chaos kıyasla. Ekipman için Ctrl+C → F8 → Ödüllere ekle. Yeni tarama önceki listeyi değiştirir. Temizle ile önizlemeyi kaldırabilirsin.

Icon matching uses 508 low-resolution colour signatures derived from public poe.ninja item images (item artwork © Grinding Gear Games, league snapshot 2026-12-24). Exchange quotes use the selected league and category only. Variants sharing artwork must be checked manually. Some rewards, particularly equipment or hidden mods, cannot be identified by icon.

### Early Access 0.10.0

- **Equipment → Import from file** accepts the game's local .build plan for the current session. A plan is a target. To track what you wear, save items or import a Companion gear export or a PoE2 character JSON with name, level, class and equipment. Check the slot names before applying. Unrecognized gear is skipped, other saved slots remain. No PoB installation, account password or cookies required. Direct account sync is unavailable.
- **Item → Craft Lab** uses [base and tier eligibility](MOD-SOURCES.md). Pick a target on an advanced rare copy. Refresh Market for available Exalt and Omen prices. Enter total replacement and currency costs per independent attempt in divines. Supply your own chances or enter comparable trial counts for A. P90 is the 90th percentile of spending in 4,096 simulated runs that stop at the first success or the budget limit. The break-even rate compares unlimited expected cost to buying. These are scenarios, not official odds.
- **Item → Track decision** stores a follow-up in the local profile. Select the extra context checkbox to share recent outcomes, goals, skills and defence totals with your chosen AI provider on review. Claude API reviews also use the profile and build by default. No automatic paid requests.
- **Defence** compares up to three changes from copied candidates. **Status** shows open decisions and up to 20 live deaths per character and league. Resistance estimates depend on your entered totals, not combat telemetry. Refresh totals after changing gear.

### Türkçe kullanım

Ekipman → Dosyadan aktar ile oyunun .build hedefini veya karakter JSON’unu önizle. Tanınan yuvalar güncellenir. Ekipmanı dışa aktararak önceki halini saklayabilirsin. Hesaptan otomatik çekme henüz yok.

Eşya → Craft Lab’de A ve B için aynı başlangıç durumuna dönüşü de içeren deneme maliyetlerini Divine olarak gir. P90, 4.096 simülasyonun yaklaşık %90’ında aşılmayan harcamadır. Resmî mod olasılıkları bilinmiyor. Durum’daki ölüm geçmişi için Savunma’ya dirençlerini gir ve ekipmanın değişince yenile.

[Download for Windows](https://yemrealtanay.github.io/poe2companinon/en.html) · [Watch the 25-second demo](https://yemrealtanay.github.io/poe2companinon/en.html#demo) · [Give feedback](https://github.com/yemrealtanay/poe2companinon/issues/new/choose) · [Türkçe rehber](#türkçe)

[![PoE2 Companion showing example item prices](site/img/preview.jpg)](https://yemrealtanay.github.io/poe2companinon/en.html#demo)

## Try one item you know well

1. Download [Setup or Portable](https://github.com/yemrealtanay/poe2companinon/releases/latest). Windows builds are unsigned. Review the source and release details before installing.
2. Start the English game client in Windowed Fullscreen. Press **Ctrl+Shift+Space** and check the league selector in Item. Auto uses league_selected in poe2_production_Config.ini and falls back to the current Trade league. Choose a league manually to override it. To change language, open **Ayarlar → Language / Dil**.
3. Hover over an item and press **Ctrl+C**, then **F8**. For prefix and suffix details, copy with **Ctrl+Alt+C** instead.
4. In **Trade filters**, try a minimum of 180 on a 207 Life item. Leave the maximum blank, choose a currency and select **Search with filters**. Rare gear uses the gear category and Instant Buyout and In Person by default. Select Exact base to narrow the search. Rune contributions start unchecked. Listed prices are asking prices.

| Goal | How to try it |
| --- | --- |
| Compare gear | Copy an equipped item in the character panel, then press **Alt+Shift+D**. |
| Close a resistance gap | Enter uncapped totals and your budget in **Defence**. Check the proposed filters on Trade before buying. |
| Find a permanent reward | Enter a supported campaign zone such as Freythorn. Hints cover 25 zones and do not track completion. |
| Get a second opinion | Review the preview before copying it to ChatGPT. In-app AI reviews require your own provider key and may incur fees. |

## Help shape the next release

[Report an issue or suggest a change](https://github.com/yemrealtanay/poe2companinon/issues/new/choose). English and Turkish are both welcome. Include your version, what you expected and what happened. A sanitized item and the exact filters are particularly helpful. GitHub reports are public. Never post keys, account details, full logs or settings files.

**Early Access has no fixed 1.0 date.** The focus is real player feedback on pricing accuracy, build comparisons, campaign coverage, onboarding and updates. [See the release criteria](docs/early-access.md).

## Privacy and limitations

- Reads Client.txt and Build Planner files. Item hotkeys read the clipboard once. Companion does not read game memory or automate gameplay.
- Gear and goals stay on your PC unless you choose to share context through integrations. Pricing uses poe.ninja and Trade. Updates contact GitHub. Optional AI reviews send context to the selected provider. Inspect activity in Sources.
- English UI is in beta. Some messages and older notes remain in Turkish. Item parsing and campaign hints expect English game text. Trade may rate-limit requests. Screenshots and video use sample data.
- This product isn't affiliated with or endorsed by Grinding Gear Games in any way.

## Development

Use Node.js 22.12+ on Windows. Run `npm ci`, then `npm run lint`, `npm run typecheck` and `npm test`. Start the overlay with `npm run dev`.

## Türkçe

PoE2 Companion, eşya fiyatlarını, hedef build uyumunu ve savunma açıklarını karşılaştıran bir Windows uygulamasıdır. Early Access boyunca [geri bildirimlerle](https://github.com/yemrealtanay/poe2companinon/issues/new/choose) geliştireceğiz. 1.0 için tarih belirlemedik.

Ayarlar → Language / Dil üzerinden Türkçeyi seçebilirsin. Eşyanın üzerinde Ctrl+C, ardından F8 kullan. Trade filtrelerinde modları seçip toplam Life için alt ve üst sınır girebilirsin. Otomatik lig, oyun ayarındaki league_selected değerini izler. Eşya ekranından elle lig seçebilirsin. Rare eşyalarda varsayılan arama kategori ve Instant Buyout and In Person kullanır. Rune katkıları başta kapalıdır. Kampanya ipuçları 25 bölgede çalışır. Oyunun İngilizce olması gerekir.


## İndirme ve kurulum (Windows)

**İndirme sayfası:** https://yemrealtanay.github.io/poe2companinon/ — test eden arkadaşlara bu linki ver.

Doğrudan son sürüm ([tüm sürümler ve değişiklik notları](https://github.com/yemrealtanay/poe2companinon/releases)):

- [PoE2-Companion-Setup.exe](https://github.com/yemrealtanay/poe2companinon/releases/latest/download/PoE2-Companion-Setup.exe) — **önerilen.** Normal kurulum (Başlat menüsü + masaüstü kısayolu); yeni sürümleri uygulama içinden tek tıkla kurar.
- [PoE2-Companion-Portable.exe](https://github.com/yemrealtanay/poe2companinon/releases/latest/download/PoE2-Companion-Portable.exe) — kurulumsuz tek `.exe`; o da yeni sürümü kendisi alır (0.2.1'den itibaren; exe yazılabilir bir klasörde olmalı).
- [poe2-companion.mcpb](https://github.com/yemrealtanay/poe2companinon/releases/latest/download/poe2-companion.mcpb) — Claude Desktop eklentisi. Uygulamanın içinde de var (Ayarlar → Eklenti dosyasını hazırla).

Windows sürümleri imzasızdır. Kurmadan önce kaynağı ve sürüm bilgilerini kontrol et.

### Güncellemeler

Uygulama açılışta ve 6 saatte bir GitHub'a tek istek atıp yeni sürüm var mı bakar (Ayarlar → Sürüm ve güncelleme'den kapatılabilir; istek "Okunanlar"da görünür). Yeni sürüm varsa Windows bildirimi gelir ve overlay'in üstünde bir şerit çıkar: **Güncelle**'ye basınca indirir ve Companion yeniden başlar (Setup: electron-updater, sha512; Portable: yeni exe yanına indirilir, GitHub'ın sha256 özetiyle doğrulanır, yeniden başlarken eskisinin yerine geçer). **Sonra** şeridi bir sonraki sürüme kadar gizler. İndirme hiçbir zaman tıklamadan başlamaz. Değişiklikler: [CHANGELOG.md](CHANGELOG.md).

### Geliştirme sürümleri (her push)

Her push'ta CI da exe üretir: Repo'da **Actions** → **CI** → yeşil (✓) çalıştırma → **Artifacts** (GitHub hesabıyla giriş gerekir, 30 gün saklanır). Bunlar güncelleme denetimine girmez; test için sürüm sayfasındakileri kullan.

## Kullanım

- Uygulama sistem tepsisinde (saatin yanı) çalışır. Tepsi simgesine tıklamak ya da **Ctrl+Shift+Space** overlay'i açar/kapatır (kısayol Ayarlar'dan değişir).
- **▾** overlay'i tek ince şeride indirir (eşya adı + rozetler); şeride tıklayınca büyür. **⇄** (ya da **Ctrl+Shift+X**) tıklama geçirgenliği: fare overlay'in içinden oyuna geçer, yalnızca üst şerit tıklanabilir kalır.
- Overlay oyunun üstünde durur. Oyun **Windowed Fullscreen / Borderless** modunda olmalı; tam ekran (exclusive) modda overlay görünmez.
- **▾** düğmesi overlay'i **mini moda** alır: yalnızca son eşyanın tek satırlık özeti kalır (ad, build uyumu, giyiliye göre, fiyat). Satıra tıklamak geri büyütür. Boyut (genişlik, yükseklik, yazı) Ayarlar → **Overlay boyutu**'ndan; overlay başlık çubuğundan sürüklenir ve yeri hatırlanır (tepsi menüsünde "Konumu sıfırla").
- **⇄** düğmesi tıklama geçirgenliğini açar: fare tıklamaları overlay'den oyuna geçer. Kapatmak için tepsi menüsündeki "Tıklama geçirgen" seçeneğini kullan.
- **Durum**: karakter, seviye, bölge, hedef build (oyunun en son yüklediği Build Planner dosyası) ve son olaylar.
- **Eşya**: oyunda eşyanın üstüne gel, **Ctrl+C** yap (ayrıntılı modlar için Ctrl+Alt+C), sonra **F8**'ye bas. Overlay eşyayı gösterir:
  - **Build uyumu** (yapay zekasız): eşyanın gidebileceği slotun Build Planner hedefiyle karşılaştırması — aynı unique mi, aynı base mi, hedefteki modlardan hangilerini tutuyor ve değerleri hedefin üstünde mi altında mı.
  - **Fiyat** (yapay zekasız): currency/rune/omen gibi yığılan eşyalar için poe.ninja; rare/unique/gem için resmi trade sitesinde tek arama (en ucuz 10 ilan, "Trade sitesinde aç" bağlantısı). Otomatik fiyat Ayarlar'dan kapatılabilir.
  - **Giyili olana göre** (yapay zekasız): o slotta kayıtlı giyili eşyan varsa stat stat kıyas (hangi stat yüksek/düşük, hangi mod yalnız birinde) ve hedef build modlarından kaçını tuttukları. **Giydiğim olarak kaydet** ile eşyayı seçtiğin slota giyili olarak kaydedersin.
  - **Companion yorumu**: yalnızca düğmeye bastığında (aşağıya bak).
- **Ekipman**: karakter panelinde (**C**) her eşyanın üstünde **Ctrl+C**, sonra **Alt+Shift+D** → eşya giyili olarak kaydedilir (fiyat sorgusu yapılmaz). Slot slot "giyili vs hedef build" tablosu; yüzük/silah setinde yanlış slota düştüyse "taşı…". Aynı sekmede:
  - **Öneriler**: Claude'un (ya da senin) kaydettiği öneriler; "Yaptım" / "İstemiyorum" ile kapatılır, sonraki sohbetlerde Claude bunları bilir.
  - **Seviye atlama hatırlatması**: seviye atlayınca o seviyede planında değişenleri (yeni skill/support, ekipman slotları) ve açık önerilerini bir kartta gösterir. Yapay zekasız; yeni bir şey okumaz. Ayarlar'dan kapatılır.
  - **Craft koçu** (Eşya sekmesi): eşyanın durumuna göre sıradaki craft adımını (Exalted / Annulment / Chaos / Divine / bırak) risk etiketiyle söyler. Boş ön ek / son ek yerleri için eşyayı Ctrl+Alt+C ile kopyala. Kural tabanlı; adımları sen uygularsın, eşyayı tekrar kopyalayınca plan yenilenir.
  - **Hedeflerin**: hedefler, odak (level / map / boss / ekonomi), bütçe, oyun tarzı, notlar. Claude Desktop her sohbette okur; boşsa önce sana sorar ve cevabını buraya yazar.
  - Profil karakter başına `%APPDATA%\PoE2 Companion\profiles\<karakter>.json` dosyasında durur; "Bu karakterin profilini sil" ile silinir.
- **Companion yorumu — iki yol:**
  - **Claude Desktop (API anahtarı gerekmez):** Ayarlar → **Eklenti dosyasını hazırla** (dosyayı İndirilenler'e kopyalar ve klasörü açar) → Claude Desktop → Settings → Extensions (yeni sürümlerde Settings → Desktop app → Extensions yanında **Manage**) → **Advanced settings** → Extension Developer → **Install Extension…** → `poe2-companion.mcpb`. Dosyaya çift tıklamak Windows'ta çalışmaz. Sonra Claude sohbetinde "son eşyamı yorumla", "build danışmanım ol" gibi sorular sor. Eklenti karakterini, hedef build'ini, giyili ekipmanını, hedeflerini, yakaladığın eşyaları ve fiyatı uygulamadan alır; hedeflerini ve verdiği önerileri profiline yazar. Yorumu kendi Claude aboneliğin yapar. Uygulama açık olmalı. Eklenti araçları: `oyun_durumu`, `hedef_build`, `son_esya`, `esya_gecmisi`, `fiyat_sorgula`, `oyuncu_profili`, `ekipmanim`, `profil_guncelle`, `oneri_kaydet`, `oneri_guncelle`; hazır istemler: `companion_yorumu`, `build_danismani`.
  - **Uygulama içi (kendi API anahtarınla):** Ayarlar'a anahtarı gir; eşya sekmesinde **Companion yorumu al**. Varsayılan model Claude Opus 5.5 (yorum başı ~$0.04); Ayarlar'dan Sonnet 5.5 (~$0.02) ya da Haiku 5.5 (~$0.001) seçilebilir. Aylık tahmini harcama Ayarlar'da görünür. Model bir isteği reddederse sunucu tarafı yedek modele geçiş açıktır.
- **Okunanlar** (Ne okuyorum?): uygulamanın okuduğu her dosya, okuma durumu ve yaptığı ağ istekleri (GGG politikası gereği).
- **Market**: "Yenile"ye bastığında poe.ninja'dan currency fiyatları ve trade2'den lig listesi gelir. Kendiliğinden istek atmaz.
- **Ayarlar**: Client.txt yolu, Build Planner klasörü, lig, kısayollar, otomatik fiyat, opaklık, Claude Desktop köprüsü, model seçimi, Claude ve OpenAI API anahtarları.
- **Upgrade Finder (0.9.0)** Savunma sekmesinde bütçeyi 2 div veya 100 ex biçiminde gir. Trade’de aç tarayıcıya filtreli bağlantı gönderir. Karşılaştır düğmesi ilk üç farklı aramayı sırayla sorgular, her biri için en ucuz beş ilanı inceler. Yalnızca bütçenin para birimi kullanılır. Her aramada fiyat tavanı tek parça içindir. Unique ve sabit yuvalar hariçtir. Oyuna girdi gönderilmez, otomatik satın alma yapılmaz. Gereksinimleri, yetenek ve özel etkileri ayrıca doğrula.
- **Savunma (0.8.0)** Önce giyili eşyaları kaydet, ardından karakter ekranındaki sınır öncesi dirençleri gir. Ana silah, ikinci set ve geçici etkiler ekipman toplamına eklenmez. Yüzdelik global etkiler ve pasifler simüle edilmez. Değerleri karakter veya pasif değişimlerinde güncelle. Dirençler ve plan bütçesi karakter ve lig bazında yerel olarak saklanır.
- **Bütçe planı** Son 20 eşya kopyasındaki uygun adayları kayıtlı parçalarla karşılaştırır. Otomatik ilan taraması yapmaz. Profil bütçesi ilk değerdir. Savunma sekmesindeki ayrı bütçeyi ve oturumluk aday fiyatlarını değiştirebilirsin. Ex kullanmak için Market’i yenile. Normal fiyatlarla ücretsiz düşenleri ayırmak için düşen eşyaya 0 yaz. En fazla iki parça ile önce bilinen direnç açığı, sonra seçtiğin katkı ve son olarak maliyet karşılaştırılır. Tekli değişimlerde risk ve eksikler ayrıca gösterilir.
- **0.7.0** Eşya ekranında yakın ilan önerileri, ChatGPT için kopyalanabilir önizleme ve Craft koçu altında maliyet simülatörü var. Market’i yenileyerek fiyat seçebilir veya el ile girebilirsin. Varsayımsal denemelerde aynı başlangıç durumuna dönme maliyetini de ekle.

### Dosyaları otomatik bulma
- **Client.txt**: Steam'in `libraryfolders.vdf` dosyasından tüm kütüphaneler (ör. `D:\SteamLibrary`) ve bağımsız kurulum (`Program Files (x86)\Grinding Gear Games\Path of Exile 2`) taranır. Bulunamazsa Ayarlar'dan tam yolu yaz.
- **Build Planner**: Windows'un bildirdiği gerçek Belgeler klasörü kullanılır (OneDrive'a yönlendirilmiş `OneDrive\Belgeler` dahil) → `My Games\Path of Exile 2\BuildPlanner`. Ayrıca oyun bir build yüklediğinde logdaki yol da kullanılır.

### Gizlilik ve GGG kuralları
- Oyun belleği okunmaz, oyuna tuş/makro gönderilmez. Her kısayol tek aksiyon yapar: göster/gizle ya da panoyu bir kez okumak. Ctrl+C'yi oyunda sen yaparsın; uygulama oyuna tuş göndermez.
- Pano yalnızca eşya ya da ekipman kısayoluna bastığında, basış başına bir kez okunur. Ödüller sekmesinden izin verirsen F9 başına tek sefer pencere önizlemeleri alınır. Yalnızca Path of Exile 2 penceresi yerel olarak taranır. "Ne okuyorum?" sekmesi okuma sayısını ve zamanını gösterir.
- Claude Desktop köprüsü yalnızca `127.0.0.1`'de dinler ve `%APPDATA%\PoE2 Companion\bridge.json` içindeki rastgele anahtarla erişilir; tarayıcıdan gelen istekler reddedilir. Ayarlar'dan kapatılabilir.
- Oyuncu profili (hedefler, giyili eşyalar, öneriler) yalnızca bu bilgisayarda durur. Claude Desktop köprü üzerinden yalnızca hedefleri ve önerileri yazabilir; her yazma "Okunanlar"da görünür.
- Uygulama içi yorum için seçili Claude veya OpenAI API’sine yalnızca "Companion yorumu al"a bastığında, o eşyanın metni, build'in ilgili slotları, karakter seviyesi ve fiyat sonucu gönderilir.
- Trade sitesi bir isteği reddederse (401/403) uygulama birkaç dakika trade sitesine istek atmaz.
- Ayarlar `%APPDATA%\PoE2 Companion\settings.json` içinde durur. Claude ve OpenAI anahtarları ayrı ayrı Windows DPAPI (Electron `safeStorage`) ile şifrelenir; düz metin olarak hiçbir yerde saklanmaz ve repo'ya girmez.
- Ağ isteklerinde tanımlanabilir bir User-Agent (`PoE2Companion/<sürüm>`) kullanılır; kişisel bilgi eklenmez (istersen Ayarlar'dan iletişim bilgisi ekleyebilirsin). `X-Rate-Limit-*` ve `Retry-After` başlıklarına uyulur, sonuçlar önbelleğe alınır.

## Geliştirme

Kod bulutta yazılır ve test edilir; Windows exe'si CI'da üretilir.

```bash
npm ci
```

```bash
npm run lint && npm run typecheck && npm test
```

```bash
npm run dev
```

### Sürüm çıkarma

Sürüm numarası [semver](https://semver.org/lang/tr/): `MAJOR.MINOR.PATCH` (0.x boyunca MINOR = yeni özellik, PATCH = düzeltme; test sürümleri `0.3.0-beta.1` gibi).

1. `CHANGELOG.md`'de `[Yayınlanmadı]` altındakileri yeni bir `## [X.Y.Z] - YYYY-AA-GG` bölümüne taşı.
2. `npm version X.Y.Z --no-git-tag-version`, commit, push.

Hepsi bu: sürüm numarası değişen bir push gelince `release.yml` o sürümün yayımlanıp yayımlanmadığına bakar; yayımlanmamışsa Windows'ta derler, `vX.Y.Z` etiketini o commit'e koyar ve GitHub Release'i (Setup, Portable, `.mcpb`, `latest.yml`) CHANGELOG notlarıyla oluşturur. Sürüm değişmeyen push'lar bir şey yayımlamaz. CHANGELOG'da bölüm yoksa iş akışı hata verir. Sürümde `-` varsa (ör. `0.3.0-beta.1`) ön sürüm olur; ön sürümler "latest" sayılmaz, uygulama da onları önermez. Elle tetiklemek için: Actions → Release → **Run workflow**. Yayın dalları `main` ve (PR merge edilene kadar) çalışma branch'i.

İndirme sayfası `site/` klasöründedir; `main`'e push'ta `pages.yml` yayımlar (bir kerelik: Settings → Pages → Source: **GitHub Actions**).

| Klasör | İçerik |
|---|---|
| `src/core/clientlog` | Client.txt satır ayrıştırıcısı, tailer (sondan okur, eklemeleri izler), oyun durumu |
| `src/core/buildplanner` | `.build` yükleyici (resmi şema, BOM, string/obje biçimleri) |
| `src/core/item` | Pano eşya metni ayrıştırıcısı — **geçici** (sentetik örneklerle test edildi) — ve kural tabanlı build uyumu (`fit.ts`) |
| `src/core/market` | poe.ninja ve trade2 istemcileri (arama/fetch dahil), eşya fiyatlama, rate limiter, önbellek |
| `src/core/paths` | Steam / Belgeler yolu tespiti |
| `src/core/settings` | Ayar deposu + şifreli API anahtarı |
| `src/core/ai` | Ortak yorum bağlamı ve talimatı (`context.ts`), Claude ve OpenAI ile uygulama içi yorum (`claude.ts`, `openai.ts`) |
| `src/core/bridge` | Claude Desktop eklentisi için yerel köprü (127.0.0.1 + anahtar) |
| `src/core/update` | GitHub Releases sürüm denetimi (semver kıyası, yanıt ayrıştırma) |
| `src/mcp` | Claude Desktop eklentisi (MCP sunucusu + manifest); `npm run build:mcp` ile `out/poe2-companion.mcpb` üretir |
| `src/main`, `src/preload`, `src/renderer` | Electron: overlay, tepsi, kısayol, IPC, arayüz; `src/main/updater.ts` güncelleme (electron-updater) |
| `site/` | GitHub Pages indirme sayfası |
| `fixtures/` | Gerçek oyun verisi örnekleri (anonimleştirilmiş) ve kayıtlı API yanıtları |

Market fixture'larını yenilemek için (CI'da çalışmaz, elle; proxy arkasında `NODE_USE_ENV_PROXY=1` gerekir):

```bash
node scripts/record-market.mjs "Standard"
```
