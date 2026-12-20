import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { BridgeClient } from '../src/core/bridge';
import { buildManifest, MCP_TOOLS } from '../src/mcp/manifest';
import { createServer } from '../src/mcp/server';

/** BridgeClient that answers from memory instead of the app's HTTP bridge. */
class FakeBridge extends BridgeClient {
  calls: { method: string; path: string; body?: unknown }[] = [];
  constructor(private readonly fail = false) {
    super([]);
  }
  override async request<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    this.calls.push({ method, path, body });
    if (this.fail) throw new Error('PoE2 Companion çalışmıyor');
    return { ok: path } as T;
  }
}

async function connect(bridge: BridgeClient) {
  const server = createServer(bridge);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1' });
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

describe('Claude Desktop extension (MCP server)', () => {
  it('lists the same tools as the manifest and the review prompt', async () => {
    const client = await connect(new FakeBridge());
    const tools = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(tools).toEqual(MCP_TOOLS.map((t) => t.name).sort());
    const prompts = (await client.listPrompts()).prompts.map((p) => p.name);
    expect(prompts.sort()).toEqual(['build_danismani', 'companion_yorumu']);
    const prompt = await client.getPrompt({ name: 'companion_yorumu' });
    expect(JSON.stringify(prompt.messages)).toContain('son_esya');
    const advisor = await client.getPrompt({ name: 'build_danismani' });
    expect(JSON.stringify(advisor.messages)).toContain('oyuncu_profili');
    expect(client.getInstructions()).toMatch(/oyuncu_profili/);
  });

  it('maps profile, equipment and advice tools to bridge calls', async () => {
    const bridge = new FakeBridge();
    const client = await connect(bridge);
    await client.callTool({ name: 'oyuncu_profili', arguments: {} });
    await client.callTool({ name: 'ekipmanim', arguments: {} });
    await client.callTool({ name: 'profil_guncelle', arguments: { hedefler: ['Arbiter kes'], odak: 'bossing', butce: null } });
    await client.callTool({ name: 'oneri_kaydet', arguments: { metin: 'Yüzük 2’yi fire res’li biriyle değiştir', slot: 'Ring2' } });
    await client.callTool({ name: 'oneri_guncelle', arguments: { id: 4, durum: 'reddedildi', sonuc: 'bütçe yok' } });
    expect(bridge.calls).toEqual([
      { method: 'GET', path: '/v1/profile', body: undefined },
      { method: 'GET', path: '/v1/equipment', body: undefined },
      { method: 'POST', path: '/v1/profile', body: { goals: ['Arbiter kes'], focus: 'bossing', budget: null } },
      { method: 'POST', path: '/v1/advice', body: { text: 'Yüzük 2’yi fire res’li biriyle değiştir', slot: 'Ring2' } },
      { method: 'POST', path: '/v1/advice/4', body: { status: 'rejected', outcome: 'bütçe yok' } },
    ]);
    const bad = await client.callTool({ name: 'oneri_guncelle', arguments: { id: 4, durum: 'bitti' } });
    expect(bad.isError).toBe(true);
  });

  it('maps tools to bridge calls', async () => {
    const bridge = new FakeBridge();
    const client = await connect(bridge);
    await client.callTool({ name: 'son_esya', arguments: {} });
    await client.callTool({ name: 'son_esya', arguments: { id: 3 } });
    await client.callTool({ name: 'fiyat_sorgula', arguments: { esya_metni: 'Item Class: Rings' } });
    expect(bridge.calls).toEqual([
      { method: 'GET', path: '/v1/items/latest', body: undefined },
      { method: 'GET', path: '/v1/items/3', body: undefined },
      { method: 'POST', path: '/v1/price', body: { text: 'Item Class: Rings' } },
    ]);
  });

  it('returns a readable tool error when the app is not running', async () => {
    const client = await connect(new FakeBridge(true));
    const r = await client.callTool({ name: 'oyun_durumu', arguments: {} });
    expect(r.isError).toBe(true);
    expect(JSON.stringify(r.content)).toContain('çalışmıyor');
  });

  it('builds a manifest with the GGG notice and no user config', () => {
    const m = buildManifest('1.2.3');
    expect(m).toMatchObject({ manifest_version: '0.3', name: 'poe2-companion', version: '1.2.3' });
    expect(String(m['long_description'])).toContain("isn't affiliated with or endorsed by Grinding Gear Games");
    expect(m).not.toHaveProperty('user_config');
  });
});
