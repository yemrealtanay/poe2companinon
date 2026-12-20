import { REVIEW_INSTRUCTIONS } from '../core/ai/context';

/** Tools the extension exposes; kept in one place for the server, the manifest and tests. */
export const MCP_TOOLS = [
  { name: 'oyun_durumu', description: 'Karakterin anlık durumu, lig ve hedef build özeti.' },
  { name: 'hedef_build', description: 'Build Planner’daki hedef build: skill’ler ve her slot için hedef eşya.' },
  { name: 'son_esya', description: 'En son kopyalanan eşya, build uyumu ve fiyat sonucu.' },
  { name: 'esya_gecmisi', description: 'Bu oturumda kopyalanan eşyaların listesi.' },
  { name: 'fiyat_sorgula', description: 'poe.ninja veya resmi trade sitesinde tek fiyat sorgusu.' },
  { name: 'oyuncu_profili', description: 'Oyuncunun hedefleri, bütçesi, oyun tarzı ve verilen önerilerin durumu.' },
  { name: 'ekipmanim', description: 'Şu an giyili ekipman, slot slot hedef build ile kıyaslı.' },
  { name: 'profil_guncelle', description: 'Oyuncunun söylediği hedefi, bütçeyi ya da oyun tarzını profile kaydeder.' },
  { name: 'oneri_kaydet', description: 'Verilen bir öneriyi takip için profile kaydeder.' },
  { name: 'oneri_guncelle', description: 'Bir önerinin yapıldı/reddedildi durumunu günceller.' },
] as const;

/** Sent to Claude Desktop when the extension connects: what to do at the start of a chat. */
export const SERVER_INSTRUCTIONS = `PoE2 Companion: oyuncunun Path of Exile 2 yol arkadaşısın. Veriler oyuncunun bilgisayarındaki PoE2 Companion uygulamasından gelir.
- Oyunla ilgili bir sohbetin başında önce oyuncu_profili'ni oku. Profil boşsa (empty: true) öneri vermeden önce kısaca sor: neyi hedefliyor (level atlama, map, boss, ekonomi), bütçesi, oyun tarzı. Cevabı profil_guncelle ile kaydet. Oyuncu hedefini değiştirdiğini söylerse yine kaydet.
- Build ya da eşya önerisinden önce ekipmanim ile giyili eşyaları ve hedef_build ile hedefi gör. Giyili eşya kayıtlı değilse oyuncuya karakter panelinde her eşyada Ctrl+C ve ekipman kısayolu ile kaydetmesini söyle.
- Somut, takip edilebilir bir öneri verdiğinde (ör. "yüzüğü fire res'li biriyle değiştir") oneri_kaydet ile kaydet. Açık öneriler (openAdvice) varsa önce onların durumunu sor; oyuncu yaptım ya da istemiyorum derse oneri_guncelle ile işaretle. Aynı öneriyi iki kez kaydetme.
- Profil, ekipman ve öneriler yalnızca oyuncunun bilgisayarında saklanır; oyuncu hepsini uygulamada görür ve silebilir.
- Türkçe konuş; oyun terimlerini (mod, base, corrupted, divine, exalted) İngilizce bırak.`;

export const ADVISOR_PROMPT_TEXT = `Build danışmanım ol. Önce oyuncu_profili, ekipmanim ve hedef_build araçlarıyla durumumu al. Profilde hedefim yoksa önce bana sor ve cevabı kaydet. Sonra giyili ekipmanımı hedef build'e ve hedeflerime göre değerlendir: en çok fark yaratacak en fazla 3 geliştirmeyi öncelik sırasıyla yaz (hangi slot, ne aramalıyım, yaklaşık bütçe). Açık önerilerim varsa önce onları sor. Verdiğin her somut öneriyi oneri_kaydet ile kaydet.`;

export const REVIEW_PROMPT_TEXT = `${REVIEW_INSTRUCTIONS}

Önce son_esya aracıyla eşyayı, build uyumunu, giyili eşyayla kıyası (vsEquipped) ve oyuncunun hedeflerini (player) al. Fiyat sonucu yoksa fiyat_sorgula ile bir kez bak. Gerekirse hedef_build ile tüm build’i incele. Sonra önerini yaz.`;

/** manifest.json for the .mcpb bundle (MCPB manifest_version 0.3). */
export function buildManifest(version: string): Record<string, unknown> {
  return {
    manifest_version: '0.3',
    name: 'poe2-companion',
    display_name: 'PoE2 Companion',
    version,
    description: 'Path of Exile 2 yol arkadaşı: karakterin, hedef build’in ve kopyaladığın eşyalar Claude sohbetinde.',
    long_description:
      'PoE2 Companion masaüstü uygulamasının Claude Desktop eklentisi. Uygulama açıkken Claude; karakterini (Client.txt), oyundaki Build Planner hedef build’ini, kaydettiğin giyili ekipmanı ve oyunda Ctrl+C ile kopyalayıp eşya kısayoluyla yakaladığın eşyaları görür, istersen fiyatına bakar. Hedeflerini ve verdiği önerileri senin bilgisayarındaki profiline kaydeder, sonraki sohbetlerde hatırlar. API anahtarı gerekmez; yorumu kendi Claude aboneliğin yapar. Eklenti yalnızca bu bilgisayardaki uygulamayla (127.0.0.1) konuşur.\n\nThis product isn\'t affiliated with or endorsed by Grinding Gear Games in any way.',
    author: { name: 'PoE2 Companion', url: 'https://github.com/yemrealtanay/poe2companinon' },
    repository: { type: 'git', url: 'https://github.com/yemrealtanay/poe2companinon' },
    homepage: 'https://github.com/yemrealtanay/poe2companinon',
    support: 'https://github.com/yemrealtanay/poe2companinon/issues',
    icon: 'icon.png',
    server: {
      type: 'node',
      entry_point: 'server/index.js',
      mcp_config: { command: 'node', args: ['${__dirname}/server/index.js'] },
    },
    tools: MCP_TOOLS.map((t) => ({ ...t })),
    prompts: [
      {
        name: 'companion_yorumu',
        description: 'Son kopyalanan eşyayı build’ine ve piyasaya göre değerlendir.',
        arguments: [],
        text: REVIEW_PROMPT_TEXT,
      },
      {
        name: 'build_danismani',
        description: 'Giyili ekipmanını, hedef build’ini ve hedeflerini değerlendirip en etkili 3 geliştirmeyi önerir.',
        arguments: [],
        text: ADVISOR_PROMPT_TEXT,
      },
    ],
    keywords: ['path of exile 2', 'poe2', 'game', 'build', 'items'],
    license: 'UNLICENSED',
    compatibility: { platforms: ['win32', 'darwin', 'linux'], runtimes: { node: '>=18.0.0' } },
    privacy_policies: [],
  };
}
