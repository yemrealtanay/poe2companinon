import { scenario } from './scenario';
import { priceEvidence } from './evidence';
import type { AppSnapshot,ItemView } from './ipc';
import { gap,resists,type Sheet } from './defence';

export function deathKey(s:AppSnapshot){
  if(!s.profile||!s.state.lastDeath||s.profile.character!==s.state.lastDeath.character)return;
  return 'defence-v1:'+encodeURIComponent(s.profile.character)+':'+s.settings.league+':deaths';
}

export function decision(item:ItemView){
  const p=item.price.result;
  const market=p?.kind==='trade'?priceEvidence(p).guide:undefined;
  const fit=item.fit.verdict;
  const a=item.craft.affixes;
  const open=item.craft.stage==='rare' && a.known && a.total<a.max && !item.craftBlocked;
  const upgrade=item.vsEquipped.find(v=>v.verdict==='upgrade');
  const target=fit==='strong'||fit==='same-unique';
  const action=item.unidentified?'identify':item.equipSlots.some(x=>x.current)?'worn':
    upgrade?'compare':target?'keep':market?'sell':open && (fit==='partial'||item.craft.locked?.length)?'craft':
    item.vsEquipped.length && item.vsEquipped.every(v=>v.verdict==='downgrade')?'check':'hold';
  return {action,market,open,upgrade};
}

// Wilson interval for trials made with the same starting state and objective.
export function observed(hits:number,total:number){
  if(!Number.isSafeInteger(total)||!Number.isSafeInteger(hits)||hits<0||total<1||hits>total||total>1e7)return;
  const p=hits/total,z=1.96,d=1+z*z/total;
  const mid=(p+z*z/(2*total))/d;
  const half=z*Math.sqrt((p*(1-p)+z*z/(4*total))/total)/d;
  return {rate:100*p,low:100*Math.max(0,mid-half),high:100*Math.min(1,mid+half)};
}

// Exact geometric mean and failure probability, sampled capped spending.
export function route(budget:number,cost:number,chance:number,buy?:number){
  const r=scenario(budget,cost,chance);
  if(!r || !('probability' in r) || !r.attempts || !Number.isFinite(r.expected) ||
    (buy!==undefined && (!Number.isFinite(buy)||buy<=0)))return;
  let seed=78961;
  const spend:number[]=[];
  for(let n=0;n<4096;n++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const tries=chance===100?1:1+Math.floor(Math.log1p(-seed/4294967296)/Math.log1p(-chance/100));
    spend.push(cost*Math.min(r.attempts,tries));
  }
  spend.sort((a,b)=>a-b);
  return {...r,cost,chance,p90:spend[Math.ceil(spend.length*.9)-1]!,buy,
    breakEven:buy===undefined?undefined:100*cost/buy,
    buyFirst:buy!==undefined && buy<=budget && buy<=r.expected};
}

export function weaknesses(sheet:Sheet){
  return resists.flatMap(k=>{
    const missing=gap(sheet,k);
    if(!missing)return [];
    return [{k,missing,extra:Math.round(missing*100/(100-sheet.cap[k]))}];
  }).sort((a,b)=>b.extra-a.extra);
}
