#!/usr/bin/env node
// Records real responses from poe.ninja and the trade2 data API into fixtures/market/
// so unit tests can replay them without live calls. Run by hand, never in CI:
//   node scripts/record-market.mjs "<league name>"
// Needs network access to both hosts; Node's fetch needs NODE_USE_ENV_PROXY=1 behind a proxy.
// Note: the trade2 API answered 403 from a cloud machine (2026-12-20); record it from home.
// Large bodies are trimmed to keep fixtures small; headers are kept as-is
// minus cookies.
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'market');
const UA = 'PoE2Companion/0.1.0 (open-source desktop overlay; fixture recorder)';
const league = process.argv[2];

const keepHeaders = (h) =>
  Object.fromEntries(
    [...h.entries()].filter(([k]) => /^(content-type|cache-control|age|retry-after|x-rate-limit-.*|date)$/i.test(k)),
  );

async function record(name, url, trim) {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  if (trim && typeof body === 'object') body = trim(body);
  const rec = { recordedAt: new Date().toISOString(), url, status: res.status, headers: keepHeaders(res.headers), body };
  writeFileSync(join(out, `${name}.json`), JSON.stringify(rec, null, 2) + '\n');
  console.log(name, res.status, text.length, 'bytes');
  return body;
}

const index = await record('ninja-index-state', 'https://poe.ninja/poe2/api/data/index-state');
const lg = league ?? index?.economyLeagues?.[0]?.name;
await record(
  'ninja-exchange-currency',
  `https://poe.ninja/poe2/api/economy/exchange/current/overview?league=${encodeURIComponent(lg)}&type=Currency`,
  (b) => ({ ...b, lines: b.lines?.slice(0, 25), items: b.items?.slice(0, 40) }),
);
await record('trade2-leagues', 'https://www.pathofexile.com/api/trade2/data/leagues');
await record('trade2-stats', 'https://www.pathofexile.com/api/trade2/data/stats', (b) => ({
  result: b.result?.map((g) => ({ ...g, entries: g.entries?.slice(0, 15) })),
}));
