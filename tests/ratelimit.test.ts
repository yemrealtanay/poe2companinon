import { describe, expect, it } from 'vitest';
import { buildUserAgent, HttpClient, HttpError, parseRateLimitHeaders, RateLimitedError, RateLimiter, type Clock, type FetchLike } from '../src/core/market';

class FakeClock implements Clock {
  t = 1_000_000;
  sleeps: number[] = [];
  now() {
    return this.t;
  }
  async sleep(ms: number) {
    this.sleeps.push(ms);
    this.t += ms;
  }
}

const headers = (h: Record<string, string>) => ({ get: (n: string) => h[n.toLowerCase()] ?? null });

function fakeFetch(responses: { status?: number; headers?: Record<string, string>; body?: unknown }[]) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fn: FetchLike = async (url, init) => {
    calls.push({ url, headers: init?.headers ?? {} });
    const r = responses[Math.min(calls.length - 1, responses.length - 1)]!;
    const status = r.status ?? 200;
    return {
      status,
      ok: status >= 200 && status < 300,
      headers: headers(Object.fromEntries(Object.entries(r.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]))),
      text: async () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? {})),
    };
  };
  return { fn, calls };
}

describe('rate limit headers', () => {
  it('parses GGG rate-limit headers', () => {
    const p = parseRateLimitHeaders(
      headers({
        'x-rate-limit-policy': 'trade-data',
        'x-rate-limit-rules': 'Ip,Account',
        'x-rate-limit-ip': '8:10:60,15:60:120',
        'x-rate-limit-ip-state': '1:10:0,3:60:0',
        'x-rate-limit-account': '3:5:60',
        'x-rate-limit-account-state': '0:5:0',
        'retry-after': '7',
      }),
    );
    expect(p.policy).toBe('trade-data');
    expect(p.rules).toHaveLength(2);
    expect(p.rules[0]).toEqual({
      name: 'Ip',
      limits: [
        { maxHits: 8, periodSec: 10, penaltySec: 60 },
        { maxHits: 15, periodSec: 60, penaltySec: 120 },
      ],
      state: [
        { hits: 1, periodSec: 10, restrictedSec: 0 },
        { hits: 3, periodSec: 60, restrictedSec: 0 },
      ],
    });
    expect(p.retryAfterSec).toBe(7);
  });

  it('returns no rules when headers are absent', () => {
    expect(parseRateLimitHeaders(headers({}))).toEqual({ rules: [] });
  });
});

