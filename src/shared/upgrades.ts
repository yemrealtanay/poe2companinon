import { gap, keys, money, rankPlans, resists, zero, type DefenceData, type Sheet, type Stat, type Stats } from './defence';

const categories: Record<string,string> = {
  helmets:'armour.helmet', 'body armours':'armour.chest', gloves:'armour.gloves', boots:'armour.boots',
  rings:'accessory.ring', belts:'accessory.belt', amulets:'accessory.amulet', shields:'armour.shield',
  bucklers:'armour.buckler', foci:'armour.focus', quivers:'armour.quiver',
};
const statIds: Partial<Record<Stat,string>> = {
  fire:'pseudo.pseudo_total_fire_resistance', cold:'pseudo.pseudo_total_cold_resistance',
  lightning:'pseudo.pseudo_total_lightning_resistance', chaos:'pseudo.pseudo_total_chaos_resistance',
  life:'pseudo.pseudo_total_life', str:'pseudo.pseudo_total_strength', dex:'pseudo.pseudo_total_dexterity',
  int:'pseudo.pseudo_total_intelligence', speed:'pseudo.pseudo_increased_movement_speed',
  crit:'explicit.stat_3855016469', stun:'explicit.stat_915769802',
};
export interface Limit { max:number; currency:'divine'|'exalted' }
export interface SearchSpec extends Limit {
  category:string;
  minimum:Stats;
  instant:boolean;
  uncorrupted:boolean;
  level?:number;
}
export interface Offer { price:number; name:string; stats:Stats; required:string; lines:string[]; review:string[] }
export interface CheckResult { id:string; count:number; first?:number; offers:Offer[] }
export interface CheckResponse { results:CheckResult[]; error?:string }
export interface FinderOptions {
  limit:Limit;
  instant:boolean;
  uncorrupted:boolean;
  mode:'focus'|'all'|'layer';
  gain:number;
}
export function parseLimit(input:string):Limit | undefined {
  const n = money(input,1);
  if (!n || n < 0.0001) return;
  return {max:n,currency:/ex(?:alted)?s?$/i.test(input.trim())?'exalted':'divine'};
}
export function validSpec(spec:SearchSpec):boolean {
  return !!spec && Object.values(categories).includes(spec.category) &&
    (spec.currency==='divine' || spec.currency==='exalted') && Number.isFinite(spec.max) && spec.max>0 && spec.max<=1e8 &&
    typeof spec.instant==='boolean' && typeof spec.uncorrupted==='boolean' &&
    (spec.level===undefined || (Number.isInteger(spec.level) && spec.level>0 && spec.level<=100)) &&
    !!spec.minimum && keys.every(k=>Number.isInteger(spec.minimum[k]) && spec.minimum[k]>=0 && spec.minimum[k]<=100000);
}
export function tradeQuery(spec:SearchSpec) {
  if (!validSpec(spec)) throw new Error('Geçersiz filtre');
  const filters: Record<string,{filters:Record<string,unknown>}> = {
    type_filters:{filters:{category:{option:spec.category},rarity:{option:'rare'}}},
    trade_filters:{filters:{price:{option:spec.currency,max:spec.max}}},
    misc_filters:{filters:{identified:{option:'true'},mirrored:{option:'false'},
      ...(spec.uncorrupted ? {corrupted:{option:'false'}} : {})}},
  };
  if (spec.level) filters['req_filters']={filters:{lvl:{max:spec.level}}};
  const gear:Record<string,{min:number}> = {};
  const mods:{id:string;value:{min:number}}[] = [];
  for (const k of keys) {
    const min=spec.minimum[k];
    if (!min) continue;
    const id=statIds[k];
    if (id) mods.push({id,value:{min}});
    else if (k==='es' && spec.category.startsWith('accessory.'))
      mods.push({id:'pseudo.pseudo_total_energy_shield',value:{min}});
    else gear[k==='evasion'?'ev':k==='armour'?'ar':k]={min};
  }
  if (Object.keys(gear).length) filters['equipment_filters']={filters:gear};
  return {query:{status:{option:spec.instant?'securable':'available'},
    stats:[{type:'and' as const,filters:mods}],filters},sort:{price:'asc' as const}};
}
export function tradeLink(league:string,spec:SearchSpec,id?:string) {
  const root='https://www.pathofexile.com/trade2/search/poe2/'+encodeURIComponent(league);
  return id && /^[a-zA-Z0-9_=-]+$/.test(id) ? root+'/'+encodeURIComponent(id) :
    root+'?q='+encodeURIComponent(JSON.stringify(tradeQuery(spec)));
}

