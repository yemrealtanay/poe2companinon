# PoE2 Companion

Path of Exile 2 için yapay zeka destekli overlay asistanı: karakterini ve build'ini tanır, eşyalarını değerlendirir, craft'ta yol gösterir.

> **Durum: Faz 2 sürüyor, Faz 3 başladı** — eşya yakalama, build uyumu, fiyat, Claude Desktop eklentisi, isteğe bağlı uygulama içi yorum; giyili ekipman, oyuncu hedefleri ve öneri takibi; seviye atlama hatırlatması; craft koçu (ilk sürüm). Bulgular: [docs/faz0-bulgular.md](docs/faz0-bulgular.md)

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.

## İndirme ve kurulum (Windows)

**İndirme sayfası:** https://yemrealtanay.github.io/poe2companinon/ — test eden arkadaşlara bu linki ver.

Doğrudan son sürüm ([tüm sürümler ve değişiklik notları](https://github.com/yemrealtanay/poe2companinon/releases)):

- [PoE2-Companion-Setup.exe](https://github.com/yemrealtanay/poe2companinon/releases/latest/download/PoE2-Companion-Setup.exe) — **önerilen.** Normal kurulum (Başlat menüsü + masaüstü kısayolu); yeni sürümleri uygulama içinden tek tıkla kurar.
- [PoE2-Companion-Portable.exe](https://github.com/yemrealtanay/poe2companinon/releases/latest/download/PoE2-Companion-Portable.exe) — kurulumsuz tek `.exe`; o da yeni sürümü kendisi alır (0.2.1'den itibaren; exe yazılabilir bir klasörde olmalı).
- [poe2-companion.mcpb](https://github.com/yemrealtanay/poe2companinon/releases/latest/download/poe2-companion.mcpb) — Claude Desktop eklentisi. Uygulamanın içinde de var (Ayarlar → Eklenti dosyasını hazırla).

Exe imzasız olduğu için Windows SmartScreen "Windows bilgisayarınızı korudu" diyebilir: **Ek bilgi → Yine de çalıştır**.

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
- **Eşya**: oyunda eşyanın üstüne gel, **Ctrl+C** yap (ayrıntılı modlar için Ctrl+Alt+C), sonra **Alt+D**'ye bas. Overlay eşyayı gösterir:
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
- Pano yalnızca eşya ya da ekipman kısayoluna bastığında, basış başına bir kez okunur. Ekran hiç okunmaz. "Ne okuyorum?" sekmesi okuma sayısını ve zamanını gösterir.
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
