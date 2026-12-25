# Değişiklikler

Sürüm numaraları [semver](https://semver.org/lang/tr/) kuralına uyar: `0.MINOR.PATCH` — yeni özellik MINOR'u, yalnızca düzeltme PATCH'i artırır. Her sürüm bir `vX.Y.Z` tag'i ile GitHub Release olarak yayınlanır; release notları bu dosyadan alınır.

## [Yayınlanmadı]

## [0.13.1] - 2026-12-25

### Early Access · Windowed capture / Pencereli mod
- Ödüller ve Temple, önizleme boşsa Windows üzerinden yalnızca oyun penceresini tekrar okumayı dener. Sonuç ekran kartına ve görüntü moduna bağlıdır. Ödüller sekmesinden PNG veya JPEG de açabilirsin.
- If capture fails or returns a blank image, Rewards and Temple try a Windows client-area capture. Results vary by renderer and display mode. You can also open a PNG or JPEG in Rewards.

## [0.13.0] - 2026-12-25

### Early Access · Temple History
- Temple geçmişinde lig başına son 30 farklı taramayı karşılaştır. Eklenen ve kaybolan odaları, bağlantıları, görünen II ve III kademelerini ve desteklenen bonusları incele. Bonuslar Windows metin tanıma ile yerelde okunur. Görüntü saklanmaz.
- Compare up to 30 distinct scans per league. Track room and link changes, visible tier II and III markers, and supported modifiers. Bonus detection uses local Windows OCR. No screenshots are stored.

## [0.12.1] - 2026-12-25

### Early Access · Temple Planner
- Kart paneli açıkken küçük Temple haritasının bulunamaması düzeltildi. Soldaki kartlar artık otomatik taranır. Öneri almadan önce listeyi kontrol et.
- Fixed map detection with the Temple card panel open. Visible cards on the left are scanned automatically. Check the list before requesting suggestions.

## [0.12.0] - 2026-12-25

### Early Access · Temple Planner
- Temple sekmesinde oyun penceresini tara veya ekran görüntüsü aç. Odaları ve bağlantıları kontrol et. Kart simgelerini çerçevele ya da elle ekle. Tek hamle için üçe kadar öneriyi haritada karşılaştır. Kart tanıma deneysel. Kademe ve yön koşullarını oyunda doğrula.
- Scan the game window or open a screenshot in Temple. Review rooms and connections, select card icons or add them manually, then compare up to three alternatives for one move. Card recognition is experimental. Verify tiers and directions in game. Images stay on your device.

## [0.11.0] - 2026-12-24

### Early Access · Rewards / Ödüller
- Enable local scans under Rewards and press F9 on a reward window. Rank supported drops by estimated Chaos, Divine or Chaos per 1,000 Tribute. Check stack counts and tiers. Add priced gear with Ctrl+C and F8. No AI or screenshot uploads.
- Ödüller’den yerel taramayı aç, ödül penceresinde F9’a bas. Adet ve kademeleri doğrula. Chaos, Divine ve 1.000 Tribute başına değeri karşılaştır. Ekipmanı Ctrl+C ve F8 ile ekle. AI anahtarı gerekmez, görüntü yüklenmez.

## [0.10.0] - 2026-12-24

### Early Access · Companion
- Equipment accepts local game .build targets and PoE2 character or Companion JSON. Preview before applying. Export gear without notes or keys. No Path of Building installation or account connection required.
- Loot decisions combine gear comparisons, build targets and asking prices. Track decisions per character. Defence considers up to three swaps. Death Detective compares recorded resistances for the last 20 live deaths, without claiming a cause.
- Craft Lab filters candidate groups by base and item level. Compare two independent routes using assumed rates or observed results. These are not official odds. Optional AI reviews can use the selected target, scenario and recent decisions.
- Ekipman’dan .build hedef planı ve karakter JSON’u aktarabilir, ekipmanı dışa aktarabilirsin. PoB kurulumu gerekmez. Hesap bağlantısı henüz yok.
- Eşya kararlarını takip et, Savunma’da üç parçaya kadar kıyasla, Durum’da son 20 ölümdeki direnç açıklarını incele. Ölüm nedeni bilinmiyor.
- Craft Lab’de taban ve seviyeye göre mod seç, varsayım veya kendi denemelerinle iki rotayı karşılaştır. İsteğe bağlı AI yorumuna hedef ve karar geçmişi ekle.

## [0.9.10] - 2026-12-24

### Early Access
- Campaign sekmesinde 25 bölgenin kalıcı ödüllerini inceleyebilirsin. Eşya fiyatlarına kur varsa Chaos karşılığı eklendi. Seviye, karakterin Client.txt içindeki son seviye kaydından geri yüklenir.
- Browse 25 areas in Campaign. Item prices include Chaos equivalents when rates are available. Character level is restored from the last matching level-up in Client.txt.

## [0.9.9] - 2026-12-24

### Trade · Count
- Quick price and custom searches require all selected filters by default. No matches means zero results. For partial matches, enable Count in Trade filters and choose the minimum number of matching mods.
- Hızlı fiyat ve özel arama artık kendiliğinden Count kullanmıyor. Kısmi eşleşme için Trade filtrelerinde Count’u açıp en az kaç modun tutması gerektiğini seç.

## [0.9.8] - 2026-12-24

### PoE2 Companion · Early Access
- Auto follows the game’s selected league. Pick a manual league in Item, Defence, Market or Settings. Rare items use category and Instant Buyout and In Person by default. Exact base and instant-only searches are optional.
- Otomatik lig oyun ayarını izler. Eşya, Savunma, Market veya Ayarlar’dan elle değiştirebilirsin. Rare eşyalarda varsayılan arama kategori ve Instant Buyout and In Person kullanır. Tam taban ve yalnızca anında satın alma isteğe bağlı.
- Use Feedback in the overlay to report a pricing mismatch, missing campaign reward or translation issue. Reports open on GitHub for review before submission.
- Geri bildirim düğmesinden hatalı fiyat, eksik bölge ipucu veya çeviri sorunu bildirebilirsin. Formu sen gönderene kadar hiçbir bilgi paylaşılmaz.

### English (Beta) / Türkçe
- Open Ayarlar → Language / Dil and choose English. The overlay remembers your language. Some messages and older release notes remain in Turkish.
- The download page supports both English and Turkish.
- Ayarlar → Language / Dil üzerinden İngilizce veya Türkçe seçebilirsin. İngilizce arayüz beta aşamasında. Bazı dinamik mesajlar ve eski sürüm notları Türkçe kalabilir.
- Dil tercihi oyun içi metinleri değiştirmez. Bölge ve eşya tanıma İngilizce oyun istemcisi içindir.

## [0.9.7] - 2026-12-24

### Trade ve Campaign
- Ctrl+C sonrası eşya kısayolu F8 oldu. Eski Alt+D ayarı taşınır, diğer seçimler korunur.
- Eşya → Trade filtreleri bölümünde modları seç, her biri için min ve max gir. Fiyatı Divine, Exalted veya Chaos ile sınırla. Filtrelerle ara düğmesi koşulları gevşetmez.
- Rune katkıları kapalı başlar. Total Life satırında kaynakları seçebilir ve toplamdan bağımsız bir alt sınır yazabilirsin.
- İngilizce Client.txt bölge adlarıyla 25 campaign bölgesinde kalıcı ödül ipuçları. Görev tamamlama durumu okunmaz.

## [0.9.0] - 2026-12-22

### Upgrade Finder
- Savunma sekmesinde bütçeni ve hedefini seç. En büyük direnç açığını azalt, tüm açıkları kapat veya seçtiğin savunmayı artır. Kilitli yuvalar ve unique eşyalar dışarıda kalır.
- Trade’de aç ile ilgili lig, eşya sınıfı, fiyat tavanı, seviye biliniyorsa seviye sınırı ve korunacak değerler tek tıkla yüklenir. Div veya ex olarak girilen bütçe kendi para biriminde aranır.
- İlk üç farklı aramayı isteğe bağlı karşılaştır. Her aramada en ucuz beş ilanın mevcut değerlerini kontrol et, kazançları ve kalan bütçeyi gör. Fiyat ve filtreler değişebilir. Satın almadan önce gereksinimleri ve build modlarını doğrula.

### Düzeltmeler
- Trade hız sınırlarında kısa ve uzun zaman aralıkları ayrı izlenir. Uzun dönem sayacı kısa aramaları gereksiz yere geciktirmez.
- Trade’in hem metin hem açıklamalı nesne biçiminde gönderdiği modlar fiyat karşılaştırmasında okunur. Maksimum kaliteyle eşleşse bile mevcut savunması hedefin altında kalan ilan önerilmez.

## [0.8.0] - 2026-12-22

### Karakter savunması
- Savunma sekmesinde kayıtlı parçaların can, ES, Evasion, zırh, direnç, kritik hasar bonusu azaltma ve sabit stun eşiği katkılarını incele.
- Karakter panelinden sınır öncesi dirençlerini ve kendi sınırlarını gir. Açıklarını, yedeklerini ve sınırı tamamlamanın 1.000 ham hasar üzerindeki etkisini gör. Bilinmeyen değerler sıfır sayılmaz.

- Kaçınamadığın tek element vuruşunda can ve ES havuzundan ne kalacağını direnç bazında hesapla.

### Bütçeye göre yükseltme
- Değiştirmek istemediğin yuvaları sabitle.
- Div veya ex bütçesi belirle ve ikinci önceliğini seç. Hangi yuvada aramaya başlayabileceğini ve yeni parçanın karşılaması gereken dirençleri gör.
- Son kopyaladığın ekipmanlar arasından tekli ve ikili değişimleri karşılaştır. İlan fiyatını gir veya mevcutsa yakın ilan medyanını kullan. Düşen eşyan için 0 girebilirsin.
- İki yüzük yuvası ayrı değerlendirilir. Kaybedilen build modları, nitelik, Spirit ve direnç açıkları işaretlenir. Uygun olduğunda daha ekonomik seçenek ve kalan bütçe de gösterilir.

## [0.7.0] - 2026-12-22

### Fiyat ve satış
- Rare ve unique eşyalarda en ucuz ilanlar arasından aynı explicit modlara ve yakın değerlere sahip örnekleri ayır. En az beş yakın örnek ve yeterince dar dağılım varsa rekabetçi, orta ve beklemeye uygun üç başlangıç fiyatı gör. Gerçekleşmiş satış verisi kullanılmaz.
- Aramaya sığmayan modlar artık gösteriliyor. Divine dışındaki ana para birimleri için kur dönüşümü düzeltildi.

### ChatGPT ve OpenAI
- Eşya ekranından build uyumu, ekipman kıyası ve fiyat özetini önizleyip ChatGPT’ye kopyala. Bu işlem için API anahtarı gerekmez.
- Uygulama içi yorum için Ayarlar’dan OpenAI GPT-5 mini veya Claude seç. Önce modeli kaydet, ardından kendi API anahtarını gir. Anahtarlar ayrı şifrelenir. API kullanımı sağlayıcı tarafından ücretlendirilebilir.

### Craft simülatörü
- Craft koçunda bütçe, birim fiyat, adet ve ek giderlerle kaç deneme yapabileceğini gör. Fiyatı elle gir veya Market’ten al.
- Kendi başarı şansını girersen bağımsız denemelerde en az bir başarı olasılığını, ortalama maliyeti ve hazır eşya ile farkı hesapla. Olasılık oyun verisinden alınmaz.

## [0.4.0] - 2026-12-22

### Eşya değerlendirmesi
- Fiyat hesabında tanınan her satıcının en ucuz çevrilebilir ilanı bir kez sayılır. En az beş örnekte ortadaki %50 için fiyat aralığı gösterilir. Eksik kurlar, eşleşmeyen modlar, az örnek ve sıra dışı fiyat farkları işaretlenir.
- Craft koçu hibrit modların satırlarını birlikte sayar. Belirsiz modlarda gelişmiş kopya ister, tek tarafta boş yer kaldığında uyarır ve kilitli modları silme adaylarından çıkarır.
- Build kıyasında aynı satır iki kez kullanılmaz. Eşit puanlı hedefler arasında sayısal yakınlık dikkate alınır. Hedefle ilk değer farkları gösterilir.

## [0.3.0] - 2026-12-20

### Eklendi
- **Seviye atlama hatırlatması**: karakter seviye atlayınca overlay'in üstünde bir kart açılır: o seviyede Build Planner planında yeni skill / support, planda biten gem'ler, pasif puan değişimi ve değişen ekipman slotları (giydiğin eşya ve hedef modlarının kaçına uyduğu dahil) ile açık önerilerin. **Tamam** ile kapanır; mini şeritte "Lv N: yeni" rozeti görünür. Plan o seviyede değişmiyorsa kart yalnızca açık önerilerini ve her 5 seviyede bir hatırlatır. Yapay zeka kullanmaz, yeni bir şey okumaz (zaten okunan Client.txt ve Build Planner). Ayarlar'dan kapatılır.
- **Craft koçu (ilk sürüm)**: Eşya sekmesinde yeni "Craft koçu" bölümü. Eşyanın durumuna bakıp (normal / magic / rare / unique / bozulmuş / tanımlanmamış) sıradaki adımı söyler: boş ön ek / son ek yerleri (Ctrl+Alt+C ile), hedef build'de eksik ve fazla modlar, düşük gelen değerler, kilitli (fractured) modlar; her adım güvenli / rastgele / geri alınamaz diye işaretli. Currency'yi sen kullanırsın, ardından eşyayı tekrar kopyalarsın; plan yeni duruma göre yenilenir. Kural tabanlı, yapay zekasız; Claude Desktop'taki `son_esya` aracı da aynı planı döndürür, böylece Claude craft koçluğu yapabilir. Orb davranışı yamalarla değişebilir; gerçek eşyalarla denenip geri bildirimle iyileştirilecek.

### İyileştirme
- **Performans**: çok eşya kopyalarken ya da giyili eşyaları doldururken oluşan takılma azaltıldı. Fiyat sorguları artık en yeni eşya önce sıralanır (eskiden en eskisi önce gidiyordu, son kopyalanan en son fiyatlanıyordu); art arda kopyalanan eski eşyalar "Atlandı" olur, açınca ya da "Fiyata bak" ile fiyatlanır. Overlay güncellemeleri birleştirilir, gizliyken gönderilmez, değişmeyen arayüz yeniden çizilmez; profil dosyası art arda yazılmak yerine birleştirilir; giyili eşyaların metni her seferinde yeniden ayrıştırılmaz.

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
