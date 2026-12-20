import { randomBytes, timingSafeEqual } from 'node:crypto';
import { promises as fsp } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname } from 'node:path';

/**
 * Local bridge for the Claude Desktop extension.
 *
 * - Listens on 127.0.0.1 only, on a random port.
 * - Every request needs the random token written to `bridge.json` in the
 *   app's user data folder (readable only by the Windows user).
 * - Requests from a browser (Origin header) or with a foreign Host header are
 *   refused, so web pages cannot reach it (DNS rebinding).
 * - `POST /v1/price` runs one market lookup, the same as pressing "Fiyat" in
 *   the overlay. `POST /v1/profile` and `/v1/advice` write only the player's
 *   own profile file (goals, advice); the overlay shows every write.
 */

export interface BridgeHandlers {
  state(): unknown;
  build(): unknown;
  items(): unknown;
  item(id: number | 'latest'): unknown;
  price(args: { id?: number; text?: string }): Promise<unknown>;
  profile(): unknown;
  equipment(): unknown;
  updateProfile(patch: Record<string, unknown>): Promise<unknown>;
  addAdvice(args: { text: string; slot?: string }): Promise<unknown>;
  setAdvice(args: { id: number; status: string; outcome?: string }): Promise<unknown>;
}

export interface BridgeInfo {
  port: number;
  token: string;
  pid: number;
  version: string;
}

export class BridgeHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const MAX_BODY = 64 * 1024;

export class BridgeServer {
  private server: Server | null = null;
  private token = '';
  requests = 0;
  lastRequestAt: Date | undefined;
  onRequest?: (path: string) => void;

  constructor(
    private readonly handlers: BridgeHandlers,
    private readonly opts: { infoFile: string; version: string; host?: string },
  ) {}

  get listening(): boolean {
    return this.server?.listening ?? false;
  }

  async start(): Promise<BridgeInfo> {
    if (this.server) await this.stop();
    this.token = randomBytes(32).toString('hex');
    const server = createServer((req, res) => void this.handle(req, res));
    this.server = server;
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, this.opts.host ?? '127.0.0.1', () => {
        server.off('error', reject);
        resolve();
      });
    });
    const port = (server.address() as AddressInfo).port;
    const info: BridgeInfo = { port, token: this.token, pid: process.pid, version: this.opts.version };
    await fsp.mkdir(dirname(this.opts.infoFile), { recursive: true });
    const tmp = `${this.opts.infoFile}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(info, null, 2), { encoding: 'utf8', mode: 0o600 });
    await fsp.rename(tmp, this.opts.infoFile);
    return info;
  }

  async stop(): Promise<void> {
    const s = this.server;
    this.server = null;
    if (s) await new Promise<void>((resolve) => s.close(() => resolve()));
    await fsp.rm(this.opts.infoFile, { force: true }).catch(() => undefined);
  }

  get address(): string | undefined {
    const a = this.server?.address() as AddressInfo | null | undefined;
    return a ? `${a.address}:${a.port}` : undefined;
  }

  private authorized(req: IncomingMessage): boolean {
    const h = req.headers['authorization'] ?? '';
    const m = /^Bearer ([0-9a-f]{64})$/.exec(h);
    if (!m || !this.token) return false;
    return timingSafeEqual(Buffer.from(m[1]!), Buffer.from(this.token));
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      const port = (this.server?.address() as AddressInfo | null)?.port;
      const host = req.headers.host ?? '';
      if (req.headers.origin !== undefined) throw new BridgeHttpError(403, 'browser requests are not allowed');
      if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) throw new BridgeHttpError(403, 'bad host');
      if (!this.authorized(req)) throw new BridgeHttpError(401, 'unauthorized');

      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      this.requests++;
      this.lastRequestAt = new Date();
      this.onRequest?.(url.pathname);
      const result = await this.route(req, url);
      send(res, 200, result);
    } catch (err) {
      const status = err instanceof BridgeHttpError ? err.status : 500;
      send(res, status, { error: (err as Error).message });
    }
  }

  private async route(req: IncomingMessage, url: URL): Promise<unknown> {
    const p = url.pathname;
    if (req.method === 'GET') {
      if (p === '/v1/state') return this.handlers.state();
      if (p === '/v1/build') return this.handlers.build();
      if (p === '/v1/items') return this.handlers.items();
      if (p === '/v1/profile') return this.handlers.profile();
      if (p === '/v1/equipment') return this.handlers.equipment();
      const m = /^\/v1\/items\/(latest|\d+)$/.exec(p);
      if (m) {
        const item = this.handlers.item(m[1] === 'latest' ? 'latest' : Number(m[1]));
        if (item === undefined) throw new BridgeHttpError(404, 'no such item');
        return item;
      }
    }
    if (req.method === 'POST' && p === '/v1/price') {
      const body = (await readJson(req)) as { id?: unknown; text?: unknown };
      const args: { id?: number; text?: string } = {};
      if (typeof body.id === 'number') args.id = body.id;
      if (typeof body.text === 'string') args.text = body.text;
      return this.handlers.price(args);
    }
    if (req.method === 'POST' && p === '/v1/profile') {
      const body = await readJson(req);
      if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new BridgeHttpError(400, 'expected an object');
      return this.handlers.updateProfile(body as Record<string, unknown>);
    }
    if (req.method === 'POST' && p === '/v1/advice') {
      const body = (await readJson(req)) as { text?: unknown; slot?: unknown };
      if (typeof body.text !== 'string' || !body.text.trim()) throw new BridgeHttpError(400, 'text is required');
      const args: { text: string; slot?: string } = { text: body.text };
      if (typeof body.slot === 'string' && body.slot) args.slot = body.slot;
      return this.handlers.addAdvice(args);
    }
    const advice = /^\/v1\/advice\/(\d+)$/.exec(p);
    if (req.method === 'POST' && advice) {
      const body = (await readJson(req)) as { status?: unknown; outcome?: unknown };
      if (typeof body.status !== 'string') throw new BridgeHttpError(400, 'status is required');
      const args: { id: number; status: string; outcome?: string } = { id: Number(advice[1]), status: body.status };
      if (typeof body.outcome === 'string') args.outcome = body.outcome;
      return this.handlers.setAdvice(args);
    }
    throw new BridgeHttpError(404, 'not found');
  }
}

function send(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body ?? null);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(text);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY) throw new BridgeHttpError(413, 'body too large');
    chunks.push(chunk as Buffer);
  }
  if (size === 0) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new BridgeHttpError(400, 'invalid JSON');
  }
}
