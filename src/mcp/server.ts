import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { BridgeClient } from '../core/bridge/client';
import { REVIEW_PROMPT_TEXT } from './manifest';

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
  const server = new McpServer({ name: 'poe2-companion', version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0' });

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
        'Oyuncunun en son kopyaladığı eşya (oyunda Ctrl+C, ardından uygulamanın eşya kısayolu): oyundan kopyalanan tam metin, kural tabanlı build uyumu, varsa fiyat sonucu, karakter ve ilgili build slotları. id verilirse geçmişteki o eşya döner.',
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
