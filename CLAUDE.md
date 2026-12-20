# PoE2 Companion — proje rehberi (Claude için)

Path of Exile 2 için yapay zeka destekli, oyunun üstünde overlay olarak çalışan bir "yol arkadaşı". Önce sahibinin kendi kullanımı için; ileride herkese açılabilir.

**Kullanıcıyla Türkçe konuş.** Kod, değişken adları ve commit mesajları İngilizce olabilir.

**Oturum başında `docs/durum.md`'yi oku** (neredeyiz, kullanıcının kararları, sıradaki işler, ortam notları). Anlamlı bir iş bitince, push'tan önce onu güncelle; bağlam sohbet özetlerinde kaybolmasın diye tek kaynak orası.

## Vizyon
Fiyat aracı ya da craft hesaplayıcı değil: oyuncunun karakterini, hedef build'ini ve eşyalarını bilen, kendiliğinden konuşan bir asistan.
- "Bu eşya senin build'ine gider" / "bunu sat, ~3 Divine eder" uyarıları
- Build geliştirme önerileri (level atlayınca, yeni eşya gelince)
- Adım adım craft koçu
- Build'e özel loot filter üretimi

**Rakip:** 9SKY Overlay (ücretsiz, Türkçe) Ctrl+C eşya kontrolü, fiyat, build takibi ve loot filter araçlarını zaten kural tabanlı yapıyor; yapay zekası yok. Farkımız akıl yürütme ve açıklama katmanı — ayrıntı `docs/faz0-bulgular.md`.

## Geliştirme düzeni
- Kullanıcının bilgisayarında geliştirme ortamı **yok**. Kod bulutta yazılır, test edilir, push'lanır.
- Uygulama kullanıcının **Windows** bilgisayarında çalışır. Her push'ta GitHub Actions (windows-latest) kurulum dosyası/portable exe üretir ve artifact olarak yükler; kullanıcı oradan indirir.
- Oyunun gerçek verisi bulutta yok → `fixtures/` altındaki örneklerle test et. Yeni örnek gerekirse kullanıcıdan iste.

## Teknik yığın
- Electron + TypeScript (overlay penceresi, global kısayol, pano, dosya izleme). Build: electron-builder.
- Testler: Vitest, fixture tabanlı.
- Yapay zeka: Claude API (`@anthropic-ai/sdk`). API anahtarı kullanıcının bilgisayarında, uygulama ayarlarında saklanır; **asla repo'ya girmez**. Sık ve ucuz çağrılar için küçük model, derin build analizi için büyük model.

## Veri kaynakları
Ayrıntılar: `docs/faz0-bulgular.md`. Kısaca:
- Client.txt (tail): bölge, level, ölüm, trade fısıltıları, aktif build planı
- Build Planner `*.build` JSON: hedef build (resmi şema)
- Pano (Ctrl+C, kullanıcı tetikler): eşya metni
- trade2 API + poe.ninja PoE2 + Currency Exchange CDN: fiyatlar
- Resmi OAuth API: yeni başvuru kapalı; kullanma, ileride açılırsa ekle
- Çanta/stash: API yok

## GGG kuralları — kesin çizgiler
- Oyun belleğini okuma, istemciye müdahale, otomatik tuş/makro **yok**. Bir kullanıcı tuşu = en fazla bir aksiyon.
- Ekran ve pano okuması yalnızca kullanıcının tuşuna basmasıyla, basış başına bir kez.
- Log okuma: kullanıcı neyin okunduğunu görebilmeli (ayarlarda/arayüzde açıkça göster).
- HTTP isteklerinde tanımlanabilir User-Agent; `X-Rate-Limit-*` ve `Retry-After` header'larına uy; 4xx'leri düşük tut.
- Arayüzde: "This product isn't affiliated with or endorsed by Grinding Gear Games in any way."
- Kişisel veri: fixture'larda başka oyuncuların adları anonimleştirildi (`OtherPlayer`); öyle kalsın.

## Yol haritası
- Faz 0: veri erişimi doğrulama + iskelet + ayrıştırıcılar (bu repo'nun başlangıcı)
- Faz 1: overlay + Ctrl+C ile eşya değerlendirme (build'e uygun mu, fiyat, sat/tut/craft)
- Faz 2: build danışmanı + Client.txt tetikleyicileri (level atlama vb.)
  - **Giyili ekipman (kullanıcı isteği, ilk iş):** asistan karakterin şu an giydiğini görmeli. Resmi API kapalı, bellek okumak yasak → kullanıcı karakter panelinde her eşyayı Ctrl+C + kısayol ile "giyili" olarak kaydeder (ayrı kısayol ya da Eşya sekmesinde "Giydiğim olarak kaydet"; yüzük/silah setleri için slot seçimi). Karakter başına `userData` içinde saklanır, yeni kayıt eskisinin yerini alır. Overlay'de slot slot "giyili vs hedef" tablosu; MCP'ye `ekipmanim` aracı ve `son_esya`'da "giyili olana göre daha iyi mi" kıyası.
- Faz 3: adım adım craft koçu
- Faz 4: build'e özel loot filter, ekran görüntüsüyle stash tarama
