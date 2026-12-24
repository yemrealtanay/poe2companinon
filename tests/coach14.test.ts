import {readFileSync} from 'node:fs';
import {describe,it,expect} from 'vitest';
import {readImport} from '../src/core/profile/import';
import {parseItemText} from '../src/core/item/parser';
import {poolFor} from '../src/core/craft/pool';
import {craftPlan} from '../src/core/craft/coach';
import {decision,observed,route,weaknesses} from '../src/shared/coach';
import {rankPlans,zero,type Sheet} from '../src/shared/defence';
import {deathKey} from '../src/shared/coach';
import type {AppSnapshot,ItemView} from '../src/shared/ipc';
import {ProfileStore} from '../src/core/profile/store';
import {normalizeProfile} from '../src/core/profile/profile';


const sample={character:{name:'Hero',level:86,class:'Monk',skills:[{typeLine:'Ice Strike'}],
  equipment:[{inventoryId:'Ring',name:'Storm',baseType:'Iron Ring',rarity:'Rare',ilvl:80,explicitMods:['+85 to maximum Life'],implicitMods:['Adds 1 to 4 Physical Damage to Attacks']},{inventoryId:'MainInventory'}]}};
describe('local import',()=>{
  it('keeps non-ASCII profiles and the last-character index separate',()=>{
    expect(ProfileStore.fileName('Ağ')).not.toBe(ProfileStore.fileName('Aş'));
    expect(ProfileStore.fileName('index')).not.toBe('index.json');
  });
  it('loads game planner fixtures without installing PoB',()=>{
    for(const file of ['9sky_pob-mxqei3tg_01.build','9sky_pob-mxtghzum_06.build']){
      const plan=readImport(readFileSync('fixtures/build-planner/'+file,'utf8'));
      expect(plan.kind).toBe('plan');
      if(plan.kind==='plan')expect(plan.build.skills.length+plan.build.passives.length).toBeGreaterThan(0);
    }
  });
  it('imports supported slots and separates target plans from worn gear',()=>{
    const imp=readImport(JSON.stringify(sample));
    if(imp.kind!=='character')throw Error();
    expect(imp.skipped).toBe(1);
    expect(imp.meta.skills).toEqual(['Ice Strike']);
    const parsed=parseItemText(imp.equipment.Ring1!)!;
    expect(parsed.explicitMods[0]!.values[0]).toBe(85);
    expect(parsed.implicitMods).toHaveLength(1);
    expect(normalizeProfile({imported:imp.meta},'Hero').imported).toEqual(imp.meta);
    expect(readImport(JSON.stringify({name:'Target',skills:['IceStrike']})).kind).toBe('plan');
  });
  it('rejects wrong realm, path names and empty placeholders',()=>{
    for(const ob of [{name:'fake'},{...sample.character,name:'index'},{...sample.character,realm:'pc'},{...sample.character,name:'../outside'}])
      expect(()=>readImport(JSON.stringify(ob))).toThrow();
  });
  it('preserves the equipment clipboard format on profile imports',()=>{
    const data=readImport(JSON.stringify({character:'Hero',equipment:{Ring2:{text:'Item Class: Rings\nRarity: Normal\nIron Ring'}}}));
    expect(data).toMatchObject({kind:'character',skipped:0});
  });
});
const sheet:Sheet={current:{chaos:25,fire:75},cap:{fire:75,cold:75,lightning:75,chaos:75},budget:3,priority:'life'};
describe('decision engine',()=>{
  it('excludes occupied groups, full sides and inaccessible tiers',()=>{
    const p=parseItemText('Item Class: Rings\nRarity: Rare\nStorm\nIron Ring\n--------\nItem Level: 20\n--------\n{ Prefix Modifier "Hale" (Tier: 1) — Life }\n+12 to maximum Life')!;
    const plan=craftPlan(p);
    const pool=poolFor(p,plan)!;
    expect(pool.blocked).toContain('IncreasedLife');
    expect(pool.groups.length).toBeGreaterThan(0);
    expect(pool.groups.every(g=>g.level<=20 && g.group!=='IncreasedLife')).toBe(true);
    plan.affixes.openSuffix=0;
    expect(poolFor(p,plan)?.groups.some(g=>g.side==='Suffix')).toBe(false);
    expect(poolFor({...p,corrupted:true},plan)).toBeUndefined();
  });
  it('never derives success from group counts',()=>{
    expect(route(10,3,0)).toBeUndefined();
    expect(route(1,3,50)).toBeUndefined();
    expect(route(10,3,50,4)).toMatchObject({attempts:3,probability:.875,expected:6,buyFirst:true,p90:9});
    expect(route(10,2,100)?.p90).toBe(2);
    expect(observed(0,2)?.high).toBeGreaterThan(50);
    expect(observed(5,4)).toBeUndefined();
  });
  it('avoids a sale decision without a comparable market',()=>{
    const item={fit:{verdict:'weak'},equipSlots:[],craft:{stage:'rare',affixes:{known:false}},price:{},vsEquipped:[]} as unknown as ItemView;
    expect(decision(item).action).toBe('hold');
    expect(decision({...item,unidentified:true}).action).toBe('identify');
  });
  it('isolates death records by profile and league',()=>{
    const s={profile:{character:'A'},settings:{league:'Live'},state:{lastDeath:{at:'now',zone:'Test',character:'A'}}} as AppSnapshot;
    const key=deathKey(s);
    expect(key).toBeTruthy();
    s.settings.league='Other';
    expect(deathKey(s)).not.toBe(key);
    s.profile!.character='B';
    expect(deathKey(s)).toBeUndefined();
  });
  it('does not turn unknown resistances into zeros',()=>{
    expect(weaknesses(sheet)).toEqual([{k:'chaos',missing:50,extra:200}]);
  });
  it('optimizes three independent slots without exceeding the budget',()=>{
    const gear={name:'A',stats:zero(),review:[],unique:false,lines:[],required:'',itemClass:'boots'};
    const data={fingerprint:'x',worn:{a:gear,b:gear,c:gear},candidates:['a','b','c'].map((slot,id)=>({...gear,id,slots:[slot],captured:'',price:1,stats:{...zero(),life:50}}))};
    expect(rankPlans(data,sheet,{}).best?.delta.life).toBe(150);
    expect(rankPlans(data,{...sheet,budget:2},{}).best?.delta.life).toBe(100);
    expect(rankPlans(data,{...sheet,locked:['a']},{}).best?.delta.life).toBe(100);
  });
});
