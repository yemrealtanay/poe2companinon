import { expect, it, vi } from 'vitest';
import { scenario } from '../src/shared/scenario';
import { priceEvidence } from '../src/shared/evidence';
import { comparableRolls, ratesFromPrices } from '../src/core/market/itemPrice';
import { parseItemText } from '../src/core/item/parser';
import { OpenAIReviewer } from '../src/core/ai/openai';
import type { ReviewInput } from '../src/core/ai/context';

it('compares independent craft trials and stops at first success', () => {
  expect(scenario(2, 1, 50)).toMatchObject({ attempts: 2, probability: 0.75, expected: 2, capped: 1.5 });
  expect(scenario(0.3, 0.1)?.attempts).toBe(3);
  expect(scenario(1, 2, 100)).toMatchObject({ probability: 0, capped: 0 });
  expect(scenario(2, 2, 100)).toMatchObject({ probability: 1, capped: 2 });
});
it('rejects invalid scenario inputs', () => {
  expect(scenario(1, 0)).toBeUndefined();
  expect(scenario(1, 1, 101)).toBeUndefined();
  expect(scenario(1, 1, NaN)).toBeUndefined();
  expect(scenario(Infinity, 1)).toBeUndefined();
});
it('requires an explicit divine conversion for non-divine prices', () => {
  const price = { primary: 'chaos', id: 'exalted', name: 'Exalted', value: 2, valueIn: {} };
  expect(ratesFromPrices([price])).toEqual({ divine: 1 });
  expect(ratesFromPrices([{ ...price, valueIn: { divine: 0.01 } }]).exalted).toBe(100);
});
const copied = parseItemText(['Item Class: Rings','Rarity: Rare','Doom Band','Gold Ring','--------',
  'Item Level: 80','--------','+100 to maximum Life','+20% to Fire Resistance'].join('\n'))!;
const listing = (life: number) => ({ id: 'id', listing: {}, item: { explicitMods: ['+20% to Fire Resistance', '+' + life + ' to maximum Life'] } });
it('compares mod sets regardless of ordering with different unique and rare tolerances', () => {
  expect(comparableRolls(copied, listing(120))).toBe(true);
  expect(comparableRolls(copied, listing(121))).toBe(false);
  expect(comparableRolls({ ...copied, rarity: 'Unique' }, listing(111))).toBe(false);
  expect(comparableRolls({ ...copied, corrupted: true }, listing(100))).toBe(false);
  expect(comparableRolls(copied, { id: 'id', listing: {} })).toBe(false);
});
it('withholds suggestions on loose, sparse, partial or dispersed samples', () => {
  const result = { kind: 'trade' as const, listings: [], total: 8, searched: [], unmatched: [], url: '',
    similarDivines: [5,4,6,7,8] };
  expect(priceEvidence(result).guide).toEqual({ quick: 5, typical: 6, patient: 7 });
  expect(priceEvidence({ ...result, relaxed: { min: 2, of: 3 } }).guide).toBeUndefined();
  expect(priceEvidence({ ...result, unmatched: ['life'] }).guide).toBeUndefined();
  expect(priceEvidence({ ...result, similarDivines: [1,2] }).guide).toBeUndefined();
  expect(priceEvidence({ ...result, similarDivines: [1,1,2,5,7] }).guide).toBeUndefined();
});
const input: ReviewInput = { league: 'test', character: { name: 'private-character', deaths: 0 },
  item: { text: 'ring', capturedAt: 'now', corrupted: false, unidentified: false },
  fit: { verdict: 'weak', summary: '', matched: [], missing: [] } };
const options = { model: 'gpt-5-mini', effort: 'low' as const };
it('uses strict schema, omits identity and estimates usage for OpenAI', async () => {
  const text = JSON.stringify({ verdict: 'keep', headline: 'Tut', reasons: ['test'], buildFit: '', priceNote: '', craftHint: '' });
  const req = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ status: 'completed',
    output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text }] }],
    usage: { input_tokens: 1000, output_tokens: 500 } }));
  const result = await new OpenAIReviewer('fake-key', req).reviewItem(input, options);
  const body = JSON.parse(String(req.mock.calls[0]![1]!.body));
  expect(body.input).not.toContain('private-character');
  expect(body.store).toBe(false);
  expect(body.text.format.schema.required).toContain('craftHint');
  expect(result.usage.usd).toBeCloseTo(0.00125, 7);
  expect(result.headline).toBe('Tut');
});
it.each([[401, 'api'], [429, 'api'], [200, 'refusal']] as const)('handles provider status %i', async (status, code) => {
  const req = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ status: 'completed',
    output: [{ type: 'message', content: [{ type: 'refusal' }] }] }, { status }));
  await expect(new OpenAIReviewer('fake', req).reviewItem(input, options)).rejects.toMatchObject({ code });
});
