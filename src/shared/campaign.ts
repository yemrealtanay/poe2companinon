// PoE 2 1.0 — https://goffmeta.com/poe-2/guides/campaign-permanent-rewards
// The scene identifies a location, never quest completion.
const book = '+2 silah seti pasif puanı';
export const guide = new Map<string,string>([
  ['clearfell','Beira’yı yen · +%10 soğuk direnci'],
  ['hunting grounds','Crowbell’i yen · '+book],
  ['freythorn','Ritüelleri tamamla ve King in the Mists’i yen · +30 Spirit'],
  ['ogham farmlands','Una’nın lavtasını bul ve teslim et · '+book],
  ['ogham manor','Candlemass’i yen · +20 maksimum Life'],
  ['keth','Kabala’yı yen · '+book],
  ['valley of the titans','İki relik parçasını sunağa yerleştir · +1 Charm yuvası ve Charm bonusu seçimi'],
  ['deshar','The Final Letter görevindeki mektubu teslim et · '+book],
  ['spires of deshar','Sisters of Garukhan sunağına dokun · +%10 yıldırım direnci'],
  ['jungle ruins','Mighty Silverfist’i yen · '+book],
  ['venom crypts','Venom Draught görevini tamamla · sersemleme eşiği, element eşiği veya mana yenilenmesi'],
  ['azak bog','Ignagduk’u yen · +30 Spirit'],
  ["jiquani's machinarium",'Blackjaw’ı yen · +%10 ateş direnci'],
  ['aggorat','Blood Sacrifice sunağını kullan · '+book],
  ['isle of kin','Blind Beast’i yen · '+book],
  ['eye of hinekora','Silent Hall’u keşfet · +%5 maksimum Mana. Tribal Medicine · savunma bonusu seç'],
  ['trial of the ancestors','Hinekora’nın sınavını tamamla · '+book],
  ['abandoned prison','Goddess of Justice · flask yenileme bonusu seç'],
  ['halls of the dead','Tawhoa, Tasalio ve Ngamahu sınavları · her birinde +5 nitelik veya +%5 direnç seç'],
  ['cisterns','Restoring the Supply için Mysterious Vial’ı bul · +%5 maksimum Life'],
  ['grand arena','Dear Veronica için Thrax’ı yen · '+book],
  ['blighted crypt','The Blighted’ı yen ve Gemcrust Skull’u kullan · +40 Spirit'],
  ['den of pleasure','Pleasure and Pain için Armando’yu yen · '+book],
  ["oriana's dream",'Oriana, the Fractured’ı yen · '+book],
  ['nexus of nightmare','The Beast’i yen · '+book],
]);
export function campaign(zone?: string):string | undefined {
  return guide.get(zone?.trim().toLowerCase().replace(/^the /,'').replaceAll('’',"'") ?? '');
}
