import { expect, it } from 'vitest';
import { craftPlan } from '../src/core/craft';
import { priceListings } from '../src/core/market/itemPrice';
import { evaluateFit } from '../src/core/item/fit';
import { compareToSlot } from '../src/core/item/fit';
import { parseItemText } from '../src/core/item/parser';
import { priceEvidence } from '../src/shared/evidence';

const ring = parseItemText([
  'Item Class: Rings', 'Rarity: Rare', 'Doom Band', 'Gold Ring', '--------', 'Item Level: 80',
  '--------', '{ Prefix Modifier "Test" }', '+40 to maximum Life', '+12 to maximum Mana',
  '{ Suffix Modifier "Test" }', '+20% to Fire Resistance',
].join('\n'))!;

it('counts hybrid lines once', () => {
  expect(craftPlan(ring).affixes).toMatchObject({ openPrefix: 2, openSuffix: 2 });
});
it('skips standard crafting for mirrored gear', () => {
  expect(craftPlan({ ...ring, mirrored: true }).stage).toBe('corrupted');
});
it('does not reuse a line for multiple build goals', () => {
  expect(compareToSlot(ring, { inventoryId: 'Ring1', levels: [1,100],
    mods: ['+40 to maximum Life', '+50 to maximum Life'] }).score).toBe(0.5);
});
it('flags a price gap and missing conversion', () => {
  const listings = [5,1,4,undefined].map(divine => ({ amount: 1, currency: 'test', divine }));
  const result = priceEvidence({ kind: 'trade', url: '', total: 4, listings, unmatched: [], searched: [] });
  expect(result.count).toBe(3);
  expect(result.notes).toHaveLength(2);
});
it('isolates sellers after conversion and rejects invalid prices', () => {
  const listings = priceListings([5, 2, 3, 4, 5, 6, 0, -1].map((amount, i) => ({
    id: String(i), listing: { account: { name: i < 2 ? 'seller' : String(i) },
      price: { amount, currency: i === 1 ? 'exalted' : 'divine' } },
  })), { divine: 1, exalted: 2 });
  expect(listings).toHaveLength(6);
  expect(listings[0]?.duplicateSeller).toBe(true);
  expect(JSON.stringify(listings)).not.toContain('seller');
  expect(priceEvidence({ kind: 'trade', listings, total: 8, searched: [], unmatched: [], url: '' }))
    .toMatchObject({ count: 5, band: { low: 3, high: 5 } });
});
it('stops before spending on ambiguous affixes', () => {
  const plan = craftPlan({ ...ring, explicitMods: ring.explicitMods.map(m => ({ ...m, header: undefined })) });
  expect(plan.steps.map(s => s.risk)).toEqual(['safe']);
});
it('prefers the closer of two otherwise equal ring targets', () => {
  const fit = evaluateFit(ring, { name: 'rings', skills: [], passives: [],
    inventorySlots: [120, 41].map((v, i) => ({ inventoryId: 'Ring' + (i+1), levels: [1,100],
      plainText: 'Gold Ring\n+' + v + ' to maximum Life' } as never)) });
  expect(fit.best?.inventoryId).toBe('Ring2');
  expect(fit.summary).toContain('1 düşük');
});
