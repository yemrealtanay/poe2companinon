import { expect, it } from 'vitest';
import { parseItemText } from '../src/core/item';
import { campaign } from '../src/shared/campaign';
import { editorRows, type CustomTrade } from '../src/shared/tradeEditor';
import { customPlan } from '../src/core/market/customPlan';
import { DEFAULT_SETTINGS } from '../src/core/settings/store';
const item=parseItemText(`Item Class: Rings
Rarity: Rare
Death Circle
Gold Ring
--------
Item Level: 75
--------
+55 to maximum Life (rune)
--------
+152 to maximum Life
+42% to Fire Resistance`)!;
const rows=editorRows(item);
function plan(edit:Partial<CustomTrade>={}) {
  return customPlan(item,new Map([['#% to fire resistance',[{type:'explicit',id:'explicit.fire',text:'#% to Fire Resistance'}]]]),
    {rows:[{enabled:true,min:180},{enabled:false}],currency:'divine',price:{max:2},...edit});
}
it('keeps movement keys free',()=>expect(DEFAULT_SETTINGS.overlay.itemHotkey).toBe('F8'));
it('groups life while leaving rune contributions off',()=>{
  expect(rows[0]?.parts.map(p=>[p.value,p.enabled])).toEqual([[152,true],[55,false]]);
  expect(rows).toHaveLength(2);
});
it('only sends a total, no source restrictions',()=>{
  const p=plan();
  if(typeof p==='string') throw Error(p);
  expect(p.query.query.stats?.[0]?.filters).toEqual([{id:'pseudo.pseudo_total_life',value:{min:180}}]);
  expect(p.query.query.filters?.trade_filters?.filters.price).toEqual({option:'divine',max:2});
});
it('sends independent caps and ranges',()=>{
  const p=plan({currency:'chaos',rows:[{enabled:true,max:200},{enabled:true,min:30,max:45}]});
  if(typeof p==='string') throw Error(p);
  expect(p.query.query.stats?.[0]?.filters.map(f=>f.value)).toEqual([{max:200},{min:30,max:45}]);
});
it('rejects inverted ranges and unknown currencies',()=>{
  expect(typeof plan({price:{min:3,max:1}})).toBe('string');
  expect(typeof plan({currency:'no'})).toBe('string');
});
it('matches campaign scenes without guessing completion',()=>{
  expect(campaign('The Hunting Grounds')).toContain('Crowbell');
  expect(campaign('Oriana’s Dream')).toContain('+2');
  expect(campaign('Felled Hideout')).toBeUndefined();
});

it('only sends Count when explicitly enabled and preserves mod ranges',()=>{
  const picks=[{enabled:true,min:180},{enabled:true,min:30,max:45}];
  const strict=plan({rows:picks});
  const count=plan({rows:picks,countMin:1});
  if(typeof strict==='string'||typeof count==='string') throw Error('unexpected rejection');
  const filters=strict.query.query.stats![0]!.filters;
  expect(strict.query.query.stats).toEqual([{type:'and',filters}]);
  expect(count.query.query.stats).toEqual([{type:'count',filters,value:{min:1}}]);
  expect(count.query.query.filters).toEqual(strict.query.query.filters);
});
it.each([0,-1,1.5,2,NaN])('rejects an invalid Count for one selected mod (%s)',countMin=>{
  expect(typeof plan({countMin})).toBe('string');
});
