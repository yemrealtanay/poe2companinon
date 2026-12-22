/**
 * GGG-style rate limit handling.
 *
 * Headers (from https://www.pathofexile.com/developer/docs#ratelimits):
 *   X-Rate-Limit-Policy: trade-search-request-limit
 *   X-Rate-Limit-Rules: Ip,Account
 *   X-Rate-Limit-Ip: 8:10:60,15:60:120          max hits : period s : penalty s
 *   X-Rate-Limit-Ip-State: 1:10:0,1:60:0        current hits : period s : active restriction s
 *   Retry-After: 60                              (on 429)
 *
 * The limiter learns the rules from responses, keeps its own timestamps of
 * requests, and waits before a request that would exceed any rule. Policies
 * differ per endpoint, so callers key limiters by host + path group.
 */

export interface RateRule {
  maxHits: number;
  periodSec: number;
  penaltySec: number;
}

export interface RateState {
  hits: number;
  periodSec: number;
  restrictedSec: number;
}

export interface ParsedRateLimit {
  policy?: string;
  rules: { name: string; limits: RateRule[]; state: RateState[] }[];
  retryAfterSec?: number;
}

type HeaderGetter = { get(name: string): string | null };

function parseTriples(v: string | null): number[][] {
  if (!v) return [];
  return v
    .split(',')
    .map((p) => p.trim().split(':').map(Number))
    .filter((t) => t.length === 3 && t.every((n) => Number.isFinite(n)));
}

export function parseRateLimitHeaders(headers: HeaderGetter): ParsedRateLimit {
  const out: ParsedRateLimit = { rules: [] };
  const policy = headers.get('x-rate-limit-policy');
  if (policy) out.policy = policy;
  const ruleNames = (headers.get('x-rate-limit-rules') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const name of ruleNames) {
    const limits = parseTriples(headers.get(`x-rate-limit-${name.toLowerCase()}`)).map(([maxHits, periodSec, penaltySec]) => ({
      maxHits: maxHits!,
      periodSec: periodSec!,
      penaltySec: penaltySec!,
    }));
    const state = parseTriples(headers.get(`x-rate-limit-${name.toLowerCase()}-state`)).map(([hits, periodSec, restrictedSec]) => ({
      hits: hits!,
      periodSec: periodSec!,
      restrictedSec: restrictedSec!,
    }));
    out.rules.push({ name, limits, state });
  }
  const ra = headers.get('retry-after');
  if (ra !== null) {
    const n = Number(ra);
    if (Number.isFinite(n)) out.retryAfterSec = n;
    else {
      const when = Date.parse(ra);
      if (!Number.isNaN(when)) out.retryAfterSec = Math.max(0, Math.ceil((when - Date.now()) / 1000));
    }
  }
  return out;
}

export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const realClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
};

/**
 * Per-key limiter. `minIntervalMs` applies even before any headers are seen,
 * so hosts without rate headers (poe.ninja) are still polled gently.
 */
export class RateLimiter {
  private rules: (RateRule & { extra: number; observedAt: number })[] = [];
  private history: number[] = [];
  private blockedUntil = 0;
  private chain: Promise<void> = Promise.resolve();

  constructor(
    private readonly clock: Clock = realClock,
    private readonly minIntervalMs = 1000,
    /** Safety margin: keep this many hits below each limit. */
    private readonly headroom = 1,
  ) {}

  /** Milliseconds until a request may be sent now (0 if allowed). */
  delayFor(now = this.clock.now()): number {
    let wait = Math.max(0, this.blockedUntil - now);
    const last = this.history[this.history.length - 1];
    if (last !== undefined) wait = Math.max(wait, last + this.minIntervalMs - now);
    for (const rule of this.rules) {
      const windowStart = now - rule.periodSec * 1000;
      const inWindow = this.history.filter((t) => t > windowStart);
      const allowed = Math.max(1, rule.maxHits - this.headroom);
      // External requests only count against the specific server window that reported them.
      const extra = rule.observedAt > windowStart ? rule.extra : 0;
      if (extra >= allowed) {
        wait = Math.max(wait, rule.observedAt + rule.periodSec * 1000 - now + 1);
      } else if (inWindow.length + extra >= allowed) {
        const oldest = inWindow[inWindow.length + extra - allowed]!;
        wait = Math.max(wait, oldest + rule.periodSec * 1000 - now + 1);
      }
    }
    return wait;
  }

  get restrictedUntil(): number {
    return this.blockedUntil;
  }

  /** Wait for a slot, then record the request. Calls are serialised. */
  acquire(): Promise<void> {
    const next = this.chain.then(async () => {
      for (;;) {
        const wait = this.delayFor();
        if (wait <= 0) break;
        await this.clock.sleep(wait);
      }
      this.history.push(this.clock.now());
      this.trimHistory();
    });
    this.chain = next.catch(() => undefined);
    return next;
  }

  /** Learn from a response's headers. */
  update(parsed: ParsedRateLimit, status: number): void {
    const now = this.clock.now();
    if (parsed.rules.length > 0) {
      this.rules = parsed.rules.flatMap(r => r.limits.map(limit => {
        const observed = r.state.find(st => st.periodSec === limit.periodSec)?.hits ?? 0;
        const local = this.history.filter(t => t > now - limit.periodSec * 1000).length;
        return { ...limit, extra: Math.max(0, observed - local), observedAt: now };
      }));
      for (const rule of parsed.rules) {
        for (const st of rule.state) {
          if (st.restrictedSec > 0) this.blockedUntil = Math.max(this.blockedUntil, now + st.restrictedSec * 1000);
        }
      }
    }
    if (parsed.retryAfterSec !== undefined && (status === 429 || status === 503 || parsed.retryAfterSec > 0)) {
      this.blockedUntil = Math.max(this.blockedUntil, now + parsed.retryAfterSec * 1000);
    } else if (status === 429) {
      // 429 without Retry-After: back off conservatively.
      this.blockedUntil = Math.max(this.blockedUntil, now + 60_000);
    }
  }

  private trimHistory(): void {
    const longest = Math.max(60, ...this.rules.map((r) => r.periodSec));
    const cutoff = this.clock.now() - longest * 1000;
    while (this.history.length > 0 && this.history[0]! < cutoff) this.history.shift();
  }
}
