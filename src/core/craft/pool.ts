import data from './pool.json';
import type { ParsedItem } from '../item/types';
import type { CraftPlan } from '../../shared/ipc';

const bases = new Map(Object.entries(data.bases));
export function poolFor(item:ParsedItem, plan:CraftPlan) {
  const tags = bases.get(item.base ?? '');
  if (!tags || !item.itemLevel || !['normal','magic','rare'].includes(plan.stage) ||
      item.corrupted || item.unidentified || /^(Mirrored|Sanctified)$/m.test(item.raw)) return;
  const possible = data.mods.filter(m=>m.level<=item.itemLevel! &&
    m.keys.find(k=>tags.includes(k.replace(/^!/,'')))?.startsWith('!')===false);
  const blocked=new Set<string>();
  let unresolved=0;
  for(const h of new Set(item.explicitMods.map(m=>m.header))){
    const groups=new Set(possible.filter(m=>h?.name && m.name===h.name && h.kind.includes(m.side)).map(m=>m.group));
    if(groups.size===1) blocked.add([...groups][0]!);
    else unresolved++;
  }
  const a=plan.affixes;
  const groups=new Map<string,{side:string;group:string;tiers:number;level:number;text:string}>();
  for(const m of possible){
    if(blocked.has(m.group) || (a.known && !(m.side==='Prefix'?a.openPrefix:a.openSuffix))) continue;
    const prev=groups.get(m.group);
    if(!prev || m.level>prev.level) groups.set(m.group,{group:m.group,side:m.side,level:m.level,text:m.text,tiers:(prev?.tiers??0)+1});
    else prev.tiers++;
  }
  return {unresolved,blocked:[...blocked],groups:[...groups.values()].sort((a,b)=>a.side.localeCompare(b.side)||a.group.localeCompare(b.group))};
}
