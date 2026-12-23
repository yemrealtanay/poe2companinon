import {it,expect} from 'vitest';
import {currentLeague,selectedLeague,FALLBACK_LEAGUE} from '../src/shared/leagues';
import {gearCategory} from '../src/shared/categories';
import {buildTradeQuery} from '../src/core/market/itemPrice';
import {customPlan} from '../src/core/market/customPlan';
import {parseItemText} from '../src/core/item';
const staff=parseItemText(`Item Class: Staves
Rarity: Rare
Dusk Branch
Chiming Staff
--------
Item Level: 82
--------
+152 to maximum Life`)!;
it('reads the actual game selection and ignores key binds',()=>{
  expect(selectedLeague('generic_league_key=86\r\nleague_selected=Conquerors of Wraeclast\r\nother=0')).toBe(FALLBACK_LEAGUE);
  expect(selectedLeague('league_panel_version=1')).toBeUndefined();
});
it('tracks a rotating league without silently preferring Standard',()=>{
  expect(currentLeague(undefined,[])).toBe('Conquerors of Wraeclast');
  expect(currentLeague('Retired',['Standard','Hardcore','HC Example','Example'])).toBe('Example');
  expect(currentLeague('Standard',['Example','Standard'])).toBe('Standard');
});
it('distinguishes staves from quarterstaves',()=>{
  expect(gearCategory('Staves')).toBe('weapon.staff');
  expect(gearCategory('Quarterstaves')).toBe('weapon.warstaff');
});
it('uses Instant Buyout and In Person and category in both search paths',()=>{
  for(const p of [buildTradeQuery(staff,new Map()),customPlan(staff,new Map(),{currency:'',price:{},rows:[{enabled:true,min:180}]})]){
    if(typeof p==='string') throw Error(p);
    expect(p.query.query.status.option).toBe('available');
    expect(p.query.query.filters?.type_filters?.filters.category).toEqual({option:'weapon.staff'});
    expect(p.query.query.name).toBeUndefined();
    expect(p.query.query.type).toBeUndefined();
    expect(JSON.stringify(p.query)).not.toContain('Chiming Staff');
  }
});
it('only pins a specific base or requires instant buyout by explicit choice',()=>{
  const p=customPlan(staff,new Map(),{currency:'',price:{},rows:[{enabled:false}],exactBase:true,instantOnly:true});
  if(typeof p==='string') throw Error(p);
  expect(p.query.query.type).toBe('Chiming Staff');
  expect(p.query.query.status.option).toBe('securable');
});
