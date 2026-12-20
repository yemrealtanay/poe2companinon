import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { reviewInput, REVIEW_SCHEMA } from '../src/core/ai/context';
import { ClaudeReviewer, estimateCostUsd, ReviewError, type BetaMessagesLike } from '../src/core/ai/claude';
import { loadBuildFile } from '../src/core/buildplanner';
import { initialGameState } from '../src/core/clientlog';
import { evaluateFit, parseItemText } from '../src/core/item';

// No network: the SDK's messages.create is replaced by a fake.
const crossbow = parseItemText(
  readFileSync(join(__dirname, '..', 'fixtures', 'clipboard-items', 'synthetic-rare-crossbow.txt'), 'utf8'),
)!;

async function input() {
  const build = await loadBuildFile(join(__dirname, '..', 'fixtures', 'build-planner', '9sky_pob-mxqei3tg_01.build'));
  const state = { ...initialGameState(), character: 'Tester', characterClass: 'Mercenary', level: 85 };
  return reviewInput({
    league: 'Standard',
    state,
    build,
    buildFile: '9sky_pob-mxqei3tg_01.build',
    item: crossbow,
    capturedAt: new Date('2026-12-20T10:00:00Z'),
    fit: evaluateFit(crossbow, build, 85),
    price: { kind: 'unpriced', reason: 'test' },
  });
}

type Fake = BetaMessagesLike & { params: unknown[] };
function fake(reply: Partial<Awaited<ReturnType<BetaMessagesLike['create']>>>): Fake {
  const params: unknown[] = [];
  return {
    params,
    create: async (p) => {
      params.push(p);
      return {
        id: 'msg_1',
        type: 'message',
        role: 'assistant',
        model: 'claude-opus-5-5',
        stop_reason: 'end_turn',
        content: [],
        usage: { input_tokens: 3000, output_tokens: 1000 },
        ...reply,
      } as never;
    },
  };
}

describe('review context', () => {
  it('narrows build slots to the ones the item can occupy', async () => {
    const i = await input();
    expect(i.character).toMatchObject({ name: 'Tester', level: 85 });
    expect(i.build?.slots.map((s) => s.slot)).toEqual(['Weapon1', 'Weapon2']);
    expect(i.item.text).toContain('Havoc Core');
    expect(i.fit.slot).toBe('Silah');
    expect(REVIEW_SCHEMA.required).toContain('verdict');
  });
});

describe('ClaudeReviewer', () => {
  it('sends a structured, fallback-enabled request and parses the verdict', async () => {
    const answer = {
      verdict: 'craft',
      headline: 'Silah slotun için güçlü bir taban.',
      reasons: ['+5 projectile level', 'Leech var'],
      buildFit: 'Hedef silahın 4/8 modunu tutuyor.',
      priceNote: 'Fiyat verisi yok.',
      craftHint: 'Boş suffix için Exalted Orb.',
    };
    const f = fake({ content: [{ type: 'thinking', thinking: '', signature: 'x' }, { type: 'text', text: JSON.stringify(answer) }] as never });
    const r = await new ClaudeReviewer(f).reviewItem(await input(), { model: 'claude-opus-5-5', effort: 'medium' });
    expect(r).toMatchObject({ verdict: 'craft', craftHint: 'Boş suffix için Exalted Orb.', model: 'claude-opus-5-5' });
    expect(r.usage.usd).toBeCloseTo((3000 * 4 + 1000 * 20) / 1e6);
    const p = f.params[0] as Record<string, unknown>;
    expect(p).toMatchObject({
      model: 'claude-opus-5-5',
      fallbacks: 'default',
      betas: ['server-side-fallback-2026-07-01'],
      output_config: { effort: 'medium', format: { type: 'json_schema' } },
    });
    expect(p).not.toHaveProperty('thinking');
    expect(p).not.toHaveProperty('temperature');
  });

  it('reports refusals and truncation instead of reading content', async () => {
    const reviewer = new ClaudeReviewer(fake({ stop_reason: 'refusal' as never }));
    await expect(reviewer.reviewItem(await input(), { model: 'claude-opus-5-5', effort: 'low' })).rejects.toMatchObject({ code: 'refusal' });
    const cut = new ClaudeReviewer(fake({ stop_reason: 'max_tokens' }));
    await expect(cut.reviewItem(await input(), { model: 'claude-opus-5-5', effort: 'low' })).rejects.toBeInstanceOf(ReviewError);
  });

  it('prices usage by the served model', () => {
    expect(estimateCostUsd('claude-haiku-5-5', { input_tokens: 1_000_000, output_tokens: 0 })).toBeCloseTo(0.1);
    expect(estimateCostUsd('claude-opus-5-5', { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1_000_000 })).toBeCloseTo(0.2);
    expect(estimateCostUsd('unknown', { input_tokens: 1_000_000, output_tokens: 0 }, 'claude-sonnet-5-5')).toBeCloseTo(2);
  });
});
