// Offline build only. Pass src/Data from the PoB revision in MOD-SOURCES.md.
import fs from 'node:fs';
import path from 'node:path';
const dir=process.argv[2];
const read=p=>fs.readFileSync(path.join(dir,p),'utf8');
const bases={}, mods=[];
const strings=s=>[...s.matchAll(/"([^"]+)"/g)].map(x=>x[1]);
for(const n of 'amulet axe belt body boots bow claw crossbow dagger flail focus gloves helmet mace quiver ring sceptre shield spear staff sword talisman wand'.split(' ')){
  for(const block of read('Bases/'+n+'.lua').split('itemBases["').slice(1)){
    const name=block.match(/name = "([^"]+)"/)?.[1];
    const tags=[...(block.match(/tags = \{([^}]*)/)?.[1]??'').matchAll(/(\w+) = true/g)].map(x=>x[1]);
    if(name && tags.length && !tags.includes('demigods')) bases[name]=tags;
  }
}
for(const line of read('ModItem.lua').split('\n')){
  const m=line.match(/type = "(Prefix|Suffix)", affix = "([^"]*)", (.*?)statOrder = .*?level = (\d+), group = "([^"]+)", weightKey = \{([^}]*)\}, weightVal = \{([^}]*)\}/);
  if(!m)continue;
  const [,side,name,stats,lvl,group,tags,weights]=m;
  const keys=strings(tags), values=weights.match(/\d+/g).map(Number);
  if(keys.length!==values.length || values.some(v=>v>1)) throw Error(line);
  if(!values.includes(1))continue;
  mods.push({side,name,group,level:Number(lvl),text:strings(stats).join(' / '),keys:keys.map((k,i)=>values[i]?k:'!'+k)});
}
console.log(Object.keys(bases).length,mods.length);
fs.writeFileSync('src/core/craft/pool.json',JSON.stringify({bases,mods}));
