# Pano (Ctrl+C) eşya örnekleri

Oyunda eşyanın üzerinde **Ctrl+C** (normal) ve **Ctrl+Alt+C** (gelişmiş: mod adları, tier, aralıklar) ile kopyalanan metinler buraya `.txt` olarak eklenir.

## ⚠️ `synthetic-*.txt` dosyaları GERÇEK DEĞİL
`synthetic-` ile başlayan tüm dosyalar, PoE2 Ctrl+C biçimine dair genel bilgiden **elle yazılmış** örneklerdir. Oyundan kopyalanmadılar; mod değerleri, isimler ve bölüm sıraları gerçeğinden farklı olabilir. Ayrıştırıcı (`src/core/item/parser.ts`) bu yüzden **geçici (provisional)** kabul edilir.

Gerçek örnekler geldiğinde `real-<tür>.txt` adıyla eklenecek ve testler onlara göre düzeltilecek.

## Sentetik örnek notları
- `synthetic-rare-body-corruption-enhancement.txt`: kullanıcının 2026-12-20'de bildirdiği durumu taklit eder — corrupted rare zırhta tek satırlık, açıklamasız bir corruption satırı (`20% increased Evasion Rating`) ana prefix/suffix bloğundan **önce**, kendi bölümünde. Gerçek metin geldiğinde `real-` dosyasıyla değiştirilmeli.

## Kullanıcıdan istenen gerçek örnekler
Her biri için hem Ctrl+C hem Ctrl+Alt+C (ayrı dosya: `real-<tür>.txt`, `real-<tür>-advanced.txt`):
1. Rare silah (tercihen rune/soket takılı, quality'li)
2. Rare zırh parçası (body armour / helmet; rune takılı)
3. Rare yüzük veya amulet
4. Unique eşya (flavour text'li)
5. Magic eşya
6. Tanımlanmamış (Unidentified) rare
7. Corrupted eşya
8. Currency yığını (ör. Exalted Orb)
9. Skill gem ve support gem
10. Waystone
11. Jewel ve rune/soul core (soket eşyası)
12. Charm veya flask
