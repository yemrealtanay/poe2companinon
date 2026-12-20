import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { BridgeClient } from '../core/bridge/client';
import { ADVISOR_PROMPT_TEXT, REVIEW_PROMPT_TEXT, SERVER_INSTRUCTIONS } from './manifest';

/**
 * PoE2 Companion extension for Claude Desktop.
 *
 * Runs inside Claude Desktop (stdio). It holds no game data itself: every tool
 * asks the running PoE2 Companion app through its local bridge (127.0.0.1,
 * token in the app's bridge.json). No API key is involved; the user's Claude
 * subscription does the reasoning.
 */

declare const __APP_VERSION__: string;

export function createServer(bridge = new BridgeClient()): McpServer {
  const server = new McpServer(
    { name: 'poe2-companion', version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0' },
    { instructions: SERVER_INSTRUCTIONS },
  );

  const json = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] });
  const run = async (fn: () => Promise<unknown>) => {
    try {
      return json(await fn());
    } catch (err) {
      return { content: [{ type: 'text' as const, text: (err as Error).message }], isError: true };
    }
  };

  server.registerTool(
    'oyun_durumu',
    {
      title: 'Oyun durumu',
      description:
        'Path of Exile 2 karakterinin anlık durumu (ad, sınıf, seviye, bölge, ölüm sayısı), seçili lig ve yüklü hedef build’in özeti. PoE2 Companion uygulamasının Client.txt okumasından gelir.',
      annotations: { readOnlyHint: true },
    },
    () => run(() => bridge.request('GET', '/v1/state')),
  );

  server.registerTool(
    'hedef_build',
    {
      title: 'Hedef build',
      description:
        'Oyuncunun oyundaki Build Planner’da seçtiği hedef build: ascendancy, karakterin seviyesindeki skill ve support gem’ler, her ekipman slotu için hedef eşya (unique adı, base, modlar).',
      annotations: { readOnlyHint: true },
    },
    () => run(() => bridge.request('GET', '/v1/build')),
  );

  server.registerTool(
    'son_esya',
    {
      title: 'Son eşya',
      description:
        'Oyuncunun en son kopyaladığı eşya (oyunda Ctrl+C, ardından uygulamanın eşya kısayolu): oyundan kopyalanan tam metin, kural tabanlı build uyumu, o slotta giyili eşyayla kural tabanlı kıyas (vsEquipped), oyuncunun hedefleri (player), varsa fiyat sonucu, kural tabanlı craft planı (craft: aşama, boş mod yerleri, hedefte eksik/fazla modlar, sıradaki adımlar; craft koçluğu için bunu temel al ve her adımdan sonra eşyanın tekrar kopyalanmasını iste), karakter ve ilgili build slotları. id verilirse geçmişteki o eşya döner.',
      inputSchema: { id: z.number().int().positive().optional().describe('esya_gecmisi’nden bir eşya id’si; boşsa en son eşya') },
      annotations: { readOnlyHint: true },
    },
    ({ id }) => run(() => bridge.request('GET', `/v1/items/${id ?? 'latest'}`)),
  );

  server.registerTool(
    'esya_gecmisi',
    {
      title: 'Eşya geçmişi',
      description: 'Bu oturumda kopyalanan son eşyaların listesi (id, ad, nadirlik, zaman). Ayrıntı için son_esya ile id ver.',
      annotations: { readOnlyHint: true },
    },
    () => run(() => bridge.request('GET', '/v1/items')),
  );

  server.registerTool(
    'fiyat_sorgula',
    {
      title: 'Fiyat sorgula',
      description:
        'Bir eşyanın piyasa fiyatına bakar: stacklenen eşyalar için poe.ninja, rare/unique/gem için resmi trade sitesinde tek arama (en ucuz 10 ilan). Ağ isteği yapar; aynı eşya için tekrar tekrar çağırma. id boşsa son eşya; esya_metni verilirse o metin fiyatlanır.',
      inputSchema: {
        id: z.number().int().positive().optional().describe('esya_gecmisi’nden eşya id’si'),
        esya_metni: z.string().max(8000).optional().describe('Oyundan Ctrl+C ile kopyalanmış eşya metni'),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    ({ id, esya_metni }) => {
      const body: { id?: number; text?: string } = {};
      if (id !== undefined) body.id = id;
      if (esya_metni) body.text = esya_metni;
      return run(() => bridge.request('POST', '/v1/price', body));
    },
  );

  server.registerTool(
    'oyuncu_profili',
    {
      title: 'Oyuncu profili',
      description:
        'Oyuncunun kendi söylediği hedefler (level atlama, map, boss, ekonomi), odak, bütçe, oyun tarzı, notlar; daha önce verilen öneriler ve durumları (açık / yapıldı / reddedildi). Sohbetin başında oku. empty: true ise oyuncuya hedefini sor ve profil_guncelle ile kaydet.',
      annotations: { readOnlyHint: true },
    },
    () => run(() => bridge.request('GET', '/v1/profile')),
  );

  server.registerTool(
    'ekipmanim',
    {
      title: 'Giyili ekipman',
      description:
        'Karakterin şu an giydiği eşyalar (oyuncunun karakter panelinde Ctrl+C ve ekipman kısayoluyla kaydettikleri), slot slot hedef build’in o slottaki hedefiyle: eşyanın tam metni, hedef modlardan kaçını tuttuğu ve eksikler. Kaydedilmemiş slotlar boş görünür.',
      annotations: { readOnlyHint: true },
    },
    () => run(() => bridge.request('GET', '/v1/equipment')),
  );

  server.registerTool(
    'profil_guncelle',
    {
      title: 'Profili güncelle',
      description:
        'Oyuncunun söylediği hedefleri, odağı, bütçeyi, oyun tarzını ya da notları profiline kaydeder. Yalnızca oyuncunun kendisinin söylediğini kaydet, tahmin yazma. Verilmeyen alanlar değişmez; hedefler verilirse listenin tamamının yerine geçer; null bir alanı temizler.',
      inputSchema: {
        hedefler: z.array(z.string().max(200)).max(10).optional().describe('Hedeflerin tam listesi, ör. ["Arbiter of Ash’i kes", "T15 map’lerde ölmeden koş"]'),
        odak: z.enum(['leveling', 'mapping', 'bossing', 'economy', 'mixed']).nullable().optional().describe('Ana odak'),
        butce: z.string().max(500).nullable().optional().describe('ör. "5 divine", "çok az currency"'),
        oyun_tarzi: z.string().max(500).nullable().optional().describe('ör. "hızlı clear, ölmekten hoşlanmıyor"'),
        notlar: z.string().max(2000).nullable().optional().describe('Oyuncunun hatırlanmasını istediği diğer şeyler'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    ({ hedefler, odak, butce, oyun_tarzi, notlar }) => {
      const body: Record<string, unknown> = {};
      if (hedefler !== undefined) body['goals'] = hedefler;
      if (odak !== undefined) body['focus'] = odak;
      if (butce !== undefined) body['budget'] = butce;
      if (oyun_tarzi !== undefined) body['playstyle'] = oyun_tarzi;
      if (notlar !== undefined) body['notes'] = notlar;
      return run(() => bridge.request('POST', '/v1/profile', body));
    },
  );

  server.registerTool(
    'oneri_kaydet',
    {
      title: 'Öneriyi kaydet',
      description:
        'Oyuncuya verdiğin somut, takip edilebilir bir öneriyi (ör. "Yüzük 2’yi en az 30 fire res’li bir yüzükle değiştir") profiline kaydeder; sonraki sohbetlerde açık öneri olarak görünür. Aynı öneriyi iki kez kaydetme.',
      inputSchema: {
        metin: z.string().min(3).max(600).describe('Öneri, tek cümle ya da iki'),
        slot: z.string().max(32).optional().describe('İlgili slot id’si (ör. Ring2, BodyArmour1), varsa'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    ({ metin, slot }) => {
      const body: { text: string; slot?: string } = { text: metin };
      if (slot) body.slot = slot;
      return run(() => bridge.request('POST', '/v1/advice', body));
    },
  );

  server.registerTool(
    'oneri_guncelle',
    {
      title: 'Öneri durumunu güncelle',
      description: 'Oyuncu bir öneriyi yaptığını ya da istemediğini söylediğinde durumunu işaretler. id oyuncu_profili’ndeki öneri id’si.',
      inputSchema: {
        id: z.number().int().positive(),
        durum: z.enum(['yapildi', 'reddedildi', 'acik']),
        sonuc: z.string().max(500).optional().describe('Kısa not: neden reddetti ya da ne oldu'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    ({ id, durum, sonuc }) => {
      const status = { yapildi: 'done', reddedildi: 'rejected', acik: 'open' }[durum];
      const body: { status: string; outcome?: string } = { status };
      if (sonuc) body.outcome = sonuc;
      return run(() => bridge.request('POST', `/v1/advice/${id}`, body));
    },
  );

  server.registerPrompt(
    'build_danismani',
    {
      title: 'Build danışmanı',
      description: 'Giyili ekipmanını, hedef build’ini ve hedeflerini değerlendirip en etkili 3 geliştirmeyi önerir.',
    },
    () => ({ messages: [{ role: 'user' as const, content: { type: 'text' as const, text: ADVISOR_PROMPT_TEXT } }] }),
  );

  server.registerPrompt(
    'companion_yorumu',
    {
      title: 'Companion yorumu',
      description: 'Son kopyalanan eşyayı build’ine ve piyasaya göre değerlendir: kullan, sakla, sat, craft’la ya da vendorla.',
    },
    () => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: REVIEW_PROMPT_TEXT,
          },
        },
      ],
    }),
  );

  return server;
}

export async function main(): Promise<void> {
  const server = createServer();
  await server.connect(new StdioServerTransport());
}