export function findUpgrades(data:DefenceData, sheet:Sheet, prices:Record<number,string>, rate:number|undefined, opt:FinderOptions) {
  const known = resists.filter(k=>sheet.current[k]!==undefined);
  const deficits = known.filter(k=>gap(sheet,k)!>0).sort((a,b)=>gap(sheet,b)!-gap(sheet,a)!);
  const {plans} = rankPlans(data,sheet,prices,rate);
  return Object.entries(data.worn).flatMap(([slot,old])=>{
    const category=categories[old.itemClass];
    if (!category || sheet.locked?.includes(slot) || old.unique) return [];
    const minimum=zero();
    let burden=0;
    let closed=0;
    for (const k of resists) {
      const now=sheet.current[k];
      const reserve=now===undefined?0:Math.max(0,now-sheet.cap[k]);
      const keep=Math.max(0,old.stats[k]-reserve);
      const add=opt.mode==='all'?gap(sheet,k)??0 :
        opt.mode==='focus' && deficits[0]===k ? Math.min(gap(sheet,k)!,opt.gain) : 0;
      minimum[k]=Math.max(0,old.stats[k]-reserve+add);
      burden+=keep;
      closed+=Math.min(gap(sheet,k)??0,minimum[k]-old.stats[k]>0?minimum[k]-old.stats[k]:0);
    }
    for (const k of ['life','es','speed','str','dex','int','spirit','stun','crit'] as const)
      minimum[k]=Math.max(0,old.stats[k]);
    const layer=sheet.priority;
    minimum[layer]=Math.max(0,old.stats[layer]);
    const increase=opt.mode==='layer'||!deficits.length;
    const accessory=category.startsWith('accessory.')||category==='armour.quiver';
    if (increase && (layer==='evasion'||layer==='armour'||layer==='es') && accessory && !old.stats[layer]) return [];
    if (increase) minimum[layer]+=opt.gain;
    const spec:SearchSpec={...opt.limit,category,minimum,instant:opt.instant,uncorrupted:opt.uncorrupted};
    if (sheet.level && sheet.level<=100) spec.level=sheet.level;
    if (!validSpec(spec)) return [];
    const match=plans.find(p=>p.eligible && p.swaps[0]!.slot===slot);
    const protects=keys.filter(k=>minimum[k]>0).length;
    return [{slot,old,spec,closed,burden,protects,match,
      benefit:increase?opt.gain:closed, layer:increase?layer:undefined}];
  }).sort((a,b)=>Number(!!a.old.review.length)-Number(!!b.old.review.length) ||
    Number(!!b.match)-Number(!!a.match) || (b.match?.closed??0)-(a.match?.closed??0) ||
    (a.match?.cost??0)-(b.match?.cost??0) || b.closed-a.closed || a.protects-b.protects ||
    a.burden-b.burden || a.old.stats[sheet.priority]-b.old.stats[sheet.priority]);
}
export type Upgrade = ReturnType<typeof findUpgrades>[number];

export function verifiedOffer(u:Upgrade, result:CheckResult|undefined, sheet:Sheet) {
  if (u.old.review.length || !result?.count) return;
  return result.offers.flatMap(offer=>{
    const {stats,price}=offer;
    if (offer.review.length || price<=0 || price>u.spec.max ||
        keys.some(k=>u.spec.minimum[k]>0 && stats[k]<u.spec.minimum[k])) return [];
    const delta=zero();
    for (const k of keys) delta[k]=stats[k]-u.old.stats[k];
    let closed=0;
    for (const k of resists) {
      const before=gap(sheet,k);
      if (before===undefined) { if (delta[k]<0) return []; continue; }
      const after=gap(sheet,k,delta[k])!;
      if (after>before) return [];
      closed+=before-after;
    }
    if (delta[sheet.priority]<0 || keys.some(k=>!['fire','cold','lightning','chaos','evasion','armour'].includes(k) && delta[k]<0)) return [];
    return [{offer,delta,closed,priority:delta[sheet.priority]}];
  }).sort(byGain)[0];
}
export function byGain(a:{closed:number;priority:number;offer:Offer}, b:{closed:number;priority:number;offer:Offer}) {
  return b.closed-a.closed || b.priority-a.priority || a.offer.price-b.offer.price;
}
