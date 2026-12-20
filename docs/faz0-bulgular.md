# Faz 0 — Veri erişimi bulguları (2026-12-20)

Asistanın "gözleri" hangi kaynaklardan ne görebilir? Hepsi bu tarihte doğrulandı.

## Özet tablo

| Kaynak | Ne verir | Durum |
|---|---|---|
| Client.txt (oyun logu) | Bölge girişi, level atlama, ölüm, tanımlanan eşya sayısı, trade fısıltıları (eşya + fiyat + stash yeri), trade kabul/iptal, AFK, bölgeye giren/çıkan oyuncu, build planner yüklemesi | ✅ Çalışıyor, örnekler `fixtures/client-log/` |
| Build Planner dosyaları (`*.build`) | Hedef build: pasifler (level aralığı, silah seti), skill + support'lar, slot önerileri, ascendancy | ✅ Düz JSON, resmi şeması var, örnekler `fixtures/build-planner/` |
| Pano (Ctrl+C) | Eşyanın tam metni (base, modlar, ilvl, gereksinimler) | ✅ Kullanıcı tuşa basınca; örnekler henüz toplanmadı |
| trade2 API | Lig listesi, stat listesi, eşya arama/fiyat | ✅ Herkese açık (`/api/trade2/data/leagues`, `/data/stats`) |
| poe.ninja PoE2 | Currency/eşya fiyatları, lig listesi | ✅ `poe.ninja/poe2/api/data/index-state`, `poe.ninja/poe2/api/economy/exchange/current/overview?league=…&type=Currency` |
| Currency Exchange CDN | Saatlik currency exchange verisi | ✅ `web.poecdn.com/api/currency-exchange/poe2[/<id>]` (auth yok) |
| Resmi OAuth API | Karakter: ekipman, skill'ler, pasifler, jewel'ler | ⚠️ PoE2 için var **ama GGG şu an yeni uygulama başvurusu kabul etmiyor** |
| Çanta (inventory) | — | ❌ PoE2 karakter endpoint'i giyili olmayan eşyaları vermiyor (3.27.0'dan beri) |
| Stash | — | ❌ Stash ve public stash endpoint'leri PoE1'e özel |

## Client.txt
- Konum (bu makinede): `D:\SteamLibrary\steamapps\common\Path of Exile 2\logs\Client.txt` — Steam kütüphanesine göre değişir; uygulama `libraryfolders.vdf` ile ya da ayarlardan bulmalı.
- Satır formatı: `YYYY/MM/DD HH:MM:SS <ms> <hash> [LEVEL Client <pid>] <mesaj>`
- Faydalı mesajlar:
  - `Generating level 65 area "HideoutFelled" with seed 1` → bölge + alan seviyesi
  - `[SCENE] Set Source [Felled Hideout]` → bölgenin okunur adı
  - `: Aiculiccius (Witchhunter) is now level 85` → level atlama (karakter adı + class)
  - `: Aiculiccius has been slain.` → ölüm
  - `: 5 Items identified` → tanımlama
  - `@From X: Hi, I would like to buy your <eşya>, <base> listed for <n> <currency> in <lig> (stash tab "<sekme>"; position: left N, top N)` → satış talebi
  - `: Trade accepted.` / `: Trade cancelled.`
  - `: AFK mode is now ON/OFF.`
  - `[BuildPlanner] Successfully loaded build 'file:…/BuildPlanner/<dosya>.build'` → **aktif build planı**
- Gürültü çok fazla (WARN/DEBUG satırları). Dosya ~30 MB; uygulama sondan okumalı (tail).
- Global chat RMT spam'i de logda var; filtrelenmeli.

