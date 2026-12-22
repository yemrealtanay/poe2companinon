import { it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { defenceGear } from '../src/core/item/defence';
import { parseItemText } from '../src/core/item/parser';
import { elementalHit, gap, money, rankPlans, zero, type Candidate, type DefenceData, type Gear, type Sheet, type Stats } from '../src/shared/defence';

const sheet:Sheet = { current:{fire:65,cold:80,lightning:75,chaos:75},
  cap:{fire:75,cold:75,lightning:75,chaos:75}, priority:'evasion', budget:2, level:70 };
const gear = (stats:Partial<Stats>):Gear => ({
  stats:{...zero(),...stats}, name:'ring', itemClass:'rings', lines:[], review:[], unique:false, required:'',
});
const candidate = (id:number, stats:Partial<Stats>, price=1):Candidate => ({
  ...gear(stats), id, slots:['Ring1','Ring2'], price, captured:'',
});
const data = (...candidates:Candidate[]):DefenceData => ({
  worn:{Ring1:gear({cold:5}),Ring2:gear({lightning:20})}, fingerprint:'', candidates,
});

it('counts socketed runes and hybrid properties exactly once',()=>{
  const p = parseItemText(readFileSync('fixtures/clipboard-items/synthetic-rare-body-armour-advanced.txt','utf8'))!;
  expect(defenceGear(p).stats).toMatchObject({life:81,fire:68,cold:33,armour:815,str:24});
});
it('separates max resist and conditional lines from actual resistance',()=>{
  const p = parseItemText(['Item Class: Boots','Rarity: Rare','Wind','Boots','--------','Evasion Rating: 350 (augmented)',
    '--------','Item Level: 80','--------','+100 to Evasion Rating','+10% to all Elemental Resistances',
    '+12% to Fire and Chaos Resistances','+3% to Maximum Cold Resistance','+5% to Fire Resistance while stationary',
    'Hits against you have 50% reduced Critical Damage Bonus','+80 to Stun Threshold'].join('\n'))!;
  const parsed = defenceGear(p);
  expect(parsed.stats).toMatchObject({fire:22,cold:10,lightning:10,chaos:12,crit:50,stun:80,evasion:350});
  expect(parsed.review).toHaveLength(2);
});
it('parses explicit budgets only and requires an exalted rate',()=>{
  expect(money('2,5 divine')).toBe(2.5);
  expect(money('150 ex',300)).toBe(0.5);
  for (const s of ['2-3 div','1 mirror','-2 div','2 ex','']) expect(money(s)).toBeUndefined();
});
it('distinguishes unknowns, surplus and negative resists',()=>{
  expect(gap(sheet,'cold',-5)).toBe(0);
  expect(gap(sheet,'cold',-6)).toBe(1);
  expect(gap({...sheet,current:{}},'fire')).toBeUndefined();
  expect(gap({...sheet,current:{fire:-30}},'fire')).toBe(105);
});
it('chooses the correct ring without creating a new deficit',()=>{
  const {best,plans} = rankPlans(data(candidate(1,{fire:20})),sheet,{});
  expect(best?.swaps[0]?.slot).toBe('Ring1');
  expect(best?.closed).toBe(10);
  expect(plans[1]?.worse).toBe(20);
});
it('finds complementary swaps and never uses the same ring twice',()=>{
  const d=data(candidate(1,{fire:10,lightning:10}),candidate(2,{lightning:10,evasion:100}));
  const {best}=rankPlans(d,sheet,{});
  expect(best?.swaps).toHaveLength(2);
  expect(new Set(best?.swaps.map(s=>s.slot)).size).toBe(2);
  expect(new Set(best?.swaps.map(s=>s.item.id)).size).toBe(2);
  expect(best?.cost).toBe(2);
  expect(best?.closed).toBe(10);
  expect(rankPlans(d,{...sheet,budget:1},{}).best?.swaps).toHaveLength(1);
});
it('compares prices and does not treat missing prices as free',()=>{
  const c=candidate(1,{fire:10},4);
  expect(rankPlans(data(c),sheet,{}).stretch?.cost).toBe(4);
  expect(rankPlans(data(c),sheet,{1:'1 div'}).best?.cost).toBe(1);
  delete c.price;
  expect(rankPlans(data(c),sheet,{}).best).toBeUndefined();
  expect(rankPlans(data(c),sheet,{1:'0'}).best?.cost).toBe(0);
});
it('surfaces a cheaper alternative and respects the selected layer',()=>{
  const d=data(candidate(1,{fire:10,evasion:10},2),candidate(2,{fire:9,life:30},0.5));
  const r=rankPlans(d,sheet,{});
  expect(r.best?.cost).toBe(2);
  expect(r.value?.cost).toBe(0.5);
  expect(rankPlans(d,{...sheet,priority:'life',current:{...sheet.current,fire:75}},{}).best?.cost).toBe(0.5);
});
it('protects required mods, attributes, uncertain mechanics and level',()=>{
  for (const patch of [{lostTargets:{Ring1:['Skill']}},{unique:true},{level:80},{review:['conditional']}]) {
    expect(rankPlans(data({...candidate(1,{fire:20}),...patch}),sheet,{}).best).toBeUndefined();
  }
  const d=data(candidate(1,{fire:10}));
  d.worn['Ring1']!.stats.dex=20;
  expect(rankPlans(d,sheet,{}).best).toBeUndefined();
});
it('never promotes a trade with a loss in an unmeasured resistance',()=>{
  expect(rankPlans(data(candidate(1,{fire:10})),{...sheet,current:{fire:65}},{}).best).toBeUndefined();
});
it('uses the effective resistance for unavoided elemental hits',()=>{
  expect(elementalHit(3000,95,75,5000)).toEqual({taken:1250,left:1750,threshold:12000});
  expect(elementalHit(3000,-20,75,5000)?.left).toBe(-3000);
  expect(elementalHit(0,80,75,5000)).toBeUndefined();
});
it('leaves pinned slots alone in all plans',()=>{
  const {plans,best}=rankPlans(data(candidate(1,{fire:10})),{...sheet,locked:['Ring1']},{});
  expect(plans).toHaveLength(1);
  expect(best).toBeUndefined();
});
