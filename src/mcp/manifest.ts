import { REVIEW_INSTRUCTIONS } from '../core/ai/context';

/** Tools the extension exposes; kept in one place for the server, the manifest and tests. */
export const MCP_TOOLS = [
  { name: 'oyun_durumu', description: 'Karakterin anlık durumu, lig ve hedef build özeti.' },
  { name: 'hedef_build', description: 'Build Planner’daki hedef build: skill’ler ve her slot için hedef eşya.' },
  { name: 'son_esya', description: 'En son kopyalanan eşya, build uyumu ve fiyat sonucu.' },
  { name: 'esya_gecmisi', description: 'Bu oturumda kopyalanan eşyaların listesi.' },
  { name: 'fiyat_sorgula', description: 'poe.ninja veya resmi trade sitesinde tek fiyat sorgusu.' },
] as const;

export const REVIEW_PROMPT_TEXT = `${REVIEW_INSTRUCTIONS}

Önce son_esya aracıyla eşyayı ve build uyumunu al. Fiyat sonucu yoksa fiyat_sorgula ile bir kez bak. Gerekirse hedef_build ile tüm build’i incele. Sonra önerini yaz.`;

/** manifest.json for the .mcpb bundle (MCPB manifest_version 0.3). */
export function buildManifest(version: string): Record<string, unknown> {
  return {
    manifest_version: '0.3',
    name: 'poe2-companion',
    display_name: 'PoE2 Companion',
    version,
    description: 'Path of Exile 2 yol arkadaşı: karakterin, hedef build’in ve kopyaladığın eşyalar Claude sohbetinde.',
    long_description:
      'PoE2 Companion masaüstü uygulamasının Claude Desktop eklentisi. Uygulama açıkken Claude; karakterini (Client.txt), oyundaki Build Planner hedef build’ini ve oyunda Ctrl+C ile kopyalayıp eşya kısayoluyla yakaladığın eşyaları görür, istersen fiyatına bakar. API anahtarı gerekmez; yorumu kendi Claude aboneliğin yapar. Eklenti yalnızca bu bilgisayardaki uygulamayla (127.0.0.1) konuşur.\n\nThis product isn\'t affiliated with or endorsed by Grinding Gear Games in any way.',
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
    ],
    keywords: ['path of exile 2', 'poe2', 'game', 'build', 'items'],
    license: 'UNLICENSED',
    compatibility: { platforms: ['win32', 'darwin', 'linux'], runtimes: { node: '>=18.0.0' } },
    privacy_policies: [],
  };
}
