import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BridgeClient, BridgeServer, BridgeUnavailableError, bridgeFileCandidates, type BridgeHandlers } from '../src/core/bridge';

let dir: string;
let server: BridgeServer;
const priced: unknown[] = [];
const writes: unknown[] = [];
const handlers: BridgeHandlers = {
  state: () => ({ character: { name: 'Tester', level: 85 } }),
  build: () => ({ name: 'Test build' }),
  items: () => [{ id: 1, name: 'Havoc Core' }],
  item: (id) => (id === 'latest' || id === 1 ? { id: 1, name: 'Havoc Core' } : undefined),
  price: async (args) => {
    priced.push(args);
    return { kind: 'unpriced', reason: 'test' };
  },
  profile: () => ({ character: 'Tester', goals: [] }),
  equipment: () => ({ slots: [] }),
  updateProfile: async (patch) => {
    writes.push(['profile', patch]);
    return { ok: true };
  },
  addAdvice: async (args) => {
    writes.push(['advice', args]);
    return { id: 1 };
  },
  setAdvice: async (args) => {
    writes.push(['status', args]);
    return { ok: true };
  },
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'bridge-'));
  server = new BridgeServer(handlers, { infoFile: join(dir, 'bridge.json'), version: '0.0.0-test' });
});
afterEach(async () => {
  await server.stop();
  rmSync(dir, { recursive: true, force: true });
});

function raw(port: number, headers: Record<string, string>): Promise<number> {
  return new Promise((resolve, reject) => {
    const r = request({ host: '127.0.0.1', port, path: '/v1/state', headers }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    r.on('error', reject);
    r.end();
  });
}

describe('local bridge', () => {
  it('writes its port and token, serves the client, and removes the file on stop', async () => {
    const info = await server.start();
    const file = JSON.parse(readFileSync(join(dir, 'bridge.json'), 'utf8'));
    expect(file).toMatchObject({ port: info.port, version: '0.0.0-test' });
    expect(file.token).toMatch(/^[0-9a-f]{64}$/);

    const client = new BridgeClient([join(dir, 'missing.json'), join(dir, 'bridge.json')]);
    expect(await client.request('GET', '/v1/state')).toEqual({ character: { name: 'Tester', level: 85 } });
    expect(await client.request('GET', '/v1/items/latest')).toMatchObject({ name: 'Havoc Core' });
    await expect(client.request('GET', '/v1/items/7')).rejects.toThrow(/Henüz yakalanmış eşya yok/);
    expect(await client.request('POST', '/v1/price', { id: 1 })).toMatchObject({ kind: 'unpriced' });
    expect(priced).toContainEqual({ id: 1 });
    expect(server.requests).toBe(4);

    await server.stop();
    expect(existsSync(join(dir, 'bridge.json'))).toBe(false);
    await expect(client.request('GET', '/v1/state')).rejects.toBeInstanceOf(BridgeUnavailableError);
  });

  it('routes profile, equipment and advice, and validates write bodies', async () => {
    await server.start();
    const client = new BridgeClient([join(dir, 'bridge.json')]);
    expect(await client.request('GET', '/v1/profile')).toMatchObject({ character: 'Tester' });
    expect(await client.request('GET', '/v1/equipment')).toEqual({ slots: [] });
    await client.request('POST', '/v1/profile', { goals: ['x'] });
    await client.request('POST', '/v1/advice', { text: 'öneri', slot: 'Ring1' });
    await client.request('POST', '/v1/advice/3', { status: 'done', outcome: 'tamam' });
    expect(writes).toEqual([
      ['profile', { goals: ['x'] }],
      ['advice', { text: 'öneri', slot: 'Ring1' }],
      ['status', { id: 3, status: 'done', outcome: 'tamam' }],
    ]);
    await expect(client.request('POST', '/v1/advice', { text: '  ' })).rejects.toThrow(/400/);
    await expect(client.request('POST', '/v1/advice/3', {})).rejects.toThrow(/400/);
    await expect(client.request('POST', '/v1/profile', ['x'])).rejects.toThrow(/400/);
  });

  it('refuses requests without the token, from browsers, or with a foreign Host', async () => {
    const { port, token } = await server.start();
    const auth = { Authorization: `Bearer ${token}` };
    expect(await raw(port, {})).toBe(401);
    expect(await raw(port, { Authorization: `Bearer ${'0'.repeat(64)}` })).toBe(401);
    expect(await raw(port, { ...auth, Origin: 'https://evil.example' })).toBe(403);
    expect(await raw(port, { ...auth, Host: `evil.example:${port}` })).toBe(403);
    expect(await raw(port, auth)).toBe(200);
  });

  it('looks for bridge.json in the app data folder', () => {
    expect(bridgeFileCandidates({ APPDATA: 'C:\\Users\\x\\AppData\\Roaming' }, 'win32')[0]).toContain('PoE2 Companion');
    expect(bridgeFileCandidates({ POE2_COMPANION_BRIDGE_FILE: '/x/b.json' }, 'linux')[0]).toBe('/x/b.json');
  });
});
