import { promises as fsp } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { BridgeInfo } from './server';

/** Folder name Electron uses for the app's user data (productName). */
export const APP_DATA_FOLDER = 'PoE2 Companion';
export const BRIDGE_FILE = 'bridge.json';

/** Where bridge.json may be, most specific first. */
export function bridgeFileCandidates(env: NodeJS.ProcessEnv = process.env, platform = process.platform): string[] {
  const out: string[] = [];
  if (env['POE2_COMPANION_BRIDGE_FILE']) out.push(env['POE2_COMPANION_BRIDGE_FILE']);
  if (platform === 'win32') {
    const appData = env['APPDATA'] || join(env['USERPROFILE'] || homedir(), 'AppData', 'Roaming');
    out.push(join(appData, APP_DATA_FOLDER, BRIDGE_FILE));
  } else if (platform === 'darwin') {
    out.push(join(homedir(), 'Library', 'Application Support', APP_DATA_FOLDER, BRIDGE_FILE));
  } else {
    out.push(join(env['XDG_CONFIG_HOME'] || join(homedir(), '.config'), APP_DATA_FOLDER, BRIDGE_FILE));
  }
  return out;
}

export class BridgeUnavailableError extends Error {
  constructor(message = 'PoE2 Companion çalışmıyor ya da Claude Desktop köprüsü kapalı. Uygulamayı aç (Ayarlar → Claude Desktop köprüsü açık olmalı).') {
    super(message);
    this.name = 'BridgeUnavailableError';
  }
}

type FetchFn = (url: string, init: { method: string; headers: Record<string, string>; body?: string }) => Promise<{
  status: number;
  json(): Promise<unknown>;
}>;

export class BridgeClient {
  constructor(
    private readonly files: string[] = bridgeFileCandidates(),
    private readonly fetchFn: FetchFn = globalThis.fetch as unknown as FetchFn,
  ) {}

  private async info(): Promise<BridgeInfo> {
    for (const f of this.files) {
      try {
        const info = JSON.parse(await fsp.readFile(f, 'utf8')) as BridgeInfo;
        if (typeof info.port === 'number' && typeof info.token === 'string') return info;
      } catch {
        /* try next */
      }
    }
    throw new BridgeUnavailableError();
  }

  async request<T = unknown>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const info = await this.info();
    let res: Awaited<ReturnType<FetchFn>>;
    try {
      const init: Parameters<FetchFn>[1] = {
        method,
        headers: { Authorization: `Bearer ${info.token}`, 'Content-Type': 'application/json' },
      };
      if (body !== undefined) init.body = JSON.stringify(body);
      res = await this.fetchFn(`http://127.0.0.1:${info.port}${path}`, init);
    } catch {
      throw new BridgeUnavailableError();
    }
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.status === 404) throw new Error(data.error === 'no such item' ? 'Henüz yakalanmış eşya yok. Oyunda eşyanın üstünde Ctrl+C, sonra eşya kısayoluna bas.' : 'Bulunamadı.');
    if (res.status === 409 && data.error) throw new Error(data.error);
    if (res.status >= 400) throw new Error(`Köprü hatası (${res.status}): ${data.error ?? ''}`);
    return data as T;
  }
}
