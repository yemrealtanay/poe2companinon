import {normalizeBuild} from '../buildplanner/loader';
import {parseItemText} from '../item/parser';
import {slotsForItemClass} from '../item/fit';
import {EQUIPMENT_SLOTS} from './context';

type Row=Record<string,unknown>;
const obj=(x:unknown):x is Row=>!!x && typeof x==='object' && !Array.isArray(x);
const clean=(v:unknown)=>typeof v==='string'?v.replace(/[\r\n]/g,' ').trim().slice(0,250):'';
const list=(v:unknown)=>Array.isArray(v)?v.slice(0,80).map(clean).filter(Boolean):[];
const slots:Record<string,string>={Helm:'Helm1',BodyArmour:'BodyArmour1',Boots:'Boots1',Gloves:'Gloves1',Belt:'Belt1',Amulet:'Amulet1',Ring:'Ring1',Ring2:'Ring2',Weapon:'Weapon1',Weapon2:'Weapon2',Offhand:'Offhand1',Offhand2:'Offhand2'};
const classes:Record<string,string>={Helm1:'Helmets',BodyArmour1:'Body Armours',Ring1:'Rings',Ring2:'Rings',Amulet1:'Amulets',Boots1:'Boots',Gloves1:'Gloves',Belt1:'Belts'};
function itemText(i:Row,slot:string){
  if(typeof i.text==='string')return i.text;
  const base=clean(i.baseType)||clean(i.typeLine);
  const cls=clean(i.itemClass)||classes[slot]||(/Bow$/.test(base)?'Bows':/Staff$/.test(base)?'Staves':/Shield$/.test(base)?'Shields':/Quiver$/.test(base)?'Quivers':'');
  const rarity=clean(i.rarity)||['Normal','Magic','Rare','Unique'][Number(i.frameType)];
  if(!cls || !base || !rarity || !['Normal','Magic','Rare','Unique'].includes(rarity) || i.identified===false)return '';
  const sections=[['Item Class: '+cls,'Rarity: '+rarity,clean(i.name),base].filter(Boolean)];
  if(Array.isArray(i.properties)){
    const properties=i.properties.filter(obj).flatMap(p=>Array.isArray(p.values)&&Array.isArray(p.values[0])&&['Armour','Energy Shield','Evasion Rating'].includes(clean(p.name))?[clean(p.name)+': '+clean(p.values[0][0])]:[]);
    if(properties.length)sections.push(properties);
  }
  if(Array.isArray(i.requirements)){
    const req=i.requirements.filter(obj).find(p=>p.name==='Level');
    if(req && Array.isArray(req.values)&&Array.isArray(req.values[0]))sections.push(['Requirements:','Level: '+clean(req.values[0][0])]);
  }
  if(Number.isInteger(i.ilvl))sections.push(['Item Level: '+i.ilvl]);
  for(const k of ['rune','implicit','explicit']){
    const mods=list(i[k+'Mods']);
    if(mods.length)sections.push(mods.map(m=>k==='explicit'?m:m+' ('+k+')'));
  }
  if(i.corrupted)sections.push(['Corrupted']);
  return sections.map(a=>a.join('\n')).join('\n--------\n');
}
export function readImport(text:string){
  if(text.length>2_000_000)throw Error();
  const root:unknown=JSON.parse(text.replace(/^\uFEFF/,''));
  if(!obj(root))throw Error();
  const c=obj(root.character)?root.character:root;
  if(!c.equipment && (Array.isArray(c.inventory_slots)||Array.isArray(c.passives)||Array.isArray(c.skills)) && !c.level){
    const build=normalizeBuild(c);
    if(!build.name.trim()||!(build.skills.length+build.passives.length+build.inventorySlots.length))throw Error();
    return {kind:'plan' as const,build};
  }
  const name=clean(c.name)||clean(c.character);
  if(/^(index|con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name)||!/^[\p{L}\p{M}\p{N}_-]{1,64}$/u.test(name)||c.realm && c.realm!=='poe2')throw Error();
  const equipment:Record<string,string>={};
  const rows=Array.isArray(c.equipment)?c.equipment:obj(c.equipment)?Object.entries(c.equipment).map(([slot,v])=>({...obj(v)?v:{},slot})):[];
  if(rows.length>60)throw Error();
  for(const row of rows){
    if(!obj(row))continue;
    const raw=clean(row.inventoryId)||clean(row.slot);
    const slot=Object.hasOwn(slots,raw)?slots[raw]!:raw;
    if(!EQUIPMENT_SLOTS.includes(slot)||equipment[slot])continue;
    const rawText=itemText(row,slot);
    if(!rawText||rawText.length>8000)continue;
    const item=parseItemText(rawText);
    if(item && slotsForItemClass(item.itemClass).includes(slot))equipment[slot]=rawText;
  }
  const prior=obj(c.imported)?c.imported:{};
  const level=Number(c.level??prior.level);
  const skills=Array.isArray(c.skills)?c.skills.slice(0,40).map(s=>obj(s)?clean(s.typeLine)||clean(s.name):clean(s)).filter(Boolean):list(prior.skills);
  const meta={level:Number.isInteger(level)&&level>=1&&level<=100?level:undefined,skills,heroClass:clean(c.class)||clean(c.characterClass)||clean(prior.heroClass),league:clean(c.league)||clean(prior.league)};
  if(!Object.keys(equipment).length && !(meta.level && meta.heroClass))throw Error();
  return {kind:'character' as const,name,meta,equipment,skipped:rows.length-Object.keys(equipment).length};
}
