# PoE2 Companion

Path of Exile 2 için yapay zeka destekli overlay asistanı: karakterini ve build'ini tanır, eşyalarını değerlendirir, craft'ta yol gösterir.

> **Durum: Faz 0 tamamlandı** — iskelet, ayrıştırıcılar ve market istemcileri hazır; yapay zeka Faz 1'de gelecek. Bulgular: [docs/faz0-bulgular.md](docs/faz0-bulgular.md)

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.

## İndirme ve çalıştırma (Windows)

Bilgisayarına bir şey kurmana gerek yok; uygulama her push'ta GitHub Actions'ta derlenir.

1. Repo'da **Actions** sekmesine gir → soldan **CI** iş akışını seç.
2. En üstteki yeşil (✓) çalıştırmaya tıkla.
3. Sayfanın altındaki **Artifacts** bölümünden birini indir (GitHub hesabınla giriş yapmış olmalısın):
   - **PoE2-Companion-Portable** — kurulum gerektirmez, tek `.exe`.
   - **PoE2-Companion-Setup** — normal kurulum (Başlat menüsü + masaüstü kısayolu).
4. İndirdiğin `.zip`'i aç, içindeki `.exe`'yi çalıştır.
5. Exe imzasız olduğu için Windows SmartScreen "Windows bilgisayarınızı korudu" diyebilir: **Ek bilgi → Yine de çalıştır**.

Artifact'lar 30 gün saklanır; daha eskiyse son çalıştırmadan indir ya da Actions'ta **Run workflow** ile yenisini başlat.

## Kullanım

- Uygulama sistem tepsisinde (saatin yanı) çalışır. Tepsi simgesine tıklamak ya da **Ctrl+Shift+Space** overlay'i açar/kapatır (kısayol Ayarlar'dan değişir).
- Overlay oyunun üstünde durur. Oyun **Windowed Fullscreen / Borderless** modunda olmalı; tam ekran (exclusive) modda overlay görünmez.
- **⇄** düğmesi tıklama geçirgenliğini açar: fare tıklamaları overlay'den oyuna geçer. Kapatmak için tepsi menüsündeki "Tıklama geçirgen" seçeneğini kullan.
- **Durum**: karakter, seviye, bölge, hedef build (oyunun en son yüklediği Build Planner dosyası) ve son olaylar.
- **Ne okuyorum?**: uygulamanın okuduğu her dosya, okuma durumu ve yaptığı ağ istekleri (GGG politikası gereği).
- **Market**: "Yenile"ye bastığında poe.ninja'dan currency fiyatları ve trade2'den lig listesi gelir. Kendiliğinden istek atmaz.
- **Ayarlar**: Client.txt yolu, Build Planner klasörü, lig, kısayol, opaklık, Claude API anahtarı.

### Dosyaları otomatik bulma
- **Client.txt**: Steam'in `libraryfolders.vdf` dosyasından tüm kütüphaneler (ör. `D:\SteamLibrary`) ve bağımsız kurulum (`Program Files (x86)\Grinding Gear Games\Path of Exile 2`) taranır. Bulunamazsa Ayarlar'dan tam yolu yaz.
- **Build Planner**: Windows'un bildirdiği gerçek Belgeler klasörü kullanılır (OneDrive'a yönlendirilmiş `OneDrive\Belgeler` dahil) → `My Games\Path of Exile 2\BuildPlanner`. Ayrıca oyun bir build yüklediğinde logdaki yol da kullanılır.

### Gizlilik ve GGG kuralları
- Oyun belleği okunmaz, oyuna tuş/makro gönderilmez. Tek global kısayol = tek aksiyon (göster/gizle).
- Faz 0 panoyu ve ekranı **hiç** okumaz. Faz 1'de pano yalnızca sen eşya kısayoluna bastığında, basış başına bir kez okunacak.
- Ayarlar `%APPDATA%\PoE2 Companion\settings.json` içinde durur. Claude API anahtarı Windows DPAPI (Electron `safeStorage`) ile şifrelenir; düz metin olarak hiçbir yerde saklanmaz ve repo'ya girmez.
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

| Klasör | İçerik |
|---|---|
| `src/core/clientlog` | Client.txt satır ayrıştırıcısı, tailer (sondan okur, eklemeleri izler), oyun durumu |
| `src/core/buildplanner` | `.build` yükleyici (resmi şema, BOM, string/obje biçimleri) |
| `src/core/item` | Pano eşya metni ayrıştırıcısı — **geçici** (sentetik örneklerle test edildi) |
| `src/core/market` | poe.ninja ve trade2 istemcileri, rate limiter, önbellek |
| `src/core/paths` | Steam / Belgeler yolu tespiti |
| `src/core/settings` | Ayar deposu + şifreli API anahtarı |
| `src/core/ai` | Yapay zeka modül sınırı (Faz 1; şimdilik boş uygulama) |
| `src/main`, `src/preload`, `src/renderer` | Electron: overlay, tepsi, kısayol, IPC, arayüz |
| `fixtures/` | Gerçek oyun verisi örnekleri (anonimleştirilmiş) ve kayıtlı API yanıtları |

Market fixture'larını yenilemek için (CI'da çalışmaz, elle; proxy arkasında `NODE_USE_ENV_PROXY=1` gerekir):

```bash
node scripts/record-market.mjs "Standard"
```
