import { parseRateLimitHeaders, RateLimiter, realClock, type Clock } from './ratelimit';

export type FetchLike = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<{
  status: number;
  ok: boolean;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
}>;

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly url: string,
    message?: string,
  ) {
    super(message ?? `HTTP ${status} for ${url}`);
    this.name = 'HttpError';
  }
}

export class RateLimitedError extends HttpError {
  constructor(
    url: string,
    readonly retryAfterSec: number,
  ) {
    super(429, url, `Rate limited for ${retryAfterSec}s: ${url}`);
    this.name = 'RateLimitedError';
  }
}

/**
 * Identifiable User-Agent without personal data. GGG asks for a contact;
 * the contact is opt-in (settings) so nothing personal is sent by default.
 */
export function buildUserAgent(version: string, contact?: string): string {
  const base = `PoE2Companion/${version}`;
  const c = contact?.trim();
  return c ? `${base} (contact: ${c})` : `${base} (open-source desktop overlay)`;
}

export interface HttpClientOptions {
  userAgent: string;
  fetch?: FetchLike;
  clock?: Clock;
  /** Default cache lifetime. */
  defaultTtlMs?: number;
  /** Minimum gap between requests to the same limiter key, before any headers are seen. */
  minIntervalMs?: number;
  /** Retries after a 429/503 that carries a short Retry-After. Default 1. */
  maxRetries?: number;
  /** A Retry-After longer than this is not waited for; the call fails instead. Default 120 s. */
  maxWaitSec?: number;
  maxCacheEntries?: number;
}

export interface GetOptions {
  ttlMs?: number;
  /** Requests sharing a key share a rate limiter. Default: the URL's host. */
  limiterKey?: string;
  /** Return an expired cached value if the request fails. Default true. */
  staleOnError?: boolean;
}

interface CacheEntry {
  expires: number;
  value: unknown;
}

/** Small JSON HTTP client: User-Agent, per-key rate limiting, TTL cache, in-flight de-duplication. */
export class HttpClient {
  private readonly fetchImpl: FetchLike;
  private readonly clock: Clock;
  private readonly limiters = new Map<string, RateLimiter>();
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly opts: Required<Omit<HttpClientOptions, 'fetch' | 'clock'>>;

  constructor(options: HttpClientOptions) {
    this.fetchImpl = options.fetch ?? (globalThis.fetch as unknown as FetchLike);
    this.clock = options.clock ?? realClock;
    this.opts = {
      userAgent: options.userAgent,
      defaultTtlMs: options.defaultTtlMs ?? 5 * 60_000,
      minIntervalMs: options.minIntervalMs ?? 1000,
      maxRetries: options.maxRetries ?? 1,
      maxWaitSec: options.maxWaitSec ?? 120,
      maxCacheEntries: options.maxCacheEntries ?? 200,
    };
  }

  limiter(key: string): RateLimiter {
    let l = this.limiters.get(key);
    if (!l) {
      l = new RateLimiter(this.clock, this.opts.minIntervalMs);
      this.limiters.set(key, l);
    }
    return l;
  }

  clearCache(): void {
    this.cache.clear();
  }

  getJson<T>(url: string, options: GetOptions = {}): Promise<T> {
    return this.request<T>('GET', url, undefined, options);
  }

  /** POST a JSON body. Cached like GET, keyed by URL and body (use a short TTL). */
  postJson<T>(url: string, body: unknown, options: GetOptions = {}): Promise<T> {
    return this.request<T>('POST', url, JSON.stringify(body), options);
  }

  private request<T>(method: 'GET' | 'POST', url: string, body: string | undefined, options: GetOptions): Promise<T> {
    const key = body === undefined ? url : `${method} ${url} ${body}`;
    const now = this.clock.now();
    const cached = this.cache.get(key);
    if (cached && cached.expires > now) return Promise.resolve(cached.value as T);
    const pending = this.inflight.get(key);
    if (pending) return pending as Promise<T>;

    const p = this.fetchJson<T>(method, url, body, options)
      .then((value) => {
        const ttl = options.ttlMs ?? this.opts.defaultTtlMs;
        if (ttl > 0) this.store(key, value, ttl);
        return value;
      })
      .catch((err: unknown) => {
        if ((options.staleOnError ?? true) && cached) return cached.value as T;
        throw err;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  private store(url: string, value: unknown, ttlMs: number): void {
    this.cache.delete(url);
    this.cache.set(url, { value, expires: this.clock.now() + ttlMs });
    while (this.cache.size > this.opts.maxCacheEntries) {
      const oldest = this.cache.keys().next().value;
      if (oldest === undefined) break;
      this.cache.delete(oldest);
    }
  }

  private async fetchJson<T>(method: string, url: string, body: string | undefined, options: GetOptions): Promise<T> {
    const key = options.limiterKey ?? new URL(url).host;
    const limiter = this.limiter(key);
    for (let attempt = 0; ; attempt++) {
      const restrictedFor = Math.ceil((limiter.restrictedUntil - this.clock.now()) / 1000);
      const windowWait = Math.ceil(limiter.delayFor() / 1000);
      if (windowWait > this.opts.maxWaitSec && windowWait > Math.ceil(this.opts.minIntervalMs / 1000))
        throw new RateLimitedError(url, windowWait);
      if (restrictedFor > this.opts.maxWaitSec) throw new RateLimitedError(url, restrictedFor);
      await limiter.acquire();
      const headers: Record<string, string> = { 'User-Agent': this.opts.userAgent, Accept: 'application/json' };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      const res = await this.fetchImpl(url, body === undefined ? { method, headers } : { method, headers, body });
      const rl = parseRateLimitHeaders(res.headers);
      limiter.update(rl, res.status);
      if (res.status === 429 || res.status === 503) {
        const wait = rl.retryAfterSec ?? 60;
        if (attempt < this.opts.maxRetries && wait <= this.opts.maxWaitSec) continue;
        throw new RateLimitedError(url, wait);
      }
      if (!res.ok) throw new HttpError(res.status, url);
      const text = await res.text();
      try {
        return JSON.parse(text) as T;
      } catch {
        throw new HttpError(res.status, url, `Invalid JSON from ${url}`);
      }
    }
  }
}