## Build Planner (`*.build`)
- Konum: `Documents\My Games\Path of Exile 2\BuildPlanner\` (bu makinede OneDrive altında: `OneDrive\Belgeler\My Games\…`).
- Resmi şema: https://www.pathofexile.com/developer/docs/game#buildplanner
  - `Build`: `name`, `author?`, `link?`, `description?`, `ascendancy?`, `passives[]`, `skills[]`, `inventory_slots[]`
  - `BuildPassive`: `id` (örn. `strength89`), `level_interval?` (sayı ya da [min,max]), `weapon_set?` (0–2), `additional_text?`
  - `BuildSkill`: `id` (BaseItemTypes yolu), `level_interval?`, `additional_text?`, `support_skills[]`
  - `BuildInventorySlot`: `inventory_id` (örn. `Weapon1`, `Ring1`), `slot_x?`, `slot_y?`, `level_interval?`, `unique_name?`, `additional_text?`
- Kullanıcının dosyaları "9SKY Overlay" ile üretilmiş (06 = "İlk haritalar, seviye 76–100"). Aşağıya bkz.

## En yakın rakip: 9SKY Overlay (Ninth Sky Games)
https://ninthskygames.com/en/poe2/overlay — ücretsiz, Windows, Türkçe arayüzlü. Kullanıcı şu an bunu kullanıyor.
- Yapabildikleri (üreticinin beyanı): Ctrl+C ile eşyayı build'in o slot için hedefleriyle karşılaştırma ve giyili eşyayla kıyas, fiyat tahmini + trade ilanları, rehber build'leri akt akt takip (level/bölge Client.txt'den), PoB/pobb.in/maxroll/poe.ninja import'u ve oyunun Build Planner'ına gönderme, trade penceresi, loot filter araçları, craft simülatörü, regex üretici, waystone kontrolü.
- Veri kaynakları: Client.txt + pano. Bellek okuma yok, ekran okuma yok.
- **Yapay zeka yok**: öneriler ve fiyat seçimi kural tabanlı.
- Kaynak kodu sayfalarda yayımlanmamış (açık kaynak olduğu doğrulanamadı).

**Sonuç — farkımız ne olmalı:** "Eşya build'e uyar mı + fiyatı" özelliğini 9SKY zaten kural tabanlı yapıyor. Bizim değerimiz **akıl yürütme**: neden uyduğunu/uymadığını açıklamak, takası tartmak ("bu yüzük hasarı artırır ama resist açığını büyütür, önce şunu çöz"), soru sorulabilen sohbet, kendiliğinden öneri, build'i oyuncunun gidişatına göre uyarlamak, craft'ta durum değerlendiren koçluk. Kural tabanlı kısımları (eşya ayrıştırma, fiyat) sağlam ama sade tut; emeği yapay zeka katmanına harca.

## GGG kuralları (developer docs, Third-Party Policy)
- Ekran/pano okuma: **tuşa basma başına bir kez**, kullanıcı tetiklemeli.
- Log okuma: kullanıcı verinin ne için kullanıldığını bildiği sürece serbest; sürekli tail için açık yasak yok (gri alan, yaygın araçlar yapıyor). Uygulama ne okuduğunu açıkça göstermeli.
- Yasak: oyun belleği okuma, oyun istemcisiyle etkileşim, otomatik tuş/makro (bir tuş = bir aksiyon), endpoint reverse-engineering.
- API kullanırken User-Agent: `OAuth {clientId}/{version} (contact: …)`; rate-limit header'larına (`X-Rate-Limit-*`, `Retry-After`) uyulmalı; 4xx sayısını düşük tut.
- Uygulamada şu ifade bulunmalı: "This product isn't affiliated with or endorsed by Grinding Gear Games in any way."

## Faz 0 uygulama notları (2026-12-20)
- poe.ninja yanıtları buluttan kaydedildi (`fixtures/market/ninja-*.json`); şema beklendiği gibi: `core.rates` 1 Divine'ın diğer currency karşılığını, `lines[].primaryValue` Divine cinsinden değeri verir.
- trade2 `data/leagues` buluttaki makineye **403** (`{"error":{"code":6,"message":"Forbidden"}}`) döndü — büyük olasılıkla veri merkezi IP'si engeli. Tekrar denenmedi (4xx'i düşük tut). trade2 testleri şimdilik elle yazılmış (`*.synthetic.json`) yanıtlarla; ev bağlantısından kayıt alınmalı.
- Pano ayrıştırıcısı geçici: yalnızca sentetik örneklerle test edildi (`fixtures/clipboard-items/README.md`).

## Sonuç
Resmi API kapalı olsa da asistanın hedef build'i (Build Planner), anlık durumu (Client.txt), eşyaları (Ctrl+C) ve marketi (trade2 + poe.ninja) görebiliyoruz. Eksik: giyili ekipmanın otomatik okunması → geçici çözüm: kullanıcı giyili eşyalarını Ctrl+C ile bir kez "tanıtır" ya da PoB kodu yapıştırır.
