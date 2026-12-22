import { expect, it, vi } from 'vitest';
import { findUpgrades, parseLimit, tradeLink, tradeQuery, validSpec, verifiedOffer, type FinderOptions } from '../src/shared/upgrades';
import { zero, type Sheet, type Gear, type DefenceData } from '../src/shared/defence';
import { checkSlot } from '../src/core/market/finder';
import { readOffer, tradeText } from '../src/core/market/offers';
import { comparableRolls } from '../src/core/market/itemPrice';
import { parseItemText } from '../src/core/item/parser';

const sheet:Sheet={current:{fire:55,cold:85,lightning:71},cap:{fire:75,cold:75,lightning:75,chaos:75},priority:'evasion',level:90,budget:2};
const old:Gear={name:'Sun',unique:false,review:[],lines:[],itemClass:'boots',required:'',
  stats:{...zero(),life:55,speed:20,evasion:200,fire:5,cold:7,chaos:12}};
const data:DefenceData={fingerprint:'1',worn:{Boots1:old},candidates:[]};
const options:FinderOptions={limit:{currency:'divine',max:2},instant:false,uncorrupted:true,gain:15,mode:'focus'};
const boot=findUpgrades(data,sheet,{},undefined,options)[0]!;
const spec=boot.spec;
const listing={id:'x',listing:{price:{currency:'divine',amount:1}},item:{
  name:'Test boots',baseType:'Boots',explicitMods:[
    {description:'+75 to maximum Life'},{description:'+20% to [Resistances|Fire Resistance]'},
    {description:'25% increased Movement Speed'},'+12% to Chaos Resistance'],
  properties:[{name:'[Evasion|Evasion Rating]',values:[['225',1]]}],
  requirements:[{name:'Level',values:[['82',0]]}],
}};
it('parses trading currency without assuming a rate or rounding prices up',()=>{
  expect(parseLimit('1,25 div')).toEqual({currency:'divine',max:1.25});
  expect(parseLimit('85 ex')).toEqual({currency:'exalted',max:85});
  for (const n of ['0','-1','1-2 div','23 chaos','']) expect(parseLimit(n)).toBeUndefined();
});
it('preserves unknown resists and releases only real surplus',()=>{
  expect(spec.minimum).toMatchObject({fire:20,cold:0,lightning:0,chaos:12,life:55,evasion:200,speed:20});
  expect(boot.closed).toBe(15);
  const all=findUpgrades(data,sheet,{},undefined,{...options,mode:'all'})[0]!;
  expect(all.spec.minimum).toMatchObject({fire:25,lightning:4});
  expect(all.closed).toBe(24);
});
it('does not suggest replacing pinned or unique gear',()=>{
  expect(findUpgrades(data,{...sheet,locked:['Boots1']},{},undefined,options)).toEqual([]);
  expect(findUpgrades({...data,worn:{Ring1:{...old,unique:true}}},sheet,{},undefined,options)).toEqual([]);
});
it('produces an upgrade when already capped',()=>{
  expect(findUpgrades(data,{...sheet,current:{fire:80}}, {},undefined,options)[0]!.spec.minimum.evasion).toBe(215);
});
it('maps budget, level, class, quality-adjusted defence and instant-only status',()=>{
  const q=tradeQuery({...spec,currency:'exalted',max:80,instant:true});
  expect(q.query.status.option).toBe('securable');
  expect(q.query.filters).toMatchObject({
    type_filters:{filters:{category:{option:'armour.boots'},rarity:{option:'rare'}}},
    equipment_filters:{filters:{ev:{min:200}}},req_filters:{filters:{lvl:{max:90}}},
    trade_filters:{filters:{price:{option:'exalted',max:80}}},
    misc_filters:{filters:{corrupted:{option:'false'}}},
  });
  expect(q.query.stats[0]!.filters).toContainEqual({id:'pseudo.pseudo_total_fire_resistance',value:{min:20}});
});
it('opens only the trade origin and serializes the full fallback search',()=>{
  const url=new URL(tradeLink('A & B',spec));
  expect(url.host).toBe('www.pathofexile.com');
  expect(url.pathname).toBe('/trade2/search/poe2/A%20%26%20B');
  expect(JSON.parse(url.searchParams.get('q')!)).toEqual(tradeQuery(spec));
  expect(tradeLink('Standard',spec,'abc_123')).toMatch(/Standard\/abc_123$/);
  expect(tradeLink('Standard',spec,'https://bad.test')).toContain('?q=');
});
it('rejects untrusted query shapes',()=>{
  expect(validSpec({...spec,max:Infinity})).toBe(false);
  expect(validSpec({...spec,category:'invalid'})).toBe(false);
  expect(validSpec({...spec,minimum:{...spec.minimum,life:-1}})).toBe(false);
});
it('reads nested descriptions and properties without exposing the seller',()=>{
  expect(tradeText({description:'[Evasion|Evasion Rating]'})).toBe('Evasion Rating');
  const offer=readOffer(listing,spec)!;
  expect(offer.stats).toMatchObject({life:75,fire:20,evasion:225,speed:25,chaos:12});
  expect(offer.required).toContain('82');
  const parsed=parseItemText('Item Class: Rings\nRarity: Rare\nName\nRing\n--------\nItem Level: 80\n--------\n+20% to Fire Resistance')!;
  expect(comparableRolls(parsed,{...listing,item:{explicitMods:[listing.item.explicitMods[1]]}})).toBe(true);
});
it('rejects unaffordable or wrong currency listings and checks actual defence',()=>{
  expect(readOffer(listing,{...spec,max:0.5})).toBeUndefined();
  expect(readOffer(listing,{...spec,currency:'exalted'})).toBeUndefined();
  const offer=readOffer(listing,spec)!;
  const result={id:'s',count:2,offers:[{...offer,stats:{...offer.stats,evasion:189}}]};
  expect(verifiedOffer(boot,result,sheet)).toBeUndefined();
  expect(verifiedOffer(boot,{...result,offers:[offer]},sheet)).toMatchObject({closed:15,priority:25});
});
it('samples at most five listings and skips empty fetches',async()=>{
  const fetch=vi.fn(async()=>[listing]);
  const search=vi.fn(async()=>({id:'abc',complexity:1,total:8,result:['1','2','3','4','5','6']}));
  const r=await checkSlot({search,fetch},'Standard',spec);
  expect(r.offers).toHaveLength(1);
  expect(fetch).toHaveBeenCalledWith('abc',['1','2','3','4','5']);
  search.mockResolvedValueOnce({id:'empty',complexity:0,total:0,result:[]});
  expect((await checkSlot({search,fetch},'Standard',spec)).count).toBe(0);
  expect(fetch).toHaveBeenCalledTimes(1);
});
