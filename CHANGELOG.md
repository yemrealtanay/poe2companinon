# Değişiklikler

Sürüm numaraları [semver](https://semver.org/lang/tr/) kuralına uyar: `0.MINOR.PATCH` — yeni özellik MINOR'u, yalnızca düzeltme PATCH'i artırır. Her sürüm bir `vX.Y.Z` tag'i ile GitHub Release olarak yayınlanır; release notları bu dosyadan alınır.

## [Yayınlanmadı]

## [0.2.2] - 2026-12-20

### Eklendi
- **Mini mod artık tek ince şerit**: ▾ ile overlay yalnızca eşya adı, rozetler ve düğmelerden oluşan bir satıra iner; şeride tıklayınca büyür, ⠿ ile sürüklenir.
- **Tıklama geçirgenliği kısayolu**: Ctrl+Shift+X ile açılıp kapanır (Ayarlar'dan değişir); tepsi menüsünde de yazar.

### Düzeltildi
- Tıklama geçirgenliği (⇄) açılınca düğmenin kendisi de tıklanamıyor ve kapanmıyordu. Artık geçirgen modda üst şerit tıklanabilir kalır; overlay'in geri kalanı fareyi oyuna geçirir.

## [0.2.1] - 2026-12-20

### Eklendi
- **Tek tıkla güncelleme**: yeni sürüm çıkınca Windows bildirimi ve overlay'de şerit; **Güncelle** indirir ve Companion'ı yeniden başlatır. **Sonra** şeridi bir sonraki sürüme kadar gizler. Sürüm notları overlay'de okunabilir.
- **Portable sürüm de kendini günceller**: yeni exe yanına indirilir, GitHub'daki sha256 özetiyle doğrulanır ve yeniden başlarken eskisinin yerine geçer.

## [0.2.0] - 2026-12-20

İlk test sürümü.

### Eklendi
- **Overlay** (Windows, oyunun üstünde): karakter, seviye, bölge, hedef build (oyunun Build Planner dosyası), son olaylar. Neyin okunduğu "Okunanlar" sekmesinde.
- **Eşya** (oyunda Ctrl+C, sonra Alt+D): build uyumu, fiyat (poe.ninja / resmi trade sitesi), giyili eşyaya göre kıyas.
- **Ekipman** (karakter panelinde Ctrl+C, sonra Alt+Shift+D): giyili eşyalar slot slot, hedef build ile kıyaslı.
- **Hedefler ve öneri takibi**: hedef, odak, bütçe, oyun tarzı; Claude'un önerileri "Yaptım / İstemiyorum" ile takip edilir.
- **Claude Desktop eklentisi** (`.mcpb`, API anahtarı gerekmez): karakterini, build'ini, ekipmanını, hedeflerini ve eşyalarını görür; sohbet başında hedefini sorar, önerilerini kaydeder.
- İsteğe bağlı uygulama içi yorum (kendi Claude API anahtarınla).
- **Mini mod** (▾) ve overlay boyutu ayarları; overlay'in yeri hatırlanır.
- **Güncelleme**: kurulum sürümü yeni sürümü kendisi bulur, tek tıkla indirip kurar; portable sürüm indirme bağlantısı gösterir.

### Düzeltildi
- Eşya metnindeki tüm mod bölümleri okunuyor (ayrı bölümdeki corruption satırı yüzünden uyum "1/5 mod" çıkıyordu).
- Rare fiyat sorgusu prefix/suffix bloğundan kuruluyor; dirençler toplam (pseudo) olarak aranıyor; sonuç yoksa bir kez gevşetilmiş arama.
- `— Unscalable Value` notlu mod satırları doğru okunuyor.
