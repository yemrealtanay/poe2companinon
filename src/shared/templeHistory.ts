import {cells,center,connected,coord,neighbours,rooms,type Board,type Frame,type readMap} from './temple';

export const metrics=[
 ['Magic monster','Magic monsters',/NUMBER OF MAGIC MONSTERS/],
 ['Deneyim','Experience',/INCREASED EXPERIENCE/],
 ['Canavar grupları','Monster packs',/NUMBER OF MONSTER PACKS/],
 ['Rare etkisi','Rare effectiveness',/RARE MONSTERS HAVE.*EFFECTIVENESS/],
 ['Unique etkisi','Unique effectiveness',/UNIQUE MONSTERS HAVE.*EFFECTIVENESS/],
 ['Normal etkisi','Normal effectiveness',/NORMAL MONSTERS HAVE.*EFFECTIVENESS/],
 ['Canavar eşya nadirliği','Monster item rarity',/RARITY OF ITEMS DROPPED BY MONSTERS/],
 ['Sandık nadirliği (more)','Chest rarity (more)',/CHESTS HAVE.*MORE ITEM RARITY/],
 ['Nadir sandıklar','Rare chests',/AMOUNT OF RARE CHESTS/],
 ['Magic grup boyutu','Magic pack size',/MAGIC PACK SIZE/],
 ['Construct etkisi','Construct effectiveness',/CONSTRUCT MONSTERS HAVE.*EFFECTIVENESS/],
 ['Humanoid etkisi','Humanoid effectiveness',/HUMANOID MONSTERS HAVE.*EFFECTIVENESS/]
] as const;
export type Values=Record<number,number>;
export type Entry={time:number;board:Board;blocked:string[];mods:Values;tiers:Values};
export function parseMods(text:string){
 const mods:Values={};
 for(const line of text.toUpperCase().split(/\r?\n/)){
  const id=metrics.findIndex(m=>m[2].test(line));
  const value=line.match(/\b(\d{1,3})\s*%/);
  if(id>=0&&value)mods[id]=Number(value[1])
 }
 return mods
}
// Only record clearly segmented II and III glyphs. No glyph does not prove tier I.
export function detectTiers(f:Frame,map:NonNullable<ReturnType<typeof readMap>>){
 const tiers:Values={};
 for(const i of cells){
  const name=map.board[i];
  if(!name||name.startsWith('Reward')||['Path','?','Architect','AccessChamber'].includes(name))continue;
  const {u,v}=center(i),x=Math.round(map.X+map.D*u),y=Math.round(map.Y+map.D*.857*v);
  let last=-5,count=0;
  for(let j=3;j<=map.D*.46;j++){
   let n=0;
   for(let k=0;k<7;k++){
    const b=4*((y+Math.round(map.D*(.216+.02*k)))*f.w+x+j);
    if(f.data[b+1]!>110&&f.data[b+1]!>1.2*f.data[b+2]!)n++
   }
   if(n>=5){if(j-last>2)count++;last=j}
  }
  if(count===2||count===3)tiers[i]=count
 }
 return tiers
}
export function reachable(e:Entry){return connected(e.board,new Set(e.blocked))}
export function differences(a:Entry,b:Entry){
 const before=reachable(a),after=reachable(b);
 const links=(e:Entry)=>cells.flatMap(i=>neighbours(i).filter(j=>i<j&&e.board[i]&&e.board[j]&&!e.blocked.includes(i+'-'+j)).map(j=>coord(i)+'–'+coord(j)));
 const old=links(a),now=links(b);
 return {
  changed:cells.filter(i=>a.board[i]!==b.board[i]||(a.tiers[i]&&b.tiers[i]&&a.tiers[i]!==b.tiers[i])),
  opened:now.filter(k=>!old.includes(k)),closed:old.filter(k=>!now.includes(k)),
  cut:cells.filter(i=>before.has(i)&&b.board[i]&&!after.has(i)),
  joined:cells.filter(i=>after.has(i)&&a.board[i]&&!before.has(i))
 }
}
export function saveEntry(entries:Entry[],current:Entry){
 const rest=entries.filter(e=>e.time!==current.time);
 const signature=(e:Entry)=>JSON.stringify([e.board,e.blocked,e.tiers,e.mods]);
 return [current,...(rest[0]&&signature(rest[0])===signature(current)?rest.slice(1):rest)].slice(0,30)
}
export function loadHistory(raw:string|null):Entry[]{
 try{
  const data:Entry[]=JSON.parse(raw??'[]');
  return data.slice(0,30).filter(e=>Number.isSafeInteger(e.time)&&Array.isArray(e.blocked)&&e.blocked.every(k=>typeof k==='string')&&
   Object.values(e.board).every(x=>rooms.includes(x)||x==='Path'||x==='?')&&
   [e.mods,e.tiers].every(v=>Object.values(v).every(x=>Number.isInteger(x)&&x>=0&&x<=999)))
 }catch{return []}
}