describe('RateLimiter', () => {
  it('spaces requests by the minimum interval', async () => {
    const clock = new FakeClock();
    const l = new RateLimiter(clock, 500, 0);
    await l.acquire();
    await l.acquire();
    expect(clock.sleeps).toEqual([500]);
  });

  it('isolates long-window server totals from short windows without ignoring restrictions', async () => {
    const clock = new FakeClock();
    const l = new RateLimiter(clock, 1500);
    await l.acquire();
    const update = (state: string) => l.update(parseRateLimitHeaders(headers({
      'x-rate-limit-rules':'Ip','x-rate-limit-ip':'5:10:60,15:60:300,30:300:1800,600:21600:3600',
      'x-rate-limit-ip-state':state,
    })),200);
    update('1:10:0,1:60:0,6:300:0,39:21600:0');
    expect(l.delayFor()).toBe(1500);
    await l.acquire();
    update('2:10:0,2:60:0,29:300:0,40:21600:0');
    expect(l.delayFor()).toBeGreaterThan(290000);
    update('2:10:0,2:60:0,7:300:0,599:21600:0');
    expect(l.delayFor()).toBeGreaterThan(21000000);
  });

  it('waits when a learned rule would be exceeded', async () => {
    const clock = new FakeClock();
    const l = new RateLimiter(clock, 0, 1);
    l.update(parseRateLimitHeaders(headers({ 'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': '3:10:60', 'x-rate-limit-ip-state': '0:10:0' })), 200);
    await l.acquire();
    await l.acquire(); // 2 = maxHits - headroom
    expect(clock.sleeps).toEqual([]);
    await l.acquire();
    expect(clock.sleeps.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(10_000);
  });

  it('respects an active restriction from the state header', () => {
    const clock = new FakeClock();
    const l = new RateLimiter(clock, 0);
    l.update(parseRateLimitHeaders(headers({ 'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': '8:10:60', 'x-rate-limit-ip-state': '9:10:60' })), 429);
    expect(l.delayFor()).toBe(60_000);
  });

  it('trusts server hit counts higher than its own', () => {
    const clock = new FakeClock();
    const l = new RateLimiter(clock, 0, 0);
    l.update(parseRateLimitHeaders(headers({ 'x-rate-limit-rules': 'Ip', 'x-rate-limit-ip': '5:10:60', 'x-rate-limit-ip-state': '5:10:0' })), 200);
    expect(l.delayFor()).toBeGreaterThan(0);
  });
});

describe('HttpClient', () => {
  it('sends an identifiable User-Agent with no personal data by default', async () => {
    const { fn, calls } = fakeFetch([{ body: { a: 1 } }]);
    const http = new HttpClient({ userAgent: buildUserAgent('0.1.0'), fetch: fn, clock: new FakeClock() });
    await http.getJson('https://example.test/x');
    expect(calls[0]!.headers['User-Agent']).toBe('PoE2Companion/0.1.0 (open-source desktop overlay)');
    expect(buildUserAgent('0.1.0', 'me@example.test')).toBe('PoE2Companion/0.1.0 (contact: me@example.test)');
  });

  it('caches responses until the TTL expires', async () => {
    const clock = new FakeClock();
    const { fn, calls } = fakeFetch([{ body: { n: 1 } }, { body: { n: 2 } }]);
    const http = new HttpClient({ userAgent: 'ua', fetch: fn, clock });
    expect(await http.getJson('https://example.test/x', { ttlMs: 1000 })).toEqual({ n: 1 });
    expect(await http.getJson('https://example.test/x', { ttlMs: 1000 })).toEqual({ n: 1 });
    expect(calls).toHaveLength(1);
    clock.t += 1001;
    expect(await http.getJson('https://example.test/x', { ttlMs: 1000 })).toEqual({ n: 2 });
    expect(calls).toHaveLength(2);
  });

  it('de-duplicates concurrent requests', async () => {
    const { fn, calls } = fakeFetch([{ body: { n: 1 } }]);
    const http = new HttpClient({ userAgent: 'ua', fetch: fn, clock: new FakeClock() });
    const [a, b] = await Promise.all([http.getJson('https://example.test/x'), http.getJson('https://example.test/x')]);
    expect(a).toEqual(b);
    expect(calls).toHaveLength(1);
  });

  it('waits for Retry-After on 429 and retries once', async () => {
    const clock = new FakeClock();
    const { fn, calls } = fakeFetch([{ status: 429, headers: { 'Retry-After': '5' } }, { body: { ok: true } }]);
    const http = new HttpClient({ userAgent: 'ua', fetch: fn, clock, minIntervalMs: 0 });
    expect(await http.getJson('https://example.test/x')).toEqual({ ok: true });
    expect(calls).toHaveLength(2);
    expect(clock.sleeps.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(5000);
  });

  it('does not wait for a long Retry-After and does not hammer afterwards', async () => {
    const clock = new FakeClock();
    const { fn, calls } = fakeFetch([{ status: 429, headers: { 'Retry-After': '600' } }]);
    const http = new HttpClient({ userAgent: 'ua', fetch: fn, clock, minIntervalMs: 0 });
    await expect(http.getJson('https://example.test/x')).rejects.toBeInstanceOf(RateLimitedError);
    await expect(http.getJson('https://example.test/y')).rejects.toBeInstanceOf(RateLimitedError);
    expect(calls).toHaveLength(1);
  });

  it('serves stale data when a refresh fails', async () => {
    const clock = new FakeClock();
    const { fn } = fakeFetch([{ body: { n: 1 } }, { status: 500 }]);
    const http = new HttpClient({ userAgent: 'ua', fetch: fn, clock });
    await http.getJson('https://example.test/x', { ttlMs: 10 });
    clock.t += 100;
    expect(await http.getJson('https://example.test/x', { ttlMs: 10 })).toEqual({ n: 1 });
    await expect(http.getJson('https://example.test/z')).rejects.toBeInstanceOf(HttpError);
  });
});
